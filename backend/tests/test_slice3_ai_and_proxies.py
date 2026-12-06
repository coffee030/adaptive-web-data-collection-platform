import json
from collections.abc import Generator
from pathlib import Path

import httpx
import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session, sessionmaker

from app.ai.analyzer import analyze_pending_records
from app.config import settings
from app.core.proxies import check_proxy_health
from app.core.scraper import compute_config_hash, execute_collection_job
from app.db import Base, build_engine, get_db
from app.main import app
from app.models import CollectionJob, JobStatus, ProfileVersion, ProxyEndpoint, Source
from app.seed import seed_demo_data

SAMPLE_HTML = """<!doctype html>
<html><body>
  <article class="post-card">
    <h2 class="title">深水埗抵食點心實測</h2>
    <span class="creator">HK Foodie Ah Ming</span>
    <span class="views">48200</span>
    <time class="published-at">2026-11-28</time>
    <a class="post-url" href="/posts/ssp-dimsum">Read</a>
    <p class="summary">Cantonese dim sum review in Sham Shui Po.</p>
  </article>
</body></html>"""


@pytest.fixture()
def db_session(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Generator[Session, None, None]:
    monkeypatch.setattr(settings, "capture_dir", str(tmp_path / "captures"))
    monkeypatch.setattr(settings, "llm_api_key", "")
    engine = build_engine(f"sqlite:///{tmp_path / 'slice3.db'}")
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


def _seed_one_accepted_record(db_session: Session) -> str:
    source = Source(
        name="AI Test Publisher",
        base_url="http://test-pub.local",
        approval_status="approved",
        is_fixture=True,
        rate_limit_ms=0,
    )
    db_session.add(source)
    db_session.flush()
    cfg = {
        "start_url": "http://test-pub.local/creators",
        "item_selector": "article.post-card",
        "fields": {
            "title": "h2.title",
            "creator": "span.creator",
            "views": "span.views",
            "published_at": "time.published-at",
            "url": "a.post-url::attr(href)",
            "summary": "p.summary",
        },
        "next_page_selector": "",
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
    job = CollectionJob(
        source_id=source.id,
        profile_version_id=profile.id,
        config_hash=profile.config_hash,
        status=JobStatus.QUEUED.value,
    )
    db_session.add(job)
    db_session.commit()

    def handler(req: httpx.Request) -> httpx.Response:
        if str(req.url).endswith("/robots.txt"):
            return httpx.Response(200, text="User-agent: *\nAllow: /\n")
        return httpx.Response(200, text=SAMPLE_HTML)

    with httpx.Client(transport=httpx.MockTransport(handler)) as mock_http:
        execute_collection_job(db_session, job.id, worker_id="w1", http_client=mock_http)
    return job.id


def test_ai_analysis_reports_unconfigured_when_api_key_missing(
    client: TestClient, db_session: Session
) -> None:
    job_id = _seed_one_accepted_record(db_session)
    login = client.post("/api/auth/login", json={"username": "operator", "password": "operator123"})
    headers = {"Authorization": f"Bearer {login.json()['token']}"}

    status_res = client.get("/api/core/ai/status", headers=headers)
    assert status_res.status_code == 200
    assert status_res.json()["configured"] is False

    run_res = client.post("/api/core/ai/analyze", headers=headers, json={"job_id": job_id})
    assert run_res.status_code == 200
    assert run_res.json()["unconfigured"] == 1
    assert run_res.json()["completed"] == 0

    insights = client.get(f"/api/core/ai/insights?job_id={job_id}", headers=headers).json()
    assert len(insights) == 1
    assert insights[0]["status"] == "unconfigured"
    assert insights[0]["summary"] is None


def test_ai_analysis_parses_structured_gemini_json(
    db_session: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    job_id = _seed_one_accepted_record(db_session)
    monkeypatch.setattr(settings, "llm_provider", "gemini")
    monkeypatch.setattr(settings, "llm_api_key", "test-key")
    monkeypatch.setattr(settings, "llm_model", "gemini-2.5-flash")

    structured_reply = {
        "topics": ["HK Dim Sum", "Budget Dining"],
        "language": "Cantonese",
        "hk_relevance_score": 94,
        "creator_style": "Street-level neighbourhood food critic",
        "summary": "Reviews affordable Sham Shui Po dim sum spots in Cantonese.",
        "brand_fit_notes": "Strong fit for mass-market HK dining promotions.",
        "risk_flags": [],
    }

    def gemini_mock(req: httpx.Request) -> httpx.Response:
        assert "generativelanguage.googleapis.com" in str(req.url)
        return httpx.Response(
            200,
            json={
                "candidates": [
                    {"content": {"parts": [{"text": json.dumps(structured_reply)}]}}
                ]
            },
        )

    with httpx.Client(transport=httpx.MockTransport(gemini_mock)) as mock_http:
        summary = analyze_pending_records(db_session, job_id=job_id, http_client=mock_http)

    assert summary["completed"] == 1
    assert summary["failed"] == 0


def test_proxy_health_check_and_role_isolation(client: TestClient, db_session: Session) -> None:
    proxy_ok = ProxyEndpoint(
        name="Mock Healthy", proxy_url="http://ok.proxy:8888", is_enabled=True
    )
    proxy_down = ProxyEndpoint(
        name="Mock Down", proxy_url="http://down.proxy:8888", is_enabled=True
    )
    db_session.add_all([proxy_ok, proxy_down])
    db_session.commit()

    def ok_handler(req: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json={"status": "ok"})

    def down_handler(req: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("Connection refused")

    with httpx.Client(transport=httpx.MockTransport(ok_handler)) as c_ok:
        checked_ok = check_proxy_health(db_session, proxy_ok, http_client=c_ok)
    assert checked_ok.health_status == "healthy"
    assert checked_ok.last_latency_ms is not None

    with httpx.Client(transport=httpx.MockTransport(down_handler)) as c_down:
        checked_down = check_proxy_health(db_session, proxy_down, http_client=c_down)
    assert checked_down.health_status == "unhealthy"
    assert checked_down.last_error is not None

    company_login = client.post(
        "/api/auth/login", json={"username": "planner_dining", "password": "planner123"}
    )
    company_headers = {"Authorization": f"Bearer {company_login.json()['token']}"}
    assert client.get("/api/core/proxies", headers=company_headers).status_code == 403
    assert client.get("/api/core/ai/insights", headers=company_headers).status_code == 403


def test_gemini_error_never_leaks_api_key_and_proxy_ssrf_blocked(
    client: TestClient, db_session: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    from app.models import AIInsight

    job_id = _seed_one_accepted_record(db_session)
    secret_key = "SUPER_SECRET_TEST_KEY_999"
    monkeypatch.setattr(settings, "llm_provider", "gemini")
    monkeypatch.setattr(settings, "llm_api_key", secret_key)

    def failing_gemini(req: httpx.Request) -> httpx.Response:
        assert req.headers.get("x-goog-api-key") == secret_key
        assert secret_key not in str(req.url)
        return httpx.Response(429, json={"error": "rate_limited"})

    with httpx.Client(transport=httpx.MockTransport(failing_gemini)) as mock_http:
        summary = analyze_pending_records(db_session, job_id=job_id, http_client=mock_http)

    assert summary["failed"] == 1
    row = db_session.query(AIInsight).filter(AIInsight.job_id == job_id).first()
    assert row is not None
    assert row.error_message is not None
    assert secret_key not in row.error_message

    op_login = client.post(
        "/api/auth/login", json={"username": "operator", "password": "operator123"}
    )
    op_headers = {"Authorization": f"Bearer {op_login.json()['token']}"}
    for bad_url in [
        "http://127.0.0.1:8000",
        "http://169.254.169.254",
        "http://user:pass@proxy_a:8888",
        "http://proxy_a:8888/extra",
    ]:
        res = client.post(
            "/api/core/proxies",
            headers=op_headers,
            json={"name": f"Bad {bad_url}", "proxy_url": bad_url},
        )
        assert res.status_code == 400
