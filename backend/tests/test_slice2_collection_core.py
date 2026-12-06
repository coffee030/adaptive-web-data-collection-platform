import hashlib
import json
from collections.abc import Generator
from pathlib import Path

import httpx
import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session, sessionmaker

from app.config import settings
from app.core.scraper import compute_config_hash, execute_collection_job
from app.db import Base, build_engine, get_db
from app.main import app
from app.models import CollectionJob, JobStatus, ProfileVersion, RawEvidence, Source
from app.seed import seed_demo_data

PAGE_1_HTML = """<!doctype html>
<html><body>
  <article class="post-card">
    <h2 class="title">SSP Dim Sum Review</h2>
    <span class="creator">Ah Ming</span>
    <span class="views">48200</span>
    <time class="published-at">2026-11-28</time>
    <a class="post-url" href="/posts/dimsum-1">Read</a>
    <p class="summary">Great dim sum</p>
  </article>
  <article class="post-card">
    <h2 class="title"></h2>
    <span class="creator">Broken</span>
    <span class="views">bad_num</span>
    <time class="published-at">not-a-date</time>
    <a class="post-url" href="/posts/broken-2">Read</a>
  </article>
  <a class="next-page" href="/creators?page=2">Next</a>
</body></html>"""

PAGE_2_HTML = """<!doctype html>
<html><body>
  <article class="post-card">
    <h2 class="title">SSP Dim Sum Duplicate</h2>
    <span class="creator">Ah Ming</span>
    <span class="views">48200</span>
    <time class="published-at">2026-11-28</time>
    <a class="post-url" href="/posts/dimsum-1">Read</a>
  </article>
  <article class="post-card">
    <h2 class="title">HK Sunscreen Test</h2>
    <span class="creator">Cathy</span>
    <span class="views">62400</span>
    <time class="published-at">2026-11-22</time>
    <a class="post-url" href="/posts/sunscreen-3">Read</a>
  </article>
</body></html>"""


def build_mock_transport() -> httpx.MockTransport:
    def handler(request: httpx.Request) -> httpx.Response:
        url = str(request.url)
        if url.endswith("/robots.txt"):
            return httpx.Response(200, text="User-agent: *\nAllow: /creators\nDisallow: /private\n")
        if "page=1" in url:
            return httpx.Response(200, text=PAGE_1_HTML, headers={"content-type": "text/html"})
        if "page=2" in url:
            return httpx.Response(200, text=PAGE_2_HTML, headers={"content-type": "text/html"})
        return httpx.Response(404, text="Not Found")

    return httpx.MockTransport(handler)


