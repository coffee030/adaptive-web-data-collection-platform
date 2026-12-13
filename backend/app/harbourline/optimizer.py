from dataclasses import dataclass
from datetime import UTC, datetime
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

    if max_creators <= 0:
        return {
            "status": "infeasible",
            "budget_hkd": budget_hkd,
            "total_allocated_hkd": 0,
            "unallocated_hkd": budget_hkd,
            "total_utility": 0.0,
            "estimated_impressions": 0,
            "selected": [],
        }

    # Exact sparse Pareto-pruned DP keyed by actual_hkd per creator count 0..max_creators.
    # Within each count bucket, states dominated by cheaper-or-equal spend with >= utility
    # can never beat the dominating state on (max utility, min spend) after future additions.
    dp_by_cnt: list[dict[int, tuple[float, list[int]]]] = [{} for _ in range(max_creators + 1)]
    dp_by_cnt[0][0] = (0.0, [])

    for idx, item in enumerate(affordable):
        for cnt in range(min(max_creators - 1, idx), -1, -1):
            src_bucket = dp_by_cnt[cnt]
            if not src_bucket:
                continue
            dst_bucket = dp_by_cnt[cnt + 1]
            for actual_hkd, (util, chosen) in src_bucket.items():
                new_actual = actual_hkd + item.quote_hkd
                if new_actual > budget_hkd:
                    continue
                new_util = util + item.utility
                prev = dst_bucket.get(new_actual)
                if prev is None or new_util > prev[0]:
                    dst_bucket[new_actual] = (new_util, [*chosen, idx])
            if len(dst_bucket) > 1:
                pruned: dict[int, tuple[float, list[int]]] = {}
                max_util = float("-inf")
                for spend in sorted(dst_bucket):
                    u, ch = dst_bucket[spend]
                    if u > max_util:
                        pruned[spend] = (u, ch)
                        max_util = u
                dp_by_cnt[cnt + 1] = pruned

    best_util = float("-inf")
    best_actual = budget_hkd + 1
    best_indices: list[int] = []
    for cnt in range(1, max_creators + 1):
        for actual_hkd, (util, chosen) in dp_by_cnt[cnt].items():
            if util > best_util or (util == best_util and actual_hkd < best_actual):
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
