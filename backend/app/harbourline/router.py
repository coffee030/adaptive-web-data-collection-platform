import contextlib
import csv
import inspect
import io
import json
from datetime import UTC, datetime, timedelta
from typing import Annotated, Any, Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from pydantic import BaseModel, Field, StringConstraints
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.ai.analyzer import analyze_record, analyze_top_cohort
from app.celery_app import analyze_job_insights_task, run_collection_job_task
from app.config import settings
from app.core.live_discovery import run_live_keyword_scrape
from app.core.scraper import validate_target_url
from app.db import get_db
from app.harbourline.advisor import (
    GOOGLE_TRENDS_CATEGORIES,
    SUPPORTED_PLATFORMS,
    build_decision_report,
    canonical_creator_key,
    compute_creator_aqs,
    compute_freshness,
    compute_payback_scenario,
    estimate_kol_quote_hkd,
    find_lookalike_creators,
    generate_creator_tracking_codes,
    parse_natural_language_brief,
    render_plan_csv,
    render_printable_html_report,
    resolve_export_simulation,
    simulate_custom_plan,
)
from app.harbourline.market_intel import (
    build_market_intel_datapack_payload,
    render_market_intel_datapack_csv,
)
from app.harbourline.optimizer import (
    compute_scenario_metrics,
    optimize_budget_dp,
    qualify_commercial_evidence,
)
from app.models import (
    AcceptedRecord,
    AIInsight,
    CampaignPlan,
    CollectionJob,
    CommercialEvidence,
    CreatorPipelineItem,
    JobStatus,
    MarketWatchlist,
    ProfileVersion,
    RawEvidence,
    ResearchRun,
    Source,
    User,
    utcnow,
)

DbSession = Annotated[Session, Depends(get_db)]


class CommercialEvidenceCreate(BaseModel):
    creator_name: Annotated[
        str, StringConstraints(strip_whitespace=True, min_length=2, max_length=128)
    ]
    platform: Annotated[
        str, StringConstraints(strip_whitespace=True, min_length=2, max_length=32)
    ] = "YouTube"
    deliverable: Annotated[
        str, StringConstraints(strip_whitespace=True, min_length=2, max_length=64)
    ] = "Dedicated Video"
    market: Annotated[
        str, StringConstraints(strip_whitespace=True, min_length=2, max_length=64)
    ] = "Hong Kong"
    verified_linkage: bool = True
    median_views: int | None = Field(default=None, ge=0)
    interaction_rate: float | None = Field(default=None, ge=0.0, le=1.0)
    hk_audience_share: float | None = Field(default=None, ge=0.0, le=1.0)
    quote_hkd: int | None = Field(default=None, ge=1)
    quote_type: str = Field(default="firm", pattern="^(firm|indicative)$")
    valid_days: int = Field(default=60, ge=1, le=365)
    source_reference: Annotated[
        str, StringConstraints(strip_whitespace=True, min_length=2, max_length=160)
    ]


class CommercialEvidenceItem(BaseModel):
    id: str
    company_id: str
    creator_name: str
    platform: str
    deliverable: str
    market: str
    verified_linkage: bool
    median_views: int | None
    interaction_rate: float | None
    hk_audience_share: float | None
    quote_hkd: int | None
    quote_type: str
    valid_until: datetime
    withdrawn_at: datetime | None
    source_reference: str
    created_at: datetime


class ResearchRunRequest(BaseModel):
    brief_text: Annotated[
        str, StringConstraints(strip_whitespace=True, min_length=4, max_length=2000)
    ]
    market: str = "Hong Kong"
    platform: str = "YouTube"
    deliverable: str = "Dedicated Video"
    full_budget_hkd: int = Field(default=20000, ge=1000, le=10_000_000)
    test_budget_hkd: int = Field(default=12000, ge=1000, le=10_000_000)
    mode: str = Field(default="standard", pattern="^(standard|local_agent|hybrid)$")
    hybrid_consent: bool = False


class ResearchRunItem(BaseModel):
    id: str
    company_id: str
    mode: str
    phase: str
    brief_text: str
    confirmed_criteria: dict[str, Any]
    hybrid_consent: bool
    linked_job_id: str | None
    findings: dict[str, Any]
    allocation_result: dict[str, Any]
    created_at: datetime


class ScenarioRequest(BaseModel):
    impressions: int = Field(ge=0, le=100_000_000)
    ctr: float = Field(ge=0.0, le=1.0)
    cvr: float = Field(ge=0.0, le=1.0)
    value_per_conversion_hkd: float = Field(ge=0.0, le=1_000_000.0)
    spend_hkd: float = Field(ge=0.0, le=100_000_000.0)
    contribution_margin: float = Field(ge=0.0, le=1.0)


class AnalyzeCampaignRequest(BaseModel):
    sector: Annotated[
        str, StringConstraints(strip_whitespace=True, min_length=2, max_length=64)
    ] = "Dining"
    keyword: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)]
    budget_hkd: int = Field(default=20000, ge=3000, le=10_000_000)
    goal: Annotated[
        str, StringConstraints(strip_whitespace=True, min_length=2, max_length=120)
    ] = "conversions"
    language: str = Field(default="Cantonese", pattern="^(Cantonese|English)$")
    platforms: list[str] = Field(default_factory=lambda: ["YouTube", "Instagram", "HK Media"])
    product_price_hkd: int | None = Field(default=None, ge=1, le=500_000)
    target_audience: str | None = Field(default=None, max_length=120)
    content_format: str | None = Field(default=None, max_length=64)
    creator_tier: str | None = Field(default=None, max_length=32)
    recency_window: str = Field(default="12m", pattern="^(30d|6m|12m|any)$")
    force_refresh: bool = False


class ParseBriefRequest(BaseModel):
    brief_text: Annotated[
        str, StringConstraints(strip_whitespace=True, min_length=2, max_length=8000)
    ]
    language: str | None = Field(default=None, pattern="^(Cantonese|English)$")
    use_llm_polish: bool = True


class LookalikeRequest(BaseModel):
    creator_name: Annotated[
        str, StringConstraints(strip_whitespace=True, min_length=1, max_length=128)
    ]
    run_id: str | None = None
    platform: str | None = Field(default=None, max_length=32)
    creator_tier: str | None = Field(default=None, max_length=32)
    observed_views: int | None = Field(default=None, ge=0)
    sample_title: str | None = Field(default=None, max_length=300)
    topics: list[str] = Field(default_factory=list)
    social_links: dict[str, str] = Field(default_factory=dict)
    limit: int = Field(default=5, ge=1, le=10)


PIPELINE_STAGES_PATTERN = "^(shortlisted|contacted|negotiating|booked|live)$"


class PipelineItemCreate(BaseModel):
    creator_name: Annotated[
        str, StringConstraints(strip_whitespace=True, min_length=1, max_length=128)
    ]
    platform: Annotated[
        str, StringConstraints(strip_whitespace=True, min_length=2, max_length=32)
    ] = "YouTube"
    stage: str = Field(default="shortlisted", pattern=PIPELINE_STAGES_PATTERN)
    quoted_hkd: int | None = Field(default=None, ge=0, le=10_000_000)
    agreed_hkd: int | None = Field(default=None, ge=0, le=10_000_000)
    contact_email: str | None = Field(default=None, max_length=160)
    notes: str | None = Field(default=None, max_length=2000)
    deliverables: list[str] = Field(default_factory=list)
    brand_domain: str = Field(default="brand.hk", max_length=120)


class PipelineItemUpdate(BaseModel):
    stage: str | None = Field(default=None, pattern=PIPELINE_STAGES_PATTERN)
    quoted_hkd: int | None = Field(default=None, ge=0, le=10_000_000)
    agreed_hkd: int | None = Field(default=None, ge=0, le=10_000_000)
    contact_email: str | None = Field(default=None, max_length=160)
    notes: str | None = Field(default=None, max_length=2000)
    deliverables: list[str] | None = None


class RefreshStaleRequest(BaseModel):
    run_id: str | None = None
    keyword: Annotated[
        str | None, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)
    ] = None
    sector: str = "Dining"
    language: str = Field(default="Cantonese", pattern="^(Cantonese|English)$")
    platforms: list[str] = Field(default_factory=lambda: ["YouTube", "Instagram", "HK Media"])
    recency_window: str = Field(default="12m", pattern="^(30d|6m|12m|any)$")
    stale_after_hours: float = Field(default=168.0, ge=0.0, le=8760.0)
    force: bool = False


class SimulatePlanKol(BaseModel):
    creator_name: str
    platform: str = "YouTube"
    quote_hkd: int = Field(ge=0, le=10_000_000)
    observed_views: int | None = Field(default=None, ge=0)
    pricing_basis: str = "market_estimate"
    hk_audience_share: float | None = Field(default=None, ge=0.0, le=1.0)
    interaction_rate: float | None = Field(default=None, ge=0.0, le=1.0)
    recommended_format: str | None = None
    sample_url: str | None = None
    rationale: str | None = None
    social_links: dict[str, str] | None = None


