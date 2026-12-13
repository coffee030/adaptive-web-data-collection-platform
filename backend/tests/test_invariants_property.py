import ast
import math
import random
from datetime import UTC, datetime, timedelta
from pathlib import Path

from app.harbourline.optimizer import (
    EligiblePlacement,
    compute_scenario_metrics,
    optimize_budget_dp,
    qualify_commercial_evidence,
)
from app.models import CommercialEvidence


def test_dp_optimizer_property_invariants() -> None:
    rng = random.Random(42)
    budgets = [0, 500, *[rng.randint(1_000, 500_000) for _ in range(118)]]

    for trial_idx, budget_hkd in enumerate(budgets):
        max_creators = rng.randint(1, 8)
        candidate_count = rng.randint(1, 18)
        candidates = [
            EligiblePlacement(
                evidence_id=f"ev-{trial_idx}-{idx}",
                creator_name=f"Creator {idx}",
                platform=rng.choice(["YouTube", "Instagram", "Threads"]),
                deliverable=rng.choice(["Video", "Reel"]),
                quote_hkd=rng.randint(250, 120_000),
                median_views=rng.randint(1_000, 250_000),
                hk_audience_share=round(rng.uniform(0.15, 0.98), 3),
                interaction_rate=round(rng.uniform(0.005, 0.12), 4),
                utility=round(rng.uniform(100.0, 250_000.0), 2),
                source_reference=f"ref-{idx}",
            )
            for idx in range(candidate_count)
        ]

        result = optimize_budget_dp(candidates, budget_hkd, max_creators=max_creators)
        selected = result["selected"]
        selected_ids = [item["evidence_id"] for item in selected]

        assert result["budget_hkd"] == budget_hkd
        assert result["total_allocated_hkd"] <= budget_hkd
        assert result["total_allocated_hkd"] + result["unallocated_hkd"] == budget_hkd
        assert result["total_allocated_hkd"] == sum(item["quote_hkd"] for item in selected)
        assert len(selected) <= max_creators
        assert len(selected_ids) == len(set(selected_ids))
        assert math.isfinite(result["total_utility"])
        assert result["total_utility"] >= 0.0

        shuffled = list(candidates)
        rng.shuffle(shuffled)
        replayed = optimize_budget_dp(shuffled, budget_hkd, max_creators=max_creators)
        assert replayed["total_allocated_hkd"] == result["total_allocated_hkd"]
        assert replayed["total_utility"] == result["total_utility"]


def test_qualify_commercial_evidence_strict_track_b_gate() -> None:
    rng = random.Random(42)
    now = datetime(2026, 12, 13, 0, 0, tzinfo=UTC)
    rows: list[CommercialEvidence] = []
    expected_eligible_ids: set[str] = set()

    for idx in range(80):
        is_withdrawn = rng.random() < 0.15
        is_expired = rng.random() < 0.15
        verified_linkage = rng.random() >= 0.2
        quote_type = "firm" if rng.random() >= 0.25 else "indicative"
        quote_hkd = (
            rng.randint(1_000, 50_000) if rng.random() >= 0.15 else rng.choice([None, 0, -5])
        )
        median_views = (
            rng.randint(2_000, 100_000) if rng.random() >= 0.15 else rng.choice([None, 0])
        )
        hk_share = (
            round(rng.uniform(0.2, 0.95), 2) if rng.random() >= 0.15 else rng.choice([None, 0.0])
        )
        market = "Hong Kong" if rng.random() >= 0.15 else "Taiwan"
        platform = "YouTube" if rng.random() >= 0.15 else "Instagram"
        deliverable = "Video" if rng.random() >= 0.15 else "Story"

        ev_id = f"ce-{idx}"
        rows.append(
            CommercialEvidence(
                id=ev_id,
                company_id="cmp_test",
                creator_name=f"Creator {idx}",
                platform=platform,
                deliverable=deliverable,
                market=market,
                verified_linkage=verified_linkage,
                median_views=median_views,
                interaction_rate=0.03,
                hk_audience_share=hk_share,
                quote_hkd=quote_hkd,
                quote_type=quote_type,
                valid_until=now + (timedelta(days=-2) if is_expired else timedelta(days=14)),
                withdrawn_at=(now - timedelta(hours=1) if is_withdrawn else None),
                source_reference=f"quote-{idx}",
            )
        )

        qualifies = (
            not is_withdrawn
            and not is_expired
            and verified_linkage
            and quote_type == "firm"
            and quote_hkd is not None
            and quote_hkd > 0
            and median_views is not None
            and median_views > 0
            and hk_share is not None
            and hk_share > 0
            and market == "Hong Kong"
            and platform == "YouTube"
            and deliverable == "Video"
        )
        if qualifies:
            expected_eligible_ids.add(ev_id)

    eligible, excluded = qualify_commercial_evidence(
        rows,
        market="Hong Kong",
        platform="YouTube",
        deliverable="Video",
        now=now,
    )

    eligible_ids = {item.evidence_id for item in eligible}
    excluded_ids = {item["evidence_id"] for item in excluded}
    assert eligible_ids == expected_eligible_ids
    assert eligible_ids.isdisjoint(excluded_ids)
    assert len(eligible_ids) + len(excluded_ids) == len(rows)
    assert len(excluded) > 0, "Expected at least one excluded commercial evidence item"
    assert all(item["reasons"] for item in excluded)


