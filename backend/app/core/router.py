import csv
import io
import json
import time
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Annotated, Any, Literal
from urllib.parse import urlparse

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from pydantic import BaseModel, Field, StringConstraints
from sqlalchemy import Text, cast, or_, select
from sqlalchemy.orm import Session

from app.celery_app import celery_app, reclaim_stale_jobs, run_collection_job_task
from app.core.live_discovery import LIVE_DISCOVERY_SOURCE_NAME, run_live_keyword_scrape
from app.core.proxies import ordered_enabled_proxies
from app.core.scraper import (
    analyze_job_drift,
    auto_detect_recipes,
    compute_config_hash,
    dispatch_diff_change_webhooks,
    dispatch_webhook_event,
    execute_collection_job,
    map_site_urls,
    preview_profile,
    replay_job_offline,
    same_origin,
    scrape_url_to_markdown,
    validate_target_url,
)
from app.core.v8_extract import extract_table_no_css
from app.db import get_db
from app.models import (
    TERMINAL_JOB_STATUSES,
    AcceptedRecord,
    CollectionJob,
    CoreApiKey,
    ExecutionEvent,
    JobStatus,
    ProfileVersion,
    ProxyEndpoint,
    QuarantinedRecord,
    RawEvidence,
    ScheduledJob,
    Source,
    User,
    WebhookEndpoint,
    utcnow,
)
from app.security import create_core_api_key

DbSession = Annotated[Session, Depends(get_db)]
RAW_HTML_PREVIEW_LIMIT = 8000


class ProfileConfigPayload(BaseModel):
    start_url: str = Field(min_length=8, max_length=1024)
    item_selector: str = Field(min_length=1, max_length=256)
    fields: dict[str, str]
    required_fields: list[str] | None = None
    next_page_selector: str = ""
    max_pages: int = Field(default=3, ge=1, le=20)
    max_depth: int = Field(default=1, ge=1, le=3)
    link_selector: str = Field(default="", max_length=256)


class SourceCreateRequest(BaseModel):
    name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=128)]
    base_url: str = Field(min_length=8, max_length=512)
    is_fixture: bool = False
    rate_limit_ms: int = Field(default=200, ge=0, le=60_000)
    domain_prompt: str | None = Field(default=None, max_length=2000)
    configuration: ProfileConfigPayload


class SourceSettingsUpdateRequest(BaseModel):
    rate_limit_ms: int | None = Field(default=None, ge=0, le=60_000)
    req_per_min: int | None = Field(default=None, ge=1, le=600)
    domain_prompt: str | None = Field(default=None, max_length=2000)


class WorkerConcurrencyRequest(BaseModel):
    target_concurrency: int = Field(ge=1, le=8)


class ScheduledJobCreateRequest(BaseModel):
    name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=128)]
    source_id: str
    interval_minutes: int = Field(default=60, ge=1, le=10_080)
    cron_expr: str | None = Field(default=None, max_length=64)
    keyword_override: str | None = Field(default=None, max_length=200)
    proxy_mode: str = Field(default="direct", max_length=32)
    max_items: int = Field(default=30, ge=5, le=80)


class ScheduledJobItem(BaseModel):
    id: str
    name: str
    source_id: str
    source_name: str
    interval_minutes: int
    cron_expr: str | None
    keyword_override: str | None = None
    proxy_mode: str = "direct"
    max_items: int = 30
    is_enabled: bool
    last_run_at: datetime | None
    next_run_at: datetime | None
    last_job_id: str | None
    last_job_status: str | None = None
    created_at: datetime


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
    domain_prompt: str | None = None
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
    next_url: str | None = None
    created_at: datetime
    updated_at: datetime
    source_name: str = ""
    is_fixture: bool = False
    target_label: str = ""
    duration_ms: int | None = None


class LiveScrapeRequest(BaseModel):
    keyword: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)]
    sector: Annotated[
        str, StringConstraints(strip_whitespace=True, min_length=1, max_length=64)
    ] = "General"
    language: str = Field(default="Cantonese", pattern="^(Cantonese|English)$")
    max_pages: int = Field(default=2, ge=1, le=5)
    proxy_mode: str = Field(default="auto", max_length=64)


class AutoDetectRequest(BaseModel):
    start_url: str = Field(min_length=8, max_length=1024)
    render_mode: Literal["http", "js"] = "http"
    proxy_mode: str = Field(default="auto", max_length=64)


class MarkdownScrapeRequest(BaseModel):
    start_url: str = Field(min_length=8, max_length=1024)
    render_mode: Literal["http", "js"] = "http"
    proxy_mode: str = Field(default="auto", max_length=64)


class SiteMapRequest(BaseModel):
    start_url: str = Field(min_length=8, max_length=1024)
    max_urls: int = Field(default=100, ge=1, le=100)
    proxy_mode: str = Field(default="auto", max_length=64)


class NoCssExtractRequest(BaseModel):
    url: str = Field(min_length=8, max_length=1024)
    fields: list[str] = Field(min_length=1, max_length=12)
    render_mode: Literal["http", "js"] = "http"
    proxy_mode: str = Field(default="direct", max_length=64)


class BatchMarkdownRequest(BaseModel):
    urls: list[str] = Field(min_length=1, max_length=15)
    render_mode: Literal["http", "js"] = "http"
    proxy_mode: str = Field(default="direct", max_length=64)


class JobReplayRequest(BaseModel):
    item_selector: str = Field(min_length=1, max_length=256)
    title_selector: str = Field(default="", max_length=256)
    link_selector: str = Field(default="", max_length=256)
    required_fields: list[str] | None = None
    extra_selectors: dict[str, str] | None = None


class CoreApiKeyCreateRequest(BaseModel):
    name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=128)]


class CoreApiKeyItem(BaseModel):
    id: str
    name: str
    key_prefix: str
    usage_count: int
    last_used_at: datetime | None
    revoked_at: datetime | None
    created_at: datetime


class CoreApiKeyCreateResponse(CoreApiKeyItem):
    raw_key: str


class WebhookCreateRequest(BaseModel):
    name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=128)]
    target_url: str = Field(min_length=8, max_length=512)
    source_id: str | None = Field(default=None, max_length=36)
    events: list[str] = Field(default_factory=lambda: ["job.diff.changed", "job.completed"])
    is_enabled: bool = True


class WebhookEndpointItem(BaseModel):
    id: str
    name: str
    target_url: str
    source_id: str | None
    source_name: str | None = None
    events: list[str]
    is_enabled: bool
    last_status_code: int | None
    last_triggered_at: datetime | None
    last_error: str | None
    created_at: datetime


class CustomScrapePreviewRequest(BaseModel):
    start_url: str = Field(min_length=8, max_length=1024)
    item_selector: str = Field(min_length=1, max_length=256)
    fields: dict[str, str]
    required_fields: list[str] | None = None
    next_page_selector: str = ""
    max_pages: int = Field(default=2, ge=1, le=10)
    max_depth: int = Field(default=1, ge=1, le=3)
    link_selector: str = Field(default="", max_length=256)
    proxy_mode: str = Field(default="auto", max_length=64)
    render_mode: Literal["http", "js"] = "http"


