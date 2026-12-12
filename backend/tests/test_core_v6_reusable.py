from collections.abc import Generator
from datetime import timedelta
from pathlib import Path

import httpx
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session, sessionmaker

from app.config import settings
from app.core.scraper import auto_detect_recipes, compute_config_hash, execute_collection_job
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
    engine = build_engine(f"sqlite:///{tmp_path / 'core_v6.db'}")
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


ECOMMERCE_HTML = """<!doctype html>
<html><body>
  <nav><ul><li><a href="/">Home</a></li><li><a href="/about">About</a></li></ul></nav>
  <ol class="row">
    <li class="col-xs-6">
      <article class="product_pod">
        <h3><a href="/catalogue/book-1" title="Clean Architecture">Clean Architecture</a></h3>
        <p class="price_color">£32.50</p>
        <p class="instock">In stock</p>
      </article>
    </li>
    <li class="col-xs-6">
      <article class="product_pod">
        <h3>
          <a href="/catalogue/book-2" title="Designing Data Systems">Designing Data Systems</a>
        </h3>
        <p class="price_color">£45.00</p>
        <p class="instock">In stock</p>
      </article>
    </li>
    <li class="col-xs-6">
      <article class="product_pod">
        <h3><a href="/catalogue/book-3" title="Distributed Systems">Distributed Systems</a></h3>
        <p class="price_color">£28.00</p>
        <p class="instock">Low stock</p>
      </article>
    </li>
  </ol>
  <ul class="pager"><li class="next"><a href="/page-2.html">next</a></li></ul>
</body></html>"""


def test_auto_detect_recipes_http_js_robots_and_ssrf(client: TestClient) -> None:
    def transport_handler(request: httpx.Request) -> httpx.Response:
        url = str(request.url)
        if url.endswith("/robots.txt"):
            return httpx.Response(200, text="User-agent: *\nDisallow: /private\nAllow: /\n")
        if url.endswith("/private/secret"):
            return httpx.Response(200, text="<html><body>Secret</body></html>")
        return httpx.Response(200, text=ECOMMERCE_HTML)

    with httpx.Client(transport=httpx.MockTransport(transport_handler)) as mock_http:
        detected = auto_detect_recipes(
            "http://test-pub.local/books",
            render_mode="http",
            allow_fixture=True,
            http_client=mock_http,
        )
        assert detected["http_status"] == 200
        assert len(detected["recipes"]) >= 1
        top = detected["recipes"][0]
        assert top["sample_count"] == 3
        assert "title" in top["fields"]
        assert "price" in top["fields"]
        assert top["next_page_selector"] == "li.next > a"
        assert top["sample_rows"][0]["price"] == "£32.50"

        with pytest.raises(ValueError, match="Blocked by robots.txt"):
            auto_detect_recipes(
                "http://test-pub.local/private/secret",
                allow_fixture=True,
                http_client=mock_http,
            )

        js_html = """<!doctype html><html><body>
          <div class="quotes-list">
            <div class="quote">
              <span class="text">Alpha wisdom</span><small class="author">Alice</small>
            </div>
            <div class="quote">
              <span class="text">Beta wisdom</span><small class="author">Bob</small>
            </div>
            <div class="quote">
              <span class="text">Gamma wisdom</span><small class="author">Carol</small>
            </div>
          </div>
        </body></html>"""
        js_detected = auto_detect_recipes(
            "http://test-pub.local/js-quotes",
            render_mode="js",
            allow_fixture=True,
            http_client=mock_http,
            js_renderer=lambda u, **_kw: (js_html, u, 200),
        )
        assert js_detected["render_mode"] == "js"
        assert js_detected["recipes"][0]["item_selector"] == "div.quote"
        assert js_detected["recipes"][0]["sample_count"] == 3

    headers = operator_headers(client)
    ssrf_res = client.post(
        "/api/core/scrape/auto-detect",
        headers=headers,
        json={"start_url": "http://127.0.0.1:8000/api/health", "render_mode": "http"},
    )
    assert ssrf_res.status_code == 400


