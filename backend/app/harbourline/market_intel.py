from __future__ import annotations

import csv
import hashlib
import io
import json
import re
from statistics import median
from typing import Any

from app.core.live_discovery import parse_published_age_days


def canonical_creator_key(name: str | None) -> str:
    """Normalize a creator display name or handle into a canonical deduplication key."""
    cleaned = re.sub(r"\s+", " ", (name or "").strip().lstrip("@"))
    return cleaned.lower()

# Deterministic sponsor marker patterns:
# - Latin tokens use boundary guards so e.g. "address" or "promotion" don't falsely trigger "#ad".
# - CJK tokens match directly as substrings.
SPONSOR_MARKER_REGEXES: tuple[tuple[str, re.Pattern[str]], ...] = (
    ("#ad", re.compile(r"(?:^|[\s\W])#ad(?=$|[\s\W])", re.IGNORECASE)),
    ("sponsored", re.compile(r"\bsponsored\b", re.IGNORECASE)),
    ("sponsor", re.compile(r"\bsponsor\b", re.IGNORECASE)),
    ("promo", re.compile(r"\bpromo\b", re.IGNORECASE)),
    ("優惠碼", re.compile(r"優惠碼")),
    ("折扣碼", re.compile(r"折扣碼")),
    ("贊助", re.compile(r"贊助")),
    ("合作", re.compile(r"合作")),
)

# Canonical brand display names keyed by lowercase match token/domain.
KNOWN_SPONSOR_BRANDS: tuple[tuple[str, str, re.Pattern[str]], ...] = (
    ("klook", "Klook", re.compile(r"\bklook\b|klook\.com", re.IGNORECASE)),
    ("foodpanda", "foodpanda", re.compile(r"\bfoodpanda\b|foodpanda\.hk", re.IGNORECASE)),
    ("deliveroo", "Deliveroo", re.compile(r"\bdeliveroo\b|deliveroo\.hk", re.IGNORECASE)),
    ("sephora", "Sephora", re.compile(r"\bsephora\b|sephora\.hk", re.IGNORECASE)),
    ("yesstyle", "YesStyle", re.compile(r"\byesstyle\b|yesstyle\.com", re.IGNORECASE)),
    ("agoda", "Agoda", re.compile(r"\bagoda\b|agoda\.com", re.IGNORECASE)),
    ("shopee", "Shopee", re.compile(r"\bshopee\b|shopee\.", re.IGNORECASE)),
    ("hktvmall", "HKTVmall", re.compile(r"\bhktvmall\b|hktvmall\.com", re.IGNORECASE)),
    ("trip.com", "Trip.com", re.compile(r"trip\.com", re.IGNORECASE)),
)

# Recurring HK content/angle hook tokens scanned across scraped video titles.
CREATIVE_HOOK_TOKENS: tuple[tuple[str, re.Pattern[str]], ...] = (
    ("實測", re.compile(r"實測")),
    ("開箱", re.compile(r"開箱")),
    ("開餐", re.compile(r"開餐")),
    ("性價比", re.compile(r"性價比")),
    ("避雷", re.compile(r"避雷")),
    ("銅鑼灣", re.compile(r"銅鑼灣")),
    ("尖沙咀", re.compile(r"尖沙咀")),
    ("旺角", re.compile(r"旺角")),
    ("平價", re.compile(r"平價")),
    ("vlog", re.compile(r"\bvlog\b", re.IGNORECASE)),
    ("review", re.compile(r"\breview\b", re.IGNORECASE)),
    ("comparison", re.compile(r"\bcomparison\b", re.IGNORECASE)),
    ("budget", re.compile(r"\bbudget\b", re.IGNORECASE)),
    ("top", re.compile(r"\btop\b", re.IGNORECASE)),
    ("guide", re.compile(r"\bguide\b", re.IGNORECASE)),
)


