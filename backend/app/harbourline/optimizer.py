from dataclasses import dataclass
from datetime import UTC, datetime
from math import gcd
from typing import Any

from app.models import CommercialEvidence


@dataclass(frozen=True)
class EligiblePlacement:
    evidence_id: str
    creator_name: str
    platform: str
    deliverable: str
    quote_hkd: int
    median_views: int
    hk_audience_share: float
    interaction_rate: float
    utility: float
    source_reference: str


def qualify_commercial_evidence(
    rows: list[CommercialEvidence],
    *,
    market: str,
    platform: str,
    deliverable: str,
    now: datetime | None = None,
) -> tuple[list[EligiblePlacement], list[dict[str, Any]]]:
    current = now or datetime.now(UTC)
    if current.tzinfo is None:
        current = current.replace(tzinfo=UTC)
    eligible: list[EligiblePlacement] = []
    excluded: list[dict[str, Any]] = []

    for row in rows:
        reasons: list[str] = []
        if row.withdrawn_at is not None:
            reasons.append("Evidence withdrawn")
        valid_until = row.valid_until
        if valid_until.tzinfo is None:
            valid_until = valid_until.replace(tzinfo=UTC)
        if valid_until <= current:
            reasons.append("Quote expired")
        if not row.verified_linkage:
            reasons.append("Unverified account linkage")
        if row.quote_type != "firm":
            reasons.append("Indicative quote only (firm quote required)")
        if row.quote_hkd is None or row.quote_hkd <= 0:
            reasons.append("Missing valid quote amount")
        if row.median_views is None or row.median_views <= 0:
            reasons.append("Missing comparable historical median views")
        if row.hk_audience_share is None or row.hk_audience_share <= 0:
            reasons.append("Missing HK audience share evidence")
        if row.market.lower() != market.lower():
            reasons.append(f"Market mismatch ({row.market} != {market})")
        if platform.lower() != "any" and row.platform.lower() != platform.lower():
            reasons.append(f"Platform mismatch ({row.platform} != {platform})")
        if deliverable.lower() != "any" and row.deliverable.lower() != deliverable.lower():
            reasons.append(f"Deliverable mismatch ({row.deliverable} != {deliverable})")

        if reasons:
            excluded.append(
                {
                    "evidence_id": row.id,
                    "creator_name": row.creator_name,
                    "platform": row.platform,
                    "deliverable": row.deliverable,
                    "quote_hkd": row.quote_hkd,
                    "quote_type": row.quote_type,
                    "reasons": reasons,
                }
            )
            continue

        assert row.quote_hkd is not None
        assert row.median_views is not None
        assert row.hk_audience_share is not None
        ir = row.interaction_rate or 0.0
        utility = round(row.median_views * row.hk_audience_share * (1.0 + ir), 2)
        eligible.append(
            EligiblePlacement(
                evidence_id=row.id,
                creator_name=row.creator_name,
                platform=row.platform,
                deliverable=row.deliverable,
                quote_hkd=row.quote_hkd,
                median_views=row.median_views,
                hk_audience_share=row.hk_audience_share,
                interaction_rate=ir,
                utility=utility,
                source_reference=row.source_reference,
            )
        )

    return eligible, excluded


