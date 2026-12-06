import html
import math
from statistics import median
from typing import Any

from app.harbourline.optimizer import (
    EligiblePlacement,
    compute_scenario_metrics,
    optimize_budget_dp,
)
from app.models import AcceptedRecord, AIInsight, CommercialEvidence, utcnow

SECTOR_BENCHMARKS: dict[str, dict[str, Any]] = {
    "Dining": {
        "cpm_hkd": 180,
        "base_ctr": 0.018,
        "base_cvr": 0.032,
        "avg_order_hkd": 280.0,
        "margin": 0.55,
        "best_platform": "YouTube",
        "formats": ["Dedicated Cantonese Food Review (8–12 min)", "Neighbourhood Top-5 Tour"],
    },
    "Skincare": {
        "cpm_hkd": 240,
        "base_ctr": 0.016,
        "base_cvr": 0.028,
        "avg_order_hkd": 420.0,
        "margin": 0.65,
        "best_platform": "Instagram",
        "formats": ["Before/After Wear-Test Reel (45–60s)", "Humid HK Routine Breakdown"],
    },
    "Tech": {
        "cpm_hkd": 260,
        "base_ctr": 0.022,
        "base_cvr": 0.022,
        "avg_order_hkd": 1200.0,
        "margin": 0.40,
        "best_platform": "YouTube",
        "formats": ["Hands-On Unboxing & Benchmark Video", "Real-World Comparison"],
    },
    "Fashion": {
        "cpm_hkd": 210,
        "base_ctr": 0.015,
        "base_cvr": 0.025,
        "avg_order_hkd": 650.0,
        "margin": 0.60,
        "best_platform": "Instagram",
        "formats": ["Lookbook & Styling Reels", "Seasonal Try-On Haul"],
    },
    "Fitness": {
        "cpm_hkd": 195,
        "base_ctr": 0.017,
        "base_cvr": 0.026,
        "avg_order_hkd": 500.0,
        "margin": 0.58,
        "best_platform": "YouTube",
        "formats": ["30-Day Challenge Vlog", "Beginner Routine Integration"],
    },
    "Travel": {
        "cpm_hkd": 200,
        "base_ctr": 0.019,
        "base_cvr": 0.020,
        "avg_order_hkd": 1500.0,
        "margin": 0.45,
        "best_platform": "YouTube",
        "formats": ["Full Itinerary Vlog", "Weekend Getaway Guide"],
    },
}


def compute_payback_scenario(
    *,
    label: str,
    impressions: int,
    ctr: float,
    cvr: float,
    value_per_conversion_hkd: float,
    spend_hkd: float,
    contribution_margin: float,
    campaign_window_days: int = 30,
) -> dict[str, Any]:
    base = compute_scenario_metrics(
        impressions=impressions,
        ctr=ctr,
        cvr=cvr,
        value_per_conversion_hkd=value_per_conversion_hkd,
        spend_hkd=spend_hkd,
        contribution_margin=contribution_margin,
    )
    contribution_profit = base["attributed_revenue_hkd"] * contribution_margin
    payback_days: int | None = None
    payback_weeks: float | None = None
    if spend_hkd > 0 and contribution_profit > 0:
        daily_profit = contribution_profit / campaign_window_days
        est_days = math.ceil(spend_hkd / daily_profit)
        if est_days <= 180:
            payback_days = est_days
            payback_weeks = round(est_days / 7.0, 1)

    return {
        "label": label,
        **base,
        "contribution_profit_hkd": round(contribution_profit, 2),
        "payback_days": payback_days,
        "payback_weeks": payback_weeks,
        "breaks_even_in_window": payback_days is not None and payback_days <= campaign_window_days,
    }