def compute_creator_cpm(observed_views: int | None, quote_hkd: int | float | None) -> float | None:
    """Compute creator CPM in HKD when both views (> 0) and cost (> 0) exist."""
    if observed_views is None or quote_hkd is None:
        return None
    if observed_views <= 0 or quote_hkd <= 0:
        return None
    return round((float(quote_hkd) * 1000.0) / float(observed_views), 2)


def compute_cohort_median_cpm(creators: list[dict[str, Any]]) -> float | None:
    """Compute deterministic median CPM across creators with observed_views > 0 and cost > 0."""
    cpms: list[float] = []
    for creator in creators:
        cpm = compute_creator_cpm(
            creator.get("observed_views"),
            creator.get("quote_hkd"),
        )
        if cpm is not None and cpm > 0:
            cpms.append(cpm)
    if not cpms:
        return None
    return round(float(median(cpms)), 2)


def build_negotiation_script(
    *,
    creator_name: str,
    platform: str,
    observed_views: int | None,
    quoted_hkd: int | float | None,
    cohort_median_cpm_hkd: float | None,
    fair_value_min_hkd: int | None,
    fair_value_max_hkd: int | None,
    value_tier: str,
) -> dict[str, str]:
    """Generate deterministic EN/ZH negotiation scripts citing cohort CPM and fair range."""
    quoted_val = int(round(quoted_hkd)) if quoted_hkd and quoted_hkd > 0 else None
    quoted_str = f"HK${quoted_val:,}" if quoted_val is not None else "—"
    views_str = f"{int(observed_views):,}" if observed_views and observed_views > 0 else "—"

    if (
        cohort_median_cpm_hkd is not None
        and fair_value_min_hkd is not None
        and fair_value_max_hkd is not None
        and observed_views
        and observed_views > 0
    ):
        cpm_str = f"HK${cohort_median_cpm_hkd:,.2f}"
        fair_range_str = f"HK${fair_value_min_hkd:,}–HK${fair_value_max_hkd:,}"

        if value_tier == "overpriced":
            en = (
                f"Hi {creator_name}, based on our Hong Kong {platform} cohort median CPM of "
                f"{cpm_str} and your recent {views_str} observed views, the fair market range "
                f"is {fair_range_str} (compared to {quoted_str}). Could we align on a package "
                f"within {fair_range_str} or add usage rights / story cutdowns to bridge the gap?"
            )
            zh = (
                f"Hi {creator_name}，參考香港同類 {platform} 創作者嘅中位 CPM（{cpm_str}）"
                f"及你近期約 {views_str} 次觀看，合理市場報價區間為 {fair_range_str}"
                f"（現時報價為 {quoted_str}）。唔知可唔可以將合作方案調整至 {fair_range_str} 內，"
                f"或者加入 Story / 授權使用權以平衡整體性價比？"
            )
        elif value_tier == "undervalued":
            en = (
                f"Hi {creator_name}, your recent {views_str} views on {platform} offer strong "
                f"value at {quoted_str} versus the cohort median CPM of {cpm_str} "
                f"(target fair range {fair_range_str}). We would like to fast-track booking your "
                f"rate card and lock in a campaign slot this month."
            )
            zh = (
                f"Hi {creator_name}，對比同類 {platform} 創作者中位 CPM（{cpm_str}，"
                f"合理報價區間 {fair_range_str}），你近期 {views_str} 次觀看配 {quoted_str} 報價"
                f"性價比非常出色。我哋想優先確認檔期並鎖定今期正式報價合作。"
            )
        else:
            en = (
                f"Hi {creator_name}, your {quoted_str} rate aligns with our {platform} cohort "
                f"median CPM of {cpm_str} (fair range {fair_range_str} at {views_str} views). "
                f"Please share your firm rate card and availability so we can confirm deliverables."
            )
            zh = (
                f"Hi {creator_name}，你嘅 {quoted_str} 報價符合同類 {platform} 創作者中位 CPM"
                f"（{cpm_str}，以 {views_str} 次觀看計合理區間為 {fair_range_str}）。"
                f"歡迎回覆正式報價單及近期檔期，我哋可以即時安排合作細節。"
            )
        return {"en": en, "zh": zh}

    cpm_note_en = (
        f"cohort median CPM of HK${cohort_median_cpm_hkd:,.2f}"
        if cohort_median_cpm_hkd is not None
        else "verified recent 30-day HK view metrics"
    )
    cpm_note_zh = (
        f"同類中位 CPM（HK${cohort_median_cpm_hkd:,.2f}）"
        if cohort_median_cpm_hkd is not None
        else "近 30 日香港真實觀看數據"
    )
    return {
        "en": (
            f"Hi {creator_name}, before confirming a firm fee ({quoted_str}) for {platform}, "
            f"please share your recent 30-day median views and HK audience % so we can benchmark "
            f"against our {cpm_note_en}."
        ),
        "zh": (
            f"Hi {creator_name}，喺確認 {platform} 正式報價（{quoted_str}）前，"
            f"麻煩提供近 30 日觀看中位數及香港受眾佔比，方便我哋對照 {cpm_note_zh} 作最終定案。"
        ),
    }


