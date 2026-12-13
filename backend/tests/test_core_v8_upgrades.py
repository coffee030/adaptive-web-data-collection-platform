import hashlib
import random
from collections.abc import Generator
from datetime import timedelta
from pathlib import Path

import httpx
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session, sessionmaker

from app.config import settings
from app.core.scraper import compute_config_hash, save_capture_bytes
from app.core.v8_extract import extract_structured_rows_from_html, extract_table_no_css
from app.db import Base, build_engine, get_db
from app.main import app
from app.models import (
    AcceptedRecord,
    CollectionJob,
    CoreApiKey,
    ExecutionEvent,
    JobStatus,
    ProfileVersion,
    QuarantinedRecord,
    RawEvidence,
    Source,
    utcnow,
)
from app.seed import seed_demo_data


@pytest.fixture()
def db_session(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Generator[Session, None, None]:
    monkeypatch.setattr(settings, "capture_dir", str(tmp_path / "captures"))
    engine = build_engine(f"sqlite:///{tmp_path / 'core_v8.db'}")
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


def login_headers(client: TestClient, username: str, password: str) -> dict[str, str]:
    res = client.post("/api/auth/login", json={"username": username, "password": password})
    assert res.status_code == 200
    return {"Authorization": f"Bearer {res.json()['token']}"}


def operator_headers(client: TestClient) -> dict[str, str]:
    return login_headers(client, "operator", "operator123")


def test_no_css_table_extractor_cards_html_table_missing_fields_and_access_walls(
    client: TestClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    cards_html = """<!doctype html>
    <html><body>
      <nav><a href="/home">Home</a><a href="/about">About</a></nav>
      <ol class="row">
        <li class="col-xs-6">
          <article class="product_pod">
            <p class="star-rating Four"></p>
            <h3><a href="/catalogue/book-1" title="Clean Architecture">Clean Architecture</a></h3>
            <p class="price_color">£32.50</p>
          </article>
        </li>
        <li class="col-xs-6">
          <article class="product_pod">
            <p class="star-rating Two"></p>
            <h3>
              <a href="/catalogue/book-2" title="Pragmatic Programmer">Pragmatic Programmer</a>
            </h3>
            <p class="price_color">£45.00</p>
          </article>
        </li>
        <li class="col-xs-6">
          <article class="product_pod">
            <h3><a href="/catalogue/book-3" title="Missing Rating Book">Missing Rating Book</a></h3>
          </article>
        </li>
      </ol>
    </body></html>"""

    table_html = """<!doctype html>
    <html><body>
      <table>
        <thead><tr><th>Title</th><th>Price</th><th>Author</th><th>Date</th></tr></thead>
        <tbody>
          <tr><td>Espresso Guide</td><td>HK$120</td><td>Alice</td><td>2026-10-01</td></tr>
          <tr><td>Pour Over Manual</td><td>HK$165</td><td>Bob</td><td></td></tr>
        </tbody>
      </table>
    </body></html>"""

    def handler(request: httpx.Request) -> httpx.Response:
        u = str(request.url)
        if u.endswith("/robots.txt"):
            return httpx.Response(200, text="User-agent: *\nDisallow: /private\nAllow: /\n")
        if u.endswith("/table"):
            return httpx.Response(200, text=table_html)
        if u.endswith("/login"):
            return httpx.Response(
                200,
                text='<html><body><form><input type="password" name="pw"/></form></body></html>',
            )
        if u.endswith("/captcha"):
            return httpx.Response(
                200,
                text='<html><body><div class="cf-turnstile">Verify human</div></body></html>',
            )
        return httpx.Response(200, text=cards_html)

    with httpx.Client(transport=httpx.MockTransport(handler)) as mock_http:
        res_cards = extract_table_no_css(
            "http://test-pub.local/books",
            fields=["title", "price", "rating", "url"],
            allow_fixture=True,
            http_client=mock_http,
        )
        assert res_cards["row_count"] == 3
        assert res_cards["access_wall"] is None
        assert len(res_cards["content_hash"]) == 64
        r0, r2 = res_cards["rows"][0], res_cards["rows"][2]
        assert r0["title"] == "Clean Architecture"
        assert r0["price"] == "£32.50"
        assert r0["rating"] == "4/5"
        assert r0["url"] == "http://test-pub.local/catalogue/book-1"
        assert r2["title"] == "Missing Rating Book"
        assert r2["price"] is None
        assert r2["rating"] is None

        res_table = extract_table_no_css(
            "http://test-pub.local/table",
            fields=["title", "price", "author", "date"],
            allow_fixture=True,
            http_client=mock_http,
        )
        assert res_table["row_count"] == 2
        assert res_table["rows"][0] == {
            "title": "Espresso Guide",
            "price": "HK$120",
            "author": "Alice",
            "date": "2026-10-01",
        }
        assert res_table["rows"][1]["date"] is None

        with pytest.raises(ValueError, match="Blocked by robots.txt"):
            extract_table_no_css(
                "http://test-pub.local/private/secret",
                fields=["title"],
                allow_fixture=True,
                http_client=mock_http,
            )

        res_login = extract_table_no_css(
            "http://test-pub.local/login",
            fields=["title", "price"],
            allow_fixture=True,
            http_client=mock_http,
        )
        assert res_login["access_wall"] == "login_walled"
        assert res_login["rows"] == []
        assert res_login["row_count"] == 0

        res_captcha = extract_table_no_css(
            "http://test-pub.local/captcha",
            fields=["title", "price"],
            allow_fixture=True,
            http_client=mock_http,
        )
        assert res_captcha["access_wall"] == "captcha_blocked"
        assert res_captcha["rows"] == []

        res_js = extract_table_no_css(
            "http://test-pub.local/spa",
            fields=["title", "author"],
            render_mode="js",
            allow_fixture=True,
            http_client=mock_http,
            js_renderer=lambda u, **_kw: (
                (
                    '<html><body><div class="quote"><span class="text">SPA Item</span>'
                    '<small class="author">Carol</small></div>'
                    '<div class="quote"><span class="text">SPA Two</span>'
                    '<small class="author">Dave</small></div></body></html>'
                ),
                u,
                200,
            ),
        )
        assert res_js["render_mode"] == "js"
        assert res_js["row_count"] == 2
        assert res_js["rows"][0]["title"] == "SPA Item"
        assert res_js["rows"][0]["author"] == "Carol"

    # Endpoint checks: SSRF, company user 403, happy path
    op_hdrs = operator_headers(client)
    co_hdrs = login_headers(client, "planner_dining", "planner123")
    assert (
        client.post(
            "/api/core/scrape/extract",
            headers=co_hdrs,
            json={"url": "https://books.toscrape.com/", "fields": ["title"]},
        ).status_code
        == 403
    )
    assert (
        client.post(
            "/api/core/scrape/extract",
            headers=op_hdrs,
            json={"url": "http://127.0.0.1:8000/api/health", "fields": ["title"]},
        ).status_code
        == 400
    )

    monkeypatch.setattr(
        "app.core.router.extract_table_no_css",
        lambda url, *, fields, **_kw: {
            "url": url,
            "fields": fields,
            "rows": [{f: f"val-{f}" for f in fields}],
            "row_count": 1,
            "content_hash": "b" * 64,
            "render_mode": "http",
            "http_status": 200,
            "access_wall": None,
        },
    )
    ok = client.post(
        "/api/core/scrape/extract",
        headers=op_hdrs,
        json={"url": "https://books.toscrape.com/", "fields": ["title", "price"]},
    )
    assert ok.status_code == 200
    assert ok.json()["row_count"] == 1
    assert ok.json()["rows"][0] == {"title": "val-title", "price": "val-price"}


def test_no_css_extractor_property_fuzz_missing_fields_never_fabricated() -> None:
    rng = random.Random(20260801)
    fields = ["title", "price", "author", "url"]
    for case in range(50):
        n_rows = rng.randint(2, 10)
        cards: list[str] = []
        expected_present_price: list[bool] = []
        for i in range(n_rows):
            has_price = rng.choice([True, False])
            expected_present_price.append(has_price)
            price_html = f'<p class="price">HK${10 + i}</p>' if has_price else ""
            cards.append(
                f'<article class="card">'
                f'<h3><a href="https://example.org/item-{case}-{i}">Item {case}-{i}</a></h3>'
                f"{price_html}"
                f'<small class="author">Author {i}</small>'
                f"</article>"
            )
        html = f"<html><body><section class='grid'>{''.join(cards)}</section></body></html>"
        rows = extract_structured_rows_from_html(html, "https://example.org/", fields)
        assert len(rows) == n_rows
        for idx, row in enumerate(rows):
            assert list(row.keys()) == fields
            assert row["title"] == f"Item {case}-{idx}"
            if expected_present_price[idx]:
                assert row["price"] == f"HK${10 + idx}"
            else:
                assert row["price"] is None


def test_selector_drift_detection_and_offline_replay_zero_network(
    client: TestClient,
    db_session: Session,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    src = Source(
        name="Drift Watch Books",
        base_url="http://test-pub.local",
        approval_status="approved",
        is_fixture=True,
        rate_limit_ms=100,
    )
    db_session.add(src)
    db_session.flush()

    broken_cfg = {
        "start_url": "http://test-pub.local/catalog",
        "item_selector": "div.legacy_card",
        "fields": {"title": "h2.legacy_title", "url": "a.legacy_link::attr(href)"},
        "required_fields": ["title", "url"],
    }
    prof = ProfileVersion(
        source_id=src.id,
        version=1,
        config_hash=compute_config_hash(broken_cfg),
        configuration=broken_cfg,
        is_active=True,
    )
    db_session.add(prof)
    db_session.flush()

    now = utcnow()
    prior_job = CollectionJob(
        source_id=src.id,
        profile_version_id=prof.id,
        config_hash=prof.config_hash,
        status=JobStatus.COMPLETED.value,
        pages_fetched=1,
        accepted_count=4,
        quarantined_count=0,
        created_at=now - timedelta(hours=2),
        updated_at=now - timedelta(hours=2),
    )
    drifted_job = CollectionJob(
        source_id=src.id,
        profile_version_id=prof.id,
        config_hash=prof.config_hash,
        status=JobStatus.FAILED.value,
        pages_fetched=1,
        accepted_count=0,
        quarantined_count=3,
        created_at=now - timedelta(minutes=5),
        updated_at=now - timedelta(minutes=5),
    )
    db_session.add_all([prior_job, drifted_job])
    db_session.flush()

    saved_html = """<!doctype html>
    <html><body>
      <ol class="row">
        <li><article class="product_pod">
          <h3><a href="/book/1" title="Book One">Book One</a></h3>
          <p class="price_color">£21.00</p>
        </article></li>
        <li><article class="product_pod">
          <h3><a href="/book/2" title="Book Two">Book Two</a></h3>
          <p class="price_color">£34.00</p>
        </article></li>
        <li><article class="product_pod">
          <h3><a href="/book/3" title="Book Three">Book Three</a></h3>
          <p class="price_color">£19.50</p>
        </article></li>
      </ol>
    </body></html>"""
    raw_bytes = saved_html.encode("utf-8")
    ev = RawEvidence(
        job_id=drifted_job.id,
        url="http://test-pub.local/catalog",
        http_status=200,
        content_hash=hashlib.sha256(raw_bytes).hexdigest(),
        storage_path="",
        byte_size=len(raw_bytes),
        captured_at=now - timedelta(minutes=5),
    )
    db_session.add(ev)
    db_session.flush()
    ev.storage_path = save_capture_bytes(drifted_job.id, ev.id, raw_bytes)

    for _i in range(3):
        db_session.add(
            QuarantinedRecord(
                job_id=drifted_job.id,
                raw_evidence_id=ev.id,
                config_hash=drifted_job.config_hash,
                raw_payload={"title": "", "url": ""},
                problems=[{"field": "title", "reason": "Required field is empty"}],
            )
        )
    db_session.commit()

    # Forbid any outbound network call during BOTH drift inspection and offline replay
    def forbid_network(*_args, **_kwargs):
        raise AssertionError("Outbound network call is forbidden in offline drift/replay")

    monkeypatch.setattr(httpx.Client, "send", forbid_network)
    monkeypatch.setattr(httpx.Client, "get", forbid_network)

    headers = operator_headers(client)
    drift_res = client.get(f"/api/core/jobs/{drifted_job.id}/drift", headers=headers)
    assert drift_res.status_code == 200
    drift = drift_res.json()
    assert drift["drift_detected"] is True
    assert drift["accepted_count"] == 0
    assert drift["quarantined_count"] == 3
    assert drift["previous_accepted_count"] == 4
    assert drift["has_saved_html"] is True
    assert drift["suggested_recipe"] is not None
    assert drift["suggested_recipe"]["sample_count"] == 3
    assert drift["suggested_recipe"]["valid_count"] == 3
    assert "price" in drift["suggested_recipe"]["fields"]

    replay_res = client.post(
        f"/api/core/jobs/{drifted_job.id}/replay",
        headers=headers,
        json={
            "item_selector": "article.product_pod",
            "title_selector": "h3 > a::attr(title)",
            "link_selector": "h3 > a::attr(href)",
            "required_fields": ["title", "url"],
            "extra_selectors": {"price": "p.price_color"},
        },
    )
    assert replay_res.status_code == 200
    rep = replay_res.json()
    assert rep["job_id"] == drifted_job.id
    assert rep["replayed_evidence_count"] == 1
    assert rep["newly_accepted_count"] == 3
    assert rep["remaining_quarantined_count"] == 0
    assert rep["network_requests_made"] == 0

    accepted = list(
        db_session.scalars(
            select(AcceptedRecord).where(AcceptedRecord.job_id == drifted_job.id)
        ).all()
    )
    assert len(accepted) == 3
    for row in accepted:
        assert row.raw_evidence_id == ev.id
        assert row.config_hash == drifted_job.config_hash
        assert row.payload["price"] in {"£21.00", "£34.00", "£19.50"}

    db_session.refresh(drifted_job)
    assert drifted_job.accepted_count == 3
    assert drifted_job.quarantined_count == 0
    assert drifted_job.status == JobStatus.COMPLETED.value

    replay_events = list(
        db_session.scalars(
            select(ExecutionEvent).where(
                ExecutionEvent.job_id == drifted_job.id,
                ExecutionEvent.stage == "offline_replay",
            )
        ).all()
    )
    assert len(replay_events) == 1

    # Re-running replay deduplicates cleanly
    second_rep = client.post(
        f"/api/core/jobs/{drifted_job.id}/replay",
        headers=headers,
        json={
            "item_selector": "article.product_pod",
            "title_selector": "h3 > a::attr(title)",
            "link_selector": "h3 > a::attr(href)",
            "extra_selectors": {"price": "p.price_color"},
        },
    )
    assert second_rep.status_code == 200
    assert second_rep.json()["newly_accepted_count"] == 0

    # Tampered disk HTML must fail SHA-256 verification
    Path(ev.storage_path).write_bytes(b"<html><body>tampered</body></html>")
    tamper_res = client.post(
        f"/api/core/jobs/{drifted_job.id}/replay",
        headers=headers,
        json={
            "item_selector": "article.product_pod",
            "title_selector": "h3 > a::attr(title)",
            "link_selector": "h3 > a::attr(href)",
        },
    )
    assert tamper_res.status_code == 400
    assert "SHA-256" in tamper_res.json()["detail"]


def test_batch_site_map_markdown_pack_and_ssrf_validation(
    client: TestClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    headers = operator_headers(client)

    # SSRF validation must block before any page fetch if ANY URL is private/loopback
    bad = client.post(
        "/api/core/scrape/batch-markdown",
        headers=headers,
        json={
            "urls": [
                "https://books.toscrape.com/",
                "http://127.0.0.1:8000/api/health",
            ]
        },
    )
    assert bad.status_code == 400

    # Max 15 URLs enforced
    too_many = client.post(
        "/api/core/scrape/batch-markdown",
        headers=headers,
        json={"urls": [f"https://example.org/p-{i}" for i in range(16)]},
    )
    assert too_many.status_code == 422

    def fake_md(url: str, **_kw):
        if url.endswith("/fail"):
            raise ValueError("HTTP 404")
        return {
            "url": url,
            "title": f"Doc {url.rsplit('/', 1)[-1]}",
            "markdown": f"Clean body for {url}",
            "raw_html_bytes": 4000,
            "markdown_bytes": 40,
            "estimated_raw_tokens": 1000,
            "estimated_md_tokens": 200,
            "token_savings_pct": 80.0,
            "content_hash": hashlib.sha256(url.encode("utf-8")).hexdigest(),
            "render_mode": "http",
            "http_status": 200,
        }

    monkeypatch.setattr("app.core.router.scrape_url_to_markdown", fake_md)
    ok = client.post(
        "/api/core/scrape/batch-markdown",
        headers=headers,
        json={
            "urls": [
                "https://docs.example.org/intro",
                "https://docs.example.org/api",
                "https://docs.example.org/fail",
            ]
        },
    )
    assert ok.status_code == 200
    data = ok.json()
    assert len(data["pages"]) == 2
    assert len(data["failed_urls"]) == 1
    assert data["total_raw_tokens"] == 2000
    assert data["total_md_tokens"] == 400
    assert data["token_savings_pct"] == 80.0
    assert "# Doc intro" in data["merged_markdown"]
    assert "# Doc api" in data["merged_markdown"]


def test_standalone_core_api_keys_crud_usage_tracking_and_revoke(
    client: TestClient,
    db_session: Session,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    op_hdrs = operator_headers(client)
    co_hdrs = login_headers(client, "planner_dining", "planner123")

    # Non-core user cannot create or list Core API keys
    assert client.get("/api/core/api-keys", headers=co_hdrs).status_code == 403
    assert (
        client.post("/api/core/api-keys", headers=co_hdrs, json={"name": "Nope"}).status_code
        == 403
    )

    # Create key -> raw_key returned ONCE
    create_res = client.post(
        "/api/core/api-keys",
        headers=op_hdrs,
        json={"name": "Automation CLI Key"},
    )
    assert create_res.status_code == 201
    created = create_res.json()
    raw_key = created["raw_key"]
    key_id = created["id"]
    assert raw_key.startswith("sk_core_")
    assert created["key_prefix"] == raw_key[:14]
    assert created["usage_count"] == 0
    assert created["revoked_at"] is None

    # List keys must NOT expose raw_key or key_hash
    list_res = client.get("/api/core/api-keys", headers=op_hdrs)
    assert list_res.status_code == 200
    listed = list_res.json()
    assert len(listed) == 1
    assert listed[0]["id"] == key_id
    assert "raw_key" not in listed[0]
    assert "key_hash" not in listed[0]

    # Authenticate with X-API-Key on No-CSS extract and verify usage_count increments
    monkeypatch.setattr(
        "app.core.router.extract_table_no_css",
        lambda url, *, fields, **_kw: {
            "url": url,
            "fields": fields,
            "rows": [],
            "row_count": 0,
            "content_hash": "c" * 64,
            "render_mode": "http",
            "http_status": 200,
            "access_wall": None,
        },
    )
    ext = client.post(
        "/api/core/scrape/extract",
        headers={"X-API-Key": raw_key},
        json={"url": "https://books.toscrape.com/", "fields": ["title"]},
    )
    assert ext.status_code == 200

    # Harbourline endpoints remain 403 even with a valid Core API key
    hl_res = client.get("/api/harbourline/evidence", headers={"X-API-Key": raw_key})
    assert hl_res.status_code == 403

    key_row = db_session.get(CoreApiKey, key_id)
    assert key_row is not None
    assert key_row.usage_count == 2
    assert key_row.last_used_at is not None

    # Revoke key
    del_res = client.delete(f"/api/core/api-keys/{key_id}", headers=op_hdrs)
    assert del_res.status_code == 204
    db_session.refresh(key_row)
    assert key_row.revoked_at is not None

    # Revoked key must be rejected with 401
    assert (
        client.get("/api/core/api-keys", headers={"X-API-Key": raw_key}).status_code == 401
    )
