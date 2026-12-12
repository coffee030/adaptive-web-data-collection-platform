import random
from collections.abc import Generator
from datetime import timedelta
from pathlib import Path

import httpx
import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session, sessionmaker

from app.config import settings
from app.core.scraper import (
    compute_config_hash,
    dispatch_webhook_event,
    map_site_urls,
    same_origin,
    scrape_url_to_markdown,
    sign_webhook_payload,
)
from app.db import Base, build_engine, get_db
from app.main import app
from app.models import (
    AcceptedRecord,
    CollectionJob,
    JobStatus,
    ProfileVersion,
    RawEvidence,
    Source,
    WebhookEndpoint,
    utcnow,
)
from app.seed import seed_demo_data


@pytest.fixture()
def db_session(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Generator[Session, None, None]:
    monkeypatch.setattr(settings, "capture_dir", str(tmp_path / "captures"))
    engine = build_engine(f"sqlite:///{tmp_path / 'core_v7.db'}")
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


def test_markdown_conversion_headings_lists_links_tables_and_walls(
    client: TestClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    sample_html = """<!doctype html>
    <html>
      <head>
        <title>Harbourline Market Guide</title>
        <style>.secret-css { color: red; }</style>
        <script>const SECRET_SCRIPT = "do_not_leak";</script>
      </head>
      <body>
        <nav><a href="/nav-only">Nav Menu Item</a></nav>
        <aside>Sidebar Ad Copy</aside>
        <main>
          <h1>Hong Kong Coffee Report</h1>
          <p>Fresh <a href="/guides/espresso">espresso guide</a> for operators.</p>
          <ul><li>Single origin</li><li>Cold brew</li></ul>
          <table>
            <tr><th>Item</th><th>Price</th></tr>
            <tr><td>Latte</td><td>HK$45</td></tr>
          </table>
        </main>
        <svg><text>SVG Noise</text></svg>
        <noscript>Enable JS</noscript>
        <footer>Copyright Footer Noise</footer>
      </body>
    </html>"""

    def handler(request: httpx.Request) -> httpx.Response:
        url = str(request.url)
        if url.endswith("/robots.txt"):
            return httpx.Response(200, text="User-agent: *\nDisallow: /private\nAllow: /\n")
        if url.endswith("/login"):
            return httpx.Response(
                200,
                text='<html><body><form><input type="password" name="pw"/></form></body></html>',
            )
        if url.endswith("/captcha"):
            return httpx.Response(
                200,
                text='<html><body><div class="cf-turnstile">Verify</div></body></html>',
            )
        return httpx.Response(200, text=sample_html)

    with httpx.Client(transport=httpx.MockTransport(handler)) as mock_http:
        res = scrape_url_to_markdown(
            "http://test-pub.local/report",
            render_mode="http",
            allow_fixture=True,
            http_client=mock_http,
        )
        assert res["title"] == "Harbourline Market Guide"
        assert "# Hong Kong Coffee Report" in res["markdown"]
        assert "[espresso guide](http://test-pub.local/guides/espresso)" in res["markdown"]
        assert "- Single origin" in res["markdown"]
        assert "| Item | Price |" in res["markdown"]
        assert "| Latte | HK$45 |" in res["markdown"]
        for forbidden in (
            "SECRET_SCRIPT",
            "secret-css",
            "Nav Menu Item",
            "Sidebar Ad Copy",
            "SVG Noise",
            "Enable JS",
            "Copyright Footer Noise",
        ):
            assert forbidden not in res["markdown"]
        assert 0.0 <= res["token_savings_pct"] <= 100.0
        assert len(res["content_hash"]) == 64

        with pytest.raises(ValueError, match="Blocked by robots.txt"):
            scrape_url_to_markdown(
                "http://test-pub.local/private/secret",
                allow_fixture=True,
                http_client=mock_http,
            )

        with pytest.raises(ValueError, match="login_walled"):
            scrape_url_to_markdown(
                "http://test-pub.local/login",
                allow_fixture=True,
                http_client=mock_http,
            )

        with pytest.raises(ValueError, match="captcha_blocked"):
            scrape_url_to_markdown(
                "http://test-pub.local/captcha",
                allow_fixture=True,
                http_client=mock_http,
            )

        # JS mode via injectable renderer
        js_res = scrape_url_to_markdown(
            "http://test-pub.local/spa",
            render_mode="js",
            allow_fixture=True,
            http_client=mock_http,
            js_renderer=lambda u, **_kw: (
                "<html><body><h1>SPA Title</h1><script>evil()</script><p>Body</p></body></html>",
                u,
                200,
            ),
        )
        assert js_res["render_mode"] == "js"
        assert "# SPA Title" in js_res["markdown"]
        assert "evil()" not in js_res["markdown"]

    # Endpoint SSRF block & happy path
    headers = operator_headers(client)
    ssrf = client.post(
        "/api/core/scrape/markdown",
        headers=headers,
        json={"start_url": "http://127.0.0.1:8000/api/health", "render_mode": "http"},
    )
    assert ssrf.status_code == 400

    monkeypatch.setattr(
        "app.core.router.scrape_url_to_markdown",
        lambda start_url, **_kw: {
            "url": start_url,
            "title": "Mocked",
            "markdown": "# Mocked",
            "raw_html_bytes": 400,
            "markdown_bytes": 8,
            "estimated_raw_tokens": 100,
            "estimated_md_tokens": 2,
            "token_savings_pct": 98.0,
            "content_hash": "a" * 64,
            "render_mode": "http",
            "http_status": 200,
        },
    )
    ok = client.post(
        "/api/core/scrape/markdown",
        headers=headers,
        json={"start_url": "https://books.toscrape.com/", "render_mode": "http"},
    )
    assert ok.status_code == 200
    assert ok.json()["token_savings_pct"] == 98.0


def test_property_fuzz_markdown_strips_scripts_styles_and_bounds_token_savings() -> None:
    rng = random.Random(20260701)
    for idx in range(60):
        script_token = f"SCRIPT_SECRET_{idx}_{rng.randint(1000, 9999)}"
        style_token = f"STYLE_SECRET_{idx}_{rng.randint(1000, 9999)}"
        nav_token = f"NAV_NOISE_{idx}"
        body_text = f"Paragraph content {idx} " + ("word " * rng.randint(1, 25))
        html = (
            f"<html><head><title>Doc {idx}</title>"
            f"<style>body {{ content: '{style_token}'; }}</style></head>"
            f"<body><nav>{nav_token}</nav>"
            f"<script>var x = '{script_token}';</script>"
            f"<h2>Section {idx}</h2><p>{body_text}</p>"
            f"<footer>Footer {idx}</footer></body></html>"
        )

        def make_handler(doc: str):
            def _h(req: httpx.Request) -> httpx.Response:
                if str(req.url).endswith("/robots.txt"):
                    return httpx.Response(200, text="User-agent: *\nAllow: /\n")
                return httpx.Response(200, text=doc)

            return _h

        with httpx.Client(transport=httpx.MockTransport(make_handler(html))) as mock_http:
            out = scrape_url_to_markdown(
                f"http://test-pub.local/doc-{idx}",
                allow_fixture=True,
                http_client=mock_http,
            )
        assert script_token not in out["markdown"]
        assert style_token not in out["markdown"]
        assert nav_token not in out["markdown"]
        assert 0.0 <= out["token_savings_pct"] <= 100.0
        assert len(out["content_hash"]) == 64


def test_site_mapper_and_property_fuzz_same_origin_cap(
    client: TestClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    rng = random.Random(20260702)
    for case in range(55):
        n_same = rng.randint(1, 15)
        n_ext = rng.randint(1, 8)
        sm_locs = [
            f"<url><loc>http://test-pub.local/sm-{case}-{i}</loc></url>" for i in range(n_same)
        ] + [
            f"<url><loc>https://evil-{i}.example.org/leak-{case}</loc></url>" for i in range(n_ext)
        ]
        sitemap_xml = f"<urlset>{''.join(sm_locs)}</urlset>"
        page_links = "".join(
            [f'<a href="/page-{case}-{i}">P{i}</a>' for i in range(rng.randint(1, 12))]
            + [f'<a href="https://offsite-{i}.net/x">Ext</a>' for i in range(n_ext)]
            + ['<a href="http://127.0.0.1/admin">Loopback</a>']
            + ['<a href="/duplicate-me">D1</a><a href="/duplicate-me/">D2</a>']
        )
        page_html = f"<html><body>{page_links}</body></html>"
        max_cap = rng.randint(3, 100)

        def make_handler(sm: str, pg: str):
            def _h(req: httpx.Request) -> httpx.Response:
                u = str(req.url)
                if u.endswith("/robots.txt"):
                    return httpx.Response(200, text="User-agent: *\nAllow: /\n")
                if u.endswith("/sitemap.xml"):
                    return httpx.Response(200, text=sm)
                return httpx.Response(200, text=pg)

            return _h

        transport = httpx.MockTransport(make_handler(sitemap_xml, page_html))
        with httpx.Client(transport=transport) as hc:
            mapped = map_site_urls(
                "http://test-pub.local/",
                max_urls=max_cap,
                allow_fixture=True,
                http_client=hc,
            )

        assert mapped["sitemap_found"] is True
        assert mapped["total_urls"] == len(mapped["urls"])
        assert len(mapped["urls"]) <= max_cap <= 100
        seen_urls: set[str] = set()
        for entry in mapped["urls"]:
            assert same_origin(entry["url"], mapped["origin"])
            assert entry["url"] not in seen_urls
            seen_urls.add(entry["url"])

    # Endpoint SSRF check + happy path
    headers = operator_headers(client)
    bad = client.post(
        "/api/core/scrape/map",
        headers=headers,
        json={"start_url": "http://localhost:8000/", "max_urls": 20},
    )
    assert bad.status_code == 400

    monkeypatch.setattr(
        "app.core.router.map_site_urls",
        lambda start_url, **_kw: {
            "origin": "https://books.toscrape.com",
            "start_url": start_url,
            "sitemap_found": False,
            "total_urls": 1,
            "urls": [{"url": "https://books.toscrape.com/", "source": "page", "path": "/"}],
        },
    )
    ok = client.post(
        "/api/core/scrape/map",
        headers=headers,
        json={"start_url": "https://books.toscrape.com/", "max_urls": 50},
    )
    assert ok.status_code == 200
    assert ok.json()["total_urls"] == 1


def test_webhook_crud_signed_test_fire_ssrf_fuzz_and_diff_alerts(
    client: TestClient,
    db_session: Session,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    headers = operator_headers(client)

    # Property fuzz: 55+ private/loopback/reserved/non-HTTP SSRF URLs must ALWAYS be blocked
    rng = random.Random(20260703)
    ssrf_urls: list[str] = [
        "http://127.0.0.1/hook",
        "http://localhost:8080/hook",
        "http://[::1]/hook",
        "http://benchmark_site/hook",
        "http://test-pub.local/hook",
        "ftp://example.com/hook",
        "file:///etc/passwd",
        "http://169.254.169.254/latest/meta-data/",
    ]
    for _ in range(18):
        oct2, oct3, oct4 = rng.randint(0, 255), rng.randint(0, 255), rng.randint(1, 254)
        ssrf_urls.append(f"http://10.{oct2}.{oct3}.{oct4}/h")
    for _ in range(16):
        ssrf_urls.append(f"http://192.168.{rng.randint(0, 255)}.{rng.randint(1, 254)}/h")
    for _ in range(16):
        oct2, oct3, oct4 = rng.randint(16, 31), rng.randint(0, 255), rng.randint(1, 254)
        ssrf_urls.append(f"http://172.{oct2}.{oct3}.{oct4}/h")

    assert len(ssrf_urls) >= 55
    for bad_url in ssrf_urls:
        res = client.post(
            "/api/core/webhooks",
            headers=headers,
            json={"name": "Bad Hook", "target_url": bad_url},
        )
        assert res.status_code in {400, 422}, f"SSRF URL was not blocked: {bad_url}"

    # Create valid public webhook
    create_res = client.post(
        "/api/core/webhooks",
        headers=headers,
        json={
            "name": "Ops Change Alert",
            "target_url": "https://hooks.example.com/v1/notify",
            "events": ["job.diff.changed", "job.completed"],
            "is_enabled": True,
        },
    )
    assert create_res.status_code == 201
    hook_id = create_res.json()["id"]

    # List webhooks
    list_res = client.get("/api/core/webhooks", headers=headers)
    assert list_res.status_code == 200
    assert any(h["id"] == hook_id for h in list_res.json())

    # Signed test fire using injectable httpx client
    received_requests: list[httpx.Request] = []

    def webhook_transport(req: httpx.Request) -> httpx.Response:
        received_requests.append(req)
        return httpx.Response(202, json={"received": True})

    hook_row = db_session.get(WebhookEndpoint, hook_id)
    assert hook_row is not None
    with httpx.Client(transport=httpx.MockTransport(webhook_transport)) as mock_wh_client:
        delivery = dispatch_webhook_event(
            db_session,
            hook_row,
            "webhook.test",
            {"ping": True},
            http_client=mock_wh_client,
        )

    assert delivery["ok"] is True
    assert delivery["status_code"] == 202
    assert len(received_requests) == 1
    sent_req = received_requests[0]
    expected_sig = sign_webhook_payload(sent_req.content)
    assert sent_req.headers["X-Platform-Signature"] == expected_sig
    assert delivery["signature"] == expected_sig
    assert hook_row.last_status_code == 202
    assert hook_row.last_triggered_at is not None
    assert hook_row.last_error is None

    # Test /api/core/webhooks/{id}/test endpoint via monkeypatch
    def fake_dispatch(db, hook, event, data, **_kw):
        with httpx.Client(transport=httpx.MockTransport(webhook_transport)) as mc:
            return dispatch_webhook_event(db, hook, event, data, http_client=mc)

    monkeypatch.setattr("app.core.router.dispatch_webhook_event", fake_dispatch)
    test_res = client.post(f"/api/core/webhooks/{hook_id}/test", headers=headers)
    assert test_res.status_code == 200
    assert test_res.json()["ok"] is True
    assert test_res.json()["signature"].startswith("sha256=")

    # Diff change-alert dispatch triggers subscribed webhook
    src = Source(
        name="Webhook Diff Source",
        base_url="http://test-pub.local",
        approval_status="approved",
        is_fixture=True,
        rate_limit_ms=0,
    )
    db_session.add(src)
    db_session.flush()
    cfg = {"start_url": "http://test-pub.local/", "item_selector": "div", "fields": {"title": "h1"}}
    prof = ProfileVersion(
        source_id=src.id,
        version=1,
        config_hash=compute_config_hash(cfg),
        configuration=cfg,
        is_active=True,
    )
    db_session.add(prof)
    db_session.flush()
    t0 = utcnow() - timedelta(minutes=5)
    t1 = utcnow() - timedelta(minutes=1)
    j1 = CollectionJob(
        source_id=src.id,
        profile_version_id=prof.id,
        config_hash=prof.config_hash,
        status=JobStatus.COMPLETED.value,
        created_at=t0,
        updated_at=t0,
    )
    j2 = CollectionJob(
        source_id=src.id,
        profile_version_id=prof.id,
        config_hash=prof.config_hash,
        status=JobStatus.COMPLETED.value,
        created_at=t1,
        updated_at=t1,
    )
    db_session.add_all([j1, j2])
    db_session.flush()
    ev1 = RawEvidence(
        job_id=j1.id,
        url="http://test-pub.local/",
        http_status=200,
        content_hash="1" * 64,
        storage_path="/tmp/e1.html",
        byte_size=10,
    )
    ev2 = RawEvidence(
        job_id=j2.id,
        url="http://test-pub.local/",
        http_status=200,
        content_hash="2" * 64,
        storage_path="/tmp/e2.html",
        byte_size=10,
    )
    db_session.add_all([ev1, ev2])
    db_session.flush()
    db_session.add_all(
        [
            AcceptedRecord(
                job_id=j1.id,
                raw_evidence_id=ev1.id,
                source_id=src.id,
                config_hash=prof.config_hash,
                deduplication_key="d1",
                url="http://test-pub.local/p1",
                payload={"title": "Item A", "price": "$10"},
            ),
            AcceptedRecord(
                job_id=j2.id,
                raw_evidence_id=ev2.id,
                source_id=src.id,
                config_hash=prof.config_hash,
                deduplication_key="d2",
                url="http://test-pub.local/p1",
                payload={"title": "Item A", "price": "$12"},
            ),
        ]
    )
    db_session.commit()

    monkeypatch.setattr("app.core.scraper.dispatch_webhook_event", fake_dispatch)
    diff_res = client.get(f"/api/core/jobs/{j2.id}/diff?notify_webhooks=true", headers=headers)
    assert diff_res.status_code == 200
    assert diff_res.json()["summary"]["changed_count"] == 1
    assert len(diff_res.json()["webhook_deliveries"]) == 1
    assert diff_res.json()["webhook_deliveries"][0]["ok"] is True

    # Delete webhook
    del_res = client.delete(f"/api/core/webhooks/{hook_id}", headers=headers)
    assert del_res.status_code == 204


def test_schedule_preserves_raw_proxy_mode_and_resolves_aliases_on_execution(
    client: TestClient,
    db_session: Session,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    headers = operator_headers(client)
    src = Source(
        name="Proxy Alias Schedule Target",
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
        config_hash="init-v7-hash",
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

    monkeypatch.setattr(
        "app.core.router.execute_collection_job",
        lambda db, job_id, **_kw: db.get(CollectionJob, job_id),
    )

    for raw_alias, expected_resolved in [
        ("proxy_a", "Proxy A (Primary)"),
        ("proxy_b", "Proxy B (Failover)"),
        ("auto", "auto"),
        ("direct", "direct"),
    ]:
        created = client.post(
            "/api/core/schedules",
            headers=headers,
            json={
                "name": f"Sched {raw_alias}",
                "source_id": src.id,
                "interval_minutes": 30,
                "proxy_mode": raw_alias,
            },
        )
        assert created.status_code == 201
        assert created.json()["proxy_mode"] == raw_alias

        run_res = client.post(
            f"/api/core/schedules/{created.json()['id']}/run-now?run_inline=true",
            headers=headers,
        )
        assert run_res.status_code == 200
        used_prof = db_session.get(ProfileVersion, run_res.json()["profile_version_id"])
        assert used_prof is not None
        assert used_prof.configuration["proxy_mode"] == expected_resolved