def evaluate_creator_fair_rate(
    *,
    creator_name: str,
    platform: str,
    observed_views: int | None,
    quote_hkd: int | float | None,
    cohort_median_cpm_hkd: float | None,
) -> dict[str, Any]:
    """Compute creator CPM, fair market range, delta %, tier, and negotiation proof scripts."""
    creator_cpm = compute_creator_cpm(observed_views, quote_hkd)
    if (
        observed_views is None
        or observed_views <= 0
        or quote_hkd is None
        or quote_hkd <= 0
        or cohort_median_cpm_hkd is None
        or cohort_median_cpm_hkd <= 0
    ):
        script = build_negotiation_script(
            creator_name=creator_name,
            platform=platform,
            observed_views=observed_views,
            quoted_hkd=quote_hkd,
            cohort_median_cpm_hkd=cohort_median_cpm_hkd,
            fair_value_min_hkd=None,
            fair_value_max_hkd=None,
            value_tier="unknown",
        )
        return {
            "creator_cpm_hkd": creator_cpm,
            "fair_value_min_hkd": None,
            "fair_value_max_hkd": None,
            "market_delta_pct": None,
            "value_tier": "unknown",
            "negotiation_script": script,
        }

    fair_mid = (float(observed_views) / 1000.0) * float(cohort_median_cpm_hkd)
    fair_min = max(1, int(round(fair_mid * 0.85)))
    fair_max = max(fair_min, int(round(fair_mid * 1.20)))
    delta_pct = round(((float(quote_hkd) - fair_mid) / fair_mid) * 100.0, 1)

    if delta_pct <= -15.0:
        tier = "undervalued"
    elif delta_pct <= 20.0:
        tier = "fair"
    else:
        tier = "overpriced"

    script = build_negotiation_script(
        creator_name=creator_name,
        platform=platform,
        observed_views=observed_views,
        quoted_hkd=quote_hkd,
        cohort_median_cpm_hkd=cohort_median_cpm_hkd,
        fair_value_min_hkd=fair_min,
        fair_value_max_hkd=fair_max,
        value_tier=tier,
    )
    return {
        "creator_cpm_hkd": creator_cpm,
        "fair_value_min_hkd": fair_min,
        "fair_value_max_hkd": fair_max,
        "market_delta_pct": delta_pct,
        "value_tier": tier,
        "negotiation_script": script,
    }


def _scan_text_for_sponsorship(text: str) -> tuple[bool, list[str]]:
    """Return (has_sponsor_signal, matched_brands) for a single text blob."""
    if not text:
        return False, []
    has_marker = any(pattern.search(text) for _, pattern in SPONSOR_MARKER_REGEXES)
    brands: list[str] = []
    for _, display_name, pattern in KNOWN_SPONSOR_BRANDS:
        if pattern.search(text):
            brands.append(display_name)
    return (has_marker or bool(brands)), brands


