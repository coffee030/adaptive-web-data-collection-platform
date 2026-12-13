from collections.abc import Generator
from pathlib import Path

import httpx
import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session, sessionmaker

from app.config import settings
from app.core.live_discovery import extract_social_links, parse_youtube_search_html
from app.db import Base, build_engine, get_db
from app.main import app
from app.models import CollectionJob, JobStatus, ProfileVersion, Source
from app.seed import seed_demo_data


@pytest.fixture()
def v40_env(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> Generator[sessionmaker[Session], None, None]:
    monkeypatch.setattr(settings, "capture_dir", str(tmp_path / "captures"))
    monkeypatch.setattr(settings, "llm_api_key", "")
    db_path = tmp_path / "test_v40.db"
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


def test_core_sources_and_schedules_hide_fixtures_by_default(
    v40_env: sessionmaker[Session],
) -> None:
    with v40_env() as db:
        db.add(
            Source(
                name="Live Non-Fixture Check",
                base_url="https://example.org",
                approval_status="approved",
                is_fixture=False,
                rate_limit_ms=1000,
            )
        )
        db.commit()

    with TestClient(app) as client:
        _login(client, "admin", "admin123")

        ui_sources = client.get("/api/core/sources?include_fixtures=false")
        assert ui_sources.status_code == 200
        non_fixture_sources = ui_sources.json()
        assert len(non_fixture_sources) > 0, "Expected at least one non-fixture source"
        assert all(not s["is_fixture"] for s in non_fixture_sources)
        assert any(s["name"] == "Live Non-Fixture Check" for s in non_fixture_sources)

        all_sources = client.get("/api/core/sources?include_fixtures=true")
        assert all_sources.status_code == 200
        assert any(s["is_fixture"] for s in all_sources.json())
        assert len(all_sources.json()) > len(non_fixture_sources)


def test_enriched_schedule_fields_and_last_job_status(
    v40_env: sessionmaker[Session],
) -> None:
    with v40_env() as db:
        src = Source(
            name="Live Monitor Source",
            base_url="https://example.org",
            approval_status="approved",
            is_fixture=False,
            rate_limit_ms=1000,
        )
        db.add(src)
        db.flush()
        prof = ProfileVersion(
            source_id=src.id,
            version=1,
            config_hash="h" * 64,
            configuration={
                "start_url": "https://example.org/items",
                "item_selector": "div.card",
                "fields": {"title": "h2", "url": "a::attr(href)"},
                "next_page_selector": "",
                "max_pages": 1,
            },
            is_active=True,
        )
        db.add(prof)
        db.flush()
        src_id = src.id
        prof_id = prof.id
        db.commit()

    with TestClient(app) as client:
        _login(client, "operator", "operator123")

        create_res = client.post(
            "/api/core/schedules",
            json={
                "name": "HK EV Trend Watch",
                "source_id": src_id,
                "interval_minutes": 30,
                "keyword_override": "HK EV Charging",
                "proxy_mode": "proxy_a",
                "max_items": 45,
            },
        )
        assert create_res.status_code == 201
        sched = create_res.json()
        assert sched["keyword_override"] == "HK EV Charging"
        assert sched["proxy_mode"] == "proxy_a"
        assert sched["max_items"] == 45
        assert sched["last_job_status"] is None

        # Simulate a completed job linked to this schedule and verify last_job_status surfaces
        with v40_env() as db:
            job = CollectionJob(
                source_id=src_id,
                profile_version_id=prof_id,
                config_hash="h" * 64,
                status=JobStatus.COMPLETED.value,
            )
            db.add(job)
            db.flush()
            from app.models import ScheduledJob

            row = db.get(ScheduledJob, sched["id"])
            assert row is not None
            row.last_job_id = job.id
            db.commit()

        listed = client.get("/api/core/schedules")
        assert listed.status_code == 200
        matched = [item for item in listed.json() if item["id"] == sched["id"]]
        assert len(matched) == 1
        assert matched[0]["last_job_status"] == "completed"


def test_harbourline_flexible_objective_price_and_tier_brief(
    v40_env: sessionmaker[Session],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    def _mock_scrape(db: Session, **kwargs):
        from app.core.scraper import save_capture_bytes
        from app.models import AcceptedRecord, RawEvidence

        src, prof = (
            db.query(Source).filter(Source.is_fixture.is_(False)).first(),
            None,
        )
        if src is None:
            src = Source(
                name="Test Live Discovery",
                base_url="https://www.youtube.com",
                approval_status="approved",
                is_fixture=False,
                rate_limit_ms=100,
            )
            db.add(src)
            db.flush()
        prof = (
            db.query(ProfileVersion)
            .filter(ProfileVersion.source_id == src.id)
            .first()
        )
        if prof is None:
            prof = ProfileVersion(
                source_id=src.id,
                version=1,
                config_hash="a" * 64,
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
            accepted_count=2,
        )
        db.add(job)
        db.flush()
        ev = RawEvidence(
            job_id=job.id,
            url="https://www.youtube.com/results?search_query=coffee",
            http_status=200,
            content_hash="b" * 64,
            storage_path=save_capture_bytes(job.id, "ev1", b"<html></html>"),
            byte_size=13,
        )
        db.add(ev)
        db.flush()
        rec1 = AcceptedRecord(
            job_id=job.id,
            raw_evidence_id=ev.id,
            source_id=src.id,
            config_hash=prof.config_hash,
            deduplication_key="d1" + "0" * 62,
            url="https://www.youtube.com/watch?v=micro1",
            payload={
                "creator": "Micro HK Foodie",
                "title": "Coffee Review",
                "views": 45_000,
                "platform": "YouTube",
                "social_links": {
                    "youtube": "https://www.youtube.com/@microhk",
                    "instagram": "https://www.instagram.com/microhk/",
                },
            },
        )
        rec2 = AcceptedRecord(
            job_id=job.id,
            raw_evidence_id=ev.id,
            source_id=src.id,
            config_hash=prof.config_hash,
            deduplication_key="d2" + "0" * 62,
            url="https://www.youtube.com/watch?v=macro1",
            payload={
                "creator": "Macro Star HK",
                "title": "Coffee Tour",
                "views": 800_000,
                "platform": "YouTube",
            },
        )
        db.add_all([rec1, rec2])
        db.commit()
        return job, [rec1, rec2]

    monkeypatch.setattr("app.harbourline.router.run_live_keyword_scrape", _mock_scrape)

    with TestClient(app) as client:
        _login(client, "planner_dining", "planner123")
        res = client.post(
            "/api/harbourline/analyze",
            json={
                "sector": "Dining",
                "keyword": "HK Pour Over Coffee",
                "budget_hkd": 25000,
                "goal": "Drive 300 café voucher redemptions this month",
                "language": "English",
                "platforms": ["YouTube", "Instagram", "Threads", "X"],
                "product_price_hkd": 420,
                "target_audience": "HK Specialty Coffee Drinkers 24-40",
                "content_format": "Short Reels + Taste Test",
                "creator_tier": "micro",
            },
        )
        assert res.status_code == 201
        report = res.json()["report"]
        assert report["query"]["goal"] == "Drive 300 café voucher redemptions this month"
        assert report["assumptions"]["aov_hkd"] == 420.0
        assert report["brief_context"]["target_audience"] == "HK Specialty Coffee Drinkers 24-40"
        assert report["brief_context"]["creator_tier"] == "micro"
        # Matching requested micro tier is prioritized first
        assert report["kol_recommendations"][0]["creator_tier"] == "micro"
        assert report["kol_recommendations"][0]["creator_name"] == "Micro HK Foodie"
        assert "instagram" in report["kol_recommendations"][0]["social_links"]


def test_extract_social_links_decodes_redirect_urls_and_skips_non_profile_paths() -> None:
    html = (
        '<a href="https://www.youtube.com/redirect?q=https%3A%2F%2Fwww.instagram.com%2Fexplore%2F">Explore</a>'
        '<a href="https://www.youtube.com/redirect?q=https%3A%2F%2Fwww.instagram.com%2Fhkfoodielife%2F">IG</a>'
        '<a href="https://threads.net/@hkfoodielife">Threads</a>'
        '<a href="https://x.com/hkfoodielife">X</a>'
    )
    links = extract_social_links(html, "https://www.youtube.com/@hkfoodie")
    assert links["youtube"] == "https://www.youtube.com/@hkfoodie"
    assert links["instagram"] == "https://www.instagram.com/hkfoodielife/"
    assert links["threads"] == "https://threads.net/@hkfoodielife"
    assert links["x"] == "https://x.com/hkfoodielife"
    assert parse_youtube_search_html("<html></html>") == []
    assert httpx.__name__ == "httpx"