def build_platform_matrix(sector: str, goal: str, budget_hkd: int) -> list[dict[str, Any]]:
    bench = SECTOR_BENCHMARKS.get(sector, SECTOR_BENCHMARKS["Dining"])
    yt_score = 92 if bench["best_platform"] == "YouTube" or goal == "conversions" else 84
    ig_score = 91 if bench["best_platform"] == "Instagram" or goal == "awareness" else 83
    th_score = 86 if goal == "store_visits" or budget_hkd <= 15000 else 78

    platforms = [
        {
            "platform": "YouTube",
            "fit_score": yt_score,
            "est_cpm_hkd": bench["cpm_hkd"],
            "est_ctr_pct": round(bench["base_ctr"] * 100, 2),
            "strength": "High-intent long-form reviews & evergreen HK search discovery",
            "recommended_for": "Detailed demos, store visits, and trust-heavy conversions",
        },
        {
            "platform": "Instagram Reels",
            "fit_score": ig_score,
            "est_cpm_hkd": int(bench["cpm_hkd"] * 0.92),
            "est_ctr_pct": round(bench["base_ctr"] * 88, 2),
            "strength": "Visual impulse discovery & high Cantonese lifestyle engagement",
            "recommended_for": "Skincare, dining visuals, and rapid brand awareness",
        },
        {
            "platform": "Threads / Xiaohongshu",
            "fit_score": th_score,
            "est_cpm_hkd": int(bench["cpm_hkd"] * 0.72),
            "est_ctr_pct": round(bench["base_ctr"] * 105, 2),
            "strength": "Low-cost word-of-mouth seeding & HK/GBA local search intent",
            "recommended_for": "Budget-efficient testing and neighbourhood store traffic",
        },
    ]
    platforms.sort(key=lambda p: p["fit_score"], reverse=True)
    return platforms


def estimate_kol_quote_hkd(views: int | None, cpm_hkd: int) -> int:
    effective_views = max(8_000, views or 18_000)
    raw = (effective_views / 1000.0) * cpm_hkd
    rounded = int(round(raw / 500.0) * 500)
    return max(3_000, min(rounded, 80_000))


