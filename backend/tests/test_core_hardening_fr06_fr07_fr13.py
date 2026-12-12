import concurrent.futures
import hashlib
import json
from collections.abc import Generator
from datetime import timedelta
from pathlib import Path

import httpx
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session, sessionmaker

from app.celery_app import reclaim_stale_jobs
from app.config import settings
from app.core.rate_limit import (
    acquire_origin_rate_slot,
    get_cached_etag,
    reset_local_rate_limits,
    set_cached_etag,
)
from app.core.scraper import (
    _claim_job_atomically,
    _is_attempt_still_owner,
    compute_config_hash,
    execute_collection_job,
    preview_profile,
)
from app.db import Base, build_engine, get_db
from app.main import app
from app.models import (
    AcceptedRecord,
    CollectionJob,
    ExecutionEvent,
    JobStatus,
    ProfileVersion,
    RawEvidence,
    Source,
    utcnow,
)
from app.seed import seed_demo_data


@pytest.fixture()
def db_session(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Generator[Session, None, None]:
    monkeypatch.setattr(settings, "capture_dir", str(tmp_path / "captures"))
    engine = build_engine(f"sqlite:///{tmp_path / 'fr_hardening.db'}")
    Base.metadata.create_all(bind=engine)
    session_factory = sessionmaker(bind=engine, autoflush=False, autocommit=False)
    session = session_factory()
    seed_demo_data(session)
    try:
        yield session
    finally:
        session.close()
        engine.dispose()


@pytest.fixture()
def client(db_session: Session) -> Generator[TestClient, None, None]:
    def override_get_db() -> Generator[Session, None, None]:
        yield db_session

    app.dependency_overrides[get_db] = override_get_db
    with TestClient(app) as test_client:
        yield test_client
    app.dependency_overrides.clear()


def test_shared_origin_rate_limiter_enforces_spacing_across_threads(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    reset_local_rate_limits()
    monkeypatch.setattr("app.core.rate_limit._get_redis_client", lambda: None)

    recorded_waits: list[float] = []

    def worker_call(_: int) -> float:
        return acquire_origin_rate_slot(
            "test-pub.local",
            40,
            now_ms_fn=lambda: 1_000_000,
            sleep_fn=recorded_waits.append,
        )

    with concurrent.futures.ThreadPoolExecutor(max_workers=3) as pool:
        waits = list(pool.map(worker_call, range(3)))

    assert sorted(waits) == [0.0, 0.04, 0.08]
    assert sorted(recorded_waits) == [0.04, 0.08]

    set_cached_etag("https://test-pub.local/creators", '"etag-v1"')
    assert get_cached_etag("https://test-pub.local/creators") == '"etag-v1"'


def test_stale_lease_reaper_requeues_dead_worker_and_fences_stale_writes(
    db_session: Session,
    client: TestClient,
) -> None:
    source = Source(
        name="Recovery Test Source",
        base_url="http://test-pub.local",
        approval_status="approved",
        is_fixture=True,
        rate_limit_ms=0,
    )
    db_session.add(source)
    db_session.flush()

    cfg = {
        "start_url": "http://test-pub.local/creators?page=1",
        "item_selector": "article.post-card",
        "fields": {"title": "h2.title", "url": "a.post-url::attr(href)"},
        "required_fields": ["title", "url"],
        "max_pages": 1,
    }
    profile = ProfileVersion(
        source_id=source.id,
        version=1,
        config_hash=compute_config_hash(cfg),
        configuration=cfg,
        is_active=True,
    )
    db_session.add(profile)
    db_session.flush()

    stale_job = CollectionJob(
        source_id=source.id,
        profile_version_id=profile.id,
        config_hash=profile.config_hash,
        status=JobStatus.RUNNING.value,
        worker_instance_id="dead-worker-1",
        execution_attempt=1,
        lease_expires_at=utcnow() - timedelta(minutes=2),
    )
    db_session.add(stale_job)
    db_session.commit()

    # Old dead worker is still attempt=1 before reclamation
    assert _is_attempt_still_owner(db_session, stale_job.id, attempt=1)

    reclaimed = reclaim_stale_jobs(db_session, enqueue_async=False)
    assert reclaimed == [stale_job.id]

    db_session.refresh(stale_job)
    assert stale_job.status == JobStatus.QUEUED.value
    assert stale_job.lease_expires_at is None

    # Stale attempt=1 write must now be rejected before DB commit
    assert not _is_attempt_still_owner(db_session, stale_job.id, attempt=1)

    claimed = _claim_job_atomically(db_session, stale_job.id, worker_id="healthy-worker-2")
    assert claimed is not None
    _, new_attempt = claimed
    assert new_attempt == 2
    assert _is_attempt_still_owner(db_session, stale_job.id, attempt=2)

    recovery_events = db_session.scalars(
        select(ExecutionEvent).where(
            ExecutionEvent.job_id == stale_job.id,
            ExecutionEvent.stage == "recovery",
        )
    ).all()
    assert len(recovery_events) == 1

    op_token = client.post(
        "/api/auth/login", json={"username": "operator", "password": "operator123"}
    ).json()["token"]
    res = client.post(
        "/api/core/jobs/reclaim-stale",
        headers={"Authorization": f"Bearer {op_token}"},
    )
    assert res.status_code == 200
    assert res.json() == {"reclaimed_count": 0, "reclaimed_job_ids": []}


def test_js_render_mode_extracts_hydrated_dom_with_provenance_and_blocks_missing_playwright(
    db_session: Session,
) -> None:
    hydrated_html = """<!doctype html>
    <html><body>
      <main id="js-root" data-rendered="true">
        <article class="post-card">
          <h2 class="title">Hydrated Dim Sum Clip</h2>
          <span class="creator">HK Foodie JS</span>
          <span class="views">54300</span>
          <time class="published-at">2026-12-01</time>
          <a class="post-url" href="/posts/hydrated-01">Read</a>
        </article>
      </main>
    </body></html>"""

    def transport_handler(request: httpx.Request) -> httpx.Response:
        if str(request.url).endswith("/robots.txt"):
            robots_txt = "User-agent: *\nAllow: /creators-js\nDisallow: /private\n"
            return httpx.Response(200, text=robots_txt)
        return httpx.Response(404, text="Unexpected HTTP fetch")

    mock_http = httpx.Client(transport=httpx.MockTransport(transport_handler))
    cfg = {
        "start_url": "http://test-pub.local/creators-js",
        "item_selector": "article.post-card",
        "fields": {
            "title": "h2.title",
            "creator": "span.creator",
            "views": "span.views",
            "published_at": "time.published-at",
            "url": "a.post-url::attr(href)",
        },
        "required_fields": ["title", "url"],
        "max_pages": 1,
        "render_mode": "js",
    }

    def fake_renderer(url: str, *, proxy_url: str | None = None, timeout_ms: int = 12_000):
        return hydrated_html, url, 200

    preview = preview_profile(
        "http://test-pub.local",
        cfg,
        allow_fixture=True,
        http_client=mock_http,
        js_renderer=fake_renderer,
    )
    assert preview["render_mode"] == "js"
    assert preview["valid_count"] == 1
    assert preview["content_hash"] == hashlib.sha256(hydrated_html.encode("utf-8")).hexdigest()

    source = Source(
        name="JS Benchmark Source",
        base_url="http://test-pub.local",
        approval_status="approved",
        is_fixture=True,
        rate_limit_ms=0,
    )
    db_session.add(source)
    db_session.flush()
    profile = ProfileVersion(
        source_id=source.id,
        version=1,
        config_hash=compute_config_hash(cfg),
        configuration=cfg,
        is_active=True,
    )
    db_session.add(profile)
    db_session.flush()
    job = CollectionJob(
        source_id=source.id,
        profile_version_id=profile.id,
        config_hash=profile.config_hash,
        status=JobStatus.QUEUED.value,
    )
    db_session.add(job)
    db_session.commit()

    finished = execute_collection_job(
        db_session,
        job_id=job.id,
        worker_id="js-worker-1",
        http_client=mock_http,
        js_renderer=fake_renderer,
    )
    assert finished.status == JobStatus.COMPLETED.value, finished.error_message
    assert finished.accepted_count == 1

    record = db_session.scalar(select(AcceptedRecord).where(AcceptedRecord.job_id == job.id))
    assert record is not None
    assert record.payload["title"] == "Hydrated Dim Sum Clip"
    evidence = db_session.get(RawEvidence, record.raw_evidence_id)
    assert evidence is not None
    assert evidence.content_hash == preview["content_hash"]

    # Without Playwright installed and no injected renderer, missing dependency raises loudly
    with pytest.raises(RuntimeError, match="JS rendering mode requires Playwright Chromium"):
        preview_profile(
            "http://test-pub.local",
            cfg,
            allow_fixture=True,
            http_client=mock_http,
        )

    # Check JSON serialization stays clean for config_hash comparison
    assert compute_config_hash(cfg) == profile.config_hash
    assert json.loads(json.dumps(cfg))["render_mode"] == "js"