class CustomScrapeRunRequest(CustomScrapePreviewRequest):
    source_name: str | None = Field(default=None, max_length=128)
    domain_prompt: str | None = Field(default=None, max_length=2000)
    run_inline: bool = True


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


def _compute_duration_ms(created_at: datetime, updated_at: datetime) -> int | None:
    if not created_at or not updated_at:
        return None
    c = created_at if created_at.tzinfo else created_at.replace(tzinfo=UTC)
    u = updated_at if updated_at.tzinfo else updated_at.replace(tzinfo=UTC)
    diff = int((u - c).total_seconds() * 1000)
    return max(0, diff)


def serialize_job(
    j: CollectionJob,
    *,
    source_name: str = "",
    is_fixture: bool = False,
    target_label: str = "",
) -> JobItem:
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
        next_url=j.next_url,
        created_at=j.created_at,
        updated_at=j.updated_at,
        source_name=source_name,
        is_fixture=is_fixture,
        target_label=target_label,
        duration_ms=_compute_duration_ms(j.created_at, j.updated_at),
    )


def _enrich_jobs(db: Session, jobs: list[CollectionJob]) -> list[JobItem]:
    if not jobs:
        return []
    source_ids = list({j.source_id for j in jobs})
    profile_ids = list({j.profile_version_id for j in jobs})
    job_ids = [j.id for j in jobs]

    sources_by_id = {
        s.id: s for s in db.scalars(select(Source).where(Source.id.in_(source_ids))).all()
    }
    profiles_by_id = {
        p.id: p
        for p in db.scalars(select(ProfileVersion).where(ProfileVersion.id.in_(profile_ids))).all()
    }
    queued_events = db.scalars(
        select(ExecutionEvent)
        .where(ExecutionEvent.job_id.in_(job_ids))
        .order_by(ExecutionEvent.occurred_at.asc())
    ).all()
    keyword_by_job: dict[str, str] = {}
    for ev in queued_events:
        if ev.job_id in keyword_by_job:
            continue
        kw = ev.details.get("keyword") if isinstance(ev.details, dict) else None
        if kw:
            sec = ev.details.get("sector")
            keyword_by_job[ev.job_id] = f"關鍵字：{kw}" + (f" ({sec})" if sec else "")
        elif isinstance(ev.details, dict) and ev.details.get("start_url"):
            keyword_by_job[ev.job_id] = str(ev.details["start_url"])

    result: list[JobItem] = []
    for j in jobs:
        src = sources_by_id.get(j.source_id)
        prof = profiles_by_id.get(j.profile_version_id)
        target = keyword_by_job.get(j.id, "")
        if not target and prof and isinstance(prof.configuration, dict):
            target = str(prof.configuration.get("start_url") or "")
        if not target and src:
            target = src.base_url
        result.append(
            serialize_job(
                j,
                source_name=src.name if src else "",
                is_fixture=src.is_fixture if src else False,
                target_label=target,
            )
        )
    return result


def _resolve_proxy_endpoint(db: Session, proxy_mode: str) -> ProxyEndpoint | None:
    if proxy_mode in {"direct", "", "auto"}:
        return None
    proxies = ordered_enabled_proxies(db)
    pm_low = proxy_mode.lower()
    matched = [
        p
        for p in proxies
        if p.id == proxy_mode or p.name == proxy_mode or pm_low in p.proxy_url.lower()
    ]
    if not matched:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Proxy route '{proxy_mode}' is not enabled or not found",
        )
    return matched[0]


