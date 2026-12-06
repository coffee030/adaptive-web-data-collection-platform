import csv
import io
import json
from datetime import datetime
from pathlib import Path
from typing import Annotated, Any

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from pydantic import BaseModel, Field, StringConstraints
from sqlalchemy import Text, cast, or_, select
from sqlalchemy.orm import Session

from app.celery_app import run_collection_job_task
from app.core.scraper import (
    compute_config_hash,
    execute_collection_job,
    preview_profile,
    same_origin,
    validate_target_url,
)
from app.db import get_db
from app.models import (
    TERMINAL_JOB_STATUSES,
    AcceptedRecord,
    CollectionJob,
    ExecutionEvent,
    JobStatus,
    ProfileVersion,
    QuarantinedRecord,
    RawEvidence,
    Source,
    User,
)

DbSession = Annotated[Session, Depends(get_db)]
RAW_HTML_PREVIEW_LIMIT = 8000


class ProfileConfigPayload(BaseModel):
    start_url: str = Field(min_length=8, max_length=1024)
    item_selector: str = Field(min_length=1, max_length=256)
    fields: dict[str, str]
    next_page_selector: str = ""
    max_pages: int = Field(default=3, ge=1, le=20)


class SourceCreateRequest(BaseModel):
    name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=128)]
    base_url: str = Field(min_length=8, max_length=512)
    is_fixture: bool = False
    rate_limit_ms: int = Field(default=200, ge=0, le=10_000)
    configuration: ProfileConfigPayload


class ProfileVersionItem(BaseModel):
    id: str
    source_id: str
    version: int
    config_hash: str
    configuration: dict[str, Any]
    is_active: bool
    created_at: datetime


class SourceItem(BaseModel):
    id: str
    name: str
    base_url: str
    approval_status: str
    is_fixture: bool
    rate_limit_ms: int
    latest_profile: ProfileVersionItem | None


class PreviewRequest(BaseModel):
    source_id: str
    configuration: ProfileConfigPayload


class JobCreateRequest(BaseModel):
    source_id: str
    profile_version_id: str | None = None
    run_inline: bool = False


class JobItem(BaseModel):
    id: str
    source_id: str
    profile_version_id: str
    config_hash: str
    status: str
    execution_attempt: int
    worker_instance_id: str | None
    pages_fetched: int
    accepted_count: int
    quarantined_count: int
    duplicate_count: int
    error_message: str | None
    created_at: datetime
    updated_at: datetime


class AcceptedRecordItem(BaseModel):
    id: str
    job_id: str
    raw_evidence_id: str
    source_id: str
    config_hash: str
    url: str
    payload: dict[str, Any]
    captured_at: datetime


class QuarantinedRecordItem(BaseModel):
    id: str
    job_id: str
    raw_evidence_id: str
    config_hash: str
    raw_payload: dict[str, Any]
    problems: list[dict[str, str]]
    captured_at: datetime


class EvidenceDetailItem(BaseModel):
    id: str
    job_id: str
    config_hash: str
    execution_attempt: int
    url: str
    http_status: int
    content_hash: str
    byte_size: int
    captured_at: datetime
    is_truncated: bool
    raw_html_preview: str


def serialize_profile(p: ProfileVersion) -> ProfileVersionItem:
    return ProfileVersionItem(
        id=p.id,
        source_id=p.source_id,
        version=p.version,
        config_hash=p.config_hash,
        configuration=p.configuration,
        is_active=p.is_active,
        created_at=p.created_at,
    )


def serialize_job(j: CollectionJob) -> JobItem:
    return JobItem(
        id=j.id,
        source_id=j.source_id,
        profile_version_id=j.profile_version_id,
        config_hash=j.config_hash,
        status=j.status,
        execution_attempt=j.execution_attempt,
        worker_instance_id=j.worker_instance_id,
        pages_fetched=j.pages_fetched,
        accepted_count=j.accepted_count,
        quarantined_count=j.quarantined_count,
        duplicate_count=j.duplicate_count,
        error_message=j.error_message,
        created_at=j.created_at,
        updated_at=j.updated_at,
    )


def _validate_source_and_start_url(base_url: str, start_url: str, *, allow_fixture: bool) -> None:
    try:
        validate_target_url(base_url, allow_fixture=allow_fixture)
        validate_target_url(start_url, allow_fixture=allow_fixture)
        if not same_origin(start_url, base_url):
            raise ValueError("configuration.start_url must match source base_url origin")
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc


def build_core_router(require_core_user) -> APIRouter:
    router = APIRouter(prefix="/api/core", tags=["collection-core"])
    CoreUser = Annotated[User, Depends(require_core_user)]

    @router.get("/sources", response_model=list[SourceItem])
    def list_sources(_: CoreUser, db: DbSession) -> list[SourceItem]:
        sources = db.scalars(select(Source).order_by(Source.created_at.desc())).all()
        all_profiles = db.scalars(
            select(ProfileVersion).order_by(ProfileVersion.version.desc())
        ).all()
        latest_by_source: dict[str, ProfileVersion] = {}
        for p in all_profiles:
            latest_by_source.setdefault(p.source_id, p)

        return [
            SourceItem(
                id=s.id,
                name=s.name,
                base_url=s.base_url,
                approval_status=s.approval_status,
                is_fixture=s.is_fixture,
                rate_limit_ms=s.rate_limit_ms,
                latest_profile=(
                    serialize_profile(latest_by_source[s.id]) if s.id in latest_by_source else None
                ),
            )
            for s in sources
        ]

    @router.post("/sources", response_model=SourceItem, status_code=status.HTTP_201_CREATED)
    def create_source(payload: SourceCreateRequest, _: CoreUser, db: DbSession) -> SourceItem:
        base_url = payload.base_url.strip()
        _validate_source_and_start_url(
            base_url, payload.configuration.start_url, allow_fixture=payload.is_fixture
        )
        existing = db.scalar(select(Source).where(Source.name == payload.name))
        if existing is not None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Source name already exists",
            )
        source = Source(
            name=payload.name,
            base_url=base_url,
            approval_status="approved",
            is_fixture=payload.is_fixture,
            rate_limit_ms=payload.rate_limit_ms,
        )
        db.add(source)
        db.flush()

        config_dict = payload.configuration.model_dump()
        profile = ProfileVersion(
            source_id=source.id,
            version=1,
            config_hash=compute_config_hash(config_dict),
            configuration=config_dict,
            is_active=True,
        )
        db.add(profile)
        db.commit()
        db.refresh(source)
        db.refresh(profile)
        return SourceItem(
            id=source.id,
            name=source.name,
            base_url=source.base_url,
            approval_status=source.approval_status,
            is_fixture=source.is_fixture,
            rate_limit_ms=source.rate_limit_ms,
            latest_profile=serialize_profile(profile),
        )

    @router.post(
        "/sources/{source_id}/profiles",
        response_model=ProfileVersionItem,
        status_code=status.HTTP_201_CREATED,
    )
    def create_profile_version(
        source_id: str,
        payload: ProfileConfigPayload,
        _: CoreUser,
        db: DbSession,
    ) -> ProfileVersionItem:
        source = db.get(Source, source_id)
        if source is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Source not found")
        _validate_source_and_start_url(
            source.base_url, payload.start_url, allow_fixture=source.is_fixture
        )
        latest = db.scalar(
            select(ProfileVersion)
            .where(ProfileVersion.source_id == source_id)
            .order_by(ProfileVersion.version.desc())
        )
        next_version = (latest.version + 1) if latest else 1
        config_dict = payload.model_dump()
        profile = ProfileVersion(
            source_id=source_id,
            version=next_version,
            config_hash=compute_config_hash(config_dict),
            configuration=config_dict,
            is_active=True,
        )
        db.add(profile)
        db.commit()
        db.refresh(profile)
        return serialize_profile(profile)

    @router.post("/preview")
    def run_preview(payload: PreviewRequest, _: CoreUser, db: DbSession) -> dict[str, Any]:
        source = db.get(Source, payload.source_id)
        if source is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Source not found")
        if source.approval_status != "approved":
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST, detail="Source not approved"
            )
        try:
            return preview_profile(
                source.base_url,
                payload.configuration.model_dump(),
                allow_fixture=source.is_fixture,
            )
        except Exception as exc:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    @router.get("/jobs", response_model=list[JobItem])
    def list_jobs(_: CoreUser, db: DbSession) -> list[JobItem]:
        jobs = db.scalars(
            select(CollectionJob).order_by(CollectionJob.created_at.desc()).limit(50)
        ).all()
        return [serialize_job(j) for j in jobs]

    @router.post("/jobs", response_model=JobItem, status_code=status.HTTP_201_CREATED)
    def create_job(payload: JobCreateRequest, _: CoreUser, db: DbSession) -> JobItem:
        source = db.get(Source, payload.source_id)
        if source is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Source not found")
        if source.approval_status != "approved":
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Source is not approved for collection",
            )

        if payload.profile_version_id:
            profile = db.get(ProfileVersion, payload.profile_version_id)
            if profile is None or profile.source_id != source.id:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="Profile version not found for source",
                )
        else:
            profile = db.scalar(
                select(ProfileVersion)
                .where(ProfileVersion.source_id == source.id, ProfileVersion.is_active.is_(True))
                .order_by(ProfileVersion.version.desc())
            )
            if profile is None:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="No active profile version for source",
                )

        job = CollectionJob(
            source_id=source.id,
            profile_version_id=profile.id,
            config_hash=profile.config_hash,
            status=JobStatus.QUEUED.value,
        )
        db.add(job)
        db.commit()
        db.refresh(job)

        if payload.run_inline:
            job = execute_collection_job(db, job.id, worker_id="inline-api")
        else:
            try:
                run_collection_job_task.delay(job.id)
            except Exception as exc:
                job.status = JobStatus.FAILED.value
                job.error_message = f"Broker enqueue failed: {exc}"
                db.commit()
                raise HTTPException(
                    status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                    detail="Task queue broker unavailable",
                ) from exc
        return serialize_job(job)

    @router.post("/jobs/{job_id}/{action}", response_model=JobItem)
    def control_job(job_id: str, action: str, _: CoreUser, db: DbSession) -> JobItem:
        job = db.get(CollectionJob, job_id)
        if job is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Job not found")

        current = JobStatus(job.status)
        if action == "pause":
            if current not in {JobStatus.QUEUED, JobStatus.RUNNING}:
                raise HTTPException(status_code=400, detail=f"Cannot pause job in state {current}")
            job.status = JobStatus.PAUSED.value
        elif action == "resume":
            if current != JobStatus.PAUSED:
                raise HTTPException(status_code=400, detail=f"Cannot resume job in state {current}")
            job.status = JobStatus.QUEUED.value
            db.commit()
            try:
                run_collection_job_task.delay(job.id)
            except Exception as exc:
                job.status = JobStatus.PAUSED.value
                db.commit()
                raise HTTPException(
                    status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                    detail="Task queue broker unavailable",
                ) from exc
            db.refresh(job)
            return serialize_job(job)
        elif action == "cancel":
            if current in TERMINAL_JOB_STATUSES:
                raise HTTPException(
                    status_code=400, detail=f"Cannot cancel job in terminal state {current}"
                )
            job.status = JobStatus.CANCELLED.value
        else:
            raise HTTPException(status_code=400, detail="Unsupported action")

        db.commit()
        db.refresh(job)
        return serialize_job(job)

    @router.get("/records", response_model=list[AcceptedRecordItem])
    def list_records(
        _: CoreUser,
        db: DbSession,
        job_id: str | None = Query(default=None),
        q: str | None = Query(default=None),
    ) -> list[AcceptedRecordItem]:
        stmt = select(AcceptedRecord)
        if job_id:
            stmt = stmt.where(AcceptedRecord.job_id == job_id)
        if q and q.strip():
            pattern = f"%{q.strip()}%"
            stmt = stmt.where(
                or_(
                    AcceptedRecord.url.ilike(pattern),
                    cast(AcceptedRecord.payload, Text).ilike(pattern),
                )
            )
        rows = db.scalars(stmt.order_by(AcceptedRecord.captured_at.desc()).limit(200)).all()
        return [
            AcceptedRecordItem(
                id=r.id,
                job_id=r.job_id,
                raw_evidence_id=r.raw_evidence_id,
                source_id=r.source_id,
                config_hash=r.config_hash,
                url=r.url,
                payload=r.payload,
                captured_at=r.captured_at,
            )
            for r in rows
        ]

    @router.get("/records/export")
    def export_records(
        _: CoreUser,
        db: DbSession,
        export_format: str = Query(default="csv", alias="format"),
        job_id: str | None = Query(default=None),
    ) -> Response:
        stmt = select(AcceptedRecord).order_by(AcceptedRecord.captured_at.desc())
        if job_id:
            stmt = stmt.where(AcceptedRecord.job_id == job_id)
        rows = db.scalars(stmt).all()

        if export_format == "json":
            data = [
                {
                    "id": r.id,
                    "job_id": r.job_id,
                    "raw_evidence_id": r.raw_evidence_id,
                    "config_hash": r.config_hash,
                    "url": r.url,
                    "payload": r.payload,
                    "captured_at": r.captured_at.isoformat(),
                }
                for r in rows
            ]
            return Response(
                content=json.dumps(data, ensure_ascii=False, indent=2),
                media_type="application/json",
                headers={"Content-Disposition": 'attachment; filename="accepted_records.json"'},
            )

        if export_format != "csv":
            raise HTTPException(status_code=400, detail="format must be csv or json")

        buf = io.StringIO()
        writer = csv.writer(buf)
        writer.writerow(
            [
                "id",
                "job_id",
                "raw_evidence_id",
                "config_hash",
                "title",
                "creator",
                "views",
                "published_at",
                "url",
                "captured_at",
            ]
        )
        for r in rows:
            p = r.payload
            writer.writerow(
                [
                    r.id,
                    r.job_id,
                    r.raw_evidence_id,
                    r.config_hash,
                    p.get("title", ""),
                    p.get("creator", ""),
                    "" if p.get("views") is None else p.get("views"),
                    p.get("published_at", ""),
                    r.url,
                    r.captured_at.isoformat(),
                ]
            )
        return Response(
            content=buf.getvalue(),
            media_type="text/csv; charset=utf-8",
            headers={"Content-Disposition": 'attachment; filename="accepted_records.csv"'},
        )

    @router.get("/quarantine", response_model=list[QuarantinedRecordItem])
    def list_quarantined(
        _: CoreUser,
        db: DbSession,
        job_id: str | None = Query(default=None),
    ) -> list[QuarantinedRecordItem]:
        stmt = select(QuarantinedRecord).order_by(QuarantinedRecord.captured_at.desc()).limit(200)
        if job_id:
            stmt = stmt.where(QuarantinedRecord.job_id == job_id)
        rows = db.scalars(stmt).all()
        return [
            QuarantinedRecordItem(
                id=r.id,
                job_id=r.job_id,
                raw_evidence_id=r.raw_evidence_id,
                config_hash=r.config_hash,
                raw_payload=r.raw_payload,
                problems=r.problems,
                captured_at=r.captured_at,
            )
            for r in rows
        ]

    @router.get("/evidence/{evidence_id}", response_model=EvidenceDetailItem)
    def get_evidence(evidence_id: str, _: CoreUser, db: DbSession) -> EvidenceDetailItem:
        ev = db.get(RawEvidence, evidence_id)
        if ev is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Evidence not found")
        job = db.get(CollectionJob, ev.job_id)
        raw_html = ""
        is_truncated = False
        path = Path(ev.storage_path)
        if path.is_file():
            full_text = path.read_text(encoding="utf-8", errors="replace")
            is_truncated = len(full_text) > RAW_HTML_PREVIEW_LIMIT
            raw_html = full_text[:RAW_HTML_PREVIEW_LIMIT]
        return EvidenceDetailItem(
            id=ev.id,
            job_id=ev.job_id,
            config_hash=job.config_hash if job else "",
            execution_attempt=job.execution_attempt if job else 0,
            url=ev.url,
            http_status=ev.http_status,
            content_hash=ev.content_hash,
            byte_size=ev.byte_size,
            captured_at=ev.captured_at,
            is_truncated=is_truncated,
            raw_html_preview=raw_html,
        )

    @router.get("/events")
    def list_execution_events(
        _: CoreUser,
        db: DbSession,
        job_id: str | None = Query(default=None),
        limit: int = Query(default=50, ge=1, le=200),
    ) -> list[dict[str, Any]]:
        stmt = select(ExecutionEvent).order_by(ExecutionEvent.occurred_at.desc()).limit(limit)
        if job_id:
            stmt = stmt.where(ExecutionEvent.job_id == job_id)
        rows = db.scalars(stmt).all()
        return [
            {
                "id": e.id,
                "job_id": e.job_id,
                "stage": e.stage,
                "level": e.level,
                "message": e.message,
                "details": e.details,
                "occurred_at": e.occurred_at.isoformat(),
            }
            for e in rows
        ]

    return router