def build_decision_report(
    *,
    sector: str,
    keyword: str,
    goal: str,
    language: str,
    budget_hkd: int,
    records: list[AcceptedRecord],
    insights_by_record: dict[str, AIInsight],
    track_b_rows: list[CommercialEvidence],
    linked_job_id: str,
    ai_configured: bool,
) -> dict[str, Any]:
    bench = SECTOR_BENCHMARKS.get(sector, SECTOR_BENCHMARKS["Dining"])
    cpm_hkd = int(bench["cpm_hkd"])
    now = utcnow()

    valid_track_b_by_creator: dict[str, CommercialEvidence] = {}
    for tb in track_b_rows:
        valid_until = tb.valid_until
        if valid_until.tzinfo is None:
            valid_until = valid_until.replace(tzinfo=now.tzinfo)
        if (
            tb.withdrawn_at is None
            and valid_until > now
            and tb.verified_linkage
            and tb.quote_type == "firm"
        ):
            valid_track_b_by_creator.setdefault(tb.creator_name.lower(), tb)

    kol_records = [r for r in records if r.payload.get("platform") != "HK Web / Editorial"]
    editorial_records = [r for r in records if r.payload.get("platform") == "HK Web / Editorial"]

    creator_map: dict[str, dict[str, Any]] = {}
    for rec in kol_records:
        creator_name = str(rec.payload.get("creator") or "Unknown Creator").strip()
        key = creator_name.lower()
        views = rec.payload.get("views")
        views_int = int(views) if isinstance(views, int) else None
        ins = insights_by_record.get(rec.id)

        entry = creator_map.get(key)
        if entry is None:
            tb = valid_track_b_by_creator.get(key)
            quote_hkd = (
                tb.quote_hkd
                if (tb and tb.quote_hkd)
                else estimate_kol_quote_hkd(views_int, cpm_hkd)
            )
            pricing_basis = "verified_track_b" if tb else "market_estimate"
            hk_share = tb.hk_audience_share if (tb and tb.hk_audience_share) else 0.80
            ir = tb.interaction_rate if (tb and tb.interaction_rate) else 0.045

            creator_map[key] = {
                "creator_name": creator_name,
                "platform": str(rec.payload.get("platform") or "YouTube"),
                "sample_title": str(rec.payload.get("title") or ""),
                "sample_url": rec.url,
                "published_at": rec.payload.get("published_at"),
                "observed_views": views_int,
                "videos_found": 1,
                "quote_hkd": quote_hkd,
                "pricing_basis": pricing_basis,
                "track_b_reference": tb.source_reference if tb else None,
                "hk_audience_share": hk_share,
                "interaction_rate": ir,
                "raw_evidence_id": rec.raw_evidence_id,
                "record_id": rec.id,
                "ai_insight": (
                    {
                        "status": ins.status,
                        "summary": ins.summary,
                        "brand_fit_notes": ins.brand_fit_notes,
                        "hk_relevance_score": ins.hk_relevance_score,
                        "creator_style": ins.creator_style,
                        "topics": ins.topics,
                        "risk_flags": ins.risk_flags,
                    }
                    if ins and ins.status == "completed"
                    else None
                ),
                "recommended_format": bench["formats"][0],
            }
        else:
            entry["videos_found"] += 1
            if views_int is not None and (
                entry["observed_views"] is None or views_int > entry["observed_views"]
            ):
                entry["observed_views"] = views_int
                if entry["pricing_basis"] == "market_estimate":
                    entry["quote_hkd"] = estimate_kol_quote_hkd(views_int, cpm_hkd)

    kol_candidates = sorted(
        creator_map.values(),
        key=lambda c: (
            1 if c["pricing_basis"] == "verified_track_b" else 0,
            c["observed_views"] or 0,
        ),
        reverse=True,
    )

    placements = [
        EligiblePlacement(
            evidence_id=c["record_id"],
            creator_name=c["creator_name"],
            platform=c["platform"],
            deliverable=c["recommended_format"],
            quote_hkd=int(c["quote_hkd"]),
            median_views=max(8_000, c["observed_views"] or 18_000),
            hk_audience_share=float(c["hk_audience_share"]),
            interaction_rate=float(c["interaction_rate"]),
            utility=round(
                max(8_000, c["observed_views"] or 18_000)
                * float(c["hk_audience_share"])
                * (1.0 + float(c["interaction_rate"])),
                2,
            ),
            source_reference=(
                c["track_b_reference"] or f"HK Market CPM Estimate (HK${cpm_hkd}/1k views)"
            ),
        )
        for c in kol_candidates
    ]

    test_budget_hkd = max(3_000, int(round(budget_hkd * 0.6 / 500.0) * 500))
    full_plan = optimize_budget_dp(placements, budget_hkd, max_creators=5)
    test_plan = optimize_budget_dp(placements, test_budget_hkd, max_creators=3)

    est_impressions = full_plan["estimated_impressions"]
    allocated_spend = float(full_plan["total_allocated_hkd"])

    scenarios = {
        "conservative": compute_payback_scenario(
            label="Conservative",
            impressions=est_impressions,
            ctr=bench["base_ctr"] * 0.7,
            cvr=bench["base_cvr"] * 0.75,
            value_per_conversion_hkd=bench["avg_order_hkd"],
            spend_hkd=allocated_spend,
            contribution_margin=bench["margin"],
        ),
        "base": compute_payback_scenario(
            label="Base (Expected)",
            impressions=est_impressions,
            ctr=bench["base_ctr"],
            cvr=bench["base_cvr"],
            value_per_conversion_hkd=bench["avg_order_hkd"],
            spend_hkd=allocated_spend,
            contribution_margin=bench["margin"],
        ),
        "optimistic": compute_payback_scenario(
            label="Optimistic",
            impressions=est_impressions,
            ctr=bench["base_ctr"] * 1.35,
            cvr=bench["base_cvr"] * 1.25,
            value_per_conversion_hkd=bench["avg_order_hkd"],
            spend_hkd=allocated_spend,
            contribution_margin=bench["margin"],
        ),
    }

    views_list = [c["observed_views"] for c in kol_candidates if c["observed_views"]]
    median_views = int(median(views_list)) if views_list else None
    platform_matrix = build_platform_matrix(sector, goal, budget_hkd)
    top_platform = platform_matrix[0]["platform"]

    scale_rem = max(0, full_plan["total_allocated_hkd"] - test_plan["total_allocated_hkd"])
    launch_timeline = [
        {
            "week": "Week 1",
            "phase": "Outreach & Quote Lock",
            "action": (
                f"Confirm firm quotes (Track B) with top {min(3, len(full_plan['selected']))} "
                f"selected {top_platform} KOLs and finalize Cantonese creative brief."
            ),
            "budget_share_pct": 0,
        },
        {
            "week": "Week 2",
            "phase": "Test Wave Launch",
            "action": (
                f"Deploy Test Budget (HK${test_plan['total_allocated_hkd']:,}) across "
                f"{len(test_plan['selected'])} priority creator(s) with UTM / promo code tracking."
            ),
            "budget_share_pct": 60,
        },
        {
            "week": "Week 3",
            "phase": "Performance Readout & Optimization",
            "action": (
                "Compare observed CTR/CVR against Base Scenario; "
                "pause underperforming hooks."
            ),
            "budget_share_pct": 0,
        },
        {
            "week": "Week 4",
            "phase": "Scale Winner & Payback Tracking",
            "action": (
                f"Allocate remaining HK${scale_rem:,} "
                "to top-converting KOLs and whitelist winning clips."
            ),
            "budget_share_pct": 40,
        },
    ]

    return {
        "query": {
            "sector": sector,
            "keyword": keyword,
            "goal": goal,
            "language": language,
            "budget_hkd": budget_hkd,
        },
        "provenance": {
            "linked_job_id": linked_job_id,
            "total_scraped_records": len(records),
            "kol_videos_scraped": len(kol_records),
            "hk_editorial_articles_scraped": len(editorial_records),
            "ai_configured": ai_configured,
        },
        "executive_summary": {
            "recommended_platform": top_platform,
            "selected_kol_count": len(full_plan["selected"]),
            "allocated_budget_hkd": full_plan["total_allocated_hkd"],
            "expected_impressions": est_impressions,
            "expected_clicks": scenarios["base"]["expected_clicks"],
            "expected_conversions": scenarios["base"]["expected_conversions"],
            "expected_roas": scenarios["base"]["roas"],
            "expected_roi": scenarios["base"]["contribution_roi"],
            "payback_days": scenarios["base"]["payback_days"],
            "payback_weeks": scenarios["base"]["payback_weeks"],
        },
        "sector_trends": {
            "signal_count": len(records),
            "median_kol_views": median_views,
            "recommended_formats": bench["formats"],
            "editorial_headlines": [
                {
                    "title": str(e.payload.get("title") or ""),
                    "publisher": str(e.payload.get("creator") or "HK Media"),
                    "url": e.url,
                    "published_at": e.payload.get("published_at"),
                }
                for e in editorial_records[:5]
            ],
        },
        "platform_matrix": platform_matrix,
        "kol_recommendations": kol_candidates[:10],
        "full_plan": full_plan,
        "test_plan": test_plan,
        "scenarios": scenarios,
        "launch_timeline": launch_timeline,
    }


