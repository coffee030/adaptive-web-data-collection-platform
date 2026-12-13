from collections.abc import Generator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session, sessionmaker

from app.config import settings
from app.core.scraper import save_capture_bytes
from app.db import Base, build_engine, get_db
from app.main import app
from app.models import (
    AcceptedRecord,
    CollectionJob,
    JobStatus,
    ProfileVersion,
    RawEvidence,
    Source,
    utcnow,
)
from app.seed import seed_demo_data


@pytest.fixture()
def v6_env(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> Generator[sessionmaker[Session], None, None]:
    monkeypatch.setattr(settings, "capture_dir", str(tmp_path / "captures"))
    monkeypatch.setattr(settings, "llm_api_key", "")
    db_path = tmp_path / "test_harbourline_v6.db"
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


def test_best_fit_budget_ranking_and_unit_economics_diagnostics(
    v6_env: sessionmaker[Session],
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
        src, job, ev = _create_source_and_job(db, name="V6RankSrc")
        recs = [
            AcceptedRecord(
                job_id=job.id,
                raw_evidence_id=ev.id,
                source_id=src.id,
                config_hash=job.config_hash,
                deduplication_key="a" * 64,
                url="https://www.youtube.com/watch?v=mid_expensive",
                payload={
                    "creator": "Expensive Mid Creator",
                    "title": "Luxury Dim Sum Tour",
                    "views": 250_000,  # ~HK$45k quote > HK$20k budget
                    "platform": "YouTube",
                    "query_keyword": keyword,
                },
                captured_at=utcnow(),
            ),
            AcceptedRecord(
                job_id=job.id,
                raw_evidence_id=ev.id,
                source_id=src.id,
                config_hash=job.config_hash,
                deduplication_key="b" * 64,
                url="https://www.youtube.com/watch?v=micro_fit",
                payload={
                    "creator": "Micro Fit Creator",
                    "title": "SSP Dim Sum Hidden Gems",
                    "views": 35_000,  # ~HK$6.5k quote <= HK$20k budget
                    "platform": "YouTube",
                    "social_links": {"instagram": "https://www.instagram.com/microfit/"},
                    "query_keyword": keyword,
                },
                captured_at=utcnow(),
            ),
            AcceptedRecord(
                job_id=job.id,
                raw_evidence_id=ev.id,
                source_id=src.id,
                config_hash=job.config_hash,
                deduplication_key="c" * 64,
                url="https://www.youtube.com/watch?v=nano_fit",
                payload={
                    "creator": "Nano Budget Creator",
                    "title": "Cheap Dim Sum Bites",
                    "views": 8_500,  # ~HK$3k quote <= HK$20k budget
                    "platform": "YouTube",
                    "query_keyword": keyword,
                },
                captured_at=utcnow(),
            ),
        ]
        db.add_all(recs)
        db.commit()
        return job, recs

    monkeypatch.setattr("app.harbourline.router.run_live_keyword_scrape", _mock_scrape)

    with TestClient(app) as client:
        _login(client, "planner_dining", "planner123")
        res = client.post(
            "/api/harbourline/analyze",
            json={
                "sector": "Dining",
                "keyword": "深水埗點心",
                "budget_hkd": 20000,
                "goal": "conversions",
                "language": "Cantonese",
                "platforms": ["YouTube", "Instagram"],
                "product_price_hkd": 180,
                "creator_tier": "micro",
            },
        )
        assert res.status_code == 201
        body = res.json()
        report = body["report"]
        kols = report["kol_recommendations"]
        assert kols[0]["creator_name"] == "Micro Fit Creator"
        assert kols[0]["fits_budget"] is True
        assert kols[0]["tier_match"] is True
        assert kols[-1]["creator_name"] == "Expensive Mid Creator"
        assert kols[-1]["fits_budget"] is False

        diag = report["diagnostics"]
        assert diag["within_budget_count"] == 2
        assert diag["over_budget_count"] == 1
        assert diag["micro_nano_under_budget_count"] == 2
        assert diag["net_profit_hkd"] < 0
        assert diag["required_ltv_multiplier"] > 1.0
        assert diag["break_even_aov_hkd"] > 180


def test_simulate_plan_sensitivity_lab_ltv_and_active_media(v6_env: sessionmaker[Session]) -> None:
    with TestClient(app) as client:
        _login(client, "planner_dining", "planner123")
        kol_payload = [
            {
                "creator_name": "Micro Fit Creator",
                "platform": "YouTube",
                "quote_hkd": 6500,
                "observed_views": 35000,
                "pricing_basis": "market_estimate",
                "social_links": {"youtube": "https://youtube.com/@microfit"},
            }
        ]

        res_base = client.post(
            "/api/harbourline/simulate-plan",
            json={
                "sector": "Dining",
                "budget_hkd": 20000,
                "platforms": ["YouTube", "Instagram", "Threads"],
                "selected_kols": kol_payload,
                "aov_override": 200.0,
                "margin_override": 0.6,
                "ctr_override": 0.02,
                "cvr_override": 0.03,
            },
        )
        assert res_base.status_code == 200
        sim_base = res_base.json()
        assert sim_base["assumptions"]["ltv_multiplier"] == 1.0
        assert sim_base["kol_breakdown"][0]["active_media"] == ["YouTube"]
        rev_1x = sim_base["scenarios"]["base"]["attributed_revenue_hkd"]
        roas_1x = sim_base["scenarios"]["base"]["roas"]

        res_ltv = client.post(
            "/api/harbourline/simulate-plan",
            json={
                "sector": "Dining",
                "budget_hkd": 20000,
                "platforms": ["YouTube", "Instagram", "Threads"],
                "selected_kols": kol_payload,
                "aov_override": 200.0,
                "margin_override": 0.6,
                "ctr_override": 0.02,
                "cvr_override": 0.03,
                "ltv_multiplier": 2.5,
            },
        )
        assert res_ltv.status_code == 200
        sim_ltv = res_ltv.json()
        assert sim_ltv["assumptions"]["ltv_multiplier"] == 2.5
        assert sim_ltv["scenarios"]["base"]["attributed_revenue_hkd"] == round(rev_1x * 2.5, 2)
        assert sim_ltv["scenarios"]["base"]["roas"] == round((rev_1x * 2.5) / 6500, 4)
        assert roas_1x is not None and sim_ltv["scenarios"]["base"]["roas"] > roas_1x
        assert (
            sim_ltv["payback_curve"][-1]["net_position_hkd"]
            > sim_base["payback_curve"][-1]["net_position_hkd"]
        )


def test_track_b_bulk_csv_import_validation_isolation_and_dp_integration(
    v6_env: sessionmaker[Session],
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
        src, job, ev = _create_source_and_job(db, name="V6CsvSrc")
        rec = AcceptedRecord(
            job_id=job.id,
            raw_evidence_id=ev.id,
            source_id=src.id,
            config_hash=job.config_hash,
            deduplication_key="d" * 64,
            url="https://www.youtube.com/watch?v=csv_kol",
            payload={
                "creator": "Agency Star HK",
                "title": "Dim Sum Tasting",
                "views": 28_000,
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
        run_res = client.post(
            "/api/harbourline/analyze",
            json={
                "sector": "Dining",
                "keyword": "Dim Sum",
                "budget_hkd": 20000,
                "product_price_hkd": 180,
            },
        )
        assert run_res.status_code == 201
        run_id = run_res.json()["run_id"]

        # All-invalid CSV returns 422 with per-row errors
        bad_csv = "\n".join(
            [
                "creator_name,platform,deliverable,quote_hkd,median_views,hk_audience_share,verified_linkage,quote_type",
                "Bad Indicative,YouTube,Dedicated Video,5000,20000,0.8,true,indicative",
                "Bad Unverified,YouTube,Dedicated Video,5000,20000,0.8,false,firm",
                "Bad Zero Quote,YouTube,Dedicated Video,0,20000,0.8,true,firm",
                "Bad Zero Views,YouTube,Dedicated Video,5000,0,0.8,true,firm",
                "Bad Zero Share,YouTube,Dedicated Video,5000,20000,0,true,firm",
            ]
        )
        bad_res = client.post(
            "/api/harbourline/evidence/import-csv",
            json={"csv_text": bad_csv, "run_id": run_id},
        )
        assert bad_res.status_code == 422
        assert len(bad_res.json()["detail"]["errors"]) == 5

        # Mixed CSV imports only strictly valid firm quotes (with @handle normalization)
        mixed_csv = "\n".join(
            [
                "creator_name,platform,deliverable,quote_hkd,median_views,hk_audience_share,verified_linkage,quote_type",
                "@Agency Star HK,YouTube,Dedicated Video,7200,32000,0.85,true,firm",
                "Indicative Only,YouTube,Dedicated Video,5000,18000,0.8,true,indicative",
                "TST Bakery Guide,YouTube,Dedicated Video,5800,24000,0.88,true,firm",
            ]
        )
        ok_res = client.post(
            "/api/harbourline/evidence/import-csv",
            json={"csv_text": mixed_csv, "run_id": run_id},
        )
        assert ok_res.status_code == 201
        data = ok_res.json()
        assert data["imported_count"] == 2
        assert data["rejected_count"] == 1
        assert data["errors"][0]["creator_name"] == "Indicative Only"

        # @Agency Star HK matched Agency Star HK cleanly in rebuilt report
        star = next(
            k
            for k in data["report"]["kol_recommendations"]
            if k["creator_name"] == "Agency Star HK"
        )
        assert star["pricing_basis"] == "verified_track_b"
        assert star["quote_hkd"] == 7200

        # Track B DP research run picks up newly imported firm quotes
        dp_res = client.post(
            "/api/harbourline/research/run",
            json={
                "brief_text": "Rate card DP run",
                "market": "Hong Kong",
                "platform": "YouTube",
                "deliverable": "Dedicated Video",
                "full_budget_hkd": 15000,
                "test_budget_hkd": 8000,
                "mode": "standard",
                "hybrid_consent": False,
            },
        )
        assert dp_res.status_code == 201
        selected_names = {
            s["creator_name"] for s in dp_res.json()["allocation_result"]["full_plan"]["selected"]
        }
        assert "@Agency Star HK" in selected_names or "TST Bakery Guide" in selected_names

        # Cross-company isolation: skincare planner cannot attach to dining run or see evidence
        _login(client, "planner_skincare", "planner123")
        cross_res = client.post(
            "/api/harbourline/evidence/import-csv",
            json={"csv_text": mixed_csv, "run_id": run_id},
        )
        assert cross_res.status_code == 404
        skincare_ev = client.get("/api/harbourline/evidence").json()
        assert len(skincare_ev) > 0, "Expected seeded skincare commercial evidence rows"
        assert all(ev["creator_name"] != "TST Bakery Guide" for ev in skincare_ev)

        # Operator denied (403)
        _login(client, "operator", "operator123")
        op_res = client.post(
            "/api/harbourline/evidence/import-csv",
            json={"csv_text": mixed_csv},
        )
        assert op_res.status_code == 403


def test_export_parity_empty_shortlist_nl_parser_and_long_goal_plan(
    v6_env: sessionmaker[Session],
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
        src, job, ev = _create_source_and_job(db, name="V6ExportSrc")
        rec = AcceptedRecord(
            job_id=job.id,
            raw_evidence_id=ev.id,
            source_id=src.id,
            config_hash=job.config_hash,
            deduplication_key="e" * 64,
            url="https://www.instagram.com/reel/abc",
            payload={
                "creator": "IG Cafe Reviewer",
                "title": "Mong Kok Cafe",
                "views": 22_000,
                "platform": "Instagram",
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

        # 1. NL parser cleans multi-format tokens & trailing English prepositions, blocks bad LLM
        p1 = client.post(
            "/api/harbourline/parse-brief",
            json={
                "brief_text": (
                    "預算1.5萬推廣旺角精品咖啡店，客單價$85，"
                    "要IG同Threads探店短片，近30日"
                )
            },
        ).json()
        assert p1["keyword"] == "旺角精品咖啡店"
        assert p1["mandatory_constraints"]["platforms"] == ["Instagram", "Threads"]
        assert p1["preferences"]["recency_window"] == "30d"

        p2 = client.post(
            "/api/harbourline/parse-brief",
            json={
                "brief_text": (
                    "Budget HK$25,000 selling $480 hydrating serum in HK, "
                    "must be YouTube and Instagram"
                )
            },
        ).json()
        assert p2["keyword"] == "hydrating serum"

        # LLM hint pollution guard (creator tiers, platforms, and over-long sentences rejected)
        monkeypatch.setattr(settings, "llm_api_key", "dummy-key")
        monkeypatch.setattr(
            "app.harbourline.advisor._polish_brief_with_llm",
            lambda _txt: {
                "target_audience": (
                    "Hong Kong diners interested in affordable dim sum "
                    "willing to purchase online on YouTube"
                ),
                "content_format": "YouTube and IG",
            },
        )
        p3 = client.post(
            "/api/harbourline/parse-brief",
            json={"brief_text": "預算2萬賣$180深水埗點心"},
        ).json()
        assert "youtube" not in p3["preferences"]["target_audience"].lower()
        assert len(p3["preferences"]["target_audience"]) <= 48
        assert p3["preferences"]["content_format"] != "YouTube and IG"
        monkeypatch.setattr(settings, "llm_api_key", "")

        # 2. Export preserves report AOV=180 (not 280), supports empty=1 and ltv_multiplier
        res = client.post(
            "/api/harbourline/analyze",
            json={
                "sector": "Dining",
                "keyword": "Mong Kok Cafe",
                "budget_hkd": 20000,
                "product_price_hkd": 180,
                "goal": "Drive 500 café trial signups before Lunar New Year in HK",
            },
        )
        assert res.status_code == 201
        run_id = res.json()["run_id"]

        json_exp = client.get(f"/api/harbourline/analyze/{run_id}/export?format=json").json()
        assert json_exp["active_simulation"]["assumptions"]["aov_hkd"] == 180.0

        json_ltv = client.get(
            f"/api/harbourline/analyze/{run_id}/export?format=json&ltv_multiplier=2.0"
        ).json()
        assert json_ltv["active_simulation"]["assumptions"]["ltv_multiplier"] == 2.0
        base_rev = json_exp["active_simulation"]["scenarios"]["base"]["attributed_revenue_hkd"]
        assert (
            json_ltv["active_simulation"]["scenarios"]["base"]["attributed_revenue_hkd"]
            == round(base_rev * 2, 2)
        )

        empty_exp = client.get(
            f"/api/harbourline/analyze/{run_id}/export?format=json&empty=1"
        ).json()
        assert empty_exp["active_simulation"]["selected_count"] == 0
        assert empty_exp["active_simulation"]["kol_breakdown"] == []

        # 3. upgrade_kol_quote preserves creator's actual Instagram platform
        up_res = client.post(
            f"/api/harbourline/analyze/{run_id}/quote",
            json={"creator_name": "IG Cafe Reviewer", "quote_hkd": 5500},
        )
        assert up_res.status_code == 200
        ev_rows = client.get("/api/harbourline/evidence").json()
        ig_ev = next(e for e in ev_rows if e["creator_name"] == "IG Cafe Reviewer")
        assert ig_ev["platform"] == "Instagram"
        assert ig_ev["median_views"] == 22000

        # 4. Saving plan with >32 char custom goal succeeds cleanly
        plan_res = client.post(
            "/api/harbourline/plans",
            json={
                "name": "Long Goal Plan",
                "sector": "Dining",
                "keyword": "Mong Kok Cafe",
                "platforms": ["Instagram"],
                "budget_hkd": 20000,
                "goal": "Drive 500 café trial signups before Lunar New Year in HK",
                "linked_run_id": run_id,
                "selected_kols": [{"creator_name": "IG Cafe Reviewer", "quote_hkd": 5500}],
                "predicted_summary": {"expected_roas": 1.8},
            },
        )
        assert plan_res.status_code == 201
