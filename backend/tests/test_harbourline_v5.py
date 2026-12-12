from collections.abc import Generator
from datetime import timedelta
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
def v5_env(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> Generator[sessionmaker[Session], None, None]:
    monkeypatch.setattr(settings, "capture_dir", str(tmp_path / "captures"))
    monkeypatch.setattr(settings, "llm_api_key", "")
    db_path = tmp_path / "test_harbourline_v5.db"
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


def _create_source_and_job(
    db: Session,
    *,
    name: str,
    is_fixture: bool,
) -> tuple[Source, CollectionJob, RawEvidence]:
    src = Source(
        name=name,
        base_url="https://www.youtube.com",
        approval_status="approved",
        is_fixture=is_fixture,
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
    ev = RawEvidence(
        job_id=job.id,
        url="https://www.youtube.com/results?search_query=hk",
        http_status=200,
        content_hash="d" * 64,
        storage_path=save_capture_bytes(job.id, "ev", b"<html></html>"),
        byte_size=13,
    )
    db.add(ev)
    db.flush()
    return src, job, ev


def test_parse_brief_cantonese_and_english_deterministic_offline(
    v5_env: sessionmaker[Session],
) -> None:
    with TestClient(app) as client:
        _login(client, "planner_dining", "planner123")

        res_zh = client.post(
            "/api/harbourline/parse-brief",
            json={
                "brief_text": "預算2萬賣$180深水埗點心，一定要香港YouTube同IG，最好近半年微網紅",
            },
        )
        assert res_zh.status_code == 200
        data_zh = res_zh.json()
        assert data_zh["parser_mode"] == "deterministic"
        assert data_zh["language"] == "Cantonese"
        assert data_zh["sector"] == "Dining"
        assert data_zh["keyword"] == "深水埗點心"
        assert data_zh["mandatory_constraints"] == {
            "budget_hkd": 20000,
            "product_price_hkd": 180,
            "platforms": ["YouTube", "Instagram"],
            "market": "Hong Kong",
        }
        assert data_zh["preferences"]["creator_tier"] == "micro"
        assert data_zh["preferences"]["recency_window"] == "6m"
        assert "target_audience" in data_zh["defaults_applied"]

        res_en = client.post(
            "/api/harbourline/parse-brief",
            json={
                "brief_text": (
                    "Budget HK$25,000 selling $480 hydrating serum in HK, "
                    "must be YouTube and Instagram, prefer micro creators from last 30 days"
                ),
            },
        )
        assert res_en.status_code == 200
        data_en = res_en.json()
        assert data_en["language"] == "English"
        assert data_en["sector"] == "Skincare"
        assert data_en["mandatory_constraints"]["budget_hkd"] == 25000
        assert data_en["mandatory_constraints"]["product_price_hkd"] == 480
        assert data_en["mandatory_constraints"]["platforms"] == ["YouTube", "Instagram"]
        assert data_en["preferences"]["creator_tier"] == "micro"
        assert data_en["preferences"]["recency_window"] == "30d"

        res_min = client.post(
            "/api/harbourline/parse-brief",
            json={"brief_text": "推廣手工寵物零食"},
        )
        assert res_min.status_code == 200
        data_min = res_min.json()
        assert data_min["sector"] == "Pets & Animals"
        assert set(data_min["defaults_applied"]) >= {
            "budget_hkd",
            "product_price_hkd",
            "platforms",
            "recency_window",
            "creator_tier",
        }

        res_multi_plat = client.post(
            "/api/harbourline/parse-brief",
            json={
                "brief_text": (
                    "預算2萬賣$180深水埗點心，一定要香港YouTube、IG、Threads同X，最好近1年微網紅"
                ),
            },
        )
        assert res_multi_plat.status_code == 200
        data_mp = res_multi_plat.json()
        assert data_mp["keyword"] == "深水埗點心"
        assert data_mp["mandatory_constraints"]["platforms"] == [
            "YouTube",
            "Instagram",
            "Threads",
            "X",
        ]
        assert data_mp["preferences"]["recency_window"] == "12m"
        assert data_mp["preferences"]["creator_tier"] == "micro"


def test_discovery_excludes_fixtures_deduplicates_and_computes_freshness(
    v5_env: sessionmaker[Session],
) -> None:
    now = utcnow()
    with v5_env() as db:
        fix_src, fix_job, fix_ev = _create_source_and_job(
            db, name="Benchmark Fixture Source", is_fixture=True
        )
        live_src, live_job, live_ev = _create_source_and_job(
            db, name="Live Public Source", is_fixture=False
        )

        # Fixture row that MUST NOT appear on /api/harbourline/discovery
        db.add(
            AcceptedRecord(
                job_id=fix_job.id,
                raw_evidence_id=fix_ev.id,
                source_id=fix_src.id,
                config_hash=fix_job.config_hash,
                deduplication_key="f" * 64,
                url="https://fixture.local/creator-secret",
                payload={
                    "creator": "Fixture Secret Creator",
                    "title": "Fixture Only Item",
                    "views": 99999,
                    "platform": "YouTube",
                },
                captured_at=now - timedelta(hours=1),
            )
        )

        # Canonical creator with two observations across time (fresh 2h + older 5d)
        db.add_all(
            [
                AcceptedRecord(
                    job_id=live_job.id,
                    raw_evidence_id=live_ev.id,
                    source_id=live_src.id,
                    config_hash=live_job.config_hash,
                    deduplication_key="1" * 64,
                    url="https://www.youtube.com/watch?v=vid_old",
                    payload={
                        "creator": "  @hk foodie ah ming ",
                        "title": "Old Dim Sum Tour",
                        "views": 18000,
                        "platform": "YouTube",
                    },
                    captured_at=now - timedelta(days=5),
                ),
                AcceptedRecord(
                    job_id=live_job.id,
                    raw_evidence_id=live_ev.id,
                    source_id=live_src.id,
                    config_hash=live_job.config_hash,
                    deduplication_key="2" * 64,
                    url="https://www.youtube.com/watch?v=vid_new",
                    payload={
                        "creator": "HK Foodie Ah Ming",
                        "title": "Latest SSP Dim Sum",
                        "views": 32000,
                        "platform": "YouTube",
                        "social_links": {
                            "youtube": "https://www.youtube.com/@hkfoodieahming",
                            "instagram": "https://www.instagram.com/hkfoodieahming/",
                        },
                    },
                    captured_at=now - timedelta(hours=2),
                ),
                AcceptedRecord(
                    job_id=live_job.id,
                    raw_evidence_id=live_ev.id,
                    source_id=live_src.id,
                    config_hash=live_job.config_hash,
                    deduplication_key="3" * 64,
                    url="https://www.youtube.com/watch?v=vid_aging",
                    payload={
                        "creator": "Aging Creator HK",
                        "title": "Aging Review",
                        "views": 12000,
                        "platform": "YouTube",
                    },
                    captured_at=now - timedelta(days=3),
                ),
                AcceptedRecord(
                    job_id=live_job.id,
                    raw_evidence_id=live_ev.id,
                    source_id=live_src.id,
                    config_hash=live_job.config_hash,
                    deduplication_key="4" * 64,
                    url="https://www.youtube.com/watch?v=vid_stale",
                    payload={
                        "creator": "Stale Creator HK",
                        "title": "Stale Review",
                        "views": 9000,
                        "platform": "YouTube",
                    },
                    captured_at=now - timedelta(days=10),
                ),
            ]
        )
        db.commit()

    with TestClient(app) as client:
        _login(client, "planner_dining", "planner123")
        res = client.get("/api/harbourline/discovery")
        assert res.status_code == 200
        items = res.json()

        creators = [it["observed_track_a"]["creator"] for it in items]
        assert "Fixture Secret Creator" not in creators
        assert creators.count("HK Foodie Ah Ming") == 1

        by_name = {it["observed_track_a"]["creator"]: it for it in items}
        ming = by_name["HK Foodie Ah Ming"]
        assert ming["freshness_status"] == "fresh"
        assert ming["age_hours"] < 24.0
        assert ming["videos_found"] == 2
        assert len(ming["video_history"]) == 2
        assert ming["observed_track_a"]["title"] == "Latest SSP Dim Sum"
        assert ming["social_links"]["instagram"] == "https://www.instagram.com/hkfoodieahming/"
        assert ming["commercial_track_b"] is not None

        assert by_name["Aging Creator HK"]["freshness_status"] == "aging"
        assert 24.0 <= by_name["Aging Creator HK"]["age_hours"] <= 168.0

        assert by_name["Stale Creator HK"]["freshness_status"] == "stale"
        assert by_name["Stale Creator HK"]["age_hours"] > 168.0


def test_analyze_recency_signature_guard_and_refresh_stale(
    v5_env: sessionmaker[Session],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    calls: list[dict[str, object]] = []

    # Legacy signature WITHOUT recency_window and WITHOUT **kwargs to test inspect.signature guard
    def _legacy_scrape(
        db: Session,
        *,
        keyword: str,
        sector: str,
        language: str = "Cantonese",
        platforms: list[str] | None = None,
    ):
        calls.append({"keyword": keyword, "sector": sector, "mode": "legacy"})
        src, job, ev = _create_source_and_job(db, name=f"LegacySrc-{len(calls)}", is_fixture=False)
        rec = AcceptedRecord(
            job_id=job.id,
            raw_evidence_id=ev.id,
            source_id=src.id,
            config_hash=job.config_hash,
            deduplication_key=f"leg{len(calls)}" + "0" * 61,
            url=f"https://www.youtube.com/watch?v=leg{len(calls)}",
            payload={
                "creator": "Kowloon Bites",
                "title": f"Dim Sum {len(calls)}",
                "views": None,
                "platform": "YouTube",
                "query_keyword": keyword,
            },
            captured_at=utcnow() - timedelta(days=10 if len(calls) == 1 else 0),
        )
        db.add(rec)
        db.commit()
        return job, [rec]

    monkeypatch.setattr("app.harbourline.router.run_live_keyword_scrape", _legacy_scrape)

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
                "recency_window": "6m",
            },
        )
        assert res.status_code == 201
        body = res.json()
        run_id = body["run_id"]
        report = body["report"]
        assert report["query"]["recency_window"] == "6m"
        assert report["provenance"]["freshness_summary"]["stale"] == 1
        kol = report["kol_recommendations"][0]
        assert kol["freshness_status"] == "stale"
        assert kol["observed_views"] is None  # never fabricate views when missing
        assert kol["pricing_basis"] == "verified_track_b"  # Track B preserved for Kowloon Bites

        # Now switch to modern signature accepting recency_window and run refresh-stale
        def _modern_scrape(
            db: Session,
            *,
            keyword: str,
            sector: str,
            language: str = "Cantonese",
            platforms: list[str] | None = None,
            recency_window: str = "12m",
        ):
            calls.append({"keyword": keyword, "recency_window": recency_window, "mode": "modern"})
            src, job, ev = _create_source_and_job(
                db, name=f"ModernSrc-{len(calls)}", is_fixture=False
            )
            rec = AcceptedRecord(
                job_id=job.id,
                raw_evidence_id=ev.id,
                source_id=src.id,
                config_hash=job.config_hash,
                deduplication_key=f"mod{len(calls)}" + "0" * 61,
                url=f"https://www.youtube.com/watch?v=mod{len(calls)}",
                payload={
                    "creator": "Kowloon Bites",
                    "title": "Fresh Dim Sum",
                    "views": 42000,
                    "platform": "YouTube",
                    "query_keyword": keyword,
                },
                captured_at=utcnow(),
            )
            db.add(rec)
            db.commit()
            return job, [rec]

        monkeypatch.setattr("app.harbourline.router.run_live_keyword_scrape", _modern_scrape)

        ref_res = client.post(
            "/api/harbourline/refresh-stale",
            json={"run_id": run_id, "recency_window": "30d"},
        )
        assert ref_res.status_code == 200
        ref_data = ref_res.json()
        assert ref_data["refreshed"] is True
        assert ref_data["stale_count"] == 1
        assert ref_data["refreshed_count"] == 1
        assert calls[-1]["recency_window"] == "30d"
        assert ref_data["report"]["kol_recommendations"][0]["freshness_status"] == "fresh"

        # Second refresh-stale when everything is already fresh should no-op cleanly
        ref_res2 = client.post(
            "/api/harbourline/refresh-stale",
            json={"run_id": run_id, "recency_window": "30d"},
        )
        assert ref_res2.status_code == 200
        assert ref_res2.json()["refreshed"] is False
        assert ref_res2.json()["fresh_count"] == 1

        # Cross-company isolation check on refresh-stale
        _login(client, "planner_skincare", "planner123")
        cross_res = client.post(
            "/api/harbourline/refresh-stale",
            json={"run_id": run_id},
        )
        assert cross_res.status_code == 404

        # Operator denied from Harbourline endpoints
        _login(client, "operator", "operator123")
        assert (
            client.post("/api/harbourline/parse-brief", json={"brief_text": "test"}).status_code
            == 403
        )
        assert client.post("/api/harbourline/refresh-stale", json={}).status_code == 403