def render_printable_html_report(report: dict[str, Any], company_name: str) -> str:
    q = report["query"]
    s = report["executive_summary"]
    payback = (
        f"{s['payback_days']} days ({s['payback_weeks']} weeks)"
        if s["payback_days"] is not None
        else "Does not break even in 180d"
    )
    kol_rows = "".join(
        f"<tr><td>{html.escape(k['creator_name'])}</td>"
        f"<td>{html.escape(k['platform'])}</td>"
        f"<td>{(k['observed_views'] or 0):,}</td>"
        f"<td>HK${k['quote_hkd']:,} ({html.escape(k['pricing_basis'])})</td></tr>"
        for k in report["kol_recommendations"][:8]
    )
    prov_job = html.escape(report["provenance"]["linked_job_id"])
    top_plat = html.escape(s["recommended_platform"])
    meta_line = (
        f"Company: {html.escape(company_name)} · Sector: {html.escape(q['sector'])} · "
        f"Keyword: {html.escape(q['keyword'])} · Budget: HK${q['budget_hkd']:,}"
    )
    return f"""<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<title>Harbourline Campaign Proposal — {html.escape(q["keyword"])}</title>
<style>
  body {{ font-family: Inter, system-ui, sans-serif; color: #09090B;
         max-width: 900px; margin: 40px auto; padding: 0 24px; }}
  h1, h2 {{ letter-spacing: -0.02em; }}
  .grid {{ display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin: 20px 0; }}
  .kpi {{ border: 1px solid #E4E4E7; border-radius: 10px; padding: 14px; background: #FAFAFA; }}
  .kpi span {{ font-size: 12px; color: #71717A; display: block; }}
  .kpi strong {{ font-size: 20px; font-variant-numeric: tabular-nums; }}
  table {{ width: 100%; border-collapse: collapse; margin-top: 12px; font-size: 13px; }}
  th, td {{ border-bottom: 1px solid #E4E4E7; padding: 10px; text-align: left; }}
  .meta {{ color: #71717A; font-size: 12px; }}
</style></head><body>
<h1>Harbourline Advertiser Decision Report</h1>
<p class="meta">{meta_line}</p>
<div class="grid">
  <div class="kpi"><span>Top Platform</span><strong>{top_plat}</strong></div>
  <div class="kpi"><span>Allocated</span><strong>HK${s["allocated_budget_hkd"]:,}</strong></div>
  <div class="kpi"><span>Base ROAS</span><strong>{s["expected_roas"] or "—"}×</strong></div>
  <div class="kpi"><span>Est. Payback</span><strong>{payback}</strong></div>
</div>
<h2>Top Scraped KOL Recommendations</h2>
<table>
  <thead><tr><th>Creator</th><th>Platform</th><th>Views</th><th>Quote Basis</th></tr></thead>
  <tbody>{kol_rows}</tbody>
</table>
<p class="meta" style="margin-top:32px">Evidence Provenance Job ID: {prov_job}</p>
</body></html>"""
