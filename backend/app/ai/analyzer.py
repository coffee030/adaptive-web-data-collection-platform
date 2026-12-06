import json
from typing import Any

import httpx
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import settings
from app.models import AcceptedRecord, AIInsight, utcnow

SYSTEM_PROMPT = (
    "You are a Hong Kong creator marketing intelligence analyst. "
    "Analyze the scraped public publication metadata and return ONLY valid JSON with keys: "
    "topics (list of 1-4 concise tags), language (e.g. 'Cantonese', 'English', 'Mixed'), "
    "hk_relevance_score (integer 0-100), creator_style (short phrase), "
    "summary (1-2 concise sentences), brand_fit_notes (1 sentence on dining/skincare fit), "
    "risk_flags (list of strings, empty if none). Do not invent commercial pricing or quotes."
)


class StructuredInsightOutput(BaseModel):
    topics: list[str] = Field(default_factory=list, max_length=6)
    language: str = Field(min_length=1, max_length=32)
    hk_relevance_score: int = Field(ge=0, le=100)
    creator_style: str = Field(min_length=1, max_length=128)
    summary: str = Field(min_length=1, max_length=800)
    brand_fit_notes: str = Field(min_length=1, max_length=800)
    risk_flags: list[str] = Field(default_factory=list, max_length=6)


def _extract_json_text(raw: str) -> str:
    cleaned = raw.strip()
    if cleaned.startswith("```"):
        lines = cleaned.splitlines()
        if len(lines) >= 3:
            cleaned = "\n".join(lines[1:-1]).strip()
    return cleaned


def _call_gemini(
    payload_text: str,
    *,
    api_key: str,
    model: str,
    http_client: httpx.Client | None = None,
) -> StructuredInsightOutput:
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
    headers = {"x-goog-api-key": api_key, "Content-Type": "application/json"}
    body = {
        "system_instruction": {"parts": [{"text": SYSTEM_PROMPT}]},
        "contents": [{"role": "user", "parts": [{"text": payload_text}]}],
        "generationConfig": {"responseMimeType": "application/json", "temperature": 0.2},
    }
    owns = http_client is None
    client = http_client or httpx.Client(timeout=25.0)
    try:
        res = client.post(url, json=body, headers=headers)
        res.raise_for_status()
        data = res.json()
    finally:
        if owns:
            client.close()

    text = data["candidates"][0]["content"]["parts"][0]["text"]
    return StructuredInsightOutput.model_validate(json.loads(_extract_json_text(text)))


def _call_openai_compatible(
    payload_text: str,
    *,
    api_key: str,
    model: str,
    base_url: str,
    http_client: httpx.Client | None = None,
) -> StructuredInsightOutput:
    url = f"{base_url.rstrip('/')}/chat/completions"
    body = {
        "model": model,
        "temperature": 0.2,
        "response_format": {"type": "json_object"},
        "messages": [
            {"role": "system", "content": SYSTEM_PROMPT},
            {"role": "user", "content": payload_text},
        ],
    }
    headers = {"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"}
    owns = http_client is None
    client = http_client or httpx.Client(timeout=25.0)
    try:
        res = client.post(url, json=body, headers=headers)
        res.raise_for_status()
        data = res.json()
    finally:
        if owns:
            client.close()

    text = data["choices"][0]["message"]["content"]
    return StructuredInsightOutput.model_validate(json.loads(_extract_json_text(text)))


def analyze_record(
    db: Session,
    record: AcceptedRecord,
    *,
    http_client: httpx.Client | None = None,
) -> AIInsight:
    provider = settings.llm_provider.strip().lower() or "gemini"
    model = settings.llm_model.strip() or "gemini-2.5-flash"
    api_key = settings.llm_api_key.strip()

    existing = db.scalar(
        select(AIInsight).where(AIInsight.accepted_record_id == record.id)
    )
    insight = existing or AIInsight(
        accepted_record_id=record.id,
        job_id=record.job_id,
        raw_evidence_id=record.raw_evidence_id,
        config_hash=record.config_hash,
        provider=provider,
        model=model,
        status="unconfigured",
        topics=[],
        risk_flags=[],
    )
    if existing is None:
        db.add(insight)

    insight.provider = provider
    insight.model = model
    insight.analyzed_at = utcnow()

    if not api_key:
        insight.status = "unconfigured"
        insight.error_message = (
            "LLM_API_KEY is not configured in .env. "
            "Add a free Gemini key (aistudio.google.com/apikey) to run live AI analysis."
        )
        db.commit()
        db.refresh(insight)
        return insight

    prompt_input = json.dumps(
        {"url": record.url, "payload": record.payload}, ensure_ascii=False
    )
    try:
        if provider == "gemini":
            parsed = _call_gemini(
                prompt_input, api_key=api_key, model=model, http_client=http_client
            )
        else:
            parsed = _call_openai_compatible(
                prompt_input,
                api_key=api_key,
                model=model,
                base_url=settings.llm_base_url,
                http_client=http_client,
            )
        insight.status = "completed"
        insight.topics = parsed.topics
        insight.language = parsed.language
        insight.hk_relevance_score = parsed.hk_relevance_score
        insight.creator_style = parsed.creator_style
        insight.summary = parsed.summary
        insight.brand_fit_notes = parsed.brand_fit_notes
        insight.risk_flags = parsed.risk_flags
        insight.error_message = None
    except httpx.HTTPStatusError as exc:
        insight.status = "failed"
        insight.error_message = f"LLM API returned HTTP {exc.response.status_code}"
    except Exception as exc:
        insight.status = "failed"
        safe_msg = str(exc).replace(api_key, "[REDACTED]") if api_key else str(exc)
        insight.error_message = safe_msg[:300]

    db.commit()
    db.refresh(insight)
    return insight


def analyze_pending_records(
    db: Session,
    *,
    job_id: str | None = None,
    http_client: httpx.Client | None = None,
) -> dict[str, Any]:
    stmt = select(AcceptedRecord).order_by(AcceptedRecord.captured_at.desc()).limit(50)
    if job_id:
        stmt = stmt.where(AcceptedRecord.job_id == job_id)
    records = db.scalars(stmt).all()

    counts = {"completed": 0, "unconfigured": 0, "failed": 0, "total": 0}
    for rec in records:
        existing = db.scalar(
            select(AIInsight).where(
                AIInsight.accepted_record_id == rec.id,
                AIInsight.status == "completed",
            )
        )
        if existing is not None:
            continue
        res = analyze_record(db, rec, http_client=http_client)
        counts[res.status] = counts.get(res.status, 0) + 1
        counts["total"] += 1
    return counts