def test_auto_detect_endpoint_and_login_wall_stop(
    client: TestClient,
    db_session: Session,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    headers = operator_headers(client)

    def fake_auto_detect(start_url: str, **_kwargs):
        return {
            "url": start_url,
            "render_mode": "http",
            "http_status": 200,
            "byte_size": 512,
            "content_hash": "a" * 64,
            "next_page_selector": "a.morelink",
            "recipes": [
                {
                    "label": "Article / Link List (2 items)",
                    "item_selector": "tr.athing",
                    "fields": {
                        "title": "span.titleline > a",
                        "url": "span.titleline > a::attr(href)",
                    },
                    "required_fields": ["title", "url"],
                    "next_page_selector": "a.morelink",
                    "sample_count": 2,
                    "valid_count": 2,
                    "sample_rows": [{"title": "Story 1", "url": "https://example.com/1"}],
                }
            ],
        }

    monkeypatch.setattr("app.core.router.auto_detect_recipes", fake_auto_detect)
    res = client.post(
        "/api/core/scrape/auto-detect",
        headers=headers,
        json={
            "start_url": "https://news.ycombinator.com/",
            "render_mode": "http",
            "proxy_mode": "direct",
        },
    )
    assert res.status_code == 200
    assert res.json()["recipes"][0]["item_selector"] == "tr.athing"

    # Verify clean login_walled stop in execute_collection_job without bypassing
    source = Source(
        name="Login Gated Source",
        base_url="http://test-pub.local",
        approval_status="approved",
        is_fixture=True,
        rate_limit_ms=0,
    )
    db_session.add(source)
    db_session.flush()
    cfg = {
        "start_url": "http://test-pub.local/login",
        "item_selector": "article.post",
        "fields": {"title": "h2", "url": "a::attr(href)"},
        "max_pages": 1,
    }
    prof = ProfileVersion(
        source_id=source.id,
        version=1,
        config_hash=compute_config_hash(cfg),
        configuration=cfg,
        is_active=True,
    )
    db_session.add(prof)
    db_session.flush()
    job = CollectionJob(
        source_id=source.id,
        profile_version_id=prof.id,
        config_hash=prof.config_hash,
        status=JobStatus.QUEUED.value,
    )
    db_session.add(job)
    db_session.commit()

    def login_transport(request: httpx.Request) -> httpx.Response:
        if str(request.url).endswith("/robots.txt"):
            return httpx.Response(200, text="User-agent: *\nAllow: /\n")
        return httpx.Response(
            200,
            text='<html><body><form><input type="password" name="pw"/></form></body></html>',
        )

    with httpx.Client(transport=httpx.MockTransport(login_transport)) as mock_http:
        finished = execute_collection_job(
            db_session, job.id, worker_id="w-login", http_client=mock_http
        )

    assert finished.status == JobStatus.FAILED.value
    assert "login_walled" in (finished.error_message or "")
    wall_events = db_session.scalars(
        select(ExecutionEvent).where(
            ExecutionEvent.job_id == job.id,
            ExecutionEvent.stage == "login_walled",
        )
    ).all()
    assert len(wall_events) == 1


def test_job_diff_detects_added_changed_removed_and_csv_extra_fields(
    client: TestClient,
    db_session: Session,
) -> None:
    headers = operator_headers(client)
    source = Source(
        name="Diff Test Catalog",
        base_url="http://test-pub.local",
        approval_status="approved",
        is_fixture=True,
        rate_limit_ms=0,
    )
    db_session.add(source)
    db_session.flush()
    cfg = {
        "start_url": "http://test-pub.local/catalog",
        "item_selector": "article.product_pod",
        "fields": {"title": "h3 > a", "url": "h3 > a::attr(href)", "price": "p.price_color"},
        "max_pages": 1,
    }
    prof = ProfileVersion(
        source_id=source.id,
        version=1,
        config_hash=compute_config_hash(cfg),
        configuration=cfg,
        is_active=True,
    )
    db_session.add(prof)
    db_session.flush()

    t0 = utcnow() - timedelta(minutes=10)
    t1 = utcnow() - timedelta(minutes=1)
    job_1 = CollectionJob(
        source_id=source.id,
        profile_version_id=prof.id,
        config_hash=prof.config_hash,
        status=JobStatus.COMPLETED.value,
        accepted_count=3,
        created_at=t0,
        updated_at=t0,
    )
    job_2 = CollectionJob(
        source_id=source.id,
        profile_version_id=prof.id,
        config_hash=prof.config_hash,
        status=JobStatus.COMPLETED.value,
        accepted_count=3,
        created_at=t1,
        updated_at=t1,
    )
    db_session.add_all([job_1, job_2])
    db_session.flush()

    ev_1 = RawEvidence(
        job_id=job_1.id,
        url="http://test-pub.local/catalog",
        http_status=200,
        content_hash="1" * 64,
        storage_path="/tmp/1.html",
        byte_size=100,
    )
    ev_2 = RawEvidence(
        job_id=job_2.id,
        url="http://test-pub.local/catalog",
        http_status=200,
        content_hash="2" * 64,
        storage_path="/tmp/2.html",
        byte_size=100,
    )
    db_session.add_all([ev_1, ev_2])
    db_session.flush()

    db_session.add_all(
        [
            AcceptedRecord(
                job_id=job_1.id,
                raw_evidence_id=ev_1.id,
                source_id=source.id,
                config_hash=prof.config_hash,
                deduplication_key="k1",
                url="http://test-pub.local/book-1",
                payload={
                    "title": "Book One",
                    "url": "http://test-pub.local/book-1",
                    "price": "£51.77",
                },
            ),
            AcceptedRecord(
                job_id=job_1.id,
                raw_evidence_id=ev_1.id,
                source_id=source.id,
                config_hash=prof.config_hash,
                deduplication_key="k2",
                url="http://test-pub.local/book-2",
                payload={
                    "title": "Book Two",
                    "url": "http://test-pub.local/book-2",
                    "price": "£20.00",
                },
            ),
            AcceptedRecord(
                job_id=job_1.id,
                raw_evidence_id=ev_1.id,
                source_id=source.id,
                config_hash=prof.config_hash,
                deduplication_key="k3",
                url="http://test-pub.local/book-old",
                payload={
                    "title": "Old Book",
                    "url": "http://test-pub.local/book-old",
                    "price": "£15.00",
                },
            ),
            AcceptedRecord(
                job_id=job_2.id,
                raw_evidence_id=ev_2.id,
                source_id=source.id,
                config_hash=prof.config_hash,
                deduplication_key="k1b",
                url="http://test-pub.local/book-1",
                payload={
                    "title": "Book One",
                    "url": "http://test-pub.local/book-1",
                    "price": "£45.00",
                },
            ),
            AcceptedRecord(
                job_id=job_2.id,
                raw_evidence_id=ev_2.id,
                source_id=source.id,
                config_hash=prof.config_hash,
                deduplication_key="k2b",
                url="http://test-pub.local/book-2",
                payload={
                    "title": "Book Two",
                    "url": "http://test-pub.local/book-2",
                    "price": "£20.00",
                },
            ),
            AcceptedRecord(
                job_id=job_2.id,
                raw_evidence_id=ev_2.id,
                source_id=source.id,
                config_hash=prof.config_hash,
                deduplication_key="k4",
                url="http://test-pub.local/book-new",
                payload={
                    "title": "New Book",
                    "url": "http://test-pub.local/book-new",
                    "price": "£33.00",
                },
            ),
        ]
    )
    db_session.commit()

    first_diff = client.get(f"/api/core/jobs/{job_1.id}/diff", headers=headers)
    assert first_diff.status_code == 200
    assert first_diff.json()["has_previous"] is False
    assert first_diff.json()["previous_job_id"] is None

    diff_res = client.get(f"/api/core/jobs/{job_2.id}/diff", headers=headers)
    assert diff_res.status_code == 200
    body = diff_res.json()
    assert body["has_previous"] is True
    assert body["previous_job_id"] == job_1.id
    assert body["unchanged_count"] == 1
    assert len(body["added"]) == 1
    assert body["added"][0]["title"] == "New Book"
    assert len(body["removed"]) == 1
    assert body["removed"][0]["title"] == "Old Book"
    assert len(body["changed"]) == 1
    assert body["changed"][0]["changes"]["price"] == {"old": "£51.77", "new": "£45.00"}

    # CSV export includes dynamic extra field 'price'
    csv_res = client.get(f"/api/core/records/export?format=csv&job_id={job_2.id}", headers=headers)
    assert csv_res.status_code == 200
    assert "price" in csv_res.text.splitlines()[0]
    assert "£45.00" in csv_res.text


def test_depth_bounded_link_following_same_origin_and_max_pages(
    db_session: Session,
    client: TestClient,
) -> None:
    visited_urls: list[str] = []

    index_html = """<!doctype html><html><body>
      <a class="detail-link" href="/items/one">One</a>
      <a class="detail-link" href="/items/two">Two</a>
      <a class="detail-link" href="https://evil.example.com/offsite">Offsite</a>
    </body></html>"""
    detail_1_html = """<!doctype html><html><body>
      <article class="card">
        <h2 class="title">Item One</h2><a class="u" href="/items/one">u</a>
      </article>
      <a class="detail-link" href="/deep/hop3">Deep Hop 3</a>
    </body></html>"""
    detail_2_html = """<!doctype html><html><body>
      <article class="card">
        <h2 class="title">Item Two</h2><a class="u" href="/items/two">u</a>
      </article>
    </body></html>"""
    deep_3_html = """<!doctype html><html><body>
      <article class="card">
        <h2 class="title">Depth Three Should Not Run</h2><a class="u" href="/deep/hop3">u</a>
      </article>
    </body></html>"""

    def transport(request: httpx.Request) -> httpx.Response:
        url = str(request.url)
        visited_urls.append(url)
        if url.endswith("/robots.txt"):
            return httpx.Response(200, text="User-agent: *\nAllow: /\n")
        if url.endswith("/catalog"):
            return httpx.Response(200, text=index_html)
        if url.endswith("/items/one"):
            return httpx.Response(200, text=detail_1_html)
        if url.endswith("/items/two"):
            return httpx.Response(200, text=detail_2_html)
        if url.endswith("/deep/hop3"):
            return httpx.Response(200, text=deep_3_html)
        return httpx.Response(404, text="Not found")

    source = Source(
        name="Depth Crawl Source",
        base_url="http://test-pub.local",
        approval_status="approved",
        is_fixture=True,
        rate_limit_ms=0,
    )
    db_session.add(source)
    db_session.flush()
    cfg = {
        "start_url": "http://test-pub.local/catalog",
        "item_selector": "article.card",
        "fields": {"title": "h2.title", "url": "a.u::attr(href)"},
        "required_fields": ["title", "url"],
        "max_pages": 4,
        "max_depth": 2,
        "link_selector": "a.detail-link",
    }
    prof = ProfileVersion(
        source_id=source.id,
        version=1,
        config_hash=compute_config_hash(cfg),
        configuration=cfg,
        is_active=True,
    )
    db_session.add(prof)
    db_session.flush()
    job = CollectionJob(
        source_id=source.id,
        profile_version_id=prof.id,
        config_hash=prof.config_hash,
        status=JobStatus.QUEUED.value,
    )
    db_session.add(job)
    db_session.commit()

    with httpx.Client(transport=httpx.MockTransport(transport)) as mock_http:
        res = execute_collection_job(db_session, job.id, worker_id="w-depth", http_client=mock_http)

    assert res.status == JobStatus.COMPLETED.value
    assert res.pages_fetched == 3
    assert res.accepted_count == 2
    assert not any("evil.example.com" in u for u in visited_urls)
    assert not any("/deep/hop3" in u for u in visited_urls)

    # Validation check: max_depth > 3 must fail schema validation (422)
    headers = operator_headers(client)
    bad_depth = client.post(
        "/api/core/scrape/custom-preview",
        headers=headers,
        json={
            "start_url": "https://books.toscrape.com/",
            "item_selector": "article.product_pod",
            "fields": {"title": "h3 > a", "url": "h3 > a::attr(href)"},
            "max_depth": 4,
        },
    )
    assert bad_depth.status_code == 422


def test_proxy_alias_resolution_and_schedule_proxy_honor(
    client: TestClient,
    db_session: Session,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    headers = operator_headers(client)
    captured_proxy_urls: list[str | None] = []

    def fake_preview(_base_url, _cfg, **_kwargs):
        captured_proxy_urls.append(_kwargs.get("proxy_url"))
        return {
            "url": _cfg["start_url"],
            "render_mode": "http",
            "http_status": 200,
            "byte_size": 100,
            "content_hash": "b" * 64,
            "next_page_url": None,
            "total_items": 1,
            "valid_count": 1,
            "invalid_count": 0,
            "sample_items": [],
        }

    monkeypatch.setattr("app.core.router.preview_profile", fake_preview)

    prev_res = client.post(
        "/api/core/scrape/custom-preview",
        headers=headers,
        json={
            "start_url": "https://books.toscrape.com/",
            "item_selector": "article.product_pod",
            "fields": {"title": "h3 > a", "url": "h3 > a::attr(href)"},
            "proxy_mode": "proxy_a",
        },
    )
    assert prev_res.status_code == 200
    assert captured_proxy_urls == ["http://proxy_a:8888"]

    # Non-live schedule honors proxy_mode when run-now executes
    src = Source(
        name="Scheduled Custom Site",
        base_url="https://books.toscrape.com",
        approval_status="approved",
        is_fixture=False,
        rate_limit_ms=0,
    )
    db_session.add(src)
    db_session.flush()
    prof = ProfileVersion(
        source_id=src.id,
        version=1,
        config_hash="init-hash",
        configuration={
            "start_url": "https://books.toscrape.com/",
            "item_selector": "article.product_pod",
            "fields": {"title": "h3 > a", "url": "h3 > a::attr(href)"},
            "proxy_mode": "direct",
            "max_pages": 1,
        },
        is_active=True,
    )
    db_session.add(prof)
    db_session.commit()

    sched_res = client.post(
        "/api/core/schedules",
        headers=headers,
        json={
            "name": "Books Proxy B Monitor",
            "source_id": src.id,
            "interval_minutes": 60,
            "proxy_mode": "proxy_b",
        },
    )
    assert sched_res.status_code == 201
    assert sched_res.json()["proxy_mode"] == "Proxy B (Failover)"

    monkeypatch.setattr(
        "app.core.router.execute_collection_job",
        lambda db, job_id, **_kw: db.get(CollectionJob, job_id),
    )
    run_res = client.post(
        f"/api/core/schedules/{sched_res.json()['id']}/run-now?run_inline=true",
        headers=headers,
    )
    assert run_res.status_code == 200
    used_prof = db_session.get(ProfileVersion, run_res.json()["profile_version_id"])
    assert used_prof is not None
    assert used_prof.configuration["proxy_mode"] == "Proxy B (Failover)"