def evaluate_creator_ad_fatigue(
    *,
    videos: list[dict[str, Any]] | None,
    bio_snippets: list[str] | None = None,
    rationale: str | None = None,
    extra_urls: list[str] | None = None,
) -> dict[str, Any]:
    """Deterministically detect sponsor markers/brands and compute 0..100 ad saturation %."""
    video_list = [v for v in (videos or []) if isinstance(v, dict)]
    sponsored_videos = 0
    detected_brands_set: set[str] = set()

    for vid in video_list:
        blob = " ".join(
            str(vid.get(k) or "")
            for k in ("title", "url", "description", "snippet", "summary")
        ).strip()
        is_spon, brands = _scan_text_for_sponsorship(blob)
        if is_spon:
            sponsored_videos += 1
            detected_brands_set.update(brands)

    aux_texts: list[str] = []
    if bio_snippets:
        aux_texts.extend(str(s) for s in bio_snippets if s)
    if rationale:
        aux_texts.append(str(rationale))
    if extra_urls:
        aux_texts.extend(str(u) for u in extra_urls if u)

    aux_has_sponsor = False
    for txt in aux_texts:
        is_spon, brands = _scan_text_for_sponsorship(txt)
        if is_spon:
            aux_has_sponsor = True
            detected_brands_set.update(brands)

    if video_list:
        raw_pct = (sponsored_videos / len(video_list)) * 100.0
        if aux_has_sponsor:
            raw_pct += 15.0
        ad_saturation_pct = max(0, min(100, int(round(raw_pct))))
    elif aux_has_sponsor:
        ad_saturation_pct = max(0, min(100, 25 + 10 * max(0, len(detected_brands_set) - 1)))
    else:
        ad_saturation_pct = 0

    if ad_saturation_pct <= 20:
        fatigue_tier = "clean"
    elif ad_saturation_pct <= 45:
        fatigue_tier = "moderate"
    else:
        fatigue_tier = "saturated"

    return {
        "ad_saturation_pct": ad_saturation_pct,
        "ad_fatigue_tier": fatigue_tier,
        "detected_brands": sorted(detected_brands_set),
    }


