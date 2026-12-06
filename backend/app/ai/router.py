from datetime import datetime
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, StringConstraints
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.ai.analyzer import analyze_pending_records
from app.config import settings
from app.core.proxies import check_proxy_health, validate_proxy_url
from app.db import get_db
from app.models import AcceptedRecord, AIInsight, ProxyEndpoint, User

DbSession = Annotated[Session, Depends(get_db)]


class ProxyCreateRequest(BaseModel):
    name: Annotated[
        str, StringConstraints(strip_whitespace=True, min_length=2, max_length=128)
    ]
    proxy_url: Annotated[
        str, StringConstraints(strip_whitespace=True, min_length=8, max_length=512)
    ]


class ProxyItem(BaseModel):
    id: str
    name: str
    proxy_url: str
    is_enabled: bool
    health_status: str
    last_latency_ms: int | None
    last_error: str | None
    last_checked_at: datetime | None


class AIStatusResponse(BaseModel):
    provider: str
    model: str
    configured: bool


class AnalyzeRequest(BaseModel):
    job_id: str | None = None


class AnalyzeSummaryResponse(BaseModel):
    total: int
    completed: int
    unconfigured: int
    failed: int


class AIInsightItem(BaseModel):
    id: str
    accepted_record_id: str
    job_id: str
    raw_evidence_id: str
    config_hash: str
    record_title: str
    record_creator: str | None
    record_url: str
    provider: str
    model: str
    status: str
    topics: list[str]
    language: str | None
    hk_relevance_score: int | None
    creator_style: str | None
    summary: str | None
    brand_fit_notes: str | None
    risk_flags: list[str]
    error_message: str | None
    analyzed_at: datetime


def serialize_proxy(p: ProxyEndpoint) -> ProxyItem:
    return ProxyItem(
        id=p.id,
        name=p.name,
        proxy_url=p.proxy_url,
        is_enabled=p.is_enabled,
        health_status=p.health_status,
        last_latency_ms=p.last_latency_ms,
        last_error=p.last_error,
        last_checked_at=p.last_checked_at,
    )


def build_slice3_router(require_core_user) -> APIRouter:
    router = APIRouter(prefix="/api/core", tags=["proxies-and-ai"])
    CoreUser = Annotated[User, Depends(require_core_user)]

    @router.get("/proxies", response_model=list[ProxyItem])
    def list_proxies(_: CoreUser, db: DbSession) -> list[ProxyItem]:
        rows = db.scalars(select(ProxyEndpoint).order_by(ProxyEndpoint.name.asc())).all()
        return [serialize_proxy(p) for p in rows]

    @router.post("/proxies", response_model=ProxyItem, status_code=status.HTTP_201_CREATED)
    def create_proxy(payload: ProxyCreateRequest, _: CoreUser, db: DbSession) -> ProxyItem:
        try:
            clean_url = validate_proxy_url(payload.proxy_url)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        if db.scalar(select(ProxyEndpoint).where(ProxyEndpoint.name == payload.name)) is not None:
            raise HTTPException(status_code=409, detail="Proxy name already exists")
        proxy = ProxyEndpoint(name=payload.name, proxy_url=clean_url, is_enabled=True)
        db.add(proxy)
        db.commit()
        db.refresh(proxy)
        return serialize_proxy(proxy)

    @router.post("/proxies/check-all", response_model=list[ProxyItem])
    def check_all_proxies(_: CoreUser, db: DbSession) -> list[ProxyItem]:
        rows = db.scalars(select(ProxyEndpoint).order_by(ProxyEndpoint.name.asc())).all()
        return [serialize_proxy(check_proxy_health(db, p)) for p in rows]

    @router.post("/proxies/{proxy_id}/check", response_model=ProxyItem)
    def check_one_proxy(proxy_id: str, _: CoreUser, db: DbSession) -> ProxyItem:
        proxy = db.get(ProxyEndpoint, proxy_id)
        if proxy is None:
            raise HTTPException(status_code=404, detail="Proxy not found")
        return serialize_proxy(check_proxy_health(db, proxy))

    @router.post("/proxies/{proxy_id}/toggle", response_model=ProxyItem)
    def toggle_proxy(proxy_id: str, _: CoreUser, db: DbSession) -> ProxyItem:
        proxy = db.get(ProxyEndpoint, proxy_id)
        if proxy is None:
            raise HTTPException(status_code=404, detail="Proxy not found")
        proxy.is_enabled = not proxy.is_enabled
        db.commit()
        db.refresh(proxy)
        return serialize_proxy(proxy)

    @router.get("/ai/status", response_model=AIStatusResponse)
    def ai_status(_: CoreUser) -> AIStatusResponse:
        return AIStatusResponse(
            provider=settings.llm_provider.strip() or "gemini",
            model=settings.llm_model.strip() or "gemini-2.5-flash",
            configured=bool(settings.llm_api_key.strip()),
        )

    @router.post("/ai/analyze", response_model=AnalyzeSummaryResponse)
    def trigger_analysis(
        payload: AnalyzeRequest, _: CoreUser, db: DbSession
    ) -> AnalyzeSummaryResponse:
        summary = analyze_pending_records(db, job_id=payload.job_id)
        return AnalyzeSummaryResponse(**summary)

    @router.get("/ai/insights", response_model=list[AIInsightItem])
    def list_insights(
        _: CoreUser,
        db: DbSession,
        job_id: str | None = Query(default=None),
    ) -> list[AIInsightItem]:
        stmt = (
            select(AIInsight, AcceptedRecord)
            .join(AcceptedRecord, AIInsight.accepted_record_id == AcceptedRecord.id)
            .order_by(AIInsight.analyzed_at.desc())
            .limit(100)
        )
        if job_id:
            stmt = stmt.where(AIInsight.job_id == job_id)
        rows = db.execute(stmt).all()
        return [
            AIInsightItem(
                id=ins.id,
                accepted_record_id=ins.accepted_record_id,
                job_id=ins.job_id,
                raw_evidence_id=ins.raw_evidence_id,
                config_hash=ins.config_hash,
                record_title=str(rec.payload.get("title", "")),
                record_creator=rec.payload.get("creator"),
                record_url=rec.url,
                provider=ins.provider,
                model=ins.model,
                status=ins.status,
                topics=ins.topics,
                language=ins.language,
                hk_relevance_score=ins.hk_relevance_score,
                creator_style=ins.creator_style,
                summary=ins.summary,
                brand_fit_notes=ins.brand_fit_notes,
                risk_flags=ins.risk_flags,
                error_message=ins.error_message,
                analyzed_at=ins.analyzed_at,
            )
            for ins, rec in rows
        ]

    return router