class SimulatePlanRequest(BaseModel):
    sector: str = "Dining"
    budget_hkd: int = Field(default=20000, ge=1000, le=10_000_000)
    platforms: list[str] = Field(default_factory=lambda: ["YouTube", "Instagram", "HK Media"])
    selected_kols: list[SimulatePlanKol] = Field(default_factory=list)
    ctr_override: float | None = Field(default=None, ge=0.0, le=1.0)
    cvr_override: float | None = Field(default=None, ge=0.0, le=1.0)
    aov_override: float | None = Field(default=None, ge=0.0, le=1_000_000.0)
    margin_override: float | None = Field(default=None, ge=0.0, le=1.0)
    ltv_multiplier: float = Field(default=1.0, ge=1.0, le=10.0)


class BulkCsvImportRequest(BaseModel):
    csv_text: Annotated[
        str, StringConstraints(strip_whitespace=True, min_length=5, max_length=200_000)
    ]
    run_id: str | None = None
    valid_days: int = Field(default=60, ge=1, le=365)


class CampaignPlanCreate(BaseModel):
    name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=160)]
    sector: str = "Dining"
    keyword: str
    platforms: list[str] = Field(default_factory=lambda: ["YouTube"])
    budget_hkd: int = Field(ge=1000, le=10_000_000)
    goal: str = "conversions"
    linked_run_id: str | None = None
    selected_kols: list[dict[str, Any]] = Field(default_factory=list)
    predicted_summary: dict[str, Any] = Field(default_factory=dict)


class CampaignPlanActualsUpdate(BaseModel):
    actual_spend_hkd: int = Field(ge=0, le=50_000_000)
    actual_clicks: int = Field(ge=0, le=100_000_000)
    actual_conversions: int = Field(ge=0, le=10_000_000)
    actual_revenue_hkd: float = Field(ge=0.0, le=500_000_000.0)
    actual_notes: str | None = Field(default=None, max_length=2000)


class UpgradeQuoteRequest(BaseModel):
    creator_name: Annotated[
        str, StringConstraints(strip_whitespace=True, min_length=1, max_length=128)
    ]
    quote_hkd: int = Field(ge=500, le=5_000_000)
    source_reference: Annotated[
        str, StringConstraints(strip_whitespace=True, min_length=2, max_length=160)
    ] = "Advertiser Entered Firm Quote"


class MarketWatchlistCreate(BaseModel):
    keyword: Annotated[
        str, StringConstraints(strip_whitespace=True, min_length=1, max_length=160)
    ]
    sector: Annotated[
        str, StringConstraints(strip_whitespace=True, min_length=1, max_length=64)
    ] = "Dining"
    interval_minutes: int = Field(default=1440, ge=15, le=43200)
    webhook_url: str | None = Field(default=None, max_length=512)


def serialize_evidence(row: CommercialEvidence) -> CommercialEvidenceItem:
    return CommercialEvidenceItem(
        id=row.id,
        company_id=row.company_id,
        creator_name=row.creator_name,
        platform=row.platform,
        deliverable=row.deliverable,
        market=row.market,
        verified_linkage=row.verified_linkage,
        median_views=row.median_views,
        interaction_rate=row.interaction_rate,
        hk_audience_share=row.hk_audience_share,
        quote_hkd=row.quote_hkd,
        quote_type=row.quote_type,
        valid_until=row.valid_until,
        withdrawn_at=row.withdrawn_at,
        source_reference=row.source_reference,
        created_at=row.created_at,
    )


def serialize_run(row: ResearchRun) -> ResearchRunItem:
    return ResearchRunItem(
        id=row.id,
        company_id=row.company_id,
        mode=row.mode,
        phase=row.phase,
        brief_text=row.brief_text,
        confirmed_criteria=row.confirmed_criteria,
        hybrid_consent=row.hybrid_consent,
        linked_job_id=row.linked_job_id,
        findings=row.findings,
        allocation_result=row.allocation_result,
        created_at=row.created_at,
    )


def _invoke_live_scrape(
    db: Session,
    *,
    keyword: str,
    sector: str,
    language: str,
    platforms: list[str],
    recency_window: str,
) -> tuple[CollectionJob, list[AcceptedRecord]]:
    """Call run_live_keyword_scrape safely across discovery signature versions."""
    sig = inspect.signature(run_live_keyword_scrape)
    has_var_kw = any(p.kind == inspect.Parameter.VAR_KEYWORD for p in sig.parameters.values())
    kwargs: dict[str, Any] = {
        "keyword": keyword,
        "sector": sector,
        "language": language,
        "platforms": platforms,
    }
    if "recency_window" in sig.parameters or has_var_kw:
        kwargs["recency_window"] = recency_window
    return run_live_keyword_scrape(db, **kwargs)


def _parse_bool_strict(raw: str | None) -> bool | None:
    val = (raw or "").strip().lower()
    if val in {"true", "1", "yes"}:
        return True
    if val in {"false", "0", "no"}:
        return False
    return None


def _parse_positive_int(raw: str | None) -> int | None:
    cleaned = (raw or "").strip().replace(",", "")
    if not cleaned:
        return None
    try:
        num = float(cleaned)
    except ValueError:
        return None
    if num <= 0 or not num.is_integer():
        return None
    return int(num)


def _load_evidence_hashes(db: Session, records: list[AcceptedRecord]) -> dict[str, str]:
    ev_ids = list({r.raw_evidence_id for r in records if r.raw_evidence_id})
    if not ev_ids:
        return {}
    rows = db.execute(
        select(RawEvidence.id, RawEvidence.content_hash).where(RawEvidence.id.in_(ev_ids))
    ).all()
    return {str(row[0]): str(row[1]) for row in rows}


def _rebuild_run_report(
    db: Session,
    run: ResearchRun,
    company_id: str,
) -> dict[str, Any] | None:
    if not run.linked_job_id:
        return None
    c = run.confirmed_criteria
    records = list(
        db.scalars(
            select(AcceptedRecord).where(AcceptedRecord.job_id == run.linked_job_id)
        ).all()
    )
    insights_by_record, track_b_rows = _load_insights_and_track_b(db, company_id, records)
    evidence_hashes = _load_evidence_hashes(db, records)
    updated_report = build_decision_report(
        sector=str(c.get("sector", "Dining")),
        keyword=str(c.get("keyword", "")),
        goal=str(c.get("goal", "conversions")),
        language=str(c.get("language", "Cantonese")),
        budget_hkd=int(c.get("budget_hkd", 20000)),
        records=records,
        insights_by_record=insights_by_record,
        track_b_rows=track_b_rows,
        linked_job_id=run.linked_job_id,
        ai_configured=bool(settings.llm_api_key.strip()),
        platforms=c.get("platforms"),
        product_price_hkd=c.get("product_price_hkd"),
        target_audience=c.get("target_audience"),
        content_format=c.get("content_format"),
        creator_tier=c.get("creator_tier"),
        recency_window=str(c.get("recency_window", "12m")),
        evidence_hashes_by_id=evidence_hashes,
    )
    run.allocation_result = updated_report
    return updated_report


def _require_company_id(user: User) -> str:
    if not user.company_id:
        raise HTTPException(status_code=403, detail="Company scope required")
    return user.company_id


def _as_utc(dt: datetime | None) -> datetime | None:
    if dt is None:
        return None
    return dt if dt.tzinfo is not None else dt.replace(tzinfo=UTC)


def _latest_track_b_mutation_ts(db: Session, company_id: str) -> datetime | None:
    rows = db.execute(
        select(CommercialEvidence.created_at, CommercialEvidence.withdrawn_at).where(
            CommercialEvidence.company_id == company_id
        )
    ).all()
    latest: datetime | None = None
    for created_at, withdrawn_at in rows:
        for cand in (_as_utc(created_at), _as_utc(withdrawn_at)):
            if cand is not None and (latest is None or cand > latest):
                latest = cand
    return latest


def _invalidate_live_run_cache(
    db: Session,
    company_id: str,
    *,
    exclude_run_id: str | None = None,
) -> None:
    runs = db.scalars(
        select(ResearchRun).where(
            ResearchRun.company_id == company_id,
            ResearchRun.mode == "v21_live",
        )
    ).all()
    for r in runs:
        if exclude_run_id and r.id == exclude_run_id:
            continue
        findings = dict(r.findings or {})
        if not findings.get("cache_invalidated"):
            findings["cache_invalidated"] = True
            r.findings = findings


def _load_insights_and_track_b(
    db: Session,
    company_id: str,
    records: list[AcceptedRecord],
) -> tuple[dict[str, AIInsight], list[CommercialEvidence]]:
    record_ids = [r.id for r in records]
    insights_by_record = (
        {
            ins.accepted_record_id: ins
            for ins in db.scalars(
                select(AIInsight).where(AIInsight.accepted_record_id.in_(record_ids))
            ).all()
        }
        if record_ids
        else {}
    )
    track_b_rows = list(
        db.scalars(
            select(CommercialEvidence)
            .where(CommercialEvidence.company_id == company_id)
            .order_by(CommercialEvidence.created_at.desc())
        ).all()
    )
    return insights_by_record, track_b_rows