def _resolve_proxy_url(db: Session, proxy_mode: str) -> str | None:
    if proxy_mode in {"direct", ""}:
        return None
    if proxy_mode == "auto":
        proxies = ordered_enabled_proxies(db)
        healthy = [p for p in proxies if p.health_status == "healthy"]
        return healthy[0].proxy_url if healthy else None
    ep = _resolve_proxy_endpoint(db, proxy_mode)
    return ep.proxy_url if ep else None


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
    def list_sources(
        _: CoreUser,
        db: DbSession,
        include_fixtures: bool = Query(default=True),
    ) -> list[SourceItem]:
        stmt = select(Source).order_by(Source.created_at.desc())
        if not include_fixtures:
            stmt = stmt.where(Source.is_fixture.is_(False))
        sources = db.scalars(stmt).all()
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
                domain_prompt=s.domain_prompt,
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
            domain_prompt=payload.domain_prompt,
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
            domain_prompt=source.domain_prompt,
            latest_profile=serialize_profile(profile),
        )

    @router.patch("/sources/{source_id}/settings", response_model=SourceItem)
    def update_source_settings(
        source_id: str,
        payload: SourceSettingsUpdateRequest,
        _: CoreUser,
        db: DbSession,
    ) -> SourceItem:
        source = db.get(Source, source_id)
        if source is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Source not found")
        if payload.req_per_min is not None:
            source.rate_limit_ms = max(0, int(round(60_000 / payload.req_per_min)))
        elif payload.rate_limit_ms is not None:
            source.rate_limit_ms = payload.rate_limit_ms
        if payload.domain_prompt is not None:
            source.domain_prompt = payload.domain_prompt.strip() or None
        db.commit()
        db.refresh(source)
        latest = db.scalar(
            select(ProfileVersion)
            .where(ProfileVersion.source_id == source.id)
            .order_by(ProfileVersion.version.desc())
        )
        return SourceItem(
            id=source.id,
            name=source.name,
            base_url=source.base_url,
            approval_status=source.approval_status,
            is_fixture=source.is_fixture,
            rate_limit_ms=source.rate_limit_ms,
            domain_prompt=source.domain_prompt,
            latest_profile=serialize_profile(latest) if latest else None,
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
    def list_jobs(
        _: CoreUser,
        db: DbSession,
        include_fixtures: bool = Query(default=True),
    ) -> list[JobItem]:
        stmt = select(CollectionJob)
        if not include_fixtures:
            stmt = stmt.join(Source, Source.id == CollectionJob.source_id).where(
                Source.is_fixture.is_(False)
            )
        jobs = list(db.scalars(stmt.order_by(CollectionJob.created_at.desc()).limit(50)).all())
        return _enrich_jobs(db, jobs)

    @router.get("/jobs/{job_id}/inspect")
    def inspect_job(job_id: str, _: CoreUser, db: DbSession) -> dict[str, Any]:
        job = db.get(CollectionJob, job_id)
        if job is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Job not found")
        enriched = _enrich_jobs(db, [job])[0]
        profile = db.get(ProfileVersion, job.profile_version_id)
        records = db.scalars(
            select(AcceptedRecord)
            .where(AcceptedRecord.job_id == job_id)
            .order_by(AcceptedRecord.captured_at.desc())
            .limit(100)
        ).all()
        quarantined = db.scalars(
            select(QuarantinedRecord)
            .where(QuarantinedRecord.job_id == job_id)
            .order_by(QuarantinedRecord.captured_at.desc())
            .limit(100)
        ).all()
        events = db.scalars(
            select(ExecutionEvent)
            .where(ExecutionEvent.job_id == job_id)
            .order_by(ExecutionEvent.occurred_at.asc())
            .limit(100)
        ).all()
        evidences = db.scalars(
            select(RawEvidence)
            .where(RawEvidence.job_id == job_id)
            .order_by(RawEvidence.captured_at.desc())
            .limit(50)
        ).all()
        return {
            "job": enriched.model_dump(mode="json"),
            "profile_configuration": profile.configuration if profile else {},
            "records": [
                {
                    "id": r.id,
                    "job_id": r.job_id,
                    "raw_evidence_id": r.raw_evidence_id,
                    "source_id": r.source_id,
                    "config_hash": r.config_hash,
                    "url": r.url,
                    "payload": r.payload,
                    "captured_at": r.captured_at.isoformat(),
                }
                for r in records
            ],
            "quarantined": [
                {
                    "id": q.id,
                    "job_id": q.job_id,
                    "raw_evidence_id": q.raw_evidence_id,
                    "config_hash": q.config_hash,
                    "raw_payload": q.raw_payload,
                    "problems": q.problems,
                    "captured_at": q.captured_at.isoformat(),
                }
                for q in quarantined
            ],
            "events": [
                {
                    "id": e.id,
                    "job_id": e.job_id,
                    "stage": e.stage,
                    "level": e.level,
                    "message": e.message,
                    "details": e.details,
                    "occurred_at": e.occurred_at.isoformat(),
                }
                for e in events
            ],
            "evidences": [
                {
                    "id": ev.id,
                    "url": ev.url,
                    "http_status": ev.http_status,
                    "content_hash": ev.content_hash,
                    "byte_size": ev.byte_size,
                    "captured_at": ev.captured_at.isoformat(),
                }
                for ev in evidences
            ],
        }

    @router.post("/scrape/live", status_code=status.HTTP_201_CREATED)
    def trigger_live_keyword_scrape(
        payload: LiveScrapeRequest, _: CoreUser, db: DbSession
    ) -> dict[str, Any]:
        proxy_url = _resolve_proxy_url(db, payload.proxy_mode)
        max_yt = min(80, payload.max_pages * 20)
        max_rss = min(20, payload.max_pages * 6)
        job, accepted = run_live_keyword_scrape(
            db,
            keyword=payload.keyword,
            sector=payload.sector,
            language=payload.language,
            max_youtube_items=max_yt,
            max_rss_items=max_rss,
            proxy_url=proxy_url,
        )
        enriched = _enrich_jobs(db, [job])[0]
        return {
            "job": enriched.model_dump(mode="json"),
            "accepted_count": len(accepted),
        }

    @router.post("/scrape/auto-detect")
    def auto_detect_selectors(
        payload: AutoDetectRequest, _: CoreUser, db: DbSession
    ) -> dict[str, Any]:
        start_url = payload.start_url.strip()
        try:
            validate_target_url(start_url, allow_fixture=False)
        except ValueError as exc:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
        proxy_url = _resolve_proxy_url(db, payload.proxy_mode)
        try:
            return auto_detect_recipes(
                start_url,
                render_mode=payload.render_mode,
                allow_fixture=False,
                proxy_url=proxy_url,
            )
        except Exception as exc:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    @router.post("/scrape/markdown")
    def scrape_markdown(
        payload: MarkdownScrapeRequest, _: CoreUser, db: DbSession
    ) -> dict[str, Any]:
        start_url = payload.start_url.strip()
        try:
            validate_target_url(start_url, allow_fixture=False)
        except ValueError as exc:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
        proxy_url = _resolve_proxy_url(db, payload.proxy_mode)
        try:
            return scrape_url_to_markdown(
                start_url,
                render_mode=payload.render_mode,
                allow_fixture=False,
                proxy_url=proxy_url,
            )
        except Exception as exc:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    @router.post("/scrape/map")
    def scrape_site_map(payload: SiteMapRequest, _: CoreUser, db: DbSession) -> dict[str, Any]:
        start_url = payload.start_url.strip()
        try:
            validate_target_url(start_url, allow_fixture=False)
        except ValueError as exc:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
        proxy_url = _resolve_proxy_url(db, payload.proxy_mode)
        try:
            return map_site_urls(
                start_url,
                max_urls=payload.max_urls,
                allow_fixture=False,
                proxy_url=proxy_url,
            )
        except Exception as exc:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    @router.post("/scrape/extract")
    def extract_no_css_table(
        payload: NoCssExtractRequest, _: CoreUser, db: DbSession
    ) -> dict[str, Any]:
        target_url = payload.url.strip()
        clean_fields = [f.strip() for f in payload.fields if f and f.strip()]
        if not clean_fields or len(clean_fields) > 12:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Provide between 1 and 12 non-empty semantic field names",
            )
        try:
            validate_target_url(target_url, allow_fixture=False)
        except ValueError as exc:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
        proxy_url = _resolve_proxy_url(db, payload.proxy_mode)
        try:
            return extract_table_no_css(
                target_url,
                fields=clean_fields,
                render_mode=payload.render_mode,
                allow_fixture=False,
                proxy_url=proxy_url,
            )
        except Exception as exc:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    @router.post("/scrape/batch-markdown")
    def batch_scrape_markdown_pack(
        payload: BatchMarkdownRequest, _: CoreUser, db: DbSession
    ) -> dict[str, Any]:
        clean_urls: list[str] = []
        seen_urls: set[str] = set()
        for raw_u in payload.urls:
            u = raw_u.strip()
            if not u:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Empty URL in batch request",
                )
            try:
                validate_target_url(u, allow_fixture=False)
            except ValueError as exc:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)
                ) from exc
            if u not in seen_urls:
                seen_urls.add(u)
                clean_urls.append(u)

        proxy_url = _resolve_proxy_url(db, payload.proxy_mode)
        pages: list[dict[str, Any]] = []
        failed_urls: list[dict[str, str]] = []
        md_sections: list[str] = []
        total_raw_tokens = 0
        total_md_tokens = 0

        for u in clean_urls:
            try:
                res = scrape_url_to_markdown(
                    u,
                    render_mode=payload.render_mode,
                    allow_fixture=False,
                    proxy_url=proxy_url,
                )
                raw_tok = int(res.get("estimated_raw_tokens") or 0)
                md_tok = int(res.get("estimated_md_tokens") or 0)
                total_raw_tokens += raw_tok
                total_md_tokens += md_tok
                page_entry = {
                    "url": str(res.get("url") or u),
                    "title": str(res.get("title") or ""),
                    "markdown": str(res.get("markdown") or ""),
                    "estimated_raw_tokens": raw_tok,
                    "estimated_md_tokens": md_tok,
                    "content_hash": str(res.get("content_hash") or ""),
                    "http_status": int(res.get("http_status") or 200),
                }
                pages.append(page_entry)
                heading = page_entry["title"] or page_entry["url"]
                md_sections.append(
                    f"# {heading}\nSource: {page_entry['url']}\n\n{page_entry['markdown']}"
                )
            except Exception as exc:
                failed_urls.append({"url": u, "error": str(exc)})

        if total_raw_tokens > 0:
            raw_savings = (1.0 - (total_md_tokens / total_raw_tokens)) * 100.0
            token_savings_pct = round(max(0.0, min(100.0, raw_savings)), 1)
        else:
            token_savings_pct = 0.0

        return {
            "pages": pages,
            "merged_markdown": "\n\n---\n\n".join(md_sections),
            "total_raw_tokens": total_raw_tokens,
            "total_md_tokens": total_md_tokens,
            "token_savings_pct": token_savings_pct,
            "failed_urls": failed_urls,
        }

    @router.post("/scrape/custom-preview")
    def custom_url_preview(
        payload: CustomScrapePreviewRequest, _: CoreUser, db: DbSession
    ) -> dict[str, Any]:
        start_url = payload.start_url.strip()
        try:
            validate_target_url(start_url, allow_fixture=False)
        except ValueError as exc:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
        parsed = urlparse(start_url)
        base_url = f"{parsed.scheme.lower()}://{parsed.netloc.lower()}"
        proxy_url = _resolve_proxy_url(db, payload.proxy_mode)
        cfg: dict[str, Any] = {
            "start_url": start_url,
            "item_selector": payload.item_selector,
            "fields": payload.fields,
            "next_page_selector": payload.next_page_selector,
            "max_pages": payload.max_pages,
            "max_depth": payload.max_depth,
            "link_selector": payload.link_selector.strip(),
            "proxy_mode": payload.proxy_mode,
            "render_mode": payload.render_mode,
        }
        if payload.required_fields:
            cfg["required_fields"] = payload.required_fields
        try:
            return preview_profile(base_url, cfg, allow_fixture=False, proxy_url=proxy_url)
        except Exception as exc:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    @router.post("/scrape/custom-run", response_model=JobItem, status_code=status.HTTP_201_CREATED)
    def custom_url_run(payload: CustomScrapeRunRequest, _: CoreUser, db: DbSession) -> JobItem:
        start_url = payload.start_url.strip()
        try:
            validate_target_url(start_url, allow_fixture=False)
        except ValueError as exc:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
        parsed = urlparse(start_url)
        base_url = f"{parsed.scheme.lower()}://{parsed.netloc.lower()}"
        effective_proxy_mode = payload.proxy_mode or "auto"
        if effective_proxy_mode not in {"auto", "direct", ""}:
            resolved_ep = _resolve_proxy_endpoint(db, effective_proxy_mode)
            if resolved_ep is not None:
                effective_proxy_mode = resolved_ep.name

        default_name = f"Custom Web Target ({parsed.netloc.lower()})"
        source_name = (payload.source_name or default_name).strip()
        source = db.scalar(
            select(Source).where(Source.base_url == base_url, Source.is_fixture.is_(False))
        )
        if source is None:
            existing_name = db.scalar(select(Source).where(Source.name == source_name))
            if existing_name is not None:
                source_name = f"{source_name} [{parsed.netloc.lower()}]"
            source = Source(
                name=source_name,
                base_url=base_url,
                approval_status="approved",
                is_fixture=False,
                rate_limit_ms=250,
                domain_prompt=(payload.domain_prompt or "").strip() or None,
            )
            db.add(source)
            db.flush()
        elif payload.domain_prompt is not None:
            source.domain_prompt = payload.domain_prompt.strip() or None

        cfg: dict[str, Any] = {
            "start_url": start_url,
            "item_selector": payload.item_selector,
            "fields": payload.fields,
            "next_page_selector": payload.next_page_selector,
            "max_pages": payload.max_pages,
            "max_depth": payload.max_depth,
            "link_selector": payload.link_selector.strip(),
            "proxy_mode": effective_proxy_mode,
            "render_mode": payload.render_mode,
        }
        if payload.required_fields:
            cfg["required_fields"] = payload.required_fields
        cfg_hash = compute_config_hash(cfg)
        profile = db.scalar(
            select(ProfileVersion).where(
                ProfileVersion.source_id == source.id,
                ProfileVersion.config_hash == cfg_hash,
            )
        )
        if profile is None:
            latest = db.scalar(
                select(ProfileVersion)
                .where(ProfileVersion.source_id == source.id)
                .order_by(ProfileVersion.version.desc())
            )
            profile = ProfileVersion(
                source_id=source.id,
                version=(latest.version + 1) if latest else 1,
                config_hash=cfg_hash,
                configuration=cfg,
                is_active=True,
            )
            db.add(profile)
            db.flush()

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
            job = execute_collection_job(db, job.id, worker_id="inline-custom-scraper")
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
        return _enrich_jobs(db, [job])[0]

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
        return _enrich_jobs(db, [job])[0]

    @router.get("/jobs/{job_id}/diff")
    def get_job_diff(
        job_id: str,
        _: CoreUser,
        db: DbSession,
        previous_job_id: str | None = Query(default=None),
        notify_webhooks: bool = Query(default=False),
    ) -> dict[str, Any]:
        job = db.get(CollectionJob, job_id)
        if job is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Job not found")

        done_statuses = [JobStatus.COMPLETED.value, JobStatus.PARTIAL.value]
        if previous_job_id:
            prev_job = db.get(CollectionJob, previous_job_id)
            if prev_job is None or prev_job.source_id != job.source_id or prev_job.id == job.id:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="Previous comparison job not found for this source",
                )
        else:
            candidates = list(
                db.scalars(
                    select(CollectionJob)
                    .where(
                        CollectionJob.source_id == job.source_id,
                        CollectionJob.id != job.id,
                        CollectionJob.status.in_(done_statuses),
                        CollectionJob.created_at <= job.created_at,
                    )
                    .order_by(CollectionJob.created_at.desc())
                    .limit(10)
                ).all()
            )
            prev_job = candidates[0] if candidates else None

        if prev_job is None:
            return {
                "job_id": job.id,
                "source_id": job.source_id,
                "previous_job_id": None,
                "previous_created_at": None,
                "has_previous": False,
                "summary": {
                    "added_count": 0,
                    "changed_count": 0,
                    "removed_count": 0,
                    "unchanged_count": 0,
                },
                "added": [],
                "changed": [],
                "removed": [],
                "unchanged_count": 0,
            }

        def _load_keyed(target_job_id: str) -> dict[str, AcceptedRecord]:
            recs = list(
                db.scalars(
                    select(AcceptedRecord)
                    .where(AcceptedRecord.job_id == target_job_id)
                    .order_by(AcceptedRecord.captured_at.asc())
                    .limit(1000)
                ).all()
            )
            ev_urls = set(
                db.scalars(select(RawEvidence.url).where(RawEvidence.job_id == target_job_id)).all()
            )
            url_counts: dict[str, int] = {}
            for rec in recs:
                url_counts[rec.url] = url_counts.get(rec.url, 0) + 1
            keyed: dict[str, AcceptedRecord] = {}
            for rec in recs:
                title_key = str((rec.payload or {}).get("title") or "").strip().lower()
                if rec.url and rec.url not in ev_urls and url_counts.get(rec.url, 0) == 1:
                    ident = f"url:{rec.url}"
                elif title_key:
                    ident = f"title:{title_key}"
                else:
                    ident = f"dedup:{rec.deduplication_key}"
                if ident not in keyed:
                    keyed[ident] = rec
            return keyed

        prev_map = _load_keyed(prev_job.id)
        curr_map = _load_keyed(job.id)

        added: list[dict[str, Any]] = []
        changed: list[dict[str, Any]] = []
        removed: list[dict[str, Any]] = []
        unchanged_count = 0

        for ident, curr_rec in curr_map.items():
            curr_payload = {k: v for k, v in (curr_rec.payload or {}).items() if v is not None}
            if ident not in prev_map:
                added.append(
                    {
                        "record_id": curr_rec.id,
                        "url": curr_rec.url,
                        "title": curr_payload.get("title"),
                        "payload": curr_payload,
                    }
                )
                continue
            prev_rec = prev_map[ident]
            prev_payload = {k: v for k, v in (prev_rec.payload or {}).items() if v is not None}
            field_diffs: dict[str, dict[str, Any]] = {}
            for k in sorted(set(prev_payload.keys()) | set(curr_payload.keys())):
                old_v = prev_payload.get(k)
                new_v = curr_payload.get(k)
                if old_v != new_v:
                    field_diffs[k] = {"old": old_v, "new": new_v}
            if field_diffs:
                changed.append(
                    {
                        "record_id": curr_rec.id,
                        "previous_record_id": prev_rec.id,
                        "url": curr_rec.url,
                        "title": curr_payload.get("title") or prev_payload.get("title"),
                        "changes": field_diffs,
                        "payload": curr_payload,
                    }
                )
            else:
                unchanged_count += 1

        for ident, prev_rec in prev_map.items():
            if ident not in curr_map:
                prev_payload = {k: v for k, v in (prev_rec.payload or {}).items() if v is not None}
                removed.append(
                    {
                        "record_id": prev_rec.id,
                        "url": prev_rec.url,
                        "title": prev_payload.get("title"),
                        "payload": prev_payload,
                    }
                )

        summary_dict = {
            "added_count": len(added),
            "changed_count": len(changed),
            "removed_count": len(removed),
            "unchanged_count": unchanged_count,
        }
        webhook_deliveries: list[dict[str, Any]] = []
        if notify_webhooks and (added or changed):
            webhook_deliveries = dispatch_diff_change_webhooks(
                db,
                job.source_id,
                job.id,
                summary_dict,
                added=added,
                changed=changed,
            )

        return {
            "job_id": job.id,
            "source_id": job.source_id,
            "previous_job_id": prev_job.id,
            "previous_created_at": prev_job.created_at.isoformat(),
            "has_previous": True,
            "summary": summary_dict,
            "added": added,
            "changed": changed,
            "removed": removed,
            "unchanged_count": unchanged_count,
            "webhook_deliveries": webhook_deliveries,
        }

    @router.post("/jobs/reclaim-stale")
    def trigger_reclaim_stale_jobs(_: CoreUser, db: DbSession) -> dict[str, Any]:
        ids = reclaim_stale_jobs(db, enqueue_async=True)
        return {"reclaimed_count": len(ids), "reclaimed_job_ids": ids}

    @router.get("/jobs/{job_id}/drift")
    def get_job_drift(job_id: str, _: CoreUser, db: DbSession) -> dict[str, Any]:
        try:
            return analyze_job_drift(db, job_id)
        except ValueError as exc:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc

    @router.post("/jobs/{job_id}/replay")
    def replay_job(
        job_id: str, payload: JobReplayRequest, _: CoreUser, db: DbSession
    ) -> dict[str, Any]:
        if db.get(CollectionJob, job_id) is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Job not found")
        try:
            return replay_job_offline(
                db,
                job_id,
                item_selector=payload.item_selector,
                title_selector=payload.title_selector,
                link_selector=payload.link_selector,
                required_fields=payload.required_fields,
                extra_selectors=payload.extra_selectors,
            )
        except ValueError as exc:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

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
            if current not in {JobStatus.PAUSED, JobStatus.PARTIAL}:
                raise HTTPException(status_code=400, detail=f"Cannot resume job in state {current}")
            job.status = JobStatus.QUEUED.value
            job.error_message = None
            db.commit()
            try:
                run_collection_job_task.delay(job.id)
            except Exception as exc:
                job.status = current.value
                db.commit()
                raise HTTPException(
                    status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                    detail="Task queue broker unavailable",
                ) from exc
            db.refresh(job)
            return _enrich_jobs(db, [job])[0]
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
        return _enrich_jobs(db, [job])[0]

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

        base_payload_keys = {"title", "creator", "views", "published_at", "url"}
        extra_keys = sorted(
            {
                k
                for r in rows
                for k, v in (r.payload or {}).items()
                if k not in base_payload_keys and v is not None
            }
        )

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
                *extra_keys,
            ]
        )
        for r in rows:
            p = r.payload or {}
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
                    *["" if p.get(k) is None else p.get(k) for k in extra_keys],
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

    @router.get("/telemetry/overview")
    def telemetry_overview(
        _: CoreUser,
        db: DbSession,
        include_fixtures: bool = Query(default=False),
    ) -> dict[str, Any]:
        stmt = select(CollectionJob)
        if not include_fixtures:
            stmt = stmt.join(Source, Source.id == CollectionJob.source_id).where(
                Source.is_fixture.is_(False)
            )
        jobs = db.scalars(stmt.order_by(CollectionJob.created_at.desc()).limit(100)).all()
        status_counts: dict[str, int] = {}
        total_accepted = 0
        total_quarantined = 0
        total_duplicates = 0
        job_series: list[dict[str, Any]] = []
        for j in jobs:
            status_counts[j.status] = status_counts.get(j.status, 0) + 1
            total_accepted += j.accepted_count
            total_quarantined += j.quarantined_count
            total_duplicates += j.duplicate_count
        for j in reversed(jobs[:12]):
            job_series.append(
                {
                    "job": j.id[:6],
                    "accepted": j.accepted_count,
                    "quarantined": j.quarantined_count,
                    "pages": j.pages_fetched,
                    "status": j.status,
                }
            )
        proxies = db.scalars(select(ProxyEndpoint).order_by(ProxyEndpoint.name.asc())).all()
        proxy_summary = [
            {
                "id": p.id,
                "name": p.name,
                "health_status": p.health_status,
                "last_latency_ms": p.last_latency_ms,
                "is_enabled": p.is_enabled,
            }
            for p in proxies
        ]
        nfr01_benchmark = [
            {"workers": "1 Worker", "jobs_per_sec": 3.67, "speedup": 1.00, "target": 1.0},
            {"workers": "2 Workers", "jobs_per_sec": 6.81, "speedup": 1.85, "target": 1.5},
            {"workers": "4 Workers", "jobs_per_sec": 7.98, "speedup": 2.17, "target": 2.0},
        ]
        return {
            "total_jobs": len(jobs),
            "status_counts": status_counts,
            "total_accepted": total_accepted,
            "total_quarantined": total_quarantined,
            "total_duplicates": total_duplicates,
            "job_series": job_series,
            "proxies": proxy_summary,
            "nfr01_benchmark": nfr01_benchmark,
        }

    @router.get("/mcp/catalog")
    def mcp_tool_catalog(_: CoreUser) -> dict[str, Any]:
        tools = [
            {
                "name": "harbourline_analyze_campaign",
                "group": "Harbourline Advertiser",
                "scope": "company_id",
                "http_endpoint": "POST /api/harbourline/analyze",
                "description": (
                    "End-to-end Google Trends keyword scrape, KOL ranking, and payback report."
                ),
            },
            {
                "name": "harbourline_discover_creators",
                "group": "Harbourline Advertiser",
                "scope": "company_id",
                "http_endpoint": "GET /api/harbourline/discovery",
                "description": (
                    "Search observed public creator records merged with AI insights and quotes."
                ),
            },
            {
                "name": "harbourline_list_commercial_evidence",
                "group": "Harbourline Advertiser",
                "scope": "company_id",
                "http_endpoint": "GET /api/harbourline/evidence",
                "description": (
                    "List verified commercial quotes strictly isolated to the active company."
                ),
            },
            {
                "name": "harbourline_run_budget_optimization",
                "group": "Harbourline Advertiser",
                "scope": "company_id",
                "http_endpoint": "POST /api/harbourline/research/run",
                "description": (
                    "Run pure deterministic 0/1 Knapsack DP budget allocation (zero LLM math)."
                ),
            },
            {
                "name": "harbourline_calculate_scenario",
                "group": "Harbourline Advertiser",
                "scope": "company_id",
                "http_endpoint": "POST /api/harbourline/scenario",
                "description": (
                    "Compute deterministic CTR/CVR/ROAS/ROI and payback period scenarios."
                ),
            },
            {
                "name": "harbourline_list_research_runs",
                "group": "Harbourline Advertiser",
                "scope": "company_id",
                "http_endpoint": "GET /api/harbourline/research/runs",
                "description": "Fetch historical research runs and linked provenance job IDs.",
            },
            {
                "name": "core_list_sources",
                "group": "Collection Core Operator",
                "scope": "operator / admin",
                "http_endpoint": "GET /api/core/sources",
                "description": (
                    "List approved scraping sources and active Scrapling selector profiles."
                ),
            },
            {
                "name": "core_trigger_collection_job",
                "group": "Collection Core Operator",
                "scope": "operator / admin",
                "http_endpoint": "POST /api/core/jobs",
                "description": "Enqueue an asynchronous Celery Scrapling collection job via Redis.",
            },
            {
                "name": "core_list_jobs",
                "group": "Collection Core Operator",
                "scope": "operator / admin",
                "http_endpoint": "GET /api/core/jobs",
                "description": "Inspect running, completed, and failed collection jobs and counts.",
            },
            {
                "name": "core_list_accepted_records",
                "group": "Collection Core Operator",
                "scope": "operator / admin",
                "http_endpoint": "GET /api/core/records",
                "description": (
                    "Query validated records carrying (job_id, raw_evidence_id, config_hash)."
                ),
            },
            {
                "name": "core_list_quarantined_records",
                "group": "Collection Core Operator",
                "scope": "operator / admin",
                "http_endpoint": "GET /api/core/quarantine",
                "description": (
                    "Inspect schema-violating scraped rows quarantined with field errors."
                ),
            },
            {
                "name": "core_get_raw_evidence",
                "group": "Collection Core Operator",
                "scope": "operator / admin",
                "http_endpoint": "GET /api/core/evidence/{evidence_id}",
                "description": (
                    "Retrieve SHA-256 verified raw HTML capture snapshot for auditability."
                ),
            },
            {
                "name": "core_list_schedules",
                "group": "Collection Core Operator",
                "scope": "operator / admin",
                "http_endpoint": "GET /api/core/schedules",
                "description": (
                    "List recurring scheduled scraping jobs, intervals, and next run timestamps."
                ),
            },
        ]
        return {
            "transport": "stdio (MCP 2.x)",
            "db_isolation": "HTTP-only client (zero SQLAlchemy/DB imports verified by AST test)",
            "tool_count": len(tools),
            "tools": tools,
        }

    def _extract_live_concurrency(pool: dict[str, Any]) -> int:
        processes = pool.get("processes")
        if isinstance(processes, list) and len(processes) > 0:
            return len(processes)
        return int(pool.get("max-concurrency") or 0)

    @router.get("/workers/control")
    def get_worker_control(_: CoreUser) -> dict[str, Any]:
        workers_info: list[dict[str, Any]] = []
        total_concurrency = 0
        broker_reachable = True
        try:
            insp = celery_app.control.inspect(timeout=1.5)
            stats = insp.stats() or {}
            active = insp.active() or {}
            for name, st in stats.items():
                pool = st.get("pool") or {}
                live_conc = _extract_live_concurrency(pool)
                total_concurrency += live_conc
                workers_info.append(
                    {
                        "name": name,
                        "max_concurrency": live_conc,
                        "active_tasks": len(active.get(name) or []),
                        "processes": len(pool.get("processes") or []),
                    }
                )
        except Exception:
            broker_reachable = False
        return {
            "broker_reachable": broker_reachable,
            "online_workers": len(workers_info),
            "total_concurrency": total_concurrency,
            "workers": workers_info,
            "min_concurrency": 1,
            "max_concurrency": 8,
        }

    @router.post("/workers/concurrency")
    def set_worker_concurrency(payload: WorkerConcurrencyRequest, _: CoreUser) -> dict[str, Any]:
        target = payload.target_concurrency
        adjusted: list[dict[str, Any]] = []
        any_changed = False
        try:
            insp = celery_app.control.inspect(timeout=1.5)
            stats = insp.stats() or {}
            for name, st in stats.items():
                pool = st.get("pool") or {}
                current = _extract_live_concurrency(pool) or 2
                delta = target - current
                if delta > 0:
                    celery_app.control.pool_grow(
                        n=delta, destination=[name], reply=True, timeout=3.0
                    )
                    any_changed = True
                elif delta < 0:
                    celery_app.control.pool_shrink(
                        n=abs(delta), destination=[name], reply=True, timeout=3.0
                    )
                    any_changed = True
                adjusted.append(
                    {
                        "worker": name,
                        "previous_concurrency": current,
                        "target_concurrency": target,
                        "delta": delta,
                    }
                )
            if any_changed:
                for _ in range(4):
                    time.sleep(0.25)
                    post_stats = celery_app.control.inspect(timeout=1.0).stats() or {}
                    if post_stats and all(
                        _extract_live_concurrency((st or {}).get("pool") or {}) == target
                        for st in post_stats.values()
                    ):
                        break
        except Exception as exc:
            return {
                "ok": False,
                "target_concurrency": target,
                "adjusted": [],
                "message": f"Celery control broadcast unavailable: {exc}",
            }
        return {
            "ok": True,
            "target_concurrency": target,
            "adjusted": adjusted,
            "message": (
                f"Adjusted {len(adjusted)} worker(s) to concurrency={target}"
                if adjusted
                else "No online Celery workers responded"
            ),
        }

    def _serialize_schedule(
        s: ScheduledJob, source_name: str, last_job_status: str | None = None
    ) -> ScheduledJobItem:
        return ScheduledJobItem(
            id=s.id,
            name=s.name,
            source_id=s.source_id,
            source_name=source_name,
            interval_minutes=s.interval_minutes,
            cron_expr=s.cron_expr,
            keyword_override=s.keyword_override,
            proxy_mode=s.proxy_mode,
            max_items=s.max_items,
            is_enabled=s.is_enabled,
            last_run_at=s.last_run_at,
            next_run_at=s.next_run_at,
            last_job_id=s.last_job_id,
            last_job_status=last_job_status,
            created_at=s.created_at,
        )

    @router.get("/schedules", response_model=list[ScheduledJobItem])
    def list_schedules(
        _: CoreUser,
        db: DbSession,
        include_fixtures: bool = Query(default=True),
    ) -> list[ScheduledJobItem]:
        stmt = select(ScheduledJob).order_by(ScheduledJob.created_at.desc())
        if not include_fixtures:
            stmt = stmt.join(Source, Source.id == ScheduledJob.source_id).where(
                Source.is_fixture.is_(False)
            )
        rows = db.scalars(stmt).all()
        source_ids = list({r.source_id for r in rows})
        sources = (
            {
                s.id: s.name
                for s in db.scalars(select(Source).where(Source.id.in_(source_ids))).all()
            }
            if source_ids
            else {}
        )
        last_job_ids = list({r.last_job_id for r in rows if r.last_job_id})
        job_statuses = (
            {
                j.id: j.status
                for j in db.scalars(
                    select(CollectionJob).where(CollectionJob.id.in_(last_job_ids))
                ).all()
            }
            if last_job_ids
            else {}
        )
        return [
            _serialize_schedule(
                r,
                sources.get(r.source_id, ""),
                job_statuses.get(r.last_job_id) if r.last_job_id else None,
            )
            for r in rows
        ]

    @router.post("/schedules", response_model=ScheduledJobItem, status_code=status.HTTP_201_CREATED)
    def create_schedule(
        payload: ScheduledJobCreateRequest, _: CoreUser, db: DbSession
    ) -> ScheduledJobItem:
        source = db.get(Source, payload.source_id)
        if source is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Source not found")
        now = utcnow()
        sched = ScheduledJob(
            name=payload.name,
            source_id=source.id,
            interval_minutes=payload.interval_minutes,
            cron_expr=(payload.cron_expr or "").strip() or None,
            keyword_override=(payload.keyword_override or "").strip() or None,
            proxy_mode=(payload.proxy_mode or "direct").strip() or "direct",
            max_items=payload.max_items,
            is_enabled=True,
            next_run_at=now + timedelta(minutes=payload.interval_minutes),
        )
        db.add(sched)
        db.commit()
        db.refresh(sched)
        return _serialize_schedule(sched, source.name)

    @router.post("/schedules/{schedule_id}/toggle", response_model=ScheduledJobItem)
    def toggle_schedule(schedule_id: str, _: CoreUser, db: DbSession) -> ScheduledJobItem:
        sched = db.get(ScheduledJob, schedule_id)
        if sched is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Schedule not found")
        sched.is_enabled = not sched.is_enabled
        if sched.is_enabled:
            sched.next_run_at = utcnow() + timedelta(minutes=sched.interval_minutes)
        db.commit()
        db.refresh(sched)
        src = db.get(Source, sched.source_id)
        last_job = db.get(CollectionJob, sched.last_job_id) if sched.last_job_id else None
        return _serialize_schedule(
            sched, src.name if src else "", last_job.status if last_job else None
        )

    @router.post("/schedules/{schedule_id}/run-now", response_model=JobItem)
    def run_schedule_now(
        schedule_id: str,
        _: CoreUser,
        db: DbSession,
        run_inline: bool = Query(default=False),
    ) -> JobItem:
        sched = db.get(ScheduledJob, schedule_id)
        if sched is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Schedule not found")
        source = db.get(Source, sched.source_id)
        if source is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Source not found")
        profile = db.scalar(
            select(ProfileVersion)
            .where(ProfileVersion.source_id == source.id, ProfileVersion.is_active.is_(True))
            .order_by(ProfileVersion.version.desc())
        )
        if profile is None:
            raise HTTPException(status_code=400, detail="No active profile version for source")

        now = utcnow()
        if source.name == LIVE_DISCOVERY_SOURCE_NAME:
            proxy_url = _resolve_proxy_url(db, sched.proxy_mode or "direct")
            yt_cap = max(5, min(int(sched.max_items or 30), 80))
            job, _ = run_live_keyword_scrape(
                db,
                keyword=(sched.keyword_override or sched.name or "香港熱門").strip(),
                sector="General",
                language="Cantonese",
                max_youtube_items=yt_cap,
                max_rss_items=8,
                proxy_url=proxy_url,
            )
            sched.last_run_at = now
            sched.next_run_at = now + timedelta(minutes=sched.interval_minutes)
            sched.last_job_id = job.id
            db.commit()
            db.refresh(job)
            return _enrich_jobs(db, [job])[0]

        sched_proxy = (sched.proxy_mode or "").strip()
        target_profile = profile
        if sched_proxy:
            if sched_proxy not in {"auto", "direct"}:
                resolved_ep = _resolve_proxy_endpoint(db, sched_proxy)
                if resolved_ep is not None:
                    sched_proxy = resolved_ep.name
            if profile.configuration.get("proxy_mode") != sched_proxy:
                updated_cfg = {**profile.configuration, "proxy_mode": sched_proxy}
                cfg_hash = compute_config_hash(updated_cfg)
                matched_prof = db.scalar(
                    select(ProfileVersion).where(
                        ProfileVersion.source_id == source.id,
                        ProfileVersion.config_hash == cfg_hash,
                    )
                )
                if matched_prof is None:
                    latest_ver = db.scalar(
                        select(ProfileVersion)
                        .where(ProfileVersion.source_id == source.id)
                        .order_by(ProfileVersion.version.desc())
                    )
                    matched_prof = ProfileVersion(
                        source_id=source.id,
                        version=(latest_ver.version + 1) if latest_ver else 1,
                        config_hash=cfg_hash,
                        configuration=updated_cfg,
                        is_active=True,
                    )
                    db.add(matched_prof)
                    db.flush()
                target_profile = matched_prof

        job = CollectionJob(
            source_id=source.id,
            profile_version_id=target_profile.id,
            config_hash=target_profile.config_hash,
            status=JobStatus.QUEUED.value,
        )
        db.add(job)
        db.flush()
        sched.last_run_at = now
        sched.next_run_at = now + timedelta(minutes=sched.interval_minutes)
        sched.last_job_id = job.id
        db.commit()
        db.refresh(job)

        if run_inline:
            job = execute_collection_job(db, job.id, worker_id="inline-scheduler")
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
        return _enrich_jobs(db, [job])[0]

    @router.delete("/schedules/{schedule_id}", status_code=status.HTTP_204_NO_CONTENT)
    def delete_schedule(schedule_id: str, _: CoreUser, db: DbSession) -> Response:
        sched = db.get(ScheduledJob, schedule_id)
        if sched is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Schedule not found")
        db.delete(sched)
        db.commit()
        return Response(status_code=status.HTTP_204_NO_CONTENT)

    def _serialize_webhook(
        hook: WebhookEndpoint, source_name: str | None = None
    ) -> WebhookEndpointItem:
        return WebhookEndpointItem(
            id=hook.id,
            name=hook.name,
            target_url=hook.target_url,
            source_id=hook.source_id,
            source_name=source_name,
            events=list(hook.events or []),
            is_enabled=hook.is_enabled,
            last_status_code=hook.last_status_code,
            last_triggered_at=hook.last_triggered_at,
            last_error=hook.last_error,
            created_at=hook.created_at,
        )

    @router.get("/webhooks", response_model=list[WebhookEndpointItem])
    def list_webhooks(_: CoreUser, db: DbSession) -> list[WebhookEndpointItem]:
        hooks = list(
            db.scalars(select(WebhookEndpoint).order_by(WebhookEndpoint.created_at.desc())).all()
        )
        source_ids = list({h.source_id for h in hooks if h.source_id})
        sources = (
            {
                s.id: s.name
                for s in db.scalars(select(Source).where(Source.id.in_(source_ids))).all()
            }
            if source_ids
            else {}
        )
        return [
            _serialize_webhook(h, sources.get(h.source_id) if h.source_id else None)
            for h in hooks
        ]

    @router.post(
        "/webhooks",
        response_model=WebhookEndpointItem,
        status_code=status.HTTP_201_CREATED,
    )
    def create_webhook(
        payload: WebhookCreateRequest, _: CoreUser, db: DbSession
    ) -> WebhookEndpointItem:
        target_url = payload.target_url.strip()
        try:
            validate_target_url(target_url, allow_fixture=False)
        except ValueError as exc:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

        source_name: str | None = None
        source_id = (payload.source_id or "").strip() or None
        if source_id is not None:
            src = db.get(Source, source_id)
            if src is None:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND, detail="Source not found"
                )
            source_name = src.name

        clean_events = [e.strip() for e in (payload.events or []) if e and e.strip()]
        if not clean_events:
            clean_events = ["job.diff.changed", "job.completed"]

        hook = WebhookEndpoint(
            name=payload.name,
            target_url=target_url,
            source_id=source_id,
            events=clean_events,
            is_enabled=payload.is_enabled,
        )
        db.add(hook)
        db.commit()
        db.refresh(hook)
        return _serialize_webhook(hook, source_name)

    @router.delete("/webhooks/{webhook_id}", status_code=status.HTTP_204_NO_CONTENT)
    def delete_webhook(webhook_id: str, _: CoreUser, db: DbSession) -> Response:
        hook = db.get(WebhookEndpoint, webhook_id)
        if hook is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Webhook not found")
        db.delete(hook)
        db.commit()
        return Response(status_code=status.HTTP_204_NO_CONTENT)

    @router.post("/webhooks/{webhook_id}/test")
    def test_webhook(webhook_id: str, _: CoreUser, db: DbSession) -> dict[str, Any]:
        hook = db.get(WebhookEndpoint, webhook_id)
        if hook is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Webhook not found")
        try:
            result = dispatch_webhook_event(
                db,
                hook,
                "webhook.test",
                {
                    "message": "Collection Core v7 signed webhook test ping",
                    "webhook_name": hook.name,
                    "source_id": hook.source_id,
                },
            )
        except ValueError as exc:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
        src = db.get(Source, hook.source_id) if hook.source_id else None
        return {
            **result,
            "webhook": _serialize_webhook(hook, src.name if src else None).model_dump(mode="json"),
        }

    def _serialize_api_key(key: CoreApiKey) -> CoreApiKeyItem:
        return CoreApiKeyItem(
            id=key.id,
            name=key.name,
            key_prefix=key.key_prefix,
            usage_count=key.usage_count,
            last_used_at=key.last_used_at,
            revoked_at=key.revoked_at,
            created_at=key.created_at,
        )

    @router.get("/api-keys", response_model=list[CoreApiKeyItem])
    def list_core_api_keys(user: CoreUser, db: DbSession) -> list[CoreApiKeyItem]:
        stmt = select(CoreApiKey).order_by(CoreApiKey.created_at.desc())
        if user.role != "admin":
            stmt = stmt.where(CoreApiKey.created_by_user_id == user.id)
        keys = list(db.scalars(stmt).all())
        return [_serialize_api_key(k) for k in keys]

    @router.post(
        "/api-keys",
        response_model=CoreApiKeyCreateResponse,
        status_code=status.HTTP_201_CREATED,
    )
    def create_api_key(
        payload: CoreApiKeyCreateRequest, user: CoreUser, db: DbSession
    ) -> CoreApiKeyCreateResponse:
        raw_key, key_prefix, key_hash = create_core_api_key()
        key_row = CoreApiKey(
            name=payload.name,
            key_prefix=key_prefix,
            key_hash=key_hash,
            created_by_user_id=user.id,
        )
        db.add(key_row)
        db.commit()
        db.refresh(key_row)
        base = _serialize_api_key(key_row)
        return CoreApiKeyCreateResponse(**base.model_dump(), raw_key=raw_key)

    @router.delete("/api-keys/{key_id}", status_code=status.HTTP_204_NO_CONTENT)
    def revoke_core_api_key(key_id: str, user: CoreUser, db: DbSession) -> Response:
        key_row = db.get(CoreApiKey, key_id)
        if key_row is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="API key not found")
        if user.role != "admin" and key_row.created_by_user_id != user.id:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not key owner")
        if key_row.revoked_at is None:
            key_row.revoked_at = utcnow()
            db.commit()
        return Response(status_code=status.HTTP_204_NO_CONTENT)

    return router
