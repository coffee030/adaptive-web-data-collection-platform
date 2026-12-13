from __future__ import annotations

import itertools
import random
from collections.abc import Generator
from datetime import timedelta
from pathlib import Path
from typing import Any

import httpx
import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session, sessionmaker

from app.ai.analyzer import _call_gemini_chat
from app.ai.copilot import _execute_mcp_tool
from app.config import settings
from app.core.scraper import save_capture_bytes
from app.db import Base, build_engine, get_db
from app.harbourline.advisor import (
    _classify_creator_tier,
    _parse_number_token,
    build_decision_report,
    parse_natural_language_brief,
    render_printable_html_report,
    resolve_export_simulation,
)
from app.harbourline.market_intel import build_market_intelligence
from app.harbourline.optimizer import EligiblePlacement, optimize_budget_dp
from app.main import app
from app.models import (
    AcceptedRecord,
    AIInsight,
    CollectionJob,
    CommercialEvidence,
    JobStatus,
    ProfileVersion,
    RawEvidence,
    Source,
    utcnow,
)
from app.seed import seed_demo_data


@pytest.fixture()
def p0_env(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> Generator[sessionmaker[Session], None, None]:
    monkeypatch.setattr(settings, "capture_dir", str(tmp_path / "captures"))
    monkeypatch.setattr(settings, "llm_api_key", "")
    db_path = tmp_path / "test_harbourline_p0.db"
    engine = build_engine(f"sqlite:///{db_path}")
    Base.metadata.create_all(bind=engine)
    session_factory = sessionmaker(bind=engine, autoflush=False, autocommit=False)
    with session_factory() as db:
        seed_demo_data(db)

    def _override_get_db() -> Generator[Session, None, None]:
        db = session_factory()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = _override_get_db
    try:
        yield session_factory
    finally:
        app.dependency_overrides.clear()
        engine.dispose()


def _login(client: TestClient, username: str, password: str) -> None:
    res = client.post("/api/auth/login", json={"username": username, "password": password})
    assert res.status_code == 200


def _create_source_and_job(db: Session, *, name: str) -> tuple[Source, CollectionJob, RawEvidence]:
    src = Source(
        name=name,
        base_url="https://www.youtube.com",
        approval_status="approved",
        is_fixture=False,
        rate_limit_ms=100,
    )
    db.add(src)
    db.flush()
    prof = ProfileVersion(
        source_id=src.id,
        version=1,
        config_hash="e" * 64,
        configuration={
            "start_url": "https://www.youtube.com",
            "item_selector": "div",
            "fields": {"title": "h3", "url": "a::attr(href)"},
            "next_page_selector": "",
            "max_pages": 1,
        },
        is_active=True,
    )
    db.add(prof)
    db.flush()
    job = CollectionJob(
        source_id=src.id,
        profile_version_id=prof.id,
        config_hash=prof.config_hash,
        status=JobStatus.COMPLETED.value,
    )
    db.add(job)
    db.flush()
    ev = RawEvidence(
        job_id=job.id,
        url="https://www.youtube.com/results?search_query=hk",
        http_status=200,
        content_hash="f" * 64,
        storage_path=save_capture_bytes(job.id, "ev", b"<html></html>"),
        byte_size=13,
    )
    db.add(ev)
    db.flush()
    return src, job, ev


# ---------------------------------------------------------------------------
# P0 #1: Exact DP without lossy ceil/floor quantization
# ---------------------------------------------------------------------------


def test_dp_exact_coprime_budgets() -> None:
    single = [
        EligiblePlacement(
            evidence_id="ev-1",
            creator_name="Creator A",
            platform="YouTube",
            deliverable="Video",
            quote_hkd=10_000,
            median_views=40_000,
            hk_audience_share=0.85,
            interaction_rate=0.05,
            utility=35_700.0,
            source_reference="Rate Card #1",
        )
    ]
    res1 = optimize_budget_dp(single, budget_hkd=10_001, max_creators=5)
    assert res1["status"] == "optimal"
    assert res1["total_allocated_hkd"] == 10_000
    assert len(res1["selected"]) == 1

    pair = [
        EligiblePlacement(
            evidence_id="ev-a",
            creator_name="Creator A",
            platform="YouTube",
            deliverable="Video",
            quote_hkd=5_001,
            median_views=25_000,
            hk_audience_share=0.80,
            interaction_rate=0.04,
            utility=20_800.0,
            source_reference="Rate Card #A",
        ),
        EligiblePlacement(
            evidence_id="ev-b",
            creator_name="Creator B",
            platform="YouTube",
            deliverable="Video",
            quote_hkd=4_999,
            median_views=24_000,
            hk_audience_share=0.80,
            interaction_rate=0.04,
            utility=19_968.0,
            source_reference="Rate Card #B",
        ),
    ]
    res2 = optimize_budget_dp(pair, budget_hkd=10_000, max_creators=5)
    assert res2["status"] == "optimal"
    assert res2["total_allocated_hkd"] == 10_000
    assert len(res2["selected"]) == 2


def test_dp_exact_matches_bruteforce_on_coprime_fuzz_budgets_gt_5000() -> None:
    rng = random.Random(20261213)
    for trial in range(50):
        budget_hkd = rng.randint(5_001, 150_000)
        max_creators = rng.randint(1, 5)
        n = rng.randint(2, 9)
        items = [
            EligiblePlacement(
                evidence_id=f"ev-{trial}-{i}",
                creator_name=f"Creator {i}",
                platform="YouTube",
                deliverable="Video",
                quote_hkd=rng.randint(501, budget_hkd + 2000),
                median_views=rng.randint(5_000, 100_000),
                hk_audience_share=0.8,
                interaction_rate=0.04,
                utility=round(rng.uniform(100.0, 50_000.0), 2),
                source_reference=f"Ref {i}",
            )
            for i in range(n)
        ]

        best_util = -1.0
        best_spend = budget_hkd + 1
        for k in range(1, min(max_creators, n) + 1):
            for combo in itertools.combinations(items, k):
                spend = sum(c.quote_hkd for c in combo)
                if spend > budget_hkd:
                    continue
                util = sum(c.utility for c in combo)
                if util > best_util or (util == best_util and spend < best_spend):
                    best_util = util
                    best_spend = spend

        dp_res = optimize_budget_dp(items, budget_hkd, max_creators=max_creators)
        if best_util < 0:
            assert dp_res["status"] in {"infeasible", "no_eligible_evidence"}
            assert dp_res["selected"] == []
            assert dp_res["total_allocated_hkd"] == 0
        else:
            assert dp_res["status"] == "optimal"
            assert dp_res["total_utility"] == pytest.approx(round(best_util, 2), abs=1e-6)
            assert dp_res["total_allocated_hkd"] == best_spend


# ---------------------------------------------------------------------------
# P0 #3 & P0 #6: Cache invalidation on Track B mutation, creator-ai rebuild, export guard
# ---------------------------------------------------------------------------


def test_analyze_cache_invalidated_on_track_b_withdrawal_and_intake(
    p0_env: sessionmaker[Session],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    scrape_counter = [0]

    def _mock_scrape(
        db: Session,
        *,
        keyword: str,
        sector: str,
        language: str = "Cantonese",
        platforms: list[str] | None = None,
        recency_window: str = "12m",
    ):
        scrape_counter[0] += 1
        src, job, ev = _create_source_and_job(db, name=f"P0CacheSrc-{scrape_counter[0]}")
        rec = AcceptedRecord(
            job_id=job.id,
            raw_evidence_id=ev.id,
            source_id=src.id,
            config_hash=job.config_hash,
            deduplication_key=f"cache-{job.id[:12]}" + "0" * 40,
            url="https://www.youtube.com/watch?v=ahming01",
            payload={
                "creator": "HK Foodie Ah Ming",
                "title": "Deep Sham Shui Po Food Tour",
                "views": 40_000,
                "platform": "YouTube",
                "query_keyword": keyword,
            },
            captured_at=utcnow(),
        )
        db.add(rec)
        db.commit()
        return job, [rec]

    monkeypatch.setattr("app.harbourline.router.run_live_keyword_scrape", _mock_scrape)

    with TestClient(app) as client:
        _login(client, "planner_dining", "planner123")
        req_body = {
            "sector": "Dining",
            "keyword": "深水埗點心",
            "budget_hkd": 20000,
            "goal": "conversions",
            "language": "Cantonese",
            "platforms": ["YouTube"],
        }

        first = client.post("/api/harbourline/analyze", json=req_body)
        assert first.status_code == 201
        assert first.json()["cached"] is False
        k0 = first.json()["report"]["kol_recommendations"][0]
        assert k0["pricing_basis"] == "verified_track_b"
        assert k0["quote_hkd"] == 12_000

        # Second call with no Track B change hits cache
        second = client.post("/api/harbourline/analyze", json=req_body)
        assert second.status_code == 201
        assert second.json()["cached"] is True

        # Withdraw HK Foodie Ah Ming's Track B quote
        ev_rows = client.get("/api/harbourline/evidence").json()
        ming_ev = next(e for e in ev_rows if e["creator_name"] == "HK Foodie Ah Ming")
        wd = client.post(f"/api/harbourline/evidence/{ming_ev['id']}/withdraw")
        assert wd.status_code == 200

        # Subsequent analyze with force_refresh=False MUST NOT return withdrawn Track B quote
        third = client.post("/api/harbourline/analyze", json=req_body)
        assert third.status_code == 201
        assert third.json()["cached"] is False
        k_after_wd = third.json()["report"]["kol_recommendations"][0]
        assert k_after_wd["pricing_basis"] == "market_estimate"

        # New Track B intake also invalidates cache
        intake = client.post(
            "/api/harbourline/evidence",
            json={
                "creator_name": "HK Foodie Ah Ming",
                "platform": "YouTube",
                "deliverable": "Dedicated Video",
                "market": "Hong Kong",
                "verified_linkage": True,
                "median_views": 48_000,
                "interaction_rate": 0.05,
                "hk_audience_share": 0.85,
                "quote_hkd": 9_500,
                "quote_type": "firm",
                "source_reference": "Updated Rate Card #9500",
            },
        )
        assert intake.status_code == 201

        fourth = client.post("/api/harbourline/analyze", json=req_body)
        assert fourth.status_code == 201
        assert fourth.json()["cached"] is False
        k_after_in = fourth.json()["report"]["kol_recommendations"][0]
        assert k_after_in["pricing_basis"] == "verified_track_b"
        assert k_after_in["quote_hkd"] == 9_500


def test_analyze_single_creator_rebuilds_report_and_export_guards_non_live_runs(
    p0_env: sessionmaker[Session],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    def _mock_scrape(
        db: Session,
        *,
        keyword: str,
        sector: str,
        language: str = "Cantonese",
        platforms: list[str] | None = None,
        recency_window: str = "12m",
    ):
        src, job, ev = _create_source_and_job(db, name="P0CreatorAiSrc")
        rec = AcceptedRecord(
            job_id=job.id,
            raw_evidence_id=ev.id,
            source_id=src.id,
            config_hash=job.config_hash,
            deduplication_key="cai" + "0" * 61,
            url="https://www.youtube.com/watch?v=cai01",
            payload={
                "creator": "Wanchai Coffee Lab",
                "title": "HK Pour Over Guide",
                "views": 25_000,
                "platform": "YouTube",
                "query_keyword": keyword,
            },
            captured_at=utcnow(),
        )
        db.add(rec)
        db.commit()
        return job, [rec]

    monkeypatch.setattr("app.harbourline.router.run_live_keyword_scrape", _mock_scrape)

    with TestClient(app) as client:
        _login(client, "planner_dining", "planner123")

        # Non-live research/run export via /analyze/{run_id}/export must return HTTP 400
        std_run = client.post(
            "/api/harbourline/research/run",
            json={"brief_text": "Standard non-live run", "mode": "standard"},
        )
        assert std_run.status_code == 201
        std_id = std_run.json()["id"]
        bad_exp = client.get(f"/api/harbourline/analyze/{std_id}/export")
        assert bad_exp.status_code == 400
        assert "Only live analysis runs can be exported" in bad_exp.json()["detail"]

        # Live analyze without AI insight initially
        req_body = {
            "sector": "Dining",
            "keyword": "香港手沖咖啡",
            "budget_hkd": 20000,
            "platforms": ["YouTube"],
        }
        res = client.post("/api/harbourline/analyze", json=req_body)
        assert res.status_code == 201
        run_id = res.json()["run_id"]
        kol = res.json()["report"]["kol_recommendations"][0]
        record_id = kol["record_id"]
        assert kol["ai_insight"] is None

        def _fake_analyze_record(db: Session, rec: AcceptedRecord, **kwargs: Any) -> AIInsight:
            ins = AIInsight(
                accepted_record_id=rec.id,
                job_id=rec.job_id,
                raw_evidence_id=rec.raw_evidence_id,
                config_hash=rec.config_hash,
                provider="gemini",
                model="gemini-2.5-flash",
                status="completed",
                summary="High-fit HK specialty coffee creator.",
                brand_fit_notes="Strong Cantonese retention for café launches.",
                hk_relevance_score=92.0,
                creator_style="Educational Review",
                topics=["Coffee", "HK"],
                risk_flags=[],
            )
            db.add(ins)
            db.commit()
            db.refresh(ins)
            return ins

        monkeypatch.setattr("app.harbourline.router.analyze_record", _fake_analyze_record)

        ai_res = client.post(f"/api/harbourline/analyze/{run_id}/creator-ai/{record_id}")
        assert ai_res.status_code == 200
        assert ai_res.json()["status"] == "completed"

        # Cached /analyze and /export MUST now contain the rebuilt ai_insight
        cached_res = client.post("/api/harbourline/analyze", json=req_body)
        assert cached_res.status_code == 201
        assert cached_res.json()["cached"] is True
        cached_kol = cached_res.json()["report"]["kol_recommendations"][0]
        assert cached_kol["ai_insight"] is not None
        assert cached_kol["ai_insight"]["hk_relevance_score"] == 92.0

        exp_json = client.get(f"/api/harbourline/analyze/{run_id}/export?format=json").json()
        assert exp_json["kol_recommendations"][0]["ai_insight"]["summary"] == (
            "High-fit HK specialty coffee creator."
        )


# ---------------------------------------------------------------------------
# P0 #4, P0 #5, P1 #11: advisor.py Track B gate, infeasible budget, CJK tens, tier, ROAS HTML
# ---------------------------------------------------------------------------


def test_advisor_strict_track_b_gate_and_honors_median_views() -> None:
    now = utcnow()
    rec_missing_quote = AcceptedRecord(
        id="rec-missing-q",
        job_id="job-1",
        raw_evidence_id="ev-1",
        source_id="src-1",
        config_hash="a" * 64,
        deduplication_key="m" * 64,
        url="https://www.youtube.com/watch?v=missingq",
        payload={
            "creator": "Null Quote Creator",
            "title": "Test",
            "views": 30_000,
            "platform": "YouTube",
        },
        captured_at=now,
    )
    rec_verified_views = AcceptedRecord(
        id="rec-tb-views",
        job_id="job-1",
        raw_evidence_id="ev-2",
        source_id="src-1",
        config_hash="a" * 64,
        deduplication_key="n" * 64,
        url="https://www.youtube.com/watch?v=tbviews",
        payload={
            "creator": "Verified Views Creator",
            "title": "Test",
            "views": None,
            "platform": "YouTube",
        },
        captured_at=now,
    )

    tb_missing_quote = CommercialEvidence(
        id="tb-null",
        company_id="co-1",
        creator_name="Null Quote Creator",
        platform="YouTube",
        deliverable="Dedicated Video",
        market="Hong Kong",
        verified_linkage=True,
        median_views=40_000,
        interaction_rate=0.05,
        hk_audience_share=0.85,
        quote_hkd=None,
        quote_type="firm",
        valid_until=now + timedelta(days=30),
        withdrawn_at=None,
        source_reference="Missing Quote Ref",
    )
    tb_valid = CommercialEvidence(
        id="tb-valid",
        company_id="co-1",
        creator_name="Verified Views Creator",
        platform="YouTube",
        deliverable="Dedicated Video",
        market="Hong Kong",
        verified_linkage=True,
        median_views=65_000,
        interaction_rate=0.05,
        hk_audience_share=0.85,
        quote_hkd=9_000,
        quote_type="firm",
        valid_until=now + timedelta(days=30),
        withdrawn_at=None,
        source_reference="Valid Card #1",
    )

    report = build_decision_report(
        sector="Dining",
        keyword="Dim Sum",
        goal="conversions",
        language="Cantonese",
        budget_hkd=20_000,
        records=[rec_missing_quote, rec_verified_views],
        insights_by_record={},
        track_b_rows=[tb_missing_quote, tb_valid],
        linked_job_id="job-1",
        ai_configured=False,
    )

    by_name = {c["creator_name"]: c for c in report["kol_recommendations"]}
    assert by_name["Null Quote Creator"]["pricing_basis"] == "market_estimate"
    assert by_name["Verified Views Creator"]["pricing_basis"] == "verified_track_b"
    assert by_name["Verified Views Creator"]["observed_views"] is None
    assert by_name["Verified Views Creator"]["median_views"] == 65_000

    tb_breakdown = next(
        k for k in report["kol_breakdown"] if k["creator_name"] == "Verified Views Creator"
    )
    assert tb_breakdown["expected_views"] == 65_000


def test_advisor_infeasible_budget_keeps_kol_breakdown_empty() -> None:
    now = utcnow()
    rec = AcceptedRecord(
        id="rec-exp",
        job_id="job-1",
        raw_evidence_id="ev-1",
        source_id="src-1",
        config_hash="a" * 64,
        deduplication_key="x" * 64,
        url="https://www.youtube.com/watch?v=exp",
        payload={
            "creator": "Expensive Creator",
            "title": "Luxury",
            "views": 200_000,
            "platform": "YouTube",
        },
        captured_at=now,
    )
    report = build_decision_report(
        sector="Dining",
        keyword="Dining",
        goal="conversions",
        language="Cantonese",
        budget_hkd=3_000,
        records=[rec],
        insights_by_record={},
        track_b_rows=[],
        linked_job_id="job-1",
        ai_configured=False,
    )
    assert report["full_plan"]["status"] == "infeasible"
    assert report["full_plan"]["selected"] == []
    assert report["kol_breakdown"] == []

    sim = resolve_export_simulation(report)
    assert sim["selected_count"] == 0
    assert sim["total_spend_hkd"] == 0
    assert sim["kol_breakdown"] == []


def test_chinese_tens_parsing_tier_unknown_and_html_roas() -> None:
    assert _parse_number_token("二十", "萬") == 200_000.0
    assert _parse_number_token("三十", "萬") == 300_000.0
    assert _parse_number_token("二十五", "萬") == 250_000.0
    assert _parse_number_token("十五", "萬") == 150_000.0

    parsed = parse_natural_language_brief("推廣咖啡，預算二十萬，YouTube", use_llm_polish=False)
    assert parsed["mandatory_constraints"]["budget_hkd"] == 200_000

    assert _classify_creator_tier(None) == "unknown"
    assert _classify_creator_tier(0) == "nano"
    assert _classify_creator_tier(10_000) == "micro"
    assert _classify_creator_tier(100_000) == "mid"
    assert _classify_creator_tier(500_000) == "macro"

    now = utcnow()
    rec = AcceptedRecord(
        id="rec-zero",
        job_id="job-1",
        raw_evidence_id="ev-1",
        source_id="src-1",
        config_hash="a" * 64,
        deduplication_key="z" * 64,
        url="https://www.youtube.com/watch?v=zero",
        payload={
            "creator": "Zero ROAS Creator",
            "title": "Test",
            "views": 200_000,
            "platform": "YouTube",
        },
        captured_at=now,
    )
    infeasible_report = build_decision_report(
        sector="Dining",
        keyword="Dining",
        goal="conversions",
        language="Cantonese",
        budget_hkd=3_000,
        records=[rec],
        insights_by_record={},
        track_b_rows=[],
        linked_job_id="job-1",
        ai_configured=False,
    )
    html_doc = render_printable_html_report(infeasible_report, "Test Co")
    assert "預期 ROAS —" in html_doc
    assert "—×" not in html_doc

    sim_zero = resolve_export_simulation(
        {
            "query": {
                "sector": "Dining",
                "keyword": "Dining",
                "budget_hkd": 20000,
                "platforms": ["YouTube"],
            },
            "assumptions": {
                "aov_hkd": 200.0,
                "margin_pct": 50.0,
                "ctr_pct": 0.0,
                "cvr_pct": 0.0,
            },
            "kol_recommendations": [
                {
                    "creator_name": "Zero Clicks",
                    "platform": "YouTube",
                    "quote_hkd": 5000,
                    "observed_views": 20000,
                }
            ],
            "full_plan": {"selected": [{"creator_name": "Zero Clicks"}]},
            "provenance": {
                "total_scraped_records": 1,
                "freshness_summary": {"fresh": 1, "aging": 0, "stale": 0},
            },
        }
    )
    html_zero = render_printable_html_report(infeasible_report, "Test Co", sim=sim_zero)
    assert "預期 ROAS 0.00×" in html_zero


# ---------------------------------------------------------------------------
# market_intel.py: canonical_creator_key matching
# ---------------------------------------------------------------------------


def test_market_intel_matches_records_via_canonical_creator_key() -> None:
    now = utcnow()
    rec = AcceptedRecord(
        id="rec-canon",
        job_id="job-1",
        raw_evidence_id="ev-canon",
        source_id="src-1",
        config_hash="a" * 64,
        deduplication_key="k" * 64,
        url="https://www.youtube.com/watch?v=canon1",
        payload={
            "creator": "  @HK  Foodie Ah Ming ",
            "title": "旺角實測 Klook 優惠碼",
            "views": 30_000,
            "platform": "YouTube",
            "recent_videos": [
                {
                    "title": "旺角實測 Klook 優惠碼",
                    "url": "https://www.youtube.com/watch?v=canon1",
                    "views": 30_000,
                }
            ],
        },
        captured_at=now,
    )
    summary, by_creator = build_market_intelligence(
        kol_candidates=[
            {
                "creator_name": "HK Foodie Ah Ming",
                "platform": "YouTube",
                "observed_views": 30_000,
                "quote_hkd": 6_000,
            }
        ],
        records=[rec],
        evidence_hashes_by_id={"ev-canon": "b" * 64},
    )
    assert summary["scraped_video_count"] == 1
    assert by_creator["HK Foodie Ah Ming"]["provenance_sha256"] == "b" * 64
    assert by_creator["HK Foodie Ah Ming"]["ad_saturation_pct"] == 100.0
    assert by_creator["HK Foodie Ah Ming"]["detected_brands"] == ["Klook"]


# ---------------------------------------------------------------------------
# P0 #7 & P1 #11: copilot.py safe parsing + analyzer.py Gemini safe candidates
# ---------------------------------------------------------------------------


def test_copilot_safe_numeric_parsing_and_error_handling() -> None:
    captured: list[tuple[str, str, dict[str, Any] | None]] = []

    class _FakeClient:
        def request(self, method: str, path: str, *, params=None, json_body=None):
            captured.append((method, path, json_body))
            return {"ok": True}

    client = _FakeClient()

    # Comma-formatted & HK$ strings parse cleanly
    c1 = _execute_mcp_tool(
        client,  # type: ignore[arg-type]
        "harbourline_analyze_campaign",
        {"keyword": "Coffee", "budget_hkd": "HK$25,000"},
    )
    assert c1["status"] == "ok"
    assert captured[-1][2]["budget_hkd"] == 25_000

    # Percentage & explicit 0 preserved cleanly
    c2 = _execute_mcp_tool(
        client,  # type: ignore[arg-type]
        "harbourline_calculate_scenario",
        {
            "impressions": 0,
            "ctr": "1.8%",
            "cvr": 0,
            "value_per_conversion_hkd": "HK$180",
            "spend_hkd": "0",
            "contribution_margin": "50%",
        },
    )
    assert c2["status"] == "ok"
    body = captured[-1][2]
    assert body["impressions"] == 0
    assert body["ctr"] == pytest.approx(0.018)
    assert body["cvr"] == 0.0
    assert body["value_per_conversion_hkd"] == 180.0
    assert body["spend_hkd"] == 0.0
    assert body["contribution_margin"] == pytest.approx(0.5)

    # Bad inputs return structured error payload instead of ValueError crash
    c_bad = _execute_mcp_tool(
        client,  # type: ignore[arg-type]
        "harbourline_analyze_campaign",
        {"keyword": "Coffee", "budget_hkd": "not-a-number"},
    )
    assert c_bad["status"] == "error"
    assert c_bad["data"] is None


def test_analyzer_gemini_handles_empty_or_safety_blocked_candidates() -> None:
    for payload in (
        {"candidates": [], "promptFeedback": {"blockReason": "SAFETY"}},
        {"candidates": [{"finishReason": "SAFETY"}]},
        {"candidates": [{"content": {"parts": []}}]},
    ):
        transport = httpx.MockTransport(lambda _req, p=payload: httpx.Response(200, json=p))
        with httpx.Client(transport=transport) as mock_http, pytest.raises(ValueError):
            _call_gemini_chat(
                [{"role": "user", "content": "hi"}],
                api_key="AIza-test",
                model="gemini-2.5-flash",
                http_client=mock_http,
            )