def optimize_budget_dp(
    eligible: list[EligiblePlacement],
    budget_hkd: int,
    *,
    max_creators: int = 6,
) -> dict[str, Any]:
    if not eligible:
        return {
            "status": "no_eligible_evidence",
            "budget_hkd": budget_hkd,
            "total_allocated_hkd": 0,
            "unallocated_hkd": budget_hkd,
            "total_utility": 0.0,
            "estimated_impressions": 0,
            "selected": [],
        }

    affordable = sorted(
        (item for item in eligible if item.quote_hkd <= budget_hkd),
        key=lambda item: (item.evidence_id, item.quote_hkd),
    )
    if not affordable:
        return {
            "status": "infeasible",
            "budget_hkd": budget_hkd,
            "total_allocated_hkd": 0,
            "unallocated_hkd": budget_hkd,
            "total_utility": 0.0,
            "estimated_impressions": 0,
            "selected": [],
        }

    unit = budget_hkd
    for item in affordable:
        unit = gcd(unit, item.quote_hkd)
    unit = max(1, unit)
    cap = budget_hkd // unit
    if cap > 5000:
        unit = max(1, (budget_hkd + 4999) // 5000)
        cap = budget_hkd // unit

    # dp[(count, spent_units)] = (best_utility, actual_hkd, chosen_indices)
    dp: dict[tuple[int, int], tuple[float, int, list[int]]] = {(0, 0): (0.0, 0, [])}

    for idx, item in enumerate(affordable):
        cost_u = (item.quote_hkd + unit - 1) // unit
        next_dp = dict(dp)
        for (cnt, spent_u), (util, actual_hkd, chosen) in dp.items():
            if cnt + 1 > max_creators:
                continue
            new_actual = actual_hkd + item.quote_hkd
            if new_actual > budget_hkd:
                continue
            new_spent = spent_u + cost_u
            if new_spent > cap:
                continue
            new_util = util + item.utility
            key = (cnt + 1, new_spent)
            prev = next_dp.get(key)
            if prev is None or new_util > prev[0] or (new_util == prev[0] and new_actual < prev[1]):
                next_dp[key] = (new_util, new_actual, [*chosen, idx])
        dp = next_dp

    best_util = -1.0
    best_actual = budget_hkd + 1
    best_indices: list[int] = []
    for (cnt, _spent), (util, actual_hkd, chosen) in dp.items():
        if cnt > 0 and (util > best_util or (util == best_util and actual_hkd < best_actual)):
            best_util = util
            best_actual = actual_hkd
            best_indices = chosen

    selected_items = [affordable[i] for i in best_indices]
    allocated = sum(i.quote_hkd for i in selected_items)
    est_impressions = sum(i.median_views for i in selected_items)

    return {
        "status": "optimal" if selected_items else "infeasible",
        "budget_hkd": budget_hkd,
        "total_allocated_hkd": allocated,
        "unallocated_hkd": budget_hkd - allocated,
        "total_utility": round(sum(i.utility for i in selected_items), 2),
        "estimated_impressions": est_impressions,
        "selected": [
            {
                "evidence_id": i.evidence_id,
                "creator_name": i.creator_name,
                "platform": i.platform,
                "deliverable": i.deliverable,
                "quote_hkd": i.quote_hkd,
                "median_views": i.median_views,
                "hk_audience_share": i.hk_audience_share,
                "interaction_rate": i.interaction_rate,
                "utility": i.utility,
                "source_reference": i.source_reference,
            }
            for i in selected_items
        ],
    }


def compute_scenario_metrics(
    *,
    impressions: int,
    ctr: float,
    cvr: float,
    value_per_conversion_hkd: float,
    spend_hkd: float,
    contribution_margin: float,
) -> dict[str, Any]:
    clicks = impressions * ctr
    conversions = clicks * cvr
    revenue = conversions * value_per_conversion_hkd
    roas = round(revenue / spend_hkd, 4) if spend_hkd > 0 else None
    contribution_roi = (
        round(((revenue * contribution_margin) - spend_hkd) / spend_hkd, 4)
        if spend_hkd > 0
        else None
    )
    return {
        "basis": "assumption_based_scenario",
        "inputs": {
            "impressions": impressions,
            "ctr": ctr,
            "cvr": cvr,
            "value_per_conversion_hkd": value_per_conversion_hkd,
            "spend_hkd": spend_hkd,
            "contribution_margin": contribution_margin,
        },
        "expected_clicks": round(clicks, 2),
        "expected_conversions": round(conversions, 2),
        "attributed_revenue_hkd": round(revenue, 2),
        "roas": roas,
        "contribution_roi": contribution_roi,
    }
