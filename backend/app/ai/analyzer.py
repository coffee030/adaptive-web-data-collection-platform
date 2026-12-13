import concurrent.futures
import json
import re
import time
from typing import Any

import httpx
from pydantic import BaseModel, Field
from sqlalchemy import exists, select
from sqlalchemy.orm import Session

from app.config import settings
from app.models import AcceptedRecord, AIInsight, Source, utcnow

OPENROUTER_BASE_URL = "https://openrouter.ai/api/v1"
OPENROUTER_FREE_MODELS = [
    "openrouter/free",
    "google/gemma-4-31b-it:free",
    "google/gemma-4-26b-a4b-it:free",
    "nvidia/nemotron-3.5-lightning:free",
    "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free",
]

SYSTEM_PROMPT = (
    "You are a Hong Kong creator marketing intelligence analyst. "
    "Analyze the scraped public publication metadata and return ONLY valid JSON with keys: "
    "topics (list of 1-4 concise tags), language (e.g. 'Cantonese', 'English', 'Mixed'), "
    "hk_relevance_score (integer 0-100), creator_style (short phrase), "
    "summary (1-2 concise sentences in Traditional Chinese/Cantonese if Chinese else English), "
    "brand_fit_notes (1 sentence on commercial/brand fit), "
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


def resolve_llm_config() -> dict[str, Any]:
    api_key = settings.llm_api_key.strip()
    raw_provider = settings.llm_provider.strip().lower() or "gemini"
    raw_model = settings.llm_model.strip() or "gemini-2.5-flash"
    raw_base_url = settings.llm_base_url.strip() or "https://api.openai.com/v1"

    if api_key.startswith("sk-or-"):
        fallbacks: list[str] = []
        if "/" in raw_model:
            fallbacks.append(raw_model)
        for m in OPENROUTER_FREE_MODELS:
            if m not in fallbacks:
                fallbacks.append(m)
        return {
            "provider": "openrouter",
            "model": fallbacks[0],
            "base_url": OPENROUTER_BASE_URL,
            "api_key": api_key,
            "configured": True,
            "auto_detected": True,
            "fallback_models": fallbacks,
        }

    return {
        "provider": raw_provider,
        "model": raw_model,
        "base_url": raw_base_url,
        "api_key": api_key,
        "configured": bool(api_key),
        "auto_detected": False,
        "fallback_models": [raw_model],
    }


def redact_secret(text: str, api_key: str) -> str:
    if not api_key:
        return text
    return text.replace(api_key, "[REDACTED]")


def _extract_json_text(raw: str) -> str:
    cleaned = re.sub(r"<think>.*?</think>", "", raw, flags=re.DOTALL).strip()
    if cleaned.startswith("```"):
        lines = cleaned.splitlines()
        if len(lines) >= 3:
            cleaned = "\n".join(lines[1:-1]).strip()
    if not cleaned.startswith("{"):
        start = cleaned.find("{")
        end = cleaned.rfind("}")
        if start != -1 and end != -1 and end > start:
            cleaned = cleaned[start : end + 1]
    return cleaned


def _build_system_prompt(
    domain_prompt: str | None,
    brief_context: dict[str, Any] | None = None,
) -> str:
    base = SYSTEM_PROMPT
    if domain_prompt and domain_prompt.strip():
        base = (
            f"Domain Analysis Instructions: {domain_prompt.strip()}\n\n"
            "Return ONLY valid JSON with keys: "
            "topics (list of 1-4 concise tags), language (string), "
            "hk_relevance_score (integer 0-100), creator_style (short phrase), "
            "summary (1-2 concise sentences), brand_fit_notes (1 sentence actionable takeaway), "
            "risk_flags (list of strings, empty if none). Do not fabricate prices or quotes."
        )
    if not brief_context:
        return base
    lang = str(brief_context.get("language") or "Cantonese")
    lang_hint = (
        "Write summary and brand_fit_notes in crisp English."
        if lang.lower().startswith("en")
        else "Write summary and brand_fit_notes in natural Traditional Chinese (繁體中文)."
    )
    parts = [
        f"Campaign Goal: {brief_context.get('goal') or 'conversions'}",
        f"Product Price (AOV): HK${brief_context.get('product_price_hkd')}"
        if brief_context.get("product_price_hkd")
        else "",
        f"Target Audience: {brief_context.get('target_audience')}"
        if brief_context.get("target_audience")
        else "",
        f"Preferred Format: {brief_context.get('content_format')}"
        if brief_context.get("content_format")
        else "",
    ]
    ctx_line = "; ".join(p for p in parts if p)
    return f"{base}\nAdvertiser Brief Context: {ctx_line}\n{lang_hint}"


def _call_gemini_chat(
    messages: list[dict[str, str]],
    *,
    api_key: str,
    model: str,
    temperature: float = 0.2,
    json_mode: bool = False,
    timeout: float = 25.0,
    http_client: httpx.Client | None = None,
) -> tuple[str, str]:
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
    headers = {"x-goog-api-key": api_key, "Content-Type": "application/json"}
    system_parts = [m["content"] for m in messages if m.get("role") == "system"]
    contents = [
        {
            "role": "model" if m.get("role") == "assistant" else "user",
            "parts": [{"text": m["content"]}],
        }
        for m in messages
        if m.get("role") != "system"
    ]
    gen_cfg: dict[str, Any] = {"temperature": temperature}
    if json_mode:
        gen_cfg["responseMimeType"] = "application/json"
    body: dict[str, Any] = {"contents": contents, "generationConfig": gen_cfg}
    if system_parts:
        body["system_instruction"] = {"parts": [{"text": "\n".join(system_parts)}]}

    owns = http_client is None
    client = http_client or httpx.Client(timeout=timeout)
    try:
        res = client.post(url, json=body, headers=headers)
        res.raise_for_status()
        data = res.json()
    finally:
        if owns:
            client.close()

    candidates = data.get("candidates") if isinstance(data, dict) else None
    if not isinstance(candidates, list) or not candidates:
        block_reason = ""
        if isinstance(data, dict) and isinstance(data.get("promptFeedback"), dict):
            block_reason = str(data["promptFeedback"].get("blockReason") or "")
        raise ValueError(
            f"Gemini response returned no candidates ({block_reason})"
            if block_reason
            else "Gemini response returned no candidates"
        )
    cand0 = candidates[0] if isinstance(candidates[0], dict) else {}
    content = cand0.get("content") if isinstance(cand0.get("content"), dict) else {}
    parts = content.get("parts") if isinstance(content.get("parts"), list) else []
    text_parts = [
        str(p["text"])
        for p in parts
        if isinstance(p, dict) and p.get("text") is not None
    ]
    if not text_parts:
        finish_reason = str(cand0.get("finishReason") or "empty")
        raise ValueError(f"Gemini candidate returned no text parts (finishReason={finish_reason})")
    return "".join(text_parts), model


def _call_openai_chat(
    messages: list[dict[str, str]],
    *,
    api_key: str,
    model: str,
    base_url: str,
    temperature: float = 0.2,
    json_mode: bool = False,
    is_openrouter: bool = False,
    timeout: float = 30.0,
    http_client: httpx.Client | None = None,
) -> tuple[str, str]:
    url = f"{base_url.rstrip('/')}/chat/completions"
    body: dict[str, Any] = {
        "model": model,
        "temperature": temperature,
        "messages": messages,
    }
    if json_mode and not is_openrouter:
        body["response_format"] = {"type": "json_object"}
    headers = {"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"}
    if is_openrouter:
        headers["HTTP-Referer"] = "https://harbourline.local"
        headers["X-Title"] = "Adaptive Web Data Collection Platform"

    owns = http_client is None
    client = http_client or httpx.Client(timeout=timeout)
    try:
        res = client.post(url, json=body, headers=headers)
        res.raise_for_status()
        data = res.json()
    finally:
        if owns:
            client.close()

    choices = data.get("choices") or []
    if not choices:
        raise ValueError("LLM response returned no choices")
    msg = choices[0].get("message") or {}
    content = msg.get("content") or ""
    resolved_model = str(data.get("model") or model)
    return str(content), resolved_model


def call_llm_text(
    messages: list[dict[str, str]],
    *,
    temperature: float = 0.2,
    json_mode: bool = False,
    http_client: httpx.Client | None = None,
) -> tuple[str, str, str]:
    cfg = resolve_llm_config()
    if not cfg["configured"]:
        raise RuntimeError("LLM_API_KEY is not configured in .env")

    provider = cfg["provider"]
    api_key = cfg["api_key"]
    base_url = cfg["base_url"]

    if provider == "gemini":
        text, used_model = _call_gemini_chat(
            messages,
            api_key=api_key,
            model=cfg["model"],
            temperature=temperature,
            json_mode=json_mode,
            http_client=http_client,
        )
        return text, "gemini", used_model

    is_or = provider == "openrouter"
    last_exc: Exception | None = None
    for candidate in cfg["fallback_models"]:
        try:
            text, used_model = _call_openai_chat(
                messages,
                api_key=api_key,
                model=candidate,
                base_url=base_url,
                temperature=temperature,
                json_mode=json_mode,
                is_openrouter=is_or,
                http_client=http_client,
            )
            if text.strip():
                return text, provider, used_model
            last_exc = ValueError(f"Empty response from model {candidate}")
        except Exception as exc:
            last_exc = exc
            if not is_or:
                raise
            continue
    assert last_exc is not None
    raise last_exc


def _parse_structured_insight(raw_text: str) -> StructuredInsightOutput:
    raw_obj = json.loads(_extract_json_text(raw_text))
    if isinstance(raw_obj.get("topics"), str):
        raw_obj["topics"] = [t.strip() for t in raw_obj["topics"].split(",") if t.strip()]
    if isinstance(raw_obj.get("risk_flags"), str):
        raw_obj["risk_flags"] = [r.strip() for r in raw_obj["risk_flags"].split(",") if r.strip()]
    raw_obj.setdefault("topics", [])
    raw_obj.setdefault("language", "Cantonese")
    raw_obj.setdefault("hk_relevance_score", 75)
    raw_obj.setdefault("creator_style", "General HK Content")
    raw_obj.setdefault("summary", "Public scraped content analyzed.")
    raw_obj.setdefault("brand_fit_notes", "Suitable for further evaluation.")
    raw_obj.setdefault("risk_flags", [])
    return StructuredInsightOutput.model_validate(raw_obj)


def analyze_record(
    db: Session,
    record: AcceptedRecord,
    *,
    http_client: httpx.Client | None = None,
) -> AIInsight:
    cfg = resolve_llm_config()
    provider = cfg["provider"]
    model = cfg["model"]
    api_key = cfg["api_key"]

    existing = db.scalar(select(AIInsight).where(AIInsight.accepted_record_id == record.id))
    insight = existing or AIInsight(
        accepted_record_id=record.id,
        job_id=record.job_id,
        raw_evidence_id=record.raw_evidence_id,
        config_hash=record.config_hash,
        provider=provider,
        model=model[:64],
        status="unconfigured",
        topics=[],
        risk_flags=[],
    )
    if existing is None:
        db.add(insight)

    insight.provider = provider
    insight.model = model[:64]
    insight.analyzed_at = utcnow()

    if not api_key:
        insight.status = "unconfigured"
        insight.error_message = (
            "LLM_API_KEY is not configured in .env. "
            "Add an OpenRouter (sk-or-...) or Gemini API key to run live AI analysis."
        )
        db.commit()
        db.refresh(insight)
        return insight

    source = db.get(Source, record.source_id)
    sys_prompt = _build_system_prompt(source.domain_prompt if source else None)
    prompt_input = json.dumps({"url": record.url, "payload": record.payload}, ensure_ascii=False)
    messages = [
        {"role": "system", "content": sys_prompt},
        {"role": "user", "content": prompt_input},
    ]

    try:
        if provider == "openrouter":
            parsed: StructuredInsightOutput | None = None
            used_model = model
            last_err: Exception | None = None
            for cand in cfg["fallback_models"]:
                try:
                    raw_text, resolved_model = _call_openai_chat(
                        messages,
                        api_key=api_key,
                        model=cand,
                        base_url=cfg["base_url"],
                        temperature=0.2,
                        json_mode=False,
                        is_openrouter=True,
                        http_client=http_client,
                    )
                    parsed = _parse_structured_insight(raw_text)
                    used_model = resolved_model
                    break
                except Exception as exc:
                    last_err = exc
                    continue
            if parsed is None:
                assert last_err is not None
                raise last_err
        else:
            raw_text, _, used_model = call_llm_text(
                messages,
                temperature=0.2,
                json_mode=True,
                http_client=http_client,
            )
            parsed = _parse_structured_insight(raw_text)

        insight.status = "completed"
        insight.model = used_model[:64]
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
        safe_msg = redact_secret(str(exc), api_key)
        insight.error_message = safe_msg[:300]

    db.commit()
    db.refresh(insight)
    return insight


def analyze_pending_records(
    db: Session,
    *,
    job_id: str | None = None,
    limit: int = 50,
    http_client: httpx.Client | None = None,
) -> dict[str, Any]:
    completed_exists = exists(
        select(AIInsight.id).where(
            AIInsight.accepted_record_id == AcceptedRecord.id,
            AIInsight.status == "completed",
        )
    )
    stmt = (
        select(AcceptedRecord)
        .where(~completed_exists)
        .order_by(AcceptedRecord.captured_at.desc())
        .limit(limit)
    )
    if job_id:
        stmt = stmt.where(AcceptedRecord.job_id == job_id)
    records = db.scalars(stmt).all()

    counts = {"completed": 0, "unconfigured": 0, "failed": 0, "total": 0}
    for rec in records:
        res = analyze_record(db, rec, http_client=http_client)
        counts[res.status] = counts.get(res.status, 0) + 1
        counts["total"] += 1
    return counts


def _record_priority_key(rec: AcceptedRecord) -> tuple[int, int, int]:
    is_kol = 0 if rec.payload.get("platform") == "HK Web / Editorial" else 1
    views = rec.payload.get("views")
    views_score = views if isinstance(views, int) else 0
    has_creator = 1 if str(rec.payload.get("creator") or "").strip() else 0
    return (is_kol, views_score, has_creator)


def _select_top_cohort_records(
    records: list[AcceptedRecord], limit: int
) -> list[AcceptedRecord]:
    if limit <= 0 or not records:
        return []
    ranked = sorted(records, key=_record_priority_key, reverse=True)
    selected: list[AcceptedRecord] = []
    seen_creators: set[str] = set()
    remainder: list[AcceptedRecord] = []
    for rec in ranked:
        creator_key = str(rec.payload.get("creator") or "").strip().lower()
        if creator_key and creator_key not in seen_creators:
            seen_creators.add(creator_key)
            selected.append(rec)
            if len(selected) >= limit:
                return selected
        else:
            remainder.append(rec)
    for rec in remainder:
        if len(selected) >= limit:
            break
        selected.append(rec)
    return selected


def _fetch_structured_insight_bounded(
    messages: list[dict[str, str]],
    *,
    cfg: dict[str, Any],
    deadline: float,
    per_request_timeout: float,
    http_client: httpx.Client | None = None,
) -> tuple[StructuredInsightOutput, str]:
    provider = cfg["provider"]
    api_key = cfg["api_key"]
    remaining = deadline - time.monotonic()
    if remaining <= 0.25:
        raise TimeoutError("AI enrichment time budget exhausted")

    if provider == "gemini":
        req_timeout = min(per_request_timeout, remaining)
        raw_text, used_model = _call_gemini_chat(
            messages,
            api_key=api_key,
            model=cfg["model"],
            temperature=0.2,
            json_mode=True,
            timeout=req_timeout,
            http_client=http_client,
        )
        return _parse_structured_insight(raw_text), used_model

    if provider == "openrouter":
        last_err: Exception | None = None
        for cand in cfg["fallback_models"]:
            remaining = deadline - time.monotonic()
            if remaining <= 0.25:
                break
            req_timeout = min(per_request_timeout, remaining)
            try:
                raw_text, resolved_model = _call_openai_chat(
                    messages,
                    api_key=api_key,
                    model=cand,
                    base_url=cfg["base_url"],
                    temperature=0.2,
                    json_mode=False,
                    is_openrouter=True,
                    timeout=req_timeout,
                    http_client=http_client,
                )
                return _parse_structured_insight(raw_text), resolved_model
            except Exception as exc:
                last_err = exc
                continue
        if last_err is not None:
            raise last_err
        raise TimeoutError("AI enrichment time budget exhausted")

    req_timeout = min(per_request_timeout, remaining)
    raw_text, used_model = _call_openai_chat(
        messages,
        api_key=api_key,
        model=cfg["model"],
        base_url=cfg["base_url"],
        temperature=0.2,
        json_mode=True,
        is_openrouter=False,
        timeout=req_timeout,
        http_client=http_client,
    )
    return _parse_structured_insight(raw_text), used_model


def _upsert_insight_result(
    db: Session,
    rec: AcceptedRecord,
    *,
    provider: str,
    default_model: str,
    api_key: str,
    parsed: StructuredInsightOutput | None = None,
    used_model: str | None = None,
    error: Exception | None = None,
) -> AIInsight:
    existing = db.scalar(select(AIInsight).where(AIInsight.accepted_record_id == rec.id))
    insight = existing or AIInsight(
        accepted_record_id=rec.id,
        job_id=rec.job_id,
        raw_evidence_id=rec.raw_evidence_id,
        config_hash=rec.config_hash,
        provider=provider,
        model=default_model[:64],
        status="unconfigured",
        topics=[],
        risk_flags=[],
    )
    if existing is None:
        db.add(insight)

    insight.provider = provider
    insight.analyzed_at = utcnow()
    if parsed is not None:
        insight.status = "completed"
        insight.model = (used_model or default_model)[:64]
        insight.topics = parsed.topics
        insight.language = parsed.language
        insight.hk_relevance_score = parsed.hk_relevance_score
        insight.creator_style = parsed.creator_style
        insight.summary = parsed.summary
        insight.brand_fit_notes = parsed.brand_fit_notes
        insight.risk_flags = parsed.risk_flags
        insight.error_message = None
    else:
        insight.status = "failed"
        insight.model = default_model[:64]
        if isinstance(error, httpx.HTTPStatusError):
            insight.error_message = f"LLM API returned HTTP {error.response.status_code}"
        else:
            safe_msg = redact_secret(str(error or "Unknown AI error"), api_key)
            insight.error_message = safe_msg[:300]
    return insight


def analyze_top_cohort(
    db: Session,
    records: list[AcceptedRecord],
    *,
    limit: int = 4,
    total_budget_seconds: float = 10.0,
    per_request_timeout: float = 6.5,
    brief_context: dict[str, Any] | None = None,
    http_client: httpx.Client | None = None,
) -> dict[str, int]:
    cfg = resolve_llm_config()
    if not cfg["configured"] or not records or limit <= 0:
        return {"completed": 0, "failed": 0, "skipped_timeout": 0, "total": 0}

    record_ids = [r.id for r in records]
    completed_ids = set(
        db.scalars(
            select(AIInsight.accepted_record_id).where(
                AIInsight.accepted_record_id.in_(record_ids),
                AIInsight.status == "completed",
            )
        ).all()
    )
    pending = [r for r in records if r.id not in completed_ids]
    cohort = _select_top_cohort_records(pending, limit)
    if not cohort:
        return {"completed": 0, "failed": 0, "skipped_timeout": 0, "total": 0}

    source_ids = list({r.source_id for r in cohort})
    sources_by_id = {
        s.id: s for s in db.scalars(select(Source).where(Source.id.in_(source_ids))).all()
    }
    work_items: list[tuple[AcceptedRecord, list[dict[str, str]]]] = []
    for rec in cohort:
        src = sources_by_id.get(rec.source_id)
        sys_prompt = _build_system_prompt(
            src.domain_prompt if src else None, brief_context=brief_context
        )
        prompt_input = json.dumps({"url": rec.url, "payload": rec.payload}, ensure_ascii=False)
        work_items.append(
            (
                rec,
                [
                    {"role": "system", "content": sys_prompt},
                    {"role": "user", "content": prompt_input},
                ],
            )
        )

    deadline = time.monotonic() + max(0.5, total_budget_seconds)
    provider = cfg["provider"]
    default_model = cfg["model"]
    api_key = cfg["api_key"]
    counts = {"completed": 0, "failed": 0, "skipped_timeout": 0, "total": len(work_items)}

    if http_client is not None:
        for rec, messages in work_items:
            if deadline - time.monotonic() <= 0.25:
                counts["skipped_timeout"] += 1
                continue
            try:
                parsed, used_model = _fetch_structured_insight_bounded(
                    messages,
                    cfg=cfg,
                    deadline=deadline,
                    per_request_timeout=per_request_timeout,
                    http_client=http_client,
                )
                _upsert_insight_result(
                    db,
                    rec,
                    provider=provider,
                    default_model=default_model,
                    api_key=api_key,
                    parsed=parsed,
                    used_model=used_model,
                )
                counts["completed"] += 1
            except (TimeoutError, httpx.TimeoutException):
                counts["skipped_timeout"] += 1
            except Exception as exc:
                _upsert_insight_result(
                    db,
                    rec,
                    provider=provider,
                    default_model=default_model,
                    api_key=api_key,
                    error=exc,
                )
                counts["failed"] += 1
        db.commit()
        return counts

    executor = concurrent.futures.ThreadPoolExecutor(max_workers=min(4, len(work_items)))
    try:
        future_to_rec = {
            executor.submit(
                _fetch_structured_insight_bounded,
                messages,
                cfg=cfg,
                deadline=deadline,
                per_request_timeout=per_request_timeout,
                http_client=None,
            ): rec
            for rec, messages in work_items
        }
        wait_secs = max(0.1, deadline - time.monotonic())
        done, not_done = concurrent.futures.wait(future_to_rec.keys(), timeout=wait_secs)
        for fut in done:
            rec = future_to_rec[fut]
            try:
                parsed, used_model = fut.result()
                _upsert_insight_result(
                    db,
                    rec,
                    provider=provider,
                    default_model=default_model,
                    api_key=api_key,
                    parsed=parsed,
                    used_model=used_model,
                )
                counts["completed"] += 1
            except (TimeoutError, httpx.TimeoutException):
                counts["skipped_timeout"] += 1
            except Exception as exc:
                _upsert_insight_result(
                    db,
                    rec,
                    provider=provider,
                    default_model=default_model,
                    api_key=api_key,
                    error=exc,
                )
                counts["failed"] += 1
        counts["skipped_timeout"] += len(not_done)
        db.commit()
    finally:
        executor.shutdown(wait=False, cancel_futures=True)

    return counts