def build_harbourline_router(require_company_user) -> APIRouter:
    router = APIRouter(prefix="/api/harbourline", tags=["harbourline"])
    CompanyUser = Annotated[User, Depends(require_company_user)]

    @router.get("/discovery")
    def creator_discovery(
        user: CompanyUser,
        db: DbSession,
        q: str | None = Query(default=None),
    ) -> list[dict[str, Any]]:
        assert user.company_id is not None
        now = utcnow()
        records = db.scalars(
            select(AcceptedRecord)
            .join(Source, AcceptedRecord.source_id == Source.id)
            .where(Source.is_fixture.is_(False))
            .order_by(AcceptedRecord.captured_at.desc())
            .limit(300)
        ).all()
        record_ids = [r.id for r in records]
        insights_map = (
            {
                ins.accepted_record_id: ins
                for ins in db.scalars(
                    select(AIInsight).where(AIInsight.accepted_record_id.in_(record_ids))
                ).all()
            }
            if record_ids
            else {}
        )
        track_b_rows = db.scalars(
            select(CommercialEvidence)
            .where(
                CommercialEvidence.company_id == user.company_id,
                CommercialEvidence.withdrawn_at.is_(None),
                CommercialEvidence.valid_until > now,
            )
            .order_by(CommercialEvidence.created_at.desc())
        ).all()
        track_b_by_creator: dict[str, CommercialEvidence] = {}
        for tb in track_b_rows:
            track_b_by_creator.setdefault(canonical_creator_key(tb.creator_name), tb)

        grouped: dict[str, dict[str, Any]] = {}
        for rec in records:
            title = str(rec.payload.get("title", ""))
            creator = rec.payload.get("creator")
            summary = rec.payload.get("summary") or ""
            key = canonical_creator_key(str(creator) if creator else None)
            if not key:
                key = f"__anon__{rec.id}"

            ins = insights_map.get(rec.id)
            tb = track_b_by_creator.get(key) if creator else None
            rec_ts = rec.captured_at
            if rec_ts is not None and rec_ts.tzinfo is None:
                rec_ts = rec_ts.replace(tzinfo=UTC)

            video_entry = {
                "title": title,
                "url": rec.url,
                "views": rec.payload.get("views"),
                "published_at": rec.payload.get("published_at"),
                "captured_at": rec_ts.isoformat() if rec_ts else None,
            }
            extra_videos: list[dict[str, Any]] = []
            if isinstance(rec.payload.get("recent_videos"), list):
                for rv in rec.payload["recent_videos"]:
                    if isinstance(rv, dict) and rv.get("url"):
                        extra_videos.append(
                            {
                                "title": str(rv.get("title") or ""),
                                "url": str(rv.get("url")),
                                "views": rv.get("views"),
                                "published_at": rv.get("published_at"),
                                "captured_at": rec_ts.isoformat() if rec_ts else None,
                            }
                        )

            existing = grouped.get(key)
            if existing is None:
                freshness = compute_freshness(rec_ts, now)
                social_links = (
                    dict(rec.payload["social_links"])
                    if isinstance(rec.payload.get("social_links"), dict)
                    else {}
                )
                channel_url = rec.payload.get("channel_url")
                if channel_url and "youtube" not in social_links:
                    social_links["youtube"] = str(channel_url)
                elif (
                    str(rec.payload.get("platform") or "YouTube") == "YouTube"
                    and "youtube" not in social_links
                ):
                    social_links["youtube"] = rec.url

                video_history: list[dict[str, Any]] = []
                seen_urls: set[str] = set()
                for cand in [video_entry, *extra_videos]:
                    u = str(cand.get("url") or "").strip()
                    if u and u not in seen_urls:
                        seen_urls.add(u)
                        video_history.append(cand)

                raw_emails = rec.payload.get("contact_emails")
                contact_emails = (
                    [str(e).strip() for e in raw_emails if isinstance(e, str) and "@" in e]
                    if isinstance(raw_emails, list)
                    else []
                )
                qkw_txt = str(rec.payload.get("query_keyword") or "")
                grouped[key] = {
                    "record_id": rec.id,
                    "captured_at": freshness["captured_at"],
                    "age_hours": freshness["age_hours"],
                    "freshness_status": freshness["freshness_status"],
                    "videos_found": len(video_history),
                    "video_history": video_history,
                    "social_links": social_links,
                    "contact_emails": list(dict.fromkeys(contact_emails)),
                    "_search_blob": f"{title} {creator or ''} {summary} {qkw_txt}",
                    "observed_track_a": {
                        "title": title,
                        "creator": creator,
                        "views": rec.payload.get("views"),
                        "published_at": rec.payload.get("published_at"),
                        "url": rec.url,
                        "platform": rec.payload.get("platform") or "YouTube",
                        "channel_url": channel_url,
                        "social_links": social_links,
                        "job_id": rec.job_id,
                        "raw_evidence_id": rec.raw_evidence_id,
                        "config_hash": rec.config_hash,
                    },
                    "ai_insight": (
                        {
                            "status": ins.status,
                            "provider": ins.provider,
                            "model": ins.model,
                            "topics": ins.topics,
                            "language": ins.language,
                            "hk_relevance_score": ins.hk_relevance_score,
                            "summary": ins.summary,
                            "brand_fit_notes": ins.brand_fit_notes,
                        }
                        if ins
                        else None
                    ),
                    "commercial_track_b": (
                        {
                            "evidence_id": tb.id,
                            "verified_linkage": tb.verified_linkage,
                            "quote_hkd": tb.quote_hkd,
                            "quote_type": tb.quote_type,
                            "platform": tb.platform,
                            "deliverable": tb.deliverable,
                            "hk_audience_share": tb.hk_audience_share,
                            "source_reference": tb.source_reference,
                        }
                        if tb
                        else None
                    ),
                }
            else:
                existing["_search_blob"] += f" {title} {summary}"
                seen_urls = {str(v.get("url") or "").strip() for v in existing["video_history"]}
                for cand in [video_entry, *extra_videos]:
                    u = str(cand.get("url") or "").strip()
                    if u and u not in seen_urls:
                        seen_urls.add(u)
                        existing["video_history"].append(cand)
                existing["videos_found"] = len(existing["video_history"])
                if isinstance(rec.payload.get("social_links"), dict):
                    for sk, sv in rec.payload["social_links"].items():
                        if sv and sk not in existing["social_links"]:
                            existing["social_links"][sk] = str(sv)
                if isinstance(rec.payload.get("contact_emails"), list):
                    for em in rec.payload["contact_emails"]:
                        if (
                            isinstance(em, str)
                            and "@" in em
                            and em.strip() not in existing["contact_emails"]
                        ):
                            existing["contact_emails"].append(em.strip())
                if existing["ai_insight"] is None and ins is not None:
                    existing["ai_insight"] = {
                        "status": ins.status,
                        "provider": ins.provider,
                        "model": ins.model,
                        "topics": ins.topics,
                        "language": ins.language,
                        "hk_relevance_score": ins.hk_relevance_score,
                        "summary": ins.summary,
                        "brand_fit_notes": ins.brand_fit_notes,
                    }

        needle = (q or "").strip().lower()
        results: list[dict[str, Any]] = []
        for item in grouped.values():
            blob = item.pop("_search_blob", "")
            if needle and needle not in blob.lower():
                continue
            aqs = compute_creator_aqs(
                video_history=item.get("video_history"),
                observed_views=item["observed_track_a"].get("views"),
                social_links=item.get("social_links"),
                contact_emails=item.get("contact_emails"),
                brand_safe=True,
            )
            item["aqs_score"] = aqs["aqs_score"]
            item["aqs_grade"] = aqs["aqs_grade"]
            item["aqs_factors"] = aqs["aqs_factors"]
            results.append(item)
        return results

    @router.post("/parse-brief")
    def parse_brief(
        payload: ParseBriefRequest,
        user: CompanyUser,
    ) -> dict[str, Any]:
        if not user.company_id:
            raise HTTPException(status_code=403, detail="Company scope required")
        return parse_natural_language_brief(
            payload.brief_text,
            language_hint=payload.language,
            use_llm_polish=payload.use_llm_polish,
        )

    @router.get("/evidence", response_model=list[CommercialEvidenceItem])
    def list_evidence(user: CompanyUser, db: DbSession) -> list[CommercialEvidenceItem]:
        rows = db.scalars(
            select(CommercialEvidence)
            .where(CommercialEvidence.company_id == user.company_id)
            .order_by(CommercialEvidence.created_at.desc())
        ).all()
        return [serialize_evidence(r) for r in rows]

    @router.post(
        "/evidence",
        response_model=CommercialEvidenceItem,
        status_code=status.HTTP_201_CREATED,
    )
    def intake_evidence(
        payload: CommercialEvidenceCreate,
        user: CompanyUser,
        db: DbSession,
    ) -> CommercialEvidenceItem:
        company_id = _require_company_id(user)
        row = CommercialEvidence(
            company_id=company_id,
            creator_name=payload.creator_name,
            platform=payload.platform,
            deliverable=payload.deliverable,
            market=payload.market,
            verified_linkage=payload.verified_linkage,
            median_views=payload.median_views,
            interaction_rate=payload.interaction_rate,
            hk_audience_share=payload.hk_audience_share,
            quote_hkd=payload.quote_hkd,
            quote_type=payload.quote_type,
            valid_until=utcnow() + timedelta(days=payload.valid_days),
            source_reference=payload.source_reference,
        )
        db.add(row)
        _invalidate_live_run_cache(db, company_id)
        db.commit()
        db.refresh(row)
        return serialize_evidence(row)

    @router.post("/evidence/import-csv", status_code=status.HTTP_201_CREATED)
    def import_evidence_csv(
        payload: BulkCsvImportRequest,
        user: CompanyUser,
        db: DbSession,
    ) -> dict[str, Any]:
        if not user.company_id:
            raise HTTPException(status_code=403, detail="Company scope required")

        run: ResearchRun | None = None
        if payload.run_id:
            run = db.get(ResearchRun, payload.run_id)
            if run is None or run.company_id != user.company_id:
                raise HTTPException(status_code=404, detail="Analysis run not found")

        csv_body = payload.csv_text.lstrip("\ufeff").strip()
        reader = csv.DictReader(io.StringIO(csv_body))
        if not reader.fieldnames:
            raise HTTPException(status_code=422, detail="CSV header row is missing or empty")

        norm_fields = [f.strip().lower() for f in reader.fieldnames if f is not None]
        required_cols = {
            "creator_name",
            "platform",
            "deliverable",
            "quote_hkd",
            "median_views",
            "hk_audience_share",
            "verified_linkage",
            "quote_type",
        }
        missing_cols = sorted(required_cols - set(norm_fields))
        if missing_cols:
            raise HTTPException(
                status_code=422,
                detail=f"Missing required CSV columns: {', '.join(missing_cols)}",
            )

        valid_entries: list[CommercialEvidence] = []
        errors: list[dict[str, Any]] = []
        expires_at = utcnow() + timedelta(days=payload.valid_days)

        for row_num, raw_row in enumerate(reader, start=2):
            row = {
                (k.strip().lower() if k is not None else ""): (v.strip() if v is not None else "")
                for k, v in raw_row.items()
            }
            if not any(row.values()):
                continue

            reasons: list[str] = []
            creator_name = row.get("creator_name", "")
            if len(creator_name) < 2 or len(creator_name) > 128:
                reasons.append("creator_name must be 2–128 characters")

            platform = row.get("platform", "")
            if len(platform) < 2 or len(platform) > 32:
                reasons.append("platform must be 2–32 characters")

            deliverable = row.get("deliverable", "")
            if len(deliverable) < 2 or len(deliverable) > 64:
                reasons.append("deliverable must be 2–64 characters")

            quote_hkd = _parse_positive_int(row.get("quote_hkd"))
            if quote_hkd is None or quote_hkd > 10_000_000:
                reasons.append("quote_hkd must be a positive integer (> 0)")

            median_views = _parse_positive_int(row.get("median_views"))
            if median_views is None:
                reasons.append("median_views must be a positive integer (> 0)")

            hk_share: float | None = None
            raw_share = row.get("hk_audience_share", "")
            try:
                hk_share_val = float(raw_share)
                if 0.0 < hk_share_val <= 1.0:
                    hk_share = hk_share_val
                else:
                    reasons.append("hk_audience_share must be > 0 and <= 1.0")
            except ValueError:
                reasons.append("hk_audience_share must be a valid decimal (> 0 and <= 1.0)")

            verified_linkage = _parse_bool_strict(row.get("verified_linkage"))
            if verified_linkage is not True:
                reasons.append("verified_linkage must be true")

            quote_type = row.get("quote_type", "").lower()
            if quote_type != "firm":
                reasons.append("quote_type must be 'firm' (indicative quotes are rejected)")

            ir = 0.045
            raw_ir = row.get("interaction_rate", "")
            if raw_ir:
                try:
                    ir_val = float(raw_ir)
                    if 0.0 <= ir_val <= 1.0:
                        ir = ir_val
                    else:
                        reasons.append("interaction_rate must be between 0.0 and 1.0")
                except ValueError:
                    reasons.append("interaction_rate must be a decimal between 0.0 and 1.0")

            market = (row.get("market") or "Hong Kong").strip()[:64] or "Hong Kong"
            source_ref = (
                row.get("source_reference") or "Bulk CSV Rate Card Import"
            ).strip()[:160] or "Bulk CSV Rate Card Import"

            if reasons:
                errors.append(
                    {
                        "row": row_num,
                        "creator_name": creator_name or "—",
                        "reasons": reasons,
                    }
                )
                continue

            valid_entries.append(
                CommercialEvidence(
                    company_id=user.company_id,
                    creator_name=creator_name,
                    platform=platform,
                    deliverable=deliverable,
                    market=market,
                    verified_linkage=True,
                    median_views=median_views,
                    interaction_rate=ir,
                    hk_audience_share=hk_share,
                    quote_hkd=quote_hkd,
                    quote_type="firm",
                    valid_until=expires_at,
                    source_reference=source_ref,
                )
            )

        if not valid_entries:
            fallback_err = [{"row": 1, "creator_name": "—", "reasons": ["CSV has no data rows"]}]
            raise HTTPException(
                status_code=422,
                detail={
                    "message": "No valid firm Track B quotes found in CSV",
                    "errors": errors or fallback_err,
                },
            )

        db.add_all(valid_entries)
        db.commit()
        for item in valid_entries:
            db.refresh(item)

        updated_report: dict[str, Any] | None = None
        if run is not None:
            updated_report = _rebuild_run_report(db, run, user.company_id)
        _invalidate_live_run_cache(
            db, user.company_id, exclude_run_id=run.id if run is not None else None
        )
        db.commit()

        return {
            "imported_count": len(valid_entries),
            "rejected_count": len(errors),
            "errors": errors,
            "imported": [serialize_evidence(r).model_dump(mode="json") for r in valid_entries],
            "run_id": run.id if run else None,
            "report": updated_report,
        }

    @router.post("/evidence/{evidence_id}/withdraw", response_model=CommercialEvidenceItem)
    def withdraw_evidence(
        evidence_id: str, user: CompanyUser, db: DbSession
    ) -> CommercialEvidenceItem:
        company_id = _require_company_id(user)
        row = db.get(CommercialEvidence, evidence_id)
        if row is None or row.company_id != company_id:
            raise HTTPException(status_code=404, detail="Commercial evidence not found")
        row.withdrawn_at = utcnow()
        _invalidate_live_run_cache(db, company_id)
        db.commit()
        db.refresh(row)
        return serialize_evidence(row)

    @router.post(
        "/research/run",
        response_model=ResearchRunItem,
        status_code=status.HTTP_201_CREATED,
    )
    def run_research(
        payload: ResearchRunRequest,
        user: CompanyUser,
        db: DbSession,
    ) -> ResearchRunItem:
        if not user.company_id:
            raise HTTPException(status_code=403, detail="Company scope required")

        linked_job_id: str | None = None
        hybrid_source_name: str | None = None
        hybrid_note = "Local company evidence evaluated only."

        if payload.mode == "hybrid" and payload.hybrid_consent:
            source = db.scalar(
                select(Source)
                .where(Source.approval_status == "approved")
                .order_by(Source.created_at.asc())
            )
            if source is not None:
                profile = db.scalar(
                    select(ProfileVersion)
                    .where(
                        ProfileVersion.source_id == source.id,
                        ProfileVersion.is_active.is_(True),
                    )
                    .order_by(ProfileVersion.version.desc())
                )
                if profile is not None:
                    job = CollectionJob(
                        source_id=source.id,
                        profile_version_id=profile.id,
                        config_hash=profile.config_hash,
                        status=JobStatus.QUEUED.value,
                    )
                    db.add(job)
                    db.flush()
                    linked_job_id = job.id
                    hybrid_source_name = source.name
                    hybrid_note = (
                        f"Authorised 1 bounded Collection Core job ({job.id[:8]}) "
                        f"on '{source.name}'. Track B commercial eligibility stays unchanged."
                    )

        track_a_count = len(db.scalars(select(AcceptedRecord.id).limit(200)).all())
        ai_completed_count = len(
            db.scalars(select(AIInsight.id).where(AIInsight.status == "completed")).all()
        )
        company_evidence = list(
            db.scalars(
                select(CommercialEvidence)
                .where(CommercialEvidence.company_id == user.company_id)
                .order_by(CommercialEvidence.id.asc())
            ).all()
        )

        eligible, excluded = qualify_commercial_evidence(
            company_evidence,
            market=payload.market,
            platform=payload.platform,
            deliverable=payload.deliverable,
        )

        full_plan = optimize_budget_dp(eligible, payload.full_budget_hkd)
        test_plan = optimize_budget_dp(eligible, payload.test_budget_hkd)

        scenario = compute_scenario_metrics(
            impressions=full_plan["estimated_impressions"],
            ctr=0.015,
            cvr=0.025,
            value_per_conversion_hkd=350.0,
            spend_hkd=float(full_plan["total_allocated_hkd"]),
            contribution_margin=0.5,
        )

        phase = "completed" if full_plan["status"] == "optimal" else "insufficient_evidence"
        confirmed_criteria = {
            "market": payload.market,
            "platform": payload.platform,
            "deliverable": payload.deliverable,
            "full_budget_hkd": payload.full_budget_hkd,
            "test_budget_hkd": payload.test_budget_hkd,
        }
        findings = {
            "track_a_leads_available": track_a_count,
            "ai_insights_completed": ai_completed_count,
            "eligible_commercial_count": len(eligible),
            "excluded_commercial": excluded,
            "hybrid_note": hybrid_note,
            "remaining_gaps": (
                []
                if eligible
                else [
                    "Obtain verified account linkage, comparable performance, "
                    "HK audience share, and a current firm quote before paid allocation."
                ]
            ),
        }
        allocation_result = {
            "full_plan": full_plan,
            "test_plan": test_plan,
            "default_scenario": scenario,
        }

        run = ResearchRun(
            company_id=user.company_id,
            mode=payload.mode,
            phase=phase,
            brief_text=payload.brief_text,
            confirmed_criteria=confirmed_criteria,
            hybrid_consent=payload.hybrid_consent,
            linked_job_id=linked_job_id,
            findings=findings,
            allocation_result=allocation_result,
        )
        db.add(run)
        db.commit()
        db.refresh(run)

        if linked_job_id is not None:
            try:
                run_collection_job_task.delay(linked_job_id)
            except Exception:
                updated_findings = dict(run.findings)
                updated_findings["hybrid_note"] = (
                    f"Staged Collection Core job ({linked_job_id[:8]}) on "
                    f"'{hybrid_source_name or 'approved source'}'; "
                    "broker offline so local evidence was evaluated."
                )
                run.findings = updated_findings
                db.commit()
                db.refresh(run)

        return serialize_run(run)

    @router.get("/research/runs", response_model=list[ResearchRunItem])
    def list_runs(user: CompanyUser, db: DbSession) -> list[ResearchRunItem]:
        rows = db.scalars(
            select(ResearchRun)
            .where(ResearchRun.company_id == user.company_id)
            .order_by(ResearchRun.created_at.desc())
            .limit(30)
        ).all()
        return [serialize_run(r) for r in rows]

    @router.get("/research/runs/{run_id}/export")
    def export_run_report(run_id: str, user: CompanyUser, db: DbSession) -> Response:
        run = db.get(ResearchRun, run_id)
        if run is None or run.company_id != user.company_id:
            raise HTTPException(status_code=404, detail="Research run not found")
        report = {
            "report_version": "2.0",
            "run_id": run.id,
            "company_id": run.company_id,
            "mode": run.mode,
            "phase": run.phase,
            "brief_text": run.brief_text,
            "confirmed_criteria": run.confirmed_criteria,
            "linked_collection_job_id": run.linked_job_id,
            "findings": run.findings,
            "allocation_result": run.allocation_result,
            "exported_at": utcnow().isoformat(),
        }
        filename = f"harbourline_report_{run.id[:8]}.json"
        return Response(
            content=json.dumps(report, ensure_ascii=False, indent=2),
            media_type="application/json",
            headers={"Content-Disposition": f'attachment; filename="{filename}"'},
        )

    @router.post("/scenario")
    def calculate_scenario(payload: ScenarioRequest, _: CompanyUser) -> dict[str, Any]:
        return compute_payback_scenario(
            label="Custom Scenario",
            impressions=payload.impressions,
            ctr=payload.ctr,
            cvr=payload.cvr,
            value_per_conversion_hkd=payload.value_per_conversion_hkd,
            spend_hkd=payload.spend_hkd,
            contribution_margin=payload.contribution_margin,
        )

    @router.post("/analyze", status_code=status.HTTP_201_CREATED)
    def analyze_campaign(
        payload: AnalyzeCampaignRequest,
        user: CompanyUser,
        db: DbSession,
    ) -> dict[str, Any]:
        company_id = _require_company_id(user)

        if not payload.force_refresh:
            cutoff = utcnow() - timedelta(minutes=15)
            latest_tb_ts = _latest_track_b_mutation_ts(db, company_id)
            recent_runs = db.scalars(
                select(ResearchRun)
                .where(
                    ResearchRun.company_id == company_id,
                    ResearchRun.mode == "v21_live",
                    ResearchRun.created_at >= cutoff,
                )
                .order_by(ResearchRun.created_at.desc())
                .limit(10)
            ).all()
            for r in recent_runs:
                if (r.findings or {}).get("cache_invalidated"):
                    continue
                run_created = _as_utc(r.created_at)
                if (
                    latest_tb_ts is not None
                    and run_created is not None
                    and latest_tb_ts > run_created
                ):
                    continue
                c = r.confirmed_criteria
                if (
                    c.get("sector") == payload.sector
                    and str(c.get("keyword", "")).lower() == payload.keyword.lower()
                    and c.get("budget_hkd") == payload.budget_hkd
                    and c.get("goal") == payload.goal
                    and c.get("language") == payload.language
                    and c.get("product_price_hkd") == payload.product_price_hkd
                    and c.get("target_audience") == payload.target_audience
                    and c.get("content_format") == payload.content_format
                    and c.get("creator_tier") == payload.creator_tier
                    and c.get("recency_window", "12m") == payload.recency_window
                    and sorted(c.get("platforms", [])) == sorted(payload.platforms)
                ):
                    return {
                        "run_id": r.id,
                        "cached": True,
                        "report": r.allocation_result,
                        "created_at": r.created_at.isoformat(),
                    }

        job, scraped_records = _invoke_live_scrape(
            db,
            keyword=payload.keyword,
            sector=payload.sector,
            language=payload.language,
            platforms=payload.platforms,
            recency_window=payload.recency_window,
        )
        ai_configured = bool(settings.llm_api_key.strip())
        brief_ctx = {
            "goal": payload.goal,
            "product_price_hkd": payload.product_price_hkd,
            "target_audience": payload.target_audience,
            "content_format": payload.content_format,
            "creator_tier": payload.creator_tier,
            "language": payload.language,
            "recency_window": payload.recency_window,
        }
        if ai_configured and scraped_records:
            cohort_counts = analyze_top_cohort(
                db,
                scraped_records,
                limit=4,
                total_budget_seconds=10.0,
                per_request_timeout=6.5,
                brief_context=brief_ctx,
            )
            if len(scraped_records) > 4 or cohort_counts["skipped_timeout"] > 0:
                with contextlib.suppress(Exception):
                    analyze_job_insights_task.delay(job.id, 12)

        insights_by_record, track_b_rows = _load_insights_and_track_b(
            db, user.company_id, scraped_records
        )
        evidence_hashes = _load_evidence_hashes(db, scraped_records)

        report = build_decision_report(
            sector=payload.sector,
            keyword=payload.keyword,
            goal=payload.goal,
            language=payload.language,
            budget_hkd=payload.budget_hkd,
            records=scraped_records,
            insights_by_record=insights_by_record,
            track_b_rows=track_b_rows,
            linked_job_id=job.id,
            ai_configured=ai_configured,
            platforms=payload.platforms,
            product_price_hkd=payload.product_price_hkd,
            target_audience=payload.target_audience,
            content_format=payload.content_format,
            creator_tier=payload.creator_tier,
            recency_window=payload.recency_window,
            evidence_hashes_by_id=evidence_hashes,
        )

        run = ResearchRun(
            company_id=user.company_id,
            mode="v21_live",
            phase="completed",
            brief_text=f"[{payload.sector}] {payload.keyword} (HK${payload.budget_hkd:,})",
            confirmed_criteria=payload.model_dump(),
            hybrid_consent=True,
            linked_job_id=job.id,
            findings=report["provenance"],
            allocation_result=report,
        )
        db.add(run)
        db.commit()
        db.refresh(run)
        return {
            "run_id": run.id,
            "cached": False,
            "report": report,
            "created_at": run.created_at.isoformat(),
        }

    @router.post("/analyze/{run_id}/quote")
    def upgrade_kol_quote(
        run_id: str,
        payload: UpgradeQuoteRequest,
        user: CompanyUser,
        db: DbSession,
    ) -> dict[str, Any]:
        run = db.get(ResearchRun, run_id)
        if run is None or run.company_id != user.company_id or not run.linked_job_id:
            raise HTTPException(status_code=404, detail="Analysis run not found")

        records = list(
            db.scalars(
                select(AcceptedRecord).where(AcceptedRecord.job_id == run.linked_job_id)
            ).all()
        )
        matched_platform = "YouTube"
        matched_views = 30_000
        target_key = canonical_creator_key(payload.creator_name)
        for rec in records:
            if canonical_creator_key(str(rec.payload.get("creator") or "")) == target_key:
                matched_platform = str(rec.payload.get("platform") or matched_platform)
                v = rec.payload.get("views")
                if isinstance(v, int) and v > 0:
                    matched_views = v
                break

        ev = CommercialEvidence(
            company_id=user.company_id,
            creator_name=payload.creator_name,
            platform=matched_platform,
            deliverable="Dedicated Video",
            market="Hong Kong",
            verified_linkage=True,
            median_views=matched_views,
            interaction_rate=0.045,
            hk_audience_share=0.82,
            quote_hkd=payload.quote_hkd,
            quote_type="firm",
            valid_until=utcnow() + timedelta(days=90),
            source_reference=payload.source_reference,
        )
        db.add(ev)
        db.commit()

        updated_report = _rebuild_run_report(db, run, user.company_id)
        _invalidate_live_run_cache(db, user.company_id, exclude_run_id=run.id)
        db.commit()
        return {"run_id": run.id, "report": updated_report}

    @router.post("/refresh-stale")
    def refresh_stale_creators(
        payload: RefreshStaleRequest,
        user: CompanyUser,
        db: DbSession,
    ) -> dict[str, Any]:
        if not user.company_id:
            raise HTTPException(status_code=403, detail="Company scope required")

        now = utcnow()
        run: ResearchRun | None = None
        if payload.run_id:
            run = db.get(ResearchRun, payload.run_id)
            if run is None or run.company_id != user.company_id:
                raise HTTPException(status_code=404, detail="Analysis run not found")

        if run and run.linked_job_id:
            existing_records = list(
                db.scalars(
                    select(AcceptedRecord)
                    .join(Source, AcceptedRecord.source_id == Source.id)
                    .where(
                        AcceptedRecord.job_id == run.linked_job_id,
                        Source.is_fixture.is_(False),
                    )
                    .order_by(AcceptedRecord.captured_at.desc())
                ).all()
            )
        else:
            existing_records = list(
                db.scalars(
                    select(AcceptedRecord)
                    .join(Source, AcceptedRecord.source_id == Source.id)
                    .where(Source.is_fixture.is_(False))
                    .order_by(AcceptedRecord.captured_at.desc())
                    .limit(300)
                ).all()
            )

        latest_by_creator: dict[str, tuple[datetime | None, str | None]] = {}
        needle = (payload.keyword or "").strip().lower()
        for rec in existing_records:
            creator = rec.payload.get("creator")
            key = canonical_creator_key(str(creator) if creator else None) or f"__anon__{rec.id}"
            if needle:
                qkw_val = rec.payload.get("query_keyword", "")
                blob = f"{rec.payload.get('title', '')} {creator or ''} {qkw_val}".lower()
                if needle not in blob:
                    continue
            ts = rec.captured_at
            if ts is not None and ts.tzinfo is None:
                ts = ts.replace(tzinfo=UTC)
            prev = latest_by_creator.get(key)
            if prev is None or (ts is not None and (prev[0] is None or ts > prev[0])):
                latest_by_creator[key] = (ts, rec.payload.get("query_keyword"))

        stale_keywords: list[str] = []
        fresh_count = 0
        aging_count = 0
        stale_count = 0
        for ts, qkw in latest_by_creator.values():
            f = compute_freshness(ts, now)
            age_h = f["age_hours"]
            if f["freshness_status"] == "fresh":
                fresh_count += 1
            elif f["freshness_status"] == "aging":
                aging_count += 1
            else:
                stale_count += 1
            if (age_h is None or age_h > payload.stale_after_hours) and qkw and str(qkw).strip():
                stale_keywords.append(str(qkw).strip())

        allow_aging = payload.stale_after_hours < 168.0 and aging_count > 0
        if stale_count == 0 and not payload.force and not allow_aging:
            return {
                "refreshed": False,
                "stale_count": stale_count,
                "aging_count": aging_count,
                "fresh_count": fresh_count,
                "refreshed_count": 0,
                "job_id": run.linked_job_id if run else None,
                "run_id": run.id if run else None,
                "report": run.allocation_result if run else None,
            }

        c = run.confirmed_criteria if run else {}
        eff_keyword = (
            str(c.get("keyword") or "").strip()
            or payload.keyword
            or (stale_keywords[0] if stale_keywords else "香港 KOL")
        )
        eff_sector = str(c.get("sector") or payload.sector)
        eff_lang = str(c.get("language") or payload.language)
        eff_platforms = list(c.get("platforms") or payload.platforms)
        eff_recency = str(payload.recency_window or c.get("recency_window") or "12m")

        job, scraped_records = _invoke_live_scrape(
            db,
            keyword=eff_keyword,
            sector=eff_sector,
            language=eff_lang,
            platforms=eff_platforms,
            recency_window=eff_recency,
        )

        ai_configured = bool(settings.llm_api_key.strip())
        if ai_configured and scraped_records:
            with contextlib.suppress(Exception):
                analyze_top_cohort(
                    db,
                    scraped_records,
                    limit=4,
                    total_budget_seconds=10.0,
                    per_request_timeout=6.5,
                    brief_context={
                        "goal": c.get("goal", "conversions"),
                        "product_price_hkd": c.get("product_price_hkd"),
                        "target_audience": c.get("target_audience"),
                        "content_format": c.get("content_format"),
                        "creator_tier": c.get("creator_tier"),
                        "language": eff_lang,
                        "recency_window": eff_recency,
                    },
                )

        updated_report: dict[str, Any] | None = None
        if run is not None:
            insights_by_record, track_b_rows = _load_insights_and_track_b(
                db, user.company_id, scraped_records
            )
            evidence_hashes = _load_evidence_hashes(db, scraped_records)
            updated_report = build_decision_report(
                sector=eff_sector,
                keyword=eff_keyword,
                goal=str(c.get("goal", "conversions")),
                language=eff_lang,
                budget_hkd=int(c.get("budget_hkd", 20000)),
                records=scraped_records,
                insights_by_record=insights_by_record,
                track_b_rows=track_b_rows,
                linked_job_id=job.id,
                ai_configured=ai_configured,
                platforms=eff_platforms,
                product_price_hkd=c.get("product_price_hkd"),
                target_audience=c.get("target_audience"),
                content_format=c.get("content_format"),
                creator_tier=c.get("creator_tier"),
                recency_window=eff_recency,
                evidence_hashes_by_id=evidence_hashes,
            )
            run.linked_job_id = job.id
            run.findings = updated_report["provenance"]
            run.allocation_result = updated_report
            new_criteria = dict(c)
            new_criteria["recency_window"] = eff_recency
            run.confirmed_criteria = new_criteria
            db.commit()

        return {
            "refreshed": True,
            "stale_count": stale_count,
            "aging_count": aging_count,
            "fresh_count": fresh_count,
            "refreshed_count": len(scraped_records),
            "job_id": job.id,
            "run_id": run.id if run else None,
            "report": updated_report,
        }

    @router.get("/analyze/{run_id}/export")
    def export_v21_proposal(
        run_id: str,
        user: CompanyUser,
        db: DbSession,
        export_format: str = Query(default="html", alias="format"),
        kol: Annotated[list[str] | None, Query()] = None,
        kols: str | None = Query(default=None),
        empty: bool = Query(default=False),
        aov: float | None = Query(default=None, ge=1.0, le=1_000_000.0),
        margin: float | None = Query(default=None, ge=0.05, le=1.0),
        ltv_multiplier: float | None = Query(default=None, ge=1.0, le=10.0),
        ctr: float | None = Query(default=None, ge=0.0, le=1.0),
        cvr: float | None = Query(default=None, ge=0.0, le=1.0),
    ) -> Response:
        run = db.get(ResearchRun, run_id)
        if run is None or run.company_id != user.company_id:
            raise HTTPException(status_code=404, detail="Analysis run not found")
        if (
            run.mode != "v21_live"
            or not isinstance(run.allocation_result, dict)
            or "query" not in run.allocation_result
        ):
            raise HTTPException(status_code=400, detail="Only live analysis runs can be exported")
        if empty:
            selected_names: list[str] | None = []
        elif kol:
            selected_names = [n.strip() for n in kol if n.strip()]
        elif kols:
            selected_names = [n.strip() for n in kols.split(",") if n.strip()]
        else:
            selected_names = None
        export_sim = resolve_export_simulation(
            run.allocation_result,
            selected_kol_names=selected_names,
            aov_override=aov,
            margin_override=margin,
            ltv_multiplier=ltv_multiplier if ltv_multiplier is not None else 1.0,
            ctr_override=ctr,
            cvr_override=cvr,
        )
        if export_format == "json":
            filename = f"harbourline_proposal_{run.id[:8]}.json"
            payload_json = {**run.allocation_result, "active_simulation": export_sim}
            return Response(
                content=json.dumps(payload_json, ensure_ascii=False, indent=2),
                media_type="application/json",
                headers={"Content-Disposition": f'attachment; filename="{filename}"'},
            )
        if export_format == "csv":
            filename = f"harbourline_kols_{run.id[:8]}.csv"
            return Response(
                content=render_plan_csv(run.allocation_result, sim=export_sim),
                media_type="text/csv; charset=utf-8",
                headers={"Content-Disposition": f'attachment; filename="{filename}"'},
            )
        company_name = user.company.name if user.company else (user.company_id or "Advertiser")
        html_doc = render_printable_html_report(run.allocation_result, company_name, sim=export_sim)
        filename = f"harbourline_proposal_{run.id[:8]}.html"
        return Response(
            content=html_doc,
            media_type="text/html; charset=utf-8",
            headers={"Content-Disposition": f'attachment; filename="{filename}"'},
        )

    @router.get("/analyze/{run_id}/data-pack")
    def export_market_intel_data_pack(
        run_id: str,
        user: CompanyUser,
        db: DbSession,
        export_format: Literal["csv", "json"] = Query(default="csv", alias="format"),
    ) -> Response:
        if not user.company_id:
            raise HTTPException(status_code=403, detail="Company scope required")
        run = db.get(ResearchRun, run_id)
        if run is None or run.company_id != user.company_id:
            raise HTTPException(status_code=404, detail="Analysis run not found")
        if (
            run.mode != "v21_live"
            or not isinstance(run.allocation_result, dict)
            or "query" not in run.allocation_result
        ):
            raise HTTPException(status_code=400, detail="Only live analysis runs can be exported")
        report_data = run.allocation_result or {}
        if export_format == "json":
            payload_json = build_market_intel_datapack_payload(
                run_id=run.id,
                report=report_data,
                exported_at=utcnow().isoformat(),
            )
            filename = f"harbourline_datapack_{run.id[:8]}.json"
            return Response(
                content=json.dumps(payload_json, ensure_ascii=False, indent=2),
                media_type="application/json",
                headers={"Content-Disposition": f'attachment; filename="{filename}"'},
            )
        csv_bytes = render_market_intel_datapack_csv(report_data)
        filename = f"harbourline_datapack_{run.id[:8]}.csv"
        return Response(
            content=csv_bytes,
            media_type="text/csv; charset=utf-8",
            headers={"Content-Disposition": f'attachment; filename="{filename}"'},
        )

    @router.post("/analyze/{run_id}/creator-ai/{record_id}")
    def analyze_single_creator(
        run_id: str,
        record_id: str,
        user: CompanyUser,
        db: DbSession,
    ) -> dict[str, Any]:
        run = db.get(ResearchRun, run_id)
        if run is None or run.company_id != user.company_id or not run.linked_job_id:
            raise HTTPException(status_code=404, detail="Analysis run not found")
        rec = db.get(AcceptedRecord, record_id)
        if rec is None or rec.job_id != run.linked_job_id:
            raise HTTPException(status_code=404, detail="Creator record not found for this run")
        ins = analyze_record(db, rec)
        if user.company_id and run.mode == "v21_live":
            _rebuild_run_report(db, run, user.company_id)
            db.commit()
        return {
            "status": ins.status,
            "provider": ins.provider,
            "model": ins.model,
            "summary": ins.summary,
            "brand_fit_notes": ins.brand_fit_notes,
            "hk_relevance_score": ins.hk_relevance_score,
            "creator_style": ins.creator_style,
            "topics": ins.topics,
            "risk_flags": ins.risk_flags,
            "error_message": ins.error_message,
        }

    @router.get("/catalog")
    def get_harbourline_catalog(_: CompanyUser) -> dict[str, Any]:
        return {
            "categories": [
                {
                    "id": c["id"],
                    "name": c["name"],
                    "label_zh": c["label_zh"],
                    "cpm_hkd": c["cpm_hkd"],
                    "best_platform": c["best_platform"],
                    "avg_order_hkd": c["avg_order_hkd"],
                    "margin": c["margin"],
                    "subcategories": c.get("subcategories", []),
                }
                for c in GOOGLE_TRENDS_CATEGORIES
            ],
            "platforms": SUPPORTED_PLATFORMS,
        }

    @router.post("/simulate-plan")
    def simulate_plan_endpoint(
        payload: SimulatePlanRequest,
        _: CompanyUser,
    ) -> dict[str, Any]:
        return simulate_custom_plan(
            selected_kols=[k.model_dump() for k in payload.selected_kols],
            sector=payload.sector,
            budget_hkd=payload.budget_hkd,
            platforms=payload.platforms,
            ctr_override=payload.ctr_override,
            cvr_override=payload.cvr_override,
            aov_override=payload.aov_override,
            margin_override=payload.margin_override,
            ltv_multiplier=payload.ltv_multiplier,
        )

    def _serialize_plan(plan: CampaignPlan) -> dict[str, Any]:
        actual_roas: float | None = None
        if (
            plan.actual_spend_hkd
            and plan.actual_spend_hkd > 0
            and plan.actual_revenue_hkd is not None
        ):
            actual_roas = round(plan.actual_revenue_hkd / plan.actual_spend_hkd, 2)
        return {
            "id": plan.id,
            "company_id": plan.company_id,
            "name": plan.name,
            "sector": plan.sector,
            "keyword": plan.keyword,
            "platforms": plan.platforms,
            "budget_hkd": plan.budget_hkd,
            "goal": plan.goal,
            "linked_run_id": plan.linked_run_id,
            "selected_kols": plan.selected_kols,
            "predicted_summary": plan.predicted_summary,
            "actual_spend_hkd": plan.actual_spend_hkd,
            "actual_clicks": plan.actual_clicks,
            "actual_conversions": plan.actual_conversions,
            "actual_revenue_hkd": plan.actual_revenue_hkd,
            "actual_roas": actual_roas,
            "actual_notes": plan.actual_notes,
            "actuals_recorded_at": (
                plan.actuals_recorded_at.isoformat() if plan.actuals_recorded_at else None
            ),
            "created_at": plan.created_at.isoformat(),
        }

    @router.get("/plans")
    def list_campaign_plans(user: CompanyUser, db: DbSession) -> list[dict[str, Any]]:
        rows = db.scalars(
            select(CampaignPlan)
            .where(CampaignPlan.company_id == user.company_id)
            .order_by(CampaignPlan.created_at.desc())
            .limit(50)
        ).all()
        return [_serialize_plan(r) for r in rows]

    @router.post("/plans", status_code=status.HTTP_201_CREATED)
    def create_campaign_plan(
        payload: CampaignPlanCreate,
        user: CompanyUser,
        db: DbSession,
    ) -> dict[str, Any]:
        if not user.company_id:
            raise HTTPException(status_code=403, detail="Company scope required")
        if payload.linked_run_id is not None:
            linked_run = db.get(ResearchRun, payload.linked_run_id)
            if linked_run is None or linked_run.company_id != user.company_id:
                raise HTTPException(status_code=404, detail="Linked research run not found")
        plan = CampaignPlan(
            company_id=user.company_id,
            name=payload.name,
            sector=payload.sector[:64],
            keyword=payload.keyword[:120],
            platforms=payload.platforms,
            budget_hkd=payload.budget_hkd,
            goal=(payload.goal.strip()[:32] or "conversions"),
            linked_run_id=payload.linked_run_id,
            selected_kols=payload.selected_kols,
            predicted_summary=payload.predicted_summary,
        )
        db.add(plan)
        db.commit()
        db.refresh(plan)
        return _serialize_plan(plan)

    @router.patch("/plans/{plan_id}/actuals")
    def update_plan_actuals(
        plan_id: str,
        payload: CampaignPlanActualsUpdate,
        user: CompanyUser,
        db: DbSession,
    ) -> dict[str, Any]:
        plan = db.get(CampaignPlan, plan_id)
        if plan is None or plan.company_id != user.company_id:
            raise HTTPException(status_code=404, detail="Campaign plan not found")
        plan.actual_spend_hkd = payload.actual_spend_hkd
        plan.actual_clicks = payload.actual_clicks
        plan.actual_conversions = payload.actual_conversions
        plan.actual_revenue_hkd = payload.actual_revenue_hkd
        plan.actual_notes = payload.actual_notes
        plan.actuals_recorded_at = utcnow()
        db.commit()
        db.refresh(plan)
        return _serialize_plan(plan)

    @router.delete("/plans/{plan_id}", status_code=status.HTTP_204_NO_CONTENT)
    def delete_campaign_plan(
        plan_id: str,
        user: CompanyUser,
        db: DbSession,
    ) -> Response:
        plan = db.get(CampaignPlan, plan_id)
        if plan is None or plan.company_id != user.company_id:
            raise HTTPException(status_code=404, detail="Campaign plan not found")
        db.delete(plan)
        db.commit()
        return Response(status_code=status.HTTP_204_NO_CONTENT)

    @router.post("/lookalike")
    def find_lookalikes(
        payload: LookalikeRequest,
        user: CompanyUser,
        db: DbSession,
    ) -> dict[str, Any]:
        if not user.company_id:
            raise HTTPException(status_code=403, detail="Company scope required")

        candidates: list[dict[str, Any]] = []
        seed: dict[str, Any] = {
            "creator_name": payload.creator_name,
            "platform": payload.platform or "YouTube",
            "creator_tier": payload.creator_tier,
            "observed_views": payload.observed_views,
            "sample_title": payload.sample_title or "",
            "topics": payload.topics,
            "social_links": payload.social_links,
        }
        seed_key = canonical_creator_key(payload.creator_name)

        if payload.run_id:
            run = db.get(ResearchRun, payload.run_id)
            if run is None or run.company_id != user.company_id:
                raise HTTPException(status_code=404, detail="Analysis run not found")
            run_kols = (run.allocation_result or {}).get("kol_recommendations") or []
            for k in run_kols:
                if not isinstance(k, dict):
                    continue
                if canonical_creator_key(str(k.get("creator_name") or "")) == seed_key:
                    # Enrich seed from report if not provided explicitly
                    if seed["observed_views"] is None:
                        seed["observed_views"] = k.get("observed_views")
                    if not seed["creator_tier"]:
                        seed["creator_tier"] = k.get("creator_tier")
                    if not seed["sample_title"]:
                        seed["sample_title"] = k.get("sample_title") or ""
                    if not seed["social_links"]:
                        seed["social_links"] = dict(k.get("social_links") or {})
                    if not seed["topics"] and isinstance(k.get("ai_insight"), dict):
                        seed["topics"] = list(k["ai_insight"].get("topics") or [])
                else:
                    candidates.append(k)

        # Supplement from non-fixture DB records
        db_records = db.scalars(
            select(AcceptedRecord)
            .join(Source, AcceptedRecord.source_id == Source.id)
            .where(Source.is_fixture.is_(False))
            .order_by(AcceptedRecord.captured_at.desc())
            .limit(200)
        ).all()
        db_grouped: dict[str, dict[str, Any]] = {}
        for rec in db_records:
            if rec.payload.get("platform") == "HK Web / Editorial":
                continue
            cname = str(rec.payload.get("creator") or "").strip()
            ckey = canonical_creator_key(cname)
            if not ckey or ckey == seed_key or ckey in db_grouped:
                continue
            views = rec.payload.get("views")
            views_int = int(views) if isinstance(views, int) else None
            social_links = (
                dict(rec.payload["social_links"])
                if isinstance(rec.payload.get("social_links"), dict)
                else {}
            )
            raw_emails = rec.payload.get("contact_emails")
            emails = (
                [str(e).strip() for e in raw_emails if isinstance(e, str) and "@" in e]
                if isinstance(raw_emails, list)
                else []
            )
            v_hist = (
                list(rec.payload["recent_videos"])
                if isinstance(rec.payload.get("recent_videos"), list)
                else [
                    {
                        "title": rec.payload.get("title") or "",
                        "views": views_int,
                        "published_at": rec.payload.get("published_at"),
                    }
                ]
            )
            aqs = compute_creator_aqs(
                video_history=v_hist,
                observed_views=views_int,
                social_links=social_links,
                contact_emails=emails,
                brand_safe=True,
            )
            db_grouped[ckey] = {
                "creator_name": cname,
                "platform": str(rec.payload.get("platform") or "YouTube"),
                "observed_views": views_int,
                "quote_hkd": estimate_kol_quote_hkd(views_int, 210),
                "sample_title": str(rec.payload.get("title") or ""),
                "sample_url": rec.url,
                "social_links": social_links,
                "contact_emails": emails,
                "aqs_score": aqs["aqs_score"],
                "aqs_grade": aqs["aqs_grade"],
            }
        candidates.extend(db_grouped.values())

        matches = find_lookalike_creators(seed, candidates, limit=payload.limit)
        return {
            "seed_creator": payload.creator_name,
            "count": len(matches),
            "lookalikes": matches,
        }

    def _serialize_pipeline_item(row: CreatorPipelineItem) -> dict[str, Any]:
        return {
            "id": row.id,
            "company_id": row.company_id,
            "creator_name": row.creator_name,
            "platform": row.platform,
            "stage": row.stage,
            "quoted_hkd": row.quoted_hkd,
            "agreed_hkd": row.agreed_hkd,
            "contact_email": row.contact_email,
            "utm_code": row.utm_code,
            "promo_code": row.promo_code,
            "tracking_url": row.tracking_url,
            "notes": row.notes,
            "deliverables": list(row.deliverables or []),
            "created_at": row.created_at.isoformat(),
            "updated_at": row.updated_at.isoformat(),
        }

    @router.get("/pipeline")
    def list_pipeline_items(user: CompanyUser, db: DbSession) -> list[dict[str, Any]]:
        if not user.company_id:
            raise HTTPException(status_code=403, detail="Company scope required")
        rows = db.scalars(
            select(CreatorPipelineItem)
            .where(CreatorPipelineItem.company_id == user.company_id)
            .order_by(CreatorPipelineItem.updated_at.desc())
        ).all()
        return [_serialize_pipeline_item(r) for r in rows]

    @router.post("/pipeline", status_code=status.HTTP_201_CREATED)
    def create_pipeline_item(
        payload: PipelineItemCreate,
        user: CompanyUser,
        db: DbSession,
    ) -> dict[str, Any]:
        if not user.company_id:
            raise HTTPException(status_code=403, detail="Company scope required")

        # Check if creator already exists in this company's pipeline; update instead of duplicating
        existing_rows = db.scalars(
            select(CreatorPipelineItem).where(CreatorPipelineItem.company_id == user.company_id)
        ).all()
        target_key = canonical_creator_key(payload.creator_name)
        for existing in existing_rows:
            if canonical_creator_key(existing.creator_name) == target_key:
                existing.stage = payload.stage
                if payload.quoted_hkd is not None:
                    existing.quoted_hkd = payload.quoted_hkd
                if payload.agreed_hkd is not None:
                    existing.agreed_hkd = payload.agreed_hkd
                if payload.contact_email is not None:
                    existing.contact_email = payload.contact_email.strip() or None
                if payload.notes is not None:
                    existing.notes = payload.notes
                if payload.deliverables:
                    existing.deliverables = payload.deliverables
                existing.updated_at = utcnow()
                db.commit()
                db.refresh(existing)
                return _serialize_pipeline_item(existing)

        codes = generate_creator_tracking_codes(
            payload.creator_name,
            brand_domain=payload.brand_domain,
        )
        row = CreatorPipelineItem(
            company_id=user.company_id,
            creator_name=payload.creator_name,
            platform=payload.platform,
            stage=payload.stage,
            quoted_hkd=payload.quoted_hkd,
            agreed_hkd=payload.agreed_hkd,
            contact_email=(payload.contact_email.strip() if payload.contact_email else None),
            utm_code=codes["utm_code"],
            promo_code=codes["promo_code"],
            tracking_url=codes["tracking_url"],
            notes=payload.notes,
            deliverables=payload.deliverables,
        )
        db.add(row)
        db.commit()
        db.refresh(row)
        return _serialize_pipeline_item(row)

    @router.patch("/pipeline/{item_id}")
    def update_pipeline_item(
        item_id: str,
        payload: PipelineItemUpdate,
        user: CompanyUser,
        db: DbSession,
    ) -> dict[str, Any]:
        if not user.company_id:
            raise HTTPException(status_code=403, detail="Company scope required")
        row = db.get(CreatorPipelineItem, item_id)
        if row is None or row.company_id != user.company_id:
            raise HTTPException(status_code=404, detail="Pipeline item not found")
        if payload.stage is not None:
            row.stage = payload.stage
        if payload.quoted_hkd is not None:
            row.quoted_hkd = payload.quoted_hkd
        if payload.agreed_hkd is not None:
            row.agreed_hkd = payload.agreed_hkd
        if payload.contact_email is not None:
            row.contact_email = payload.contact_email.strip() or None
        if payload.notes is not None:
            row.notes = payload.notes
        if payload.deliverables is not None:
            row.deliverables = payload.deliverables
        row.updated_at = utcnow()
        db.commit()
        db.refresh(row)
        return _serialize_pipeline_item(row)

    @router.delete("/pipeline/{item_id}", status_code=status.HTTP_204_NO_CONTENT)
    def delete_pipeline_item(
        item_id: str,
        user: CompanyUser,
        db: DbSession,
    ) -> Response:
        if not user.company_id:
            raise HTTPException(status_code=403, detail="Company scope required")
        row = db.get(CreatorPipelineItem, item_id)
        if row is None or row.company_id != user.company_id:
            raise HTTPException(status_code=404, detail="Pipeline item not found")
        db.delete(row)
        db.commit()
        return Response(status_code=status.HTTP_204_NO_CONTENT)

    def _serialize_watchlist(row: MarketWatchlist) -> dict[str, Any]:
        return {
            "id": row.id,
            "company_id": row.company_id,
            "keyword": row.keyword,
            "sector": row.sector,
            "interval_minutes": row.interval_minutes,
            "webhook_url": row.webhook_url,
            "is_enabled": row.is_enabled,
            "last_alert_summary": row.last_alert_summary,
            "created_at": row.created_at.isoformat(),
            "updated_at": row.updated_at.isoformat(),
        }

    @router.get("/watchlists")
    def list_market_watchlists(user: CompanyUser, db: DbSession) -> list[dict[str, Any]]:
        if not user.company_id:
            raise HTTPException(status_code=403, detail="Company scope required")
        rows = db.scalars(
            select(MarketWatchlist)
            .where(MarketWatchlist.company_id == user.company_id)
            .order_by(MarketWatchlist.created_at.desc())
        ).all()
        return [_serialize_watchlist(r) for r in rows]

    @router.post("/watchlists", status_code=status.HTTP_201_CREATED)
    def create_market_watchlist(
        payload: MarketWatchlistCreate,
        user: CompanyUser,
        db: DbSession,
    ) -> dict[str, Any]:
        if not user.company_id:
            raise HTTPException(status_code=403, detail="Company scope required")
        clean_webhook: str | None = None
        if payload.webhook_url and payload.webhook_url.strip():
            clean_webhook = payload.webhook_url.strip()
            try:
                validate_target_url(clean_webhook, allow_fixture=False)
            except ValueError as exc:
                raise HTTPException(status_code=422, detail=str(exc)) from exc
        row = MarketWatchlist(
            company_id=user.company_id,
            keyword=payload.keyword,
            sector=payload.sector,
            interval_minutes=payload.interval_minutes,
            webhook_url=clean_webhook,
            is_enabled=True,
        )
        db.add(row)
        db.commit()
        db.refresh(row)
        return _serialize_watchlist(row)

    @router.delete("/watchlists/{watchlist_id}", status_code=status.HTTP_204_NO_CONTENT)
    def delete_market_watchlist(
        watchlist_id: str,
        user: CompanyUser,
        db: DbSession,
    ) -> Response:
        if not user.company_id:
            raise HTTPException(status_code=403, detail="Company scope required")
        row = db.get(MarketWatchlist, watchlist_id)
        if row is None or row.company_id != user.company_id:
            raise HTTPException(status_code=404, detail="Market watchlist not found")
        db.delete(row)
        db.commit()
        return Response(status_code=status.HTTP_204_NO_CONTENT)

    return router
