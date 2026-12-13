import csv
import io
import math
import random
from collections.abc import Generator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session, sessionmaker

from app.config import settings
from app.core.scraper import save_capture_bytes
from app.db import Base, build_engine, get_db
from app.harbourline.advisor import build_decision_report
from app.harbourline.market_intel import (
    build_market_intelligence,
    compute_cohort_median_cpm,
    evaluate_creator_ad_fatigue,
    evaluate_creator_fair_rate,
    evaluate_creator_momentum,
    extract_winning_hooks,
)
from app.main import app
from app.models import (
    AcceptedRecord,
    CollectionJob,
    JobStatus,
    ProfileVersion,
    RawEvidence,
    ResearchRun,
    Source,
    utcnow,
)
from app.seed import seed_demo_data


@pytest.fixture()
def v8_env(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> Generator[sessionmaker[Session], None, None]:
    monkeypatch.setattr(settings, "capture_dir", str(tmp_path / "captures"))
    monkeypatch.setattr(settings, "llm_api_key", "")
    db_path = tmp_path / "test_harbourline_v8.db"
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


def _seed_scraped_run(
    db: Session,
    *,
    company_id: str,
    keyword: str = "深水埗點心",
    with_sponsors: bool = True,
) -> tuple[ResearchRun, list[AcceptedRecord]]:
    src = Source(
        name=f"v8-src-{company_id}-{with_sponsors}",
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
        config_hash="c" * 64,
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

    sha1 = "1" * 64
    sha2 = "2" * 64
    ev1 = RawEvidence(
        job_id=job.id,
        url="https://www.youtube.com/watch?v=vid1",
        http_status=200,
        content_hash=sha1,
        storage_path=save_capture_bytes(job.id, "ev1", b"<html>v1</html>"),
        byte_size=15,
    )
    ev2 = RawEvidence(
        job_id=job.id,
        url="https://www.youtube.com/watch?v=vid2",
        http_status=200,
        content_hash=sha2,
        storage_path=save_capture_bytes(job.id, "ev2", b"<html>v2</html>"),
        byte_size=15,
    )
    db.add_all([ev1, ev2])
    db.flush()

    spon_tag = " #ad klook 優惠碼" if with_sponsors else ""
    rec1 = AcceptedRecord(
        job_id=job.id,
        raw_evidence_id=ev1.id,
        source_id=src.id,
        config_hash=prof.config_hash,
        deduplication_key="k1",
        url="https://www.youtube.com/watch?v=vid1",
        payload={
            "title": f"深水埗點心 實測 開箱{spon_tag}",
            "creator": "Kowloon Eats HK",
            "platform": "YouTube",
            "views": 40_000,
            "published_at": "3 days ago",
            "recent_videos": [
                {
                    "title": f"深水埗點心 實測{spon_tag}",
                    "url": "https://www.youtube.com/watch?v=vid1",
                    "views": 40_000,
                    "published_at": "3 days ago",
                },
                {
                    "title": "旺角夜市 實測",
                    "url": "https://www.youtube.com/watch?v=vid1b",
                    "views": 38_000,
                    "published_at": "2 weeks ago",
                },
                {
                    "title": "銅鑼灣掃街",
                    "url": "https://www.youtube.com/watch?v=vid1c",
                    "views": 18_000,
                    "published_at": "2 months ago",
                },
                {
                    "title": "尖沙咀小店",
                    "url": "https://www.youtube.com/watch?v=vid1d",
                    "views": 16_000,
                    "published_at": "4 months ago",
                },
            ],
        },
        captured_at=utcnow(),
    )
    rec2 = AcceptedRecord(
        job_id=job.id,
        raw_evidence_id=ev2.id,
        source_id=src.id,
        config_hash=prof.config_hash,
        deduplication_key="k2",
        url="https://www.youtube.com/watch?v=vid2",
        payload={
            "title": "平價點心 開箱 vlog",
            "creator": "SSP Local Guide",
            "platform": "YouTube",
            "views": 15_000,
            "published_at": "1 week ago",
            "bio_snippets": [
                "Business: foodpanda promo partner" if with_sponsors else "Food diary"
            ],
            "recent_videos": [
                {
                    "title": "平價點心 開箱 vlog",
                    "url": "https://www.youtube.com/watch?v=vid2",
                    "views": 15_000,
                    "published_at": "1 week ago",
                },
                {
                    "title": "茶餐廳平價早餐",
                    "url": "https://www.youtube.com/watch?v=vid2b",
                    "views": 14_000,
                    "published_at": "3 weeks ago",
                },
            ],
        },
        captured_at=utcnow(),
    )
    db.add_all([rec1, rec2])
    db.flush()

    report = build_decision_report(
        sector="Dining",
        keyword=keyword,
        goal="conversions",
        language="Cantonese",
        budget_hkd=20_000,
        records=[rec1, rec2],
        insights_by_record={},
        track_b_rows=[],
        linked_job_id=job.id,
        ai_configured=False,
        evidence_hashes_by_id={ev1.id: sha1, ev2.id: sha2},
    )
    run = ResearchRun(
        company_id=company_id,
        mode="v21_live",
        phase="completed",
        brief_text=f"[Dining] {keyword}",
        confirmed_criteria={"sector": "Dining", "keyword": keyword, "budget_hkd": 20_000},
        hybrid_consent=True,
        linked_job_id=job.id,
        findings=report["provenance"],
        allocation_result=report,
    )
    db.add(run)
    db.commit()
    db.refresh(run)
    return run, [rec1, rec2]


def test_property_120_randomized_market_intel_invariants() -> None:
    """120+ randomized property checks for Fair CPM, Ad Fatigue, Momentum, and Hooks."""
    rng = random.Random(20260808)
    sponsor_tokens = ["#ad", "sponsored", "優惠碼", "贊助", "klook", "foodpanda", "hktvmall"]
    hook_tokens = ["實測", "開箱", "性價比", "旺角", "review", "vlog", "平價"]
    age_strings = ["just now", "1 day ago", "3 days ago", "2 weeks ago", "3 months ago", None]

    for trial in range(125):
        creator_count = rng.randint(1, 8)
        candidates: list[dict] = []
        for idx in range(creator_count):
            views = rng.choice([None, 0, rng.randint(1_000, 300_000)])
            quote = rng.choice([0, rng.randint(1_500, 60_000)])
            vid_count = rng.randint(0, 7)
            videos = []
            for v_i in range(vid_count):
                title_parts = [f"HK Clip {trial}-{idx}-{v_i}"]
                if rng.random() < 0.35:
                    title_parts.append(rng.choice(sponsor_tokens))
                if rng.random() < 0.4:
                    title_parts.append(rng.choice(hook_tokens))
                videos.append(
                    {
                        "title": " ".join(title_parts),
                        "url": f"https://www.youtube.com/watch?v=t{trial}_{idx}_{v_i}",
                        "views": rng.choice([None, 0, rng.randint(500, 150_000)]),
                        "published_at": rng.choice(age_strings),
                    }
                )
            candidates.append(
                {
                    "creator_name": f"Creator_{trial}_{idx}",
                    "platform": rng.choice(["YouTube", "Instagram", "Threads"]),
                    "observed_views": views,
                    "quote_hkd": quote,
                    "all_videos": videos,
                    "sample_title": videos[0]["title"] if videos else f"Sample {idx}",
                    "sample_url": f"https://www.youtube.com/watch?v=s{trial}_{idx}",
                    "raw_evidence_id": f"ev-{trial}-{idx}",
                }
            )

        summary, intel_map = build_market_intelligence(
            kol_candidates=candidates,
            records=[],
            evidence_hashes_by_id=None,
        )

        cohort_cpm = summary["cohort_median_cpm_hkd"]
        if cohort_cpm is not None:
            assert math.isfinite(cohort_cpm) and cohort_cpm > 0

        assert len(intel_map) == len(candidates)
        for cand in candidates:
            intel = intel_map[cand["creator_name"]]
            assert isinstance(intel["ad_saturation_pct"], int)
            assert 0 <= intel["ad_saturation_pct"] <= 100
            assert intel["ad_fatigue_tier"] in {"clean", "moderate", "saturated"}
            if intel["ad_saturation_pct"] <= 20:
                assert intel["ad_fatigue_tier"] == "clean"
            elif intel["ad_saturation_pct"] <= 45:
                assert intel["ad_fatigue_tier"] == "moderate"
            else:
                assert intel["ad_fatigue_tier"] == "saturated"

            assert intel["detected_brands"] == sorted(set(intel["detected_brands"]))

            v_tier = intel["value_tier"]
            assert v_tier in {"undervalued", "fair", "overpriced", "unknown"}
            missing_inputs = (
                cand["observed_views"] is None
                or cand["observed_views"] <= 0
                or cohort_cpm is None
                or cand["quote_hkd"] <= 0
            )
            if missing_inputs:
                assert v_tier == "unknown"
            else:
                assert intel["creator_cpm_hkd"] is not None
                assert math.isfinite(intel["creator_cpm_hkd"])
                assert intel["fair_value_min_hkd"] is not None
                assert intel["fair_value_max_hkd"] is not None
                assert intel["fair_value_min_hkd"] <= intel["fair_value_max_hkd"]
                delta = intel["market_delta_pct"]
                assert delta is not None and math.isfinite(delta)
                if delta <= -15.0:
                    assert v_tier == "undervalued"
                elif delta <= 20.0:
                    assert v_tier == "fair"
                else:
                    assert v_tier == "overpriced"

            script = intel["negotiation_script"]
            assert isinstance(script["en"], str) and len(script["en"]) > 10
            assert isinstance(script["zh"], str) and len(script["zh"]) > 10

            if intel["views_per_day"] is not None:
                assert math.isfinite(intel["views_per_day"]) and intel["views_per_day"] >= 0

            pos_vids = [
                v for v in cand["all_videos"] if isinstance(v["views"], int) and v["views"] > 0
            ]
            if len(pos_vids) < 4:
                assert intel["momentum_label"] == "insufficient_history"
                assert intel["momentum_pct"] is None
            else:
                assert intel["momentum_label"] in {"rising_star", "steady", "declining"}
                assert intel["momentum_pct"] is not None and math.isfinite(intel["momentum_pct"])

        # Monotonicity check on ad fatigue: adding sponsored video cannot lower saturation
        base_fat = evaluate_creator_ad_fatigue(videos=candidates[0]["all_videos"])
        plus_fat = evaluate_creator_ad_fatigue(
            videos=[
                *candidates[0]["all_videos"],
                {"title": "Sponsored #ad with klook 優惠碼", "url": "https://klook.com/x"},
            ]
        )
        assert plus_fat["ad_saturation_pct"] >= base_fat["ad_saturation_pct"]
        assert "Klook" in plus_fat["detected_brands"]

        for hook_item in summary["winning_hooks"]:
            assert hook_item["lift_multiplier"] >= 1.1
            assert hook_item["video_count"] >= 1
            assert hook_item["avg_views"] > 0


def test_fair_rate_empty_cohort_and_exact_negotiation_proof() -> None:
    assert compute_cohort_median_cpm([{"observed_views": None, "quote_hkd": 5000}]) is None
    assert compute_cohort_median_cpm([{"observed_views": 0, "quote_hkd": 5000}]) is None

    res_unknown = evaluate_creator_fair_rate(
        creator_name="NoViews",
        platform="Instagram",
        observed_views=None,
        quote_hkd=6000,
        cohort_median_cpm_hkd=200.0,
    )
    assert res_unknown["value_tier"] == "unknown"
    assert res_unknown["fair_value_min_hkd"] is None
    assert res_unknown["market_delta_pct"] is None

    res_over = evaluate_creator_fair_rate(
        creator_name="PriceyKOL",
        platform="YouTube",
        observed_views=20_000,
        quote_hkd=8_000,  # CPM 400 vs cohort 200 -> +100%
        cohort_median_cpm_hkd=200.0,
    )
    assert res_over["value_tier"] == "overpriced"
    assert res_over["creator_cpm_hkd"] == 400.0
    assert res_over["fair_value_min_hkd"] == 3_400
    assert res_over["fair_value_max_hkd"] == 4_800
    assert res_over["market_delta_pct"] == 100.0
    assert "HK$200.00" in res_over["negotiation_script"]["en"]
    assert "HK$3,400–HK$4,800" in res_over["negotiation_script"]["zh"]


def test_ad_fatigue_boundary_and_false_positive_guard() -> None:
    clean = evaluate_creator_ad_fatigue(
        videos=[
            {"title": "Best address in Central for dim sum", "url": "https://youtube.com/1"},
            {"title": "Adventure hike in Sai Kung", "url": "https://youtube.com/2"},
        ]
    )
    assert clean["ad_saturation_pct"] == 0
    assert clean["ad_fatigue_tier"] == "clean"
    assert clean["detected_brands"] == []

    saturated = evaluate_creator_ad_fatigue(
        videos=[
            {"title": "Hotel deal #ad trip.com", "url": "https://trip.com/x"},
            {"title": "HKTVmall 開箱 優惠碼", "url": "https://hktvmall.com/x"},
            {"title": "Sephora 贊助實測", "url": "https://youtube.com/3"},
            {"title": "Regular vlog", "url": "https://youtube.com/4"},
        ]
    )
    assert saturated["ad_saturation_pct"] == 75
    assert saturated["ad_fatigue_tier"] == "saturated"
    assert saturated["detected_brands"] == ["HKTVmall", "Sephora", "Trip.com"]


def test_momentum_and_winning_hooks_calculations() -> None:
    rising = evaluate_creator_momentum(
        [
            {"title": "v1", "views": 10_000, "published_at": "3 months ago"},
            {"title": "v2", "views": 12_000, "published_at": "2 months ago"},
            {"title": "v3", "views": 30_000, "published_at": "5 days ago"},
            {"title": "v4", "views": 34_000, "published_at": "just now"},
        ]
    )
    assert rising["momentum_label"] == "rising_star"
    assert rising["momentum_pct"] is not None and rising["momentum_pct"] > 150.0
    assert rising["views_per_day"] is not None and rising["views_per_day"] > 0

    hooks = extract_winning_hooks(
        [
            {"title": "銅鑼灣 實測 必食", "url": "u1", "views": 50_000},
            {"title": "深水埗 實測 點心", "url": "u2", "views": 40_000},
            {"title": "普通 Vlog 1", "url": "u3", "views": 10_000},
            {"title": "普通 Vlog 2", "url": "u4", "views": 12_000},
        ]
    )
    assert len(hooks) >= 1
    assert hooks[0]["hook"] == "實測"
    assert hooks[0]["video_count"] == 2
    assert hooks[0]["lift_multiplier"] >= 1.5


def test_track_a_market_intel_never_alters_dp_optimizer(v8_env: sessionmaker[Session]) -> None:
    with v8_env() as db:
        _, recs_with_spon = _seed_scraped_run(
            db, company_id="harbour_dining_hk", keyword="點心A", with_sponsors=True
        )
        _, recs_clean = _seed_scraped_run(
            db, company_id="harbour_dining_hk", keyword="點心B", with_sponsors=False
        )

        rep_a = build_decision_report(
            sector="Dining",
            keyword="點心",
            goal="conversions",
            language="Cantonese",
            budget_hkd=20_000,
            records=recs_with_spon,
            insights_by_record={},
            track_b_rows=[],
            linked_job_id=recs_with_spon[0].job_id,
            ai_configured=False,
        )
        rep_b = build_decision_report(
            sector="Dining",
            keyword="點心",
            goal="conversions",
            language="Cantonese",
            budget_hkd=20_000,
            records=recs_clean,
            insights_by_record={},
            track_b_rows=[],
            linked_job_id=recs_clean[0].job_id,
            ai_configured=False,
        )

        assert (
            rep_a["full_plan"]["total_allocated_hkd"]
            == rep_b["full_plan"]["total_allocated_hkd"]
        )
        assert sorted(s["creator_name"] for s in rep_a["full_plan"]["selected"]) == sorted(
            s["creator_name"] for s in rep_b["full_plan"]["selected"]
        )
        assert rep_a["market_intelligence"]["competitor_radar"]
        assert rep_b["market_intelligence"]["competitor_radar"] == []


def test_data_pack_export_csv_json_and_cross_company_404(
    v8_env: sessionmaker[Session],
) -> None:
    with v8_env() as db:
        dining_run, _ = _seed_scraped_run(db, company_id="harbour_dining_hk")
        run_id = dining_run.id

    client = TestClient(app)

    # Operator (no company_id) -> 403
    _login(client, "operator", "operator123")
    assert client.get(f"/api/harbourline/analyze/{run_id}/data-pack?format=csv").status_code == 403

    # Cross-company planner -> 404
    _login(client, "planner_skincare", "planner123")
    assert client.get(f"/api/harbourline/analyze/{run_id}/data-pack?format=csv").status_code == 404
    assert client.get(f"/api/harbourline/analyze/{run_id}/data-pack?format=json").status_code == 404

    # Owner company -> 200 CSV with UTF-8 BOM & attachment header
    _login(client, "planner_dining", "planner123")
    csv_res = client.get(f"/api/harbourline/analyze/{run_id}/data-pack?format=csv")
    assert csv_res.status_code == 200
    assert "attachment" in csv_res.headers.get("content-disposition", "").lower()
    assert csv_res.content.startswith(b"\xef\xbb\xbf")
    parsed_rows = list(csv.DictReader(io.StringIO(csv_res.content.decode("utf-8-sig"))))
    assert len(parsed_rows) == 2
    assert parsed_rows[0]["provenance_sha256"] in {"1" * 64, "2" * 64}

    json_res = client.get(f"/api/harbourline/analyze/{run_id}/data-pack?format=json")
    assert json_res.status_code == 200
    assert "attachment" in json_res.headers.get("content-disposition", "").lower()
    body = json_res.json()
    assert body["run_id"] == run_id
    assert len(body["creators"]) == 2
    assert len(body["market_intelligence"]["raw_evidence_hashes"]) == 2

    # Invalid format -> 422
    assert client.get(f"/api/harbourline/analyze/{run_id}/data-pack?format=xml").status_code == 422


def test_watchlist_crud_ssrf_and_company_isolation(v8_env: sessionmaker[Session]) -> None:
    client = TestClient(app)

    # Operator -> 403 on all watchlist endpoints
    _login(client, "operator", "operator123")
    assert client.get("/api/harbourline/watchlists").status_code == 403
    assert (
        client.post(
            "/api/harbourline/watchlists",
            json={"keyword": "點心", "sector": "Dining", "interval_minutes": 1440},
        ).status_code
        == 403
    )

    # Owner company -> SSRF validation on webhook_url
    _login(client, "planner_dining", "planner123")
    for bad_url in (
        "http://localhost:8000/hook",
        "http://127.0.0.1/hook",
        "http://169.254.169.254/latest/meta-data/",
        "ftp://hooks.example.com/feed",
    ):
        bad_res = client.post(
            "/api/harbourline/watchlists",
            json={
                "keyword": "深水埗點心",
                "sector": "Dining",
                "interval_minutes": 1440,
                "webhook_url": bad_url,
            },
        )
        assert bad_res.status_code == 422, f"Expected 422 for SSRF url {bad_url}"

    # Valid creation
    create_res = client.post(
        "/api/harbourline/watchlists",
        json={
            "keyword": "深水埗點心",
            "sector": "Dining",
            "interval_minutes": 720,
            "webhook_url": "https://hooks.example.com/harbourline",
        },
    )
    assert create_res.status_code == 201
    wl = create_res.json()
    wl_id = wl["id"]
    assert wl["company_id"] == "harbour_dining_hk"
    assert wl["is_enabled"] is True

    list_res = client.get("/api/harbourline/watchlists")
    assert list_res.status_code == 200
    assert [item["id"] for item in list_res.json()] == [wl_id]

    # Cross-company isolation -> skincare cannot see or delete dining's watchlist
    _login(client, "planner_skincare", "planner123")
    assert client.get("/api/harbourline/watchlists").json() == []
    assert client.delete(f"/api/harbourline/watchlists/{wl_id}").status_code == 404

    # Owner delete -> 204
    _login(client, "planner_dining", "planner123")
    assert client.delete(f"/api/harbourline/watchlists/{wl_id}").status_code == 204
    assert client.get("/api/harbourline/watchlists").json() == []