def _sort_videos_newest_first(videos: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Sort videos newest first via published_at age; fall back to original order."""
    indexed: list[tuple[int, float | None, dict[str, Any]]] = []
    for idx, vid in enumerate(videos):
        age_days = parse_published_age_days(vid.get("published_at"))
        indexed.append((idx, age_days, vid))

    has_any_age = any(age is not None for _, age, _ in indexed)
    if not has_any_age:
        return [vid for _, _, vid in indexed]

    indexed.sort(
        key=lambda item: (item[1] is None, item[1] if item[1] is not None else 0.0, item[0])
    )
    return [vid for _, _, vid in indexed]


def evaluate_creator_momentum(videos: list[dict[str, Any]] | None) -> dict[str, Any]:
    """Compute recent-vs-older half momentum % and zero-division-safe views_per_day."""
    clean_videos = [v for v in (videos or []) if isinstance(v, dict)]
    if not clean_videos:
        return {
            "momentum_pct": None,
            "momentum_label": "insufficient_history",
            "views_per_day": None,
        }

    ordered = _sort_videos_newest_first(clean_videos)
    positive_videos = [
        v for v in ordered if isinstance(v.get("views"), int) and int(v["views"]) > 0
    ]

    velocity_samples: list[float] = []
    for vid in positive_videos:
        age_days = parse_published_age_days(vid.get("published_at"))
        if age_days is not None:
            velocity_samples.append(float(vid["views"]) / max(1.0, age_days))
    views_per_day = round(float(median(velocity_samples)), 1) if velocity_samples else None

    if len(positive_videos) < 4:
        return {
            "momentum_pct": None,
            "momentum_label": "insufficient_history",
            "views_per_day": views_per_day,
        }

    mid = len(positive_videos) // 2
    recent_half = positive_videos[:mid]
    older_half = positive_videos[mid:]
    recent_avg = sum(int(v["views"]) for v in recent_half) / len(recent_half)
    older_avg = sum(int(v["views"]) for v in older_half) / len(older_half)

    momentum_pct = round(((recent_avg - older_avg) / older_avg) * 100.0, 1)
    if momentum_pct >= 25.0:
        label = "rising_star"
    elif momentum_pct <= -25.0:
        label = "declining"
    else:
        label = "steady"

    return {
        "momentum_pct": momentum_pct,
        "momentum_label": label,
        "views_per_day": views_per_day,
    }


def extract_winning_hooks(
    videos: list[dict[str, Any]],
    *,
    min_lift: float = 1.1,
    min_video_count: int = 2,
    limit: int = 8,
) -> list[dict[str, Any]]:
    """Scan scraped video titles for recurring HK creative tokens with >=1.1x cohort lift."""
    seen_keys: set[str] = set()
    unique_videos: list[dict[str, Any]] = []
    for vid in videos:
        if not isinstance(vid, dict):
            continue
        title = str(vid.get("title") or "").strip()
        views = vid.get("views")
        if not title or not isinstance(views, int) or views <= 0:
            continue
        dedup_key = str(vid.get("url") or "").strip() or title.lower()
        if dedup_key in seen_keys:
            continue
        seen_keys.add(dedup_key)
        unique_videos.append({"title": title, "views": views})

    if not unique_videos:
        return []

    cohort_median = float(median(v["views"] for v in unique_videos))
    if cohort_median <= 0:
        return []

    effective_min_count = min_video_count if len(unique_videos) >= 4 else 1
    hooks: list[dict[str, Any]] = []
    for token, pattern in CREATIVE_HOOK_TOKENS:
        matched_views = [v["views"] for v in unique_videos if pattern.search(v["title"])]
        if len(matched_views) < effective_min_count:
            continue
        avg_views = round(sum(matched_views) / len(matched_views), 1)
        lift = round(avg_views / cohort_median, 2)
        if lift >= min_lift:
            hooks.append(
                {
                    "hook": token,
                    "video_count": len(matched_views),
                    "avg_views": int(round(avg_views)),
                    "lift_multiplier": lift,
                }
            )

    hooks.sort(key=lambda h: (-h["lift_multiplier"], -h["video_count"], h["hook"]))
    return hooks[:limit]


def _collect_creator_bio_and_urls(
    creator: dict[str, Any],
    records_for_creator: list[Any],
) -> tuple[list[str], list[str], str | None]:
    """Gather scraped bio snippets, rationale, URLs, and SHA-256 provenance for a creator."""
    bio_snippets: list[str] = []
    extra_urls: list[str] = []

    ai_ins = creator.get("ai_insight")
    if isinstance(ai_ins, dict):
        if ai_ins.get("summary"):
            bio_snippets.append(str(ai_ins["summary"]))
        if ai_ins.get("brand_fit_notes"):
            bio_snippets.append(str(ai_ins["brand_fit_notes"]))

    social_profiles = creator.get("social_profiles")
    if isinstance(social_profiles, dict):
        for prof in social_profiles.values():
            if isinstance(prof, dict):
                if prof.get("snippet"):
                    bio_snippets.append(str(prof["snippet"]))
                if prof.get("title"):
                    bio_snippets.append(str(prof["title"]))
                if prof.get("url"):
                    extra_urls.append(str(prof["url"]))

    social_links = creator.get("social_links")
    if isinstance(social_links, dict):
        for link in social_links.values():
            if link:
                extra_urls.append(str(link))

    if creator.get("sample_url"):
        extra_urls.append(str(creator["sample_url"]))

    for rec in records_for_creator:
        payload = getattr(rec, "payload", None)
        if not isinstance(payload, dict):
            continue
        for field in ("bio_snippets", "bio", "snippet", "summary", "rationale", "description"):
            val = payload.get(field)
            if isinstance(val, list):
                bio_snippets.extend(str(item) for item in val if item)
            elif isinstance(val, str) and val.strip():
                bio_snippets.append(val.strip())
        rec_url = getattr(rec, "url", None)
        if rec_url:
            extra_urls.append(str(rec_url))

    rationale_val = creator.get("rationale")
    return bio_snippets, extra_urls, (str(rationale_val) if rationale_val else None)


def _resolve_record_sha256(
    rec: Any,
    evidence_hashes_by_id: dict[str, str] | None,
) -> str:
    """Resolve the SHA-256 provenance hash for an AcceptedRecord."""
    raw_ev_id = getattr(rec, "raw_evidence_id", None)
    if evidence_hashes_by_id and raw_ev_id and raw_ev_id in evidence_hashes_by_id:
        candidate = str(evidence_hashes_by_id[raw_ev_id]).strip()
        if len(candidate) == 64:
            return candidate
    cfg_hash = getattr(rec, "config_hash", None)
    if isinstance(cfg_hash, str) and len(cfg_hash.strip()) == 64:
        return cfg_hash.strip()
    payload = getattr(rec, "payload", {})
    canonical = json.dumps(
        {"url": getattr(rec, "url", ""), "payload": payload},
        sort_keys=True,
        ensure_ascii=False,
        default=str,
    )
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


def build_market_intelligence(
    *,
    kol_candidates: list[dict[str, Any]],
    records: list[Any],
    evidence_hashes_by_id: dict[str, str] | None = None,
) -> tuple[dict[str, Any], dict[str, dict[str, Any]]]:
    """Compute run-level Track A market intelligence and per-creator intel objects.

    Returns `(market_intelligence_summary, intel_by_creator_name)`.
    Pure deterministic Python — zero LLM calls, never touches `optimize_budget_dp`.
    """
    records_by_id: dict[str, Any] = {}
    records_by_creator_key: dict[str, list[Any]] = {}
    all_hashes: set[str] = set()

    for rec in records:
        rec_id = getattr(rec, "id", None)
        if rec_id:
            records_by_id[str(rec_id)] = rec
        payload = getattr(rec, "payload", None)
        if isinstance(payload, dict):
            cname = canonical_creator_key(str(payload.get("creator") or ""))
            if cname:
                records_by_creator_key.setdefault(cname, []).append(rec)
        all_hashes.add(_resolve_record_sha256(rec, evidence_hashes_by_id))

    cohort_median_cpm = compute_cohort_median_cpm(kol_candidates)

    intel_by_creator: dict[str, dict[str, Any]] = {}
    brand_to_creators: dict[str, list[str]] = {}
    all_run_videos: list[dict[str, Any]] = []
    seen_video_keys: set[str] = set()

    value_summary = {
        "undervalued_count": 0,
        "fair_count": 0,
        "overpriced_count": 0,
        "unknown_count": 0,
        "rising_star_count": 0,
        "declining_count": 0,
        "saturated_count": 0,
    }

    for creator in kol_candidates:
        creator_name = str(creator.get("creator_name") or "Unknown Creator")
        platform = str(creator.get("platform") or "YouTube")
        observed_views = creator.get("observed_views")
        quote_hkd = creator.get("quote_hkd")

        # Gather all scraped videos for this creator (both all_videos and recent_videos if passed)
        raw_videos: list[dict[str, Any]] = []
        for field in ("all_videos", "recent_videos"):
            vlist = creator.get(field)
            if isinstance(vlist, list):
                raw_videos.extend(v for v in vlist if isinstance(v, dict))

        matched_records = list(
            records_by_creator_key.get(canonical_creator_key(creator_name), [])
        )
        primary_rec_id = creator.get("record_id")
        if primary_rec_id and str(primary_rec_id) in records_by_id:
            prim = records_by_id[str(primary_rec_id)]
            if prim not in matched_records:
                matched_records.insert(0, prim)

        for rec in matched_records:
            payload = getattr(rec, "payload", None)
            if isinstance(payload, dict) and isinstance(payload.get("recent_videos"), list):
                raw_videos.extend(v for v in payload["recent_videos"] if isinstance(v, dict))

        # Deduplicate creator videos while preserving order
        creator_videos: list[dict[str, Any]] = []
        seen_c_vids: set[str] = set()
        for vid in raw_videos:
            vkey = str(vid.get("url") or "").strip() or str(vid.get("title") or "").strip().lower()
            if not vkey or vkey in seen_c_vids:
                continue
            seen_c_vids.add(vkey)
            creator_videos.append(vid)

            global_vkey = f"{creator_name.lower()}::{vkey}"
            if global_vkey not in seen_video_keys:
                seen_video_keys.add(global_vkey)
                all_run_videos.append(vid)

        if not creator_videos and creator.get("sample_title"):
            fallback_vid = {
                "title": creator.get("sample_title"),
                "url": creator.get("sample_url") or "",
                "views": observed_views,
                "published_at": creator.get("published_at"),
            }
            creator_videos.append(fallback_vid)
            gkey = f"{creator_name.lower()}::{fallback_vid['url'] or fallback_vid['title']}"
            if gkey not in seen_video_keys:
                seen_video_keys.add(gkey)
                all_run_videos.append(fallback_vid)

        fair_rate = evaluate_creator_fair_rate(
            creator_name=creator_name,
            platform=platform,
            observed_views=observed_views,
            quote_hkd=quote_hkd,
            cohort_median_cpm_hkd=cohort_median_cpm,
        )
        bio_snippets, extra_urls, rationale_txt = _collect_creator_bio_and_urls(
            creator, matched_records
        )
        ad_fatigue = evaluate_creator_ad_fatigue(
            videos=creator_videos,
            bio_snippets=bio_snippets,
            rationale=rationale_txt,
            extra_urls=extra_urls,
        )
        momentum = evaluate_creator_momentum(creator_videos)

        prov_sha256: str | None = None
        if matched_records:
            prov_sha256 = _resolve_record_sha256(matched_records[0], evidence_hashes_by_id)
        elif creator.get("raw_evidence_id") and evidence_hashes_by_id:
            prov_sha256 = evidence_hashes_by_id.get(str(creator["raw_evidence_id"]))

        intel_obj = {
            **fair_rate,
            **ad_fatigue,
            **momentum,
            "provenance_sha256": prov_sha256,
        }
        intel_by_creator[creator_name] = intel_obj

        tier = fair_rate["value_tier"]
        if tier == "undervalued":
            value_summary["undervalued_count"] += 1
        elif tier == "fair":
            value_summary["fair_count"] += 1
        elif tier == "overpriced":
            value_summary["overpriced_count"] += 1
        else:
            value_summary["unknown_count"] += 1

        if momentum["momentum_label"] == "rising_star":
            value_summary["rising_star_count"] += 1
        elif momentum["momentum_label"] == "declining":
            value_summary["declining_count"] += 1

        if ad_fatigue["ad_fatigue_tier"] == "saturated":
            value_summary["saturated_count"] += 1

        for brand in ad_fatigue["detected_brands"]:
            lst = brand_to_creators.setdefault(brand, [])
            if creator_name not in lst:
                lst.append(creator_name)

    competitor_radar = [
        {
            "brand": brand,
            "creator_count": len(names),
            "sample_creators": names[:5],
        }
        for brand, names in sorted(
            brand_to_creators.items(),
            key=lambda kv: (-len(kv[1]), kv[0]),
        )
    ][:10]

    winning_hooks = extract_winning_hooks(all_run_videos)

    summary = {
        "cohort_median_cpm_hkd": cohort_median_cpm,
        "scraped_video_count": len(all_run_videos),
        "scraped_creator_count": len(kol_candidates),
        "raw_evidence_hashes": sorted(all_hashes),
        "competitor_radar": competitor_radar,
        "winning_hooks": winning_hooks,
        "value_summary": value_summary,
    }
    return summary, intel_by_creator


def _fmt_dash(val: Any) -> str:
    """Format None/missing metrics honestly as em dash for CSV output."""
    if val is None or val == "":
        return "—"
    return str(val)


def build_market_intel_datapack_payload(
    *,
    run_id: str,
    report: dict[str, Any],
    exported_at: str,
) -> dict[str, Any]:
    """Assemble structured Track A Market Intelligence Data Pack JSON payload."""
    query = report.get("query") or {}
    market_intel = report.get("market_intelligence") or {}
    kols = report.get("kol_recommendations") or []
    creators: list[dict[str, Any]] = []
    for k in kols:
        intel = k.get("intel") or {}
        creators.append(
            {
                "creator_name": k.get("creator_name"),
                "platform": k.get("platform"),
                "observed_views": k.get("observed_views"),
                "quote_hkd": k.get("quote_hkd"),
                "pricing_basis": k.get("pricing_basis"),
                "creator_cpm_hkd": intel.get("creator_cpm_hkd"),
                "fair_value_min_hkd": intel.get("fair_value_min_hkd"),
                "fair_value_max_hkd": intel.get("fair_value_max_hkd"),
                "market_delta_pct": intel.get("market_delta_pct"),
                "value_tier": intel.get("value_tier", "unknown"),
                "momentum_pct": intel.get("momentum_pct"),
                "momentum_label": intel.get("momentum_label", "insufficient_history"),
                "views_per_day": intel.get("views_per_day"),
                "ad_saturation_pct": intel.get("ad_saturation_pct"),
                "ad_fatigue_tier": intel.get("ad_fatigue_tier"),
                "detected_brands": list(intel.get("detected_brands") or []),
                "provenance_sha256": intel.get("provenance_sha256"),
                "raw_evidence_id": k.get("raw_evidence_id"),
            }
        )
    return {
        "datapack_version": "1.0",
        "track": "Track A (Public Scraped Market Intelligence)",
        "run_id": run_id,
        "keyword": query.get("keyword"),
        "sector": query.get("sector"),
        "exported_at": exported_at,
        "market_intelligence": market_intel,
        "creators": creators,
    }


def render_market_intel_datapack_csv(report: dict[str, Any]) -> bytes:
    """Render UTF-8 BOM CSV bytes containing all scraped creator market intelligence."""
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(
        [
            "creator_name",
            "platform",
            "observed_views",
            "cost_hkd",
            "pricing_basis",
            "creator_cpm_hkd",
            "fair_value_min_hkd",
            "fair_value_max_hkd",
            "market_delta_pct",
            "value_tier",
            "momentum_pct",
            "momentum_label",
            "views_per_day",
            "ad_saturation_pct",
            "ad_fatigue_tier",
            "detected_brands",
            "provenance_sha256",
            "raw_evidence_id",
        ]
    )
    for k in report.get("kol_recommendations") or []:
        intel = k.get("intel") or {}
        brands = intel.get("detected_brands") or []
        writer.writerow(
            [
                _fmt_dash(k.get("creator_name")),
                _fmt_dash(k.get("platform")),
                _fmt_dash(k.get("observed_views")),
                _fmt_dash(k.get("quote_hkd")),
                _fmt_dash(k.get("pricing_basis")),
                _fmt_dash(intel.get("creator_cpm_hkd")),
                _fmt_dash(intel.get("fair_value_min_hkd")),
                _fmt_dash(intel.get("fair_value_max_hkd")),
                _fmt_dash(intel.get("market_delta_pct")),
                _fmt_dash(intel.get("value_tier")),
                _fmt_dash(intel.get("momentum_pct")),
                _fmt_dash(intel.get("momentum_label")),
                _fmt_dash(intel.get("views_per_day")),
                _fmt_dash(intel.get("ad_saturation_pct")),
                _fmt_dash(intel.get("ad_fatigue_tier")),
                ", ".join(str(b) for b in brands) if brands else "—",
                _fmt_dash(intel.get("provenance_sha256")),
                _fmt_dash(k.get("raw_evidence_id")),
            ]
        )
    return ("\ufeff" + buf.getvalue()).encode("utf-8")