@pytest.fixture()
def db_session(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Generator[Session, None, None]:
    monkeypatch.setattr(settings, "capture_dir", str(tmp_path / "captures"))
    engine = build_engine(f"sqlite:///{tmp_path / 'slice2.db'}")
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


def operator_headers(client: TestClient) -> dict[str, str]:
    res = client.post("/api/auth/login", json={"username": "operator", "password": "operator123"})
    assert res.status_code == 200
    return {"Authorization": f"Bearer {res.json()['token']}"}


def test_scrapling_execution_provenance_quarantine_and_dedup(db_session: Session) -> None:
    source = Source(
        name="Test Local Publisher",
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
        "fields": {
            "title": "h2.title",
            "creator": "span.creator",
            "views": "span.views",
            "published_at": "time.published-at",
            "url": "a.post-url::attr(href)",
            "summary": "p.summary",
        },
        "next_page_selector": "a.next-page",
        "max_pages": 3,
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

    with httpx.Client(transport=build_mock_transport()) as mock_http:
        result = execute_collection_job(
            db_session, job.id, worker_id="worker-1", http_client=mock_http
        )

    assert result.status == JobStatus.PARTIAL.value
    assert result.pages_fetched == 2
    assert result.accepted_count == 2
    assert result.quarantined_count == 1
    assert result.duplicate_count == 1

    evidences = db_session.query(RawEvidence).filter(RawEvidence.job_id == job.id).all()
    assert len(evidences) == 2
    for ev in evidences:
        saved_bytes = Path(ev.storage_path).read_bytes()
        assert hashlib.sha256(saved_bytes).hexdigest() == ev.content_hash


def test_core_api_profile_versioning_records_quarantine_and_exports(
    client: TestClient, db_session: Session
) -> None:
    headers = operator_headers(client)

    create_res = client.post(
        "/api/core/sources",
        headers=headers,
        json={
            "name": "API Test Source",
            "base_url": "http://test-pub.local",
            "is_fixture": True,
            "rate_limit_ms": 0,
            "configuration": {
                "start_url": "http://test-pub.local/creators?page=1",
                "item_selector": "article.post-card",
                "fields": {
                    "title": "h2.title",
                    "creator": "span.creator",
                    "views": "span.views",
                    "published_at": "time.published-at",
                    "url": "a.post-url::attr(href)",
                },
                "next_page_selector": "a.next-page",
                "max_pages": 2,
            },
        },
    )
    assert create_res.status_code == 201
    source_data = create_res.json()
    v1_hash = source_data["latest_profile"]["config_hash"]

    v2_res = client.post(
        f"/api/core/sources/{source_data['id']}/profiles",
        headers=headers,
        json={
            "start_url": "http://test-pub.local/creators?page=1",
            "item_selector": "article.post-card",
            "fields": {
                "title": "h2.title",
                "url": "a.post-url::attr(href)",
            },
            "next_page_selector": "a.next-page",
            "max_pages": 3,
        },
    )
    assert v2_res.status_code == 201
    assert v2_res.json()["version"] == 2
    assert v2_res.json()["config_hash"] != v1_hash

    job = CollectionJob(
        source_id=source_data["id"],
        profile_version_id=source_data["latest_profile"]["id"],
        config_hash=v1_hash,
        status=JobStatus.QUEUED.value,
    )
    db_session.add(job)
    db_session.commit()

    with httpx.Client(transport=build_mock_transport()) as mock_http:
        execute_collection_job(
            db_session, job.id, worker_id="worker-api-test", http_client=mock_http
        )

    records_res = client.get(f"/api/core/records?job_id={job.id}", headers=headers)
    assert records_res.status_code == 200
    records = records_res.json()
    assert len(records) == 2
    assert records[0]["config_hash"] == v1_hash

    ev_res = client.get(f"/api/core/evidence/{records[0]['raw_evidence_id']}", headers=headers)
    assert ev_res.status_code == 200
    assert "post-card" in ev_res.json()["raw_html_preview"]

    quarantine_res = client.get(f"/api/core/quarantine?job_id={job.id}", headers=headers)
    assert quarantine_res.status_code == 200
    quarantined = quarantine_res.json()
    assert len(quarantined) == 1
    assert quarantined[0]["config_hash"] == v1_hash
    problem_fields = {p["field"] for p in quarantined[0]["problems"]}
    assert {"title", "views", "published_at"} == problem_fields

    csv_res = client.get(f"/api/core/records/export?format=csv&job_id={job.id}", headers=headers)
    assert csv_res.status_code == 200
    assert "SSP Dim Sum Review" in csv_res.text

    json_res = client.get(f"/api/core/records/export?format=json&job_id={job.id}", headers=headers)
    assert json_res.status_code == 200
    exported_json = json.loads(json_res.text)
    assert len(exported_json) == 2


def test_company_user_cannot_access_collection_core_endpoints(client: TestClient) -> None:
    login_res = client.post(
        "/api/auth/login", json={"username": "planner_dining", "password": "planner123"}
    )
    headers = {"Authorization": f"Bearer {login_res.json()['token']}"}
    assert client.get("/api/core/sources", headers=headers).status_code == 403
    assert client.get("/api/core/jobs", headers=headers).status_code == 403
    assert client.get("/api/core/records", headers=headers).status_code == 403


def test_ssrf_and_invalid_date_and_scheme_rejected(client: TestClient) -> None:
    from app.core.scraper import fetch_with_validated_redirects, validate_and_normalize

    headers = operator_headers(client)
    ssrf_res = client.post(
        "/api/core/sources",
        headers=headers,
        json={
            "name": "Internal Loopback Probe",
            "base_url": "http://127.0.0.1:8000",
            "is_fixture": False,
            "configuration": {
                "start_url": "http://127.0.0.1:8000/api/health",
                "item_selector": "div",
                "fields": {"title": "div", "url": "a::attr(href)"},
            },
        },
    )
    assert ssrf_res.status_code == 400

    normalized, problems = validate_and_normalize(
        {
            "title": "Bad Date & Scheme",
            "url": "javascript:alert(1)",
            "published_at": "2026-02-30",
        },
        "http://test-pub.local/creators",
    )
    assert normalized is None
    assert {p["field"] for p in problems} == {"url", "published_at"}

    def redirect_handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(302, headers={"location": "https://evil.example.com/steal"})

    with (
        httpx.Client(transport=httpx.MockTransport(redirect_handler)) as mock_http,
        pytest.raises(ValueError, match="Blocked cross-origin redirect"),
    ):
        fetch_with_validated_redirects(
            mock_http,
            "http://test-pub.local/creators",
            "http://test-pub.local",
            allow_fixture=True,
        )