def test_scenario_metrics_zero_division_and_monotonicity() -> None:
    rng = random.Random(42)
    for idx in range(100):
        spend_hkd = 0.0 if idx < 10 else round(rng.uniform(500.0, 200_000.0), 2)
        impressions = 0 if idx in {10, 11} else rng.randint(1_000, 500_000)
        ctr = 0.0 if idx == 12 else round(rng.uniform(0.002, 0.08), 4)
        cvr = 0.0 if idx == 13 else round(rng.uniform(0.005, 0.09), 4)
        aov = round(rng.uniform(50.0, 2_500.0), 2)
        margin = round(rng.uniform(0.1, 0.85), 3)

        metrics = compute_scenario_metrics(
            impressions=impressions,
            ctr=ctr,
            cvr=cvr,
            value_per_conversion_hkd=aov,
            spend_hkd=spend_hkd,
            contribution_margin=margin,
        )

        assert math.isfinite(metrics["expected_clicks"])
        assert math.isfinite(metrics["expected_conversions"])
        assert math.isfinite(metrics["attributed_revenue_hkd"])

        if spend_hkd <= 0:
            assert metrics["roas"] is None
            assert metrics["contribution_roi"] is None
        else:
            assert metrics["roas"] is not None and math.isfinite(metrics["roas"])
            assert metrics["roas"] >= 0.0
            assert metrics["contribution_roi"] is not None
            assert math.isfinite(metrics["contribution_roi"])

            doubled = compute_scenario_metrics(
                impressions=impressions * 2,
                ctr=ctr,
                cvr=cvr,
                value_per_conversion_hkd=aov,
                spend_hkd=spend_hkd,
                contribution_margin=margin,
            )
            assert doubled["roas"] is not None
            assert doubled["roas"] >= metrics["roas"]


def test_mcp_server_ast_zero_direct_db_imports() -> None:
    forbidden_prefixes = ("sqlalchemy", "app.db", "app.models", "psycopg")
    mcp_dir = Path(__file__).resolve().parents[1] / "mcp_server"
    py_files = sorted(mcp_dir.rglob("*.py"))
    assert py_files, "Expected at least one Python module in backend/mcp_server"

    for py_file in py_files:
        tree = ast.parse(py_file.read_text(encoding="utf-8"), filename=str(py_file))
        for node in ast.walk(tree):
            if isinstance(node, ast.Import):
                for alias in node.names:
                    assert not alias.name.startswith(forbidden_prefixes), (
                        f"Forbidden DB import '{alias.name}' in {py_file.name}: "
                        "use authenticated HTTP calls to FastAPI instead."
                    )
            elif isinstance(node, ast.ImportFrom) and node.module:
                assert not node.module.startswith(forbidden_prefixes), (
                    f"Forbidden DB import '{node.module}' in {py_file.name}: "
                    "use authenticated HTTP calls to FastAPI instead."
                )
