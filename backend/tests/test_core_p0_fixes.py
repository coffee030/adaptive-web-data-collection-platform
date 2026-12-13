from __future__ import annotations

import ast
import hashlib
import hmac
import socket
import threading
import time
from collections.abc import Generator
from datetime import timedelta
from pathlib import Path
from typing import Any

import httpx
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session, sessionmaker

from app.celery_app import dispatch_due_scheduled_jobs
from app.config import settings
from app.core.live_discovery import (
    LIVE_DISCOVERY_SOURCE_NAME,
    _extract_yt_initial_data,
    run_live_keyword_scrape,
)
from app.core.proxies import validate_proxy_url
from app.core.rate_limit import (
    acquire_origin_rate_slot,
    get_cached_etag,
    reset_local_rate_limits,
    set_cached_etag,
)
from app.core.scraper import (
    auto_detect_recipes,
    compute_config_hash,
    execute_collection_job,
    map_site_urls,
    preview_profile,
    render_js_page,
    replay_job_offline,
    save_capture_bytes,
    scrape_url_to_markdown,
    sign_webhook_payload,
)
from app.core.v8_extract import _classify_semantic_kind, extract_table_no_css
from app.db import Base, build_engine, get_db
from app.main import app
from app.models import (
    AcceptedRecord,
    CollectionJob,
    ExecutionEvent,
    JobStatus,
    ProfileVersion,
    ProxyEndpoint,
    RawEvidence,
    ScheduledJob,
    Source,
    WebhookEndpoint,
    utcnow,
)
from app.seed import seed_demo_data


@pytest.fixture()
def db_session(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Generator[Session, None, None]:
    monkeypatch.setattr(settings, "capture_dir", str(tmp_path / "captures"))
    engine = build_engine(f"sqlite:///{tmp_path / 'p0_fixes.db'}")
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


def _operator_headers(client: TestClient) -> dict[str, str]:
    res = client.post(
        "/api/auth/login",
        json={"username": "operator", "password": "operator123"},
    )
    assert res.status_code == 200
    return {"Authorization": f"Bearer {res.json()['token']}"}


# ---------------------------------------------------------------------------
# 1. rate_limit.py: wall-clock UTC epoch ms + singleton Redis client
# ---------------------------------------------------------------------------


def test_rate_limit_uses_wall_clock_utc_ms_and_caches_redis_singleton(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    reset_local_rate_limits()
    seen_eval_now_ms: list[int] = []
    ping_calls = 0
    from_url_calls = 0
    closed_clients = 0

    class FakeRedis:
        def __init__(self, *, fail_eval: bool = False) -> None:
            self.fail_eval = fail_eval

        def ping(self) -> bool:
            nonlocal ping_calls
            ping_calls += 1
            return True

        def eval(self, script: str, numkeys: int, key: str, now_ms: int, gap_ms: int) -> int:
            if self.fail_eval:
                raise ConnectionError("redis connection lost")
            seen_eval_now_ms.append(int(now_ms))
            return 0

        def set(self, key: str, value: str, ex: int = 3600) -> bool:
            return True

        def get(self, key: str) -> str | None:
            return '"etag-cached"'

        def close(self) -> None:
            nonlocal closed_clients
            closed_clients += 1

    fake_instance = FakeRedis()

    def fake_from_url(*_args: Any, **_kwargs: Any) -> FakeRedis:
        nonlocal from_url_calls
        from_url_calls += 1
        return fake_instance

    monkeypatch.setattr("app.core.rate_limit.redis.Redis.from_url", fake_from_url)

    before_ms = int(time.time() * 1000)
    acquire_origin_rate_slot("example.com", 50)
    after_ms = int(time.time() * 1000)
    assert len(seen_eval_now_ms) == 1
    # Must be UTC epoch ms (~1.7e12+), never process-local time.monotonic()
    assert before_ms - 1000 <= seen_eval_now_ms[0] <= after_ms + 1000

    # Singleton Redis client should be reused across subsequent calls without re-creating/pinging
    acquire_origin_rate_slot("example.com", 50)
    set_cached_etag("https://example.com/a", '"v1"')
    assert get_cached_etag("https://example.com/a") == '"etag-cached"'
    assert from_url_calls == 1
    assert ping_calls == 1

    # On Redis command error, singleton is closed cleanly and reset
    fake_instance.fail_eval = True
    acquire_origin_rate_slot("example.com", 50, sleep_fn=lambda _: None)
    assert closed_clients == 1

    reset_local_rate_limits()


# ---------------------------------------------------------------------------
# 2. live_discovery.py: UTF-8 CJK JSON.parse, job lease + failure cleanup, per-thread client
# ---------------------------------------------------------------------------


def test_yt_initial_data_preserves_utf8_cjk_in_single_quoted_json_parse() -> None:
    html_literal_utf8 = (
        "<html><script>"
        r"""var ytInitialData = JSON.parse("""
        r"""'\x7b\x22title\x22:\x22香港美食\x22,\x22count\x22:42\x7d');"""
        "</script></html>"
    )
    parsed_literal = _extract_yt_initial_data(html_literal_utf8)
    assert parsed_literal is not None
    assert parsed_literal["title"] == "香港美食"
    assert parsed_literal["count"] == 42

    # Also handle UTF-8 byte escapes (\xe9\xa6\x99...) cleanly
    html_hex_utf8 = (
        "<html><script>"
        r"""var ytInitialData = JSON.parse("""
        r"""'\x7b\x22title\x22:\x22\xe9\xa6\x99\xe6\xb8\xaf\xe7\xbe\x8e\xe9\xa3\x9f\x22\x7d');"""
        "</script></html>"
    )
    parsed_hex = _extract_yt_initial_data(html_hex_utf8)
    assert parsed_hex is not None
    assert parsed_hex["title"] == "香港美食"


def test_live_keyword_scrape_sets_lease_and_marks_failed_on_exception(
    db_session: Session,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    observed_leases: list[Any] = []

    def exploding_client(*_args: Any, **_kwargs: Any) -> Any:
        # Capture the RUNNING job lease before raising
        running = db_session.scalars(
            select(CollectionJob).where(CollectionJob.status == JobStatus.RUNNING.value)
        ).all()
        for j in running:
            observed_leases.append(j.lease_expires_at)
        raise RuntimeError("boom during live scrape")

    monkeypatch.setattr("app.core.live_discovery.httpx.Client", exploding_client)

    with pytest.raises(RuntimeError, match="boom during live scrape"):
        run_live_keyword_scrape(
            db_session,
            keyword="香港美食",
            sector="Dining",
            enrich_social=False,
            enrich_channel_rss=False,
        )

    assert len(observed_leases) >= 1
    assert observed_leases[0] is not None

    # Zero zombie RUNNING jobs allowed
    running_after = db_session.scalars(
        select(CollectionJob).where(CollectionJob.status == JobStatus.RUNNING.value)
    ).all()
    assert running_after == []

    failed_jobs = db_session.scalars(
        select(CollectionJob).where(CollectionJob.status == JobStatus.FAILED.value)
    ).all()
    assert len(failed_jobs) == 1
    assert "boom during live scrape" in (failed_jobs[0].error_message or "")
    assert failed_jobs[0].lease_expires_at is None

    events = db_session.scalars(
        select(ExecutionEvent).where(
            ExecutionEvent.job_id == failed_jobs[0].id,
            ExecutionEvent.stage == "failed",
        )
    ).all()
    assert len(events) == 1


def test_live_keyword_scrape_parallel_waves_use_isolated_clients(
    db_session: Session,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    client_ids_by_thread: dict[int, int] = {}
    client_lock = threading.Lock()
    closed_ids: list[int] = []

    class FakeWaveClient:
        def __init__(self, **_kwargs: Any) -> None:
            self.cid = id(self)

        def __enter__(self) -> FakeWaveClient:
            return self

        def __exit__(self, *_args: Any) -> None:
            self.close()

        def get(self, url: str, **_kwargs: Any) -> httpx.Response:
            if "youtube.com/results" in url:
                with client_lock:
                    client_ids_by_thread[threading.get_ident()] = self.cid
            return httpx.Response(
                200,
                text="<html><body></body></html>",
                request=httpx.Request("GET", url),
            )

        def close(self) -> None:
            with client_lock:
                closed_ids.append(self.cid)

    monkeypatch.setattr("app.core.live_discovery.httpx.Client", FakeWaveClient)

    job, _ = run_live_keyword_scrape(
        db_session,
        keyword="香港咖啡",
        sector="Dining",
        max_youtube_items=10,
        max_rss_items=2,
        enrich_social=False,
        enrich_channel_rss=False,
    )
    assert job.status in {JobStatus.COMPLETED.value, JobStatus.PARTIAL.value}
    assert job.lease_expires_at is None
    # Each wave thread got its own client instance (unique client IDs across waves)
    assert len(client_ids_by_thread) >= 1
    assert len(set(client_ids_by_thread.values())) == len(client_ids_by_thread)
    assert len(closed_ids) >= len(client_ids_by_thread)


# ---------------------------------------------------------------------------
# 3. Security & SSRF: proxies DNS rebind, Playwright route guard, secret in config, evidence path
# ---------------------------------------------------------------------------


def test_validate_proxy_url_blocks_dns_rebind_and_allows_internal_allowlist(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    assert validate_proxy_url("http://proxy_a:8888") == "http://proxy_a:8888"
    assert validate_proxy_url("http://proxy_b:8888") == "http://proxy_b:8888"

    def fake_getaddrinfo(host: str, port: Any, **_kwargs: Any) -> list[Any]:
        if host == "127.0.0.1.nip.io":
            return [(socket.AF_INET, socket.SOCK_STREAM, 6, "", ("127.0.0.1", 8888))]
        if host == "public-proxy.example.com":
            return [(socket.AF_INET, socket.SOCK_STREAM, 6, "", ("93.184.216.34", 8888))]
        raise socket.gaierror("unknown")

    monkeypatch.setattr("app.core.proxies.socket.getaddrinfo", fake_getaddrinfo)

    with pytest.raises(ValueError, match="Blocked"):
        validate_proxy_url("http://127.0.0.1.nip.io:8888")

    with pytest.raises(ValueError, match="Blocked"):
        validate_proxy_url("http://redis:6379")

    assert validate_proxy_url("https://public-proxy.example.com:8888") == (
        "https://public-proxy.example.com:8888"
    )


def test_render_js_page_installs_playwright_route_guard_blocking_ssrf(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    import sys
    import types

    route_actions: list[tuple[str, str]] = []

    class FakeRequest:
        def __init__(self, url: str, *, is_nav: bool = False, frame: Any = None) -> None:
            self.url = url
            self._is_nav = is_nav
            self.frame = frame

        def is_navigation_request(self) -> bool:
            return self._is_nav

    class FakeRoute:
        def __init__(self, req: FakeRequest) -> None:
            self.request = req

        def continue_(self) -> None:
            route_actions.append(("continue", self.request.url))

        def abort(self, reason: str = "failed") -> None:
            route_actions.append((f"abort:{reason}", self.request.url))

    class FakePage:
        def __init__(self) -> None:
            self.main_frame = object()
            self._handler: Any = None
            self.url = "https://example.com/start"

        def set_default_timeout(self, _ms: int) -> None:
            pass

        def route(self, pattern: str, handler: Any) -> None:
            assert pattern == "**/*"
            self._handler = handler

        def goto(self, target_url: str, **_kwargs: Any) -> Any:
            assert self._handler is not None
            # Simulate document, public asset, data/blob/about, and SSRF subresource + redirect
            self._handler(FakeRoute(FakeRequest(target_url, is_nav=True, frame=self.main_frame)))
            self._handler(FakeRoute(FakeRequest("data:text/plain;base64,SGk=")))
            self._handler(FakeRoute(FakeRequest("blob:https://example.com/abc")))
            self._handler(FakeRoute(FakeRequest("about:blank")))
            self._handler(FakeRoute(FakeRequest("http://127.0.0.1:8000/api/health")))
            self._handler(FakeRoute(FakeRequest("http://169.254.169.254/latest/meta-data/")))
            self._handler(FakeRoute(FakeRequest("file:///etc/passwd")))
            self._handler(
                FakeRoute(
                    FakeRequest("https://evil.other.com/steal", is_nav=True, frame=self.main_frame)
                )
            )
            return type("Resp", (), {"status": 200})()

        def content(self) -> str:
            return "<html><body>ok</body></html>"

    class FakeContext:
        def new_page(self) -> FakePage:
            return FakePage()

    class FakeBrowser:
        def new_context(self, **_kwargs: Any) -> FakeContext:
            return FakeContext()

        def close(self) -> None:
            pass

    class FakePlaywrightMgr:
        def __enter__(self) -> Any:
            chromium = type("Chromium", (), {"launch": lambda *_a, **_kw: FakeBrowser()})()
            return type("PW", (), {"chromium": chromium})()

        def __exit__(self, *_a: Any) -> None:
            pass

    fake_sync_api = types.ModuleType("playwright.sync_api")
    fake_sync_api.sync_playwright = lambda: FakePlaywrightMgr()  # type: ignore[attr-defined]
    fake_pw = types.ModuleType("playwright")
    fake_pw.sync_api = fake_sync_api  # type: ignore[attr-defined]
    monkeypatch.setitem(sys.modules, "playwright", fake_pw)
    monkeypatch.setitem(sys.modules, "playwright.sync_api", fake_sync_api)
    monkeypatch.setattr(
        "app.core.scraper.socket.getaddrinfo",
        lambda host, *_a, **_kw: (
            [(socket.AF_INET, socket.SOCK_STREAM, 6, "", ("93.184.216.34", 443))]
            if "example.com" in host
            else []
        ),
    )

    html, final_url, status_code, _ = render_js_page(
        "https://example.com/start",
        base_url="https://example.com",
    )
    assert status_code == 200
    assert final_url == "https://example.com/start"
    assert "ok" in html

    actions_map = {url: act for act, url in route_actions}
    assert actions_map["https://example.com/start"] == "continue"
    assert actions_map["data:text/plain;base64,SGk="] == "continue"
    assert actions_map["blob:https://example.com/abc"] == "continue"
    assert actions_map["about:blank"] == "continue"
    assert actions_map["http://127.0.0.1:8000/api/health"].startswith("abort")
    assert actions_map["http://169.254.169.254/latest/meta-data/"].startswith("abort")
    assert actions_map["file:///etc/passwd"].startswith("abort")
    assert actions_map["https://evil.other.com/steal"].startswith("abort")


def test_webhook_signing_secret_uses_settings(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(settings, "webhook_signing_secret", "custom-test-secret-xyz")
    body = b'{"event":"job.completed"}'
    expected = "sha256=" + hmac.new(b"custom-test-secret-xyz", body, hashlib.sha256).hexdigest()
    assert sign_webhook_payload(body) == expected


def test_get_evidence_rejects_outside_capture_dir_and_reads_bounded(
    db_session: Session,
    client: TestClient,
    tmp_path: Path,
) -> None:
    headers = _operator_headers(client)
    src = Source(
        name="Evidence Security Source",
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
    job = CollectionJob(
        source_id=src.id,
        profile_version_id=prof.id,
        config_hash=prof.config_hash,
        status=JobStatus.COMPLETED.value,
    )
    db_session.add(job)
    db_session.flush()

    outside_file = tmp_path / "outside_secret.txt"
    outside_file.write_text("SECRET_OUTSIDE_CAPTURE_DIR", encoding="utf-8")

    bad_ev = RawEvidence(
        job_id=job.id,
        url="http://test-pub.local/1",
        http_status=200,
        content_hash="a" * 64,
        storage_path=str(outside_file),
        byte_size=26,
    )
    db_session.add(bad_ev)
    db_session.commit()

    bad_res = client.get(f"/api/core/evidence/{bad_ev.id}", headers=headers)
    assert bad_res.status_code == 403

    # Large file inside capture_dir is read bounded without loading whole file into RAM
    big_bytes = b"A" * 20_000
    good_ev = RawEvidence(
        job_id=job.id,
        url="http://test-pub.local/2",
        http_status=200,
        content_hash=hashlib.sha256(big_bytes).hexdigest(),
        storage_path="",
        byte_size=len(big_bytes),
    )
    db_session.add(good_ev)
    db_session.flush()
    good_ev.storage_path = save_capture_bytes(job.id, good_ev.id, big_bytes)
    db_session.commit()

    good_res = client.get(f"/api/core/evidence/{good_ev.id}", headers=headers)
    assert good_res.status_code == 200
    body = good_res.json()
    assert body["is_truncated"] is True
    assert len(body["raw_html_preview"]) == 8000


# ---------------------------------------------------------------------------
# 4. Access-Wall Detection on 401/403 & No-CSS Token Boundary
# ---------------------------------------------------------------------------


def test_access_wall_detected_before_raise_for_status_on_401_and_403(
    db_session: Session,
) -> None:
    def wall_handler(request: httpx.Request) -> httpx.Response:
        u = str(request.url)
        if u.endswith("/robots.txt"):
            return httpx.Response(200, text="User-agent: *\nAllow: /\n")
        if u.endswith("/401"):
            return httpx.Response(401, text="<html><body>Unauthorized</body></html>")
        if u.endswith("/403-captcha"):
            return httpx.Response(
                403, text='<html><body><div class="cf-turnstile">Verify</div></body></html>'
            )
        return httpx.Response(403, text="<html><body>Forbidden login required</body></html>")

    with httpx.Client(transport=httpx.MockTransport(wall_handler)) as mock_http:
        for path in ("/401", "/403"):
            with pytest.raises(ValueError, match="login_walled"):
                auto_detect_recipes(
                    f"http://test-pub.local{path}",
                    allow_fixture=True,
                    http_client=mock_http,
                )
            with pytest.raises(ValueError, match="login_walled"):
                preview_profile(
                    "http://test-pub.local",
                    {
                        "start_url": f"http://test-pub.local{path}",
                        "item_selector": "div",
                        "fields": {},
                    },
                    allow_fixture=True,
                    http_client=mock_http,
                )
            with pytest.raises(ValueError, match="login_walled"):
                scrape_url_to_markdown(
                    f"http://test-pub.local{path}",
                    allow_fixture=True,
                    http_client=mock_http,
                )
            with pytest.raises(ValueError, match="login_walled"):
                map_site_urls(
                    f"http://test-pub.local{path}",
                    allow_fixture=True,
                    http_client=mock_http,
                )

        with pytest.raises(ValueError, match="captcha_blocked"):
            scrape_url_to_markdown(
                "http://test-pub.local/403-captcha",
                allow_fixture=True,
                http_client=mock_http,
            )

        # execute_collection_job stops cleanly on 401/403 as login_walled without retries
        src = Source(
            name="401 Wall Job Source",
            base_url="http://test-pub.local",
            approval_status="approved",
            is_fixture=True,
            rate_limit_ms=0,
        )
        db_session.add(src)
        db_session.flush()
        cfg = {
            "start_url": "http://test-pub.local/403",
            "item_selector": "div.item",
            "fields": {"title": "h2", "url": "a::attr(href)"},
        }
        prof = ProfileVersion(
            source_id=src.id,
            version=1,
            config_hash=compute_config_hash(cfg),
            configuration=cfg,
            is_active=True,
        )
        db_session.add(prof)
        db_session.flush()
        job = CollectionJob(
            source_id=src.id,
            profile_version_id=prof.id,
            config_hash=prof.config_hash,
            status=JobStatus.QUEUED.value,
        )
        db_session.add(job)
        db_session.commit()

        finished = execute_collection_job(
            db_session, job.id, worker_id="w-wall", http_client=mock_http
        )
        assert finished.status == JobStatus.FAILED.value
        assert "login_walled" in (finished.error_message or "")
        events = db_session.scalars(
            select(ExecutionEvent).where(
                ExecutionEvent.job_id == job.id,
                ExecutionEvent.stage == "login_walled",
            )
        ).all()
        assert len(events) == 1


def test_v8_extract_token_boundary_avoids_substring_misclassification() -> None:
    for non_date_field in ("image", "language", "package", "storage", "stage"):
        assert _classify_semantic_kind(non_date_field) == non_date_field

    for non_views_field in ("discount", "account"):
        assert _classify_semantic_kind(non_views_field) == non_views_field

    assert _classify_semantic_kind("published_date") == "date"
    assert _classify_semantic_kind("view_count") == "views"

    table_html = """<!doctype html>
    <html><body>
      <table>
        <thead><tr><th>Product</th><th>Storage</th><th>Discount</th><th>Date</th></tr></thead>
        <tbody>
          <tr><td>Phone X</td><td>256GB</td><td>15% off</td><td>2026-11-01</td></tr>
          <tr><td>Phone Y</td><td>512GB</td><td>10% off</td><td>2026-11-02</td></tr>
        </tbody>
      </table>
    </body></html>"""

    def handler(req: httpx.Request) -> httpx.Response:
        if str(req.url).endswith("/robots.txt"):
            return httpx.Response(200, text="User-agent: *\nAllow: /\n")
        return httpx.Response(200, text=table_html)

    with httpx.Client(transport=httpx.MockTransport(handler)) as mock_http:
        res = extract_table_no_css(
            "http://test-pub.local/products",
            fields=["title", "storage", "discount", "date"],
            allow_fixture=True,
            http_client=mock_http,
        )
    assert res["row_count"] == 2
    assert res["rows"][0]["storage"] == "256GB"
    assert res["rows"][0]["discount"] == "15% off"
    assert res["rows"][0]["date"] == "2026-11-01"


# ---------------------------------------------------------------------------
# 5. Wiring, Beat proxy_mode + isolation, Crawler fixes, MCP Catalog, main.py
# ---------------------------------------------------------------------------


def test_execute_collection_job_fires_job_completed_webhook_non_fatally(
    db_session: Session,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    src = Source(
        name="Webhook Completed Source",
        base_url="http://test-pub.local",
        approval_status="approved",
        is_fixture=True,
        rate_limit_ms=0,
    )
    db_session.add(src)
    db_session.flush()
    cfg = {
        "start_url": "http://test-pub.local/items",
        "item_selector": "article.item",
        "fields": {"title": "h2", "url": "a::attr(href)"},
        "max_pages": 1,
    }
    prof = ProfileVersion(
        source_id=src.id,
        version=1,
        config_hash=compute_config_hash(cfg),
        configuration=cfg,
        is_active=True,
    )
    db_session.add(prof)
    db_session.flush()

    good_hook = WebhookEndpoint(
        name="Good Completed Hook",
        target_url="https://hooks.example.com/ok",
        source_id=src.id,
        events=["job.completed"],
        is_enabled=True,
    )
    failing_hook = WebhookEndpoint(
        name="Failing Completed Hook",
        target_url="https://hooks.example.com/fail",
        source_id=src.id,
        events=["job.completed"],
        is_enabled=True,
    )
    db_session.add_all([good_hook, failing_hook])
    db_session.flush()

    job = CollectionJob(
        source_id=src.id,
        profile_version_id=prof.id,
        config_hash=prof.config_hash,
        status=JobStatus.QUEUED.value,
    )
    db_session.add(job)
    db_session.commit()

    fired_events: list[tuple[str, str, dict[str, Any]]] = []

    def fake_dispatch(
        db: Session,
        webhook: WebhookEndpoint,
        event: str,
        data: dict[str, Any],
        **_kw: Any,
    ) -> dict[str, Any]:
        fired_events.append((webhook.name, event, data))
        if webhook.name == "Failing Completed Hook":
            raise RuntimeError("webhook endpoint unreachable")
        return {"ok": True, "webhook_id": webhook.id, "event": event}

    monkeypatch.setattr("app.core.scraper.dispatch_webhook_event", fake_dispatch)

    def scrape_handler(req: httpx.Request) -> httpx.Response:
        if str(req.url).endswith("/robots.txt"):
            return httpx.Response(200, text="User-agent: *\nAllow: /\n")
        return httpx.Response(
            200,
            text=(
                "<html><body><article class='item'>"
                "<h2>Row 1</h2><a href='/r1'>1</a></article></body></html>"
            ),
        )

    with httpx.Client(transport=httpx.MockTransport(scrape_handler)) as mock_http:
        finished = execute_collection_job(
            db_session, job.id, worker_id="w-wh", http_client=mock_http
        )

    assert finished.status == JobStatus.COMPLETED.value
    assert len(fired_events) == 2
    assert all(ev == "job.completed" for _, ev, _ in fired_events)
    assert fired_events[0][2]["job_id"] == job.id
    assert fired_events[0][2]["status"] == JobStatus.COMPLETED.value


def test_beat_dispatch_wires_proxy_mode_and_isolates_schedule_failures(
    db_session: Session,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    proxy_ep = ProxyEndpoint(
        name="HK Residential A",
        proxy_url="http://proxy_a:8888",
        is_enabled=True,
        health_status="healthy",
        last_latency_ms=42,
    )
    db_session.add(proxy_ep)

    bad_src = Source(
        name="Broken Schedule Source",
        base_url="http://test-pub.local",
        approval_status="approved",
        is_fixture=True,
    )
    good_src = Source(
        name="Good Schedule Source",
        base_url="http://test-pub.local",
        approval_status="approved",
        is_fixture=True,
    )
    db_session.add_all([bad_src, good_src])
    db_session.flush()

    bad_cfg = {"start_url": "http://test-pub.local/bad", "item_selector": "div", "fields": {}}
    good_cfg = {
        "start_url": "http://test-pub.local/good",
        "item_selector": "div",
        "fields": {},
        "proxy_mode": "direct",
    }
    bad_prof = ProfileVersion(
        source_id=bad_src.id,
        version=1,
        config_hash=compute_config_hash(bad_cfg),
        configuration=bad_cfg,
        is_active=True,
    )
    good_prof = ProfileVersion(
        source_id=good_src.id,
        version=1,
        config_hash=compute_config_hash(good_cfg),
        configuration=good_cfg,
        is_active=True,
    )
    db_session.add_all([bad_prof, good_prof])
    db_session.flush()

    past = utcnow() - timedelta(minutes=2)
    failing_sched = ScheduledJob(
        name="Failing Proxy Schedule",
        source_id=bad_src.id,
        interval_minutes=60,
        proxy_mode="nonexistent-proxy-route",
        is_enabled=True,
        next_run_at=past,
    )
    good_sched = ScheduledJob(
        name="Working Proxy Schedule",
        source_id=good_src.id,
        interval_minutes=60,
        proxy_mode="HK Residential A",
        is_enabled=True,
        next_run_at=past,
    )
    db_session.add_all([failing_sched, good_sched])
    db_session.commit()

    # Also test live discovery schedule receives resolved proxy_url
    live_src = Source(
        name=LIVE_DISCOVERY_SOURCE_NAME,
        base_url="https://www.youtube.com",
        approval_status="approved",
        is_fixture=False,
    )
    db_session.add(live_src)
    db_session.flush()
    live_prof_cfg = {
        "start_url": "https://www.youtube.com/results",
        "item_selector": "div",
        "fields": {},
    }
    db_session.add(
        ProfileVersion(
            source_id=live_src.id,
            version=1,
            config_hash=compute_config_hash(live_prof_cfg),
            configuration=live_prof_cfg,
            is_active=True,
        )
    )
    live_sched = ScheduledJob(
        name="Live Proxy Schedule",
        source_id=live_src.id,
        interval_minutes=60,
        keyword_override="香港茶餐廳",
        proxy_mode="HK Residential A",
        max_items=10,
        is_enabled=True,
        next_run_at=past,
    )
    db_session.add(live_sched)
    db_session.commit()

    captured_live_proxy: list[str | None] = []

    def fake_live_scrape(db: Session, **kwargs: Any) -> tuple[CollectionJob, list[Any]]:
        captured_live_proxy.append(kwargs.get("proxy_url"))
        prof = db.scalar(select(ProfileVersion).where(ProfileVersion.source_id == live_src.id))
        assert prof is not None
        j = CollectionJob(
            source_id=live_src.id,
            profile_version_id=prof.id,
            config_hash=prof.config_hash,
            status=JobStatus.COMPLETED.value,
        )
        db.add(j)
        db.flush()
        return j, []

    monkeypatch.setattr("app.core.live_discovery.run_live_keyword_scrape", fake_live_scrape)

    dispatched = dispatch_due_scheduled_jobs(db_session, enqueue_async=False)
    assert dispatched == 2  # good_sched + live_sched succeeded even though failing_sched errored
    db_session.refresh(good_sched)
    assert good_sched.last_job_id is not None
    good_job = db_session.get(CollectionJob, good_sched.last_job_id)
    assert good_job is not None
    good_job_prof = db_session.get(ProfileVersion, good_job.profile_version_id)
    assert good_job_prof is not None
    assert good_job_prof.configuration.get("proxy_mode") == "HK Residential A"
    assert captured_live_proxy == ["http://proxy_a:8888"]


def test_crawler_robots_continue_proxy_robots_resume_canonical_and_409_guards(
    db_session: Session,
    client: TestClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    # 1. Child link blocked by robots.txt at depth > 1 uses `continue` (not `break`)
    src = Source(
        name="Crawl Robots Continue Source",
        base_url="http://test-pub.local",
        approval_status="approved",
        is_fixture=True,
        rate_limit_ms=0,
    )
    db_session.add(src)
    db_session.flush()
    cfg = {
        "start_url": "http://test-pub.local/index",
        "item_selector": "article.card",
        "fields": {"title": "h2", "url": "a::attr(href)"},
        "max_pages": 5,
        "max_depth": 2,
    }
    prof = ProfileVersion(
        source_id=src.id,
        version=1,
        config_hash=compute_config_hash(cfg),
        configuration=cfg,
        is_active=True,
    )
    db_session.add(prof)
    db_session.flush()
    job = CollectionJob(
        source_id=src.id,
        profile_version_id=prof.id,
        config_hash=prof.config_hash,
        status=JobStatus.QUEUED.value,
    )
    db_session.add(job)
    db_session.commit()

    def crawl_handler(req: httpx.Request) -> httpx.Response:
        u = str(req.url)
        if u.endswith("/robots.txt"):
            return httpx.Response(200, text="User-agent: *\nDisallow: /blocked\nAllow: /\n")
        if u.endswith("/index"):
            return httpx.Response(
                200,
                text=(
                    "<html><body>"
                    "<article class='card'><h2>Root Item</h2>"
                    "<a href='/blocked/one'>Blocked</a></article>"
                    "<a href='/blocked/secret'>Secret</a>"
                    "<a href='/allowed'>Allowed</a>"
                    "</body></html>"
                ),
            )
        if u.endswith("/allowed"):
            return httpx.Response(
                200,
                text=(
                    "<html><body>"
                    "<article class='card'><h2>Child Allowed Item</h2>"
                    "<a href='/item/2'>Two</a></article>"
                    "</body></html>"
                ),
            )
        return httpx.Response(404, text="not found")

    with httpx.Client(transport=httpx.MockTransport(crawl_handler)) as mock_http:
        finished = execute_collection_job(
            db_session, job.id, worker_id="w-crawl", http_client=mock_http
        )

    assert finished.status == JobStatus.COMPLETED.value
    assert finished.accepted_count == 2
    assert finished.pages_fetched == 2

    # 2. Resume canonicalizes visited URLs so trailing slash isn't refetched
    resume_job = CollectionJob(
        source_id=src.id,
        profile_version_id=prof.id,
        config_hash=prof.config_hash,
        status=JobStatus.QUEUED.value,
        next_url="http://test-pub.local/index/",
    )
    db_session.add(resume_job)
    db_session.flush()
    ev_bytes = b"<html><body>cached</body></html>"
    ev = RawEvidence(
        job_id=resume_job.id,
        url="http://test-pub.local/index",
        http_status=200,
        content_hash=hashlib.sha256(ev_bytes).hexdigest(),
        storage_path="",
        byte_size=len(ev_bytes),
    )
    db_session.add(ev)
    db_session.flush()
    ev.storage_path = save_capture_bytes(resume_job.id, ev.id, ev_bytes)
    db_session.commit()

    fetched_urls: list[str] = []

    def tracking_handler(req: httpx.Request) -> httpx.Response:
        u = str(req.url)
        fetched_urls.append(u)
        if u.endswith("/robots.txt"):
            return httpx.Response(200, text="User-agent: *\nAllow: /\n")
        return httpx.Response(200, text="<html><body></body></html>")

    with httpx.Client(transport=httpx.MockTransport(tracking_handler)) as mock_http:
        execute_collection_job(db_session, resume_job.id, worker_id="w-res", http_client=mock_http)

    assert "http://test-pub.local/index/" not in fetched_urls
    assert "http://test-pub.local/index" not in fetched_urls

    # 3. load_robots_parser uses proxy config when http_client is None
    robots_proxy_calls: list[str] = []
    proxy_ep = ProxyEndpoint(
        name="Robots Proxy",
        proxy_url="http://proxy_a:8888",
        is_enabled=True,
        health_status="healthy",
        last_latency_ms=10,
    )
    db_session.add(proxy_ep)
    prox_cfg = {
        "start_url": "http://test-pub.local/p",
        "item_selector": "div",
        "fields": {},
        "proxy_mode": "Robots Proxy",
        "max_pages": 1,
    }
    prox_prof = ProfileVersion(
        source_id=src.id,
        version=2,
        config_hash=compute_config_hash(prox_cfg),
        configuration=prox_cfg,
        is_active=True,
    )
    db_session.add(prox_prof)
    db_session.flush()
    prox_job = CollectionJob(
        source_id=src.id,
        profile_version_id=prox_prof.id,
        config_hash=prox_prof.config_hash,
        status=JobStatus.QUEUED.value,
    )
    db_session.add(prox_job)
    db_session.commit()

    def fake_proxy_failover(
        db: Session,
        target_url: str,
        allowed_base_url: str,
        *,
        allow_fixture: bool = False,
        http_client: httpx.Client | None = None,
        proxy_mode: str = "auto",
    ) -> tuple[httpx.Response, str | None]:
        if target_url.endswith("/robots.txt"):
            robots_proxy_calls.append(proxy_mode)
            resp = httpx.Response(
                200,
                text="User-agent: *\nAllow: /\n",
                request=httpx.Request("GET", target_url),
            )
            return resp, "Robots Proxy"
        resp = httpx.Response(
            200,
            text="<html><body></body></html>",
            request=httpx.Request("GET", target_url),
        )
        return resp, "Robots Proxy"

    monkeypatch.setattr("app.core.proxies.fetch_with_proxy_failover", fake_proxy_failover)
    execute_collection_job(db_session, prox_job.id, worker_id="w-prox")
    assert robots_proxy_calls == ["Robots Proxy"]

    # 4. RUNNING / QUEUED guards on replay (409) & diff (409), plus replay_cfg config_hash stamp
    headers = _operator_headers(client)
    running_job = CollectionJob(
        source_id=src.id,
        profile_version_id=prof.id,
        config_hash=prof.config_hash,
        status=JobStatus.RUNNING.value,
        lease_expires_at=utcnow() + timedelta(minutes=5),
    )
    queued_job = CollectionJob(
        source_id=src.id,
        profile_version_id=prof.id,
        config_hash=prof.config_hash,
        status=JobStatus.QUEUED.value,
    )
    db_session.add_all([running_job, queued_job])
    db_session.commit()

    rep_409 = client.post(
        f"/api/core/jobs/{running_job.id}/replay",
        headers=headers,
        json={"item_selector": "div", "title_selector": "h2"},
    )
    assert rep_409.status_code == 409

    diff_run_409 = client.get(f"/api/core/jobs/{running_job.id}/diff", headers=headers)
    assert diff_run_409.status_code == 409

    diff_q_409 = client.get(f"/api/core/jobs/{queued_job.id}/diff", headers=headers)
    assert diff_q_409.status_code == 409

    # Stamp rescued records with compute_config_hash(replay_cfg)
    failed_job = CollectionJob(
        source_id=src.id,
        profile_version_id=prof.id,
        config_hash=prof.config_hash,
        status=JobStatus.FAILED.value,
        quarantined_count=1,
    )
    db_session.add(failed_job)
    db_session.flush()
    rep_html = (
        b"<html><body><div class='box'><h3>Rescued</h3>"
        b"<a href='/ok'>OK</a></div></body></html>"
    )
    rep_ev = RawEvidence(
        job_id=failed_job.id,
        url="http://test-pub.local/rep",
        http_status=200,
        content_hash=hashlib.sha256(rep_html).hexdigest(),
        storage_path="",
        byte_size=len(rep_html),
    )
    db_session.add(rep_ev)
    db_session.flush()
    rep_ev.storage_path = save_capture_bytes(failed_job.id, rep_ev.id, rep_html)
    db_session.commit()

    old_hash = failed_job.config_hash
    replay_job_offline(
        db_session,
        failed_job.id,
        item_selector="div.box",
        title_selector="h3",
        link_selector="a::attr(href)",
    )
    expected_replay_hash = compute_config_hash(
        {
            "item_selector": "div.box",
            "fields": {"title": "h3", "url": "a::attr(href)"},
        }
    )
    assert expected_replay_hash != old_hash
    rescued = db_session.scalars(
        select(AcceptedRecord).where(AcceptedRecord.job_id == failed_job.id)
    ).all()
    assert len(rescued) == 1
    assert rescued[0].config_hash == expected_replay_hash


def test_mcp_catalog_matches_server_and_main_has_no_top_level_testclient(
    client: TestClient,
) -> None:
    headers = _operator_headers(client)
    res = client.get("/api/core/mcp/catalog", headers=headers)
    assert res.status_code == 200
    tools = res.json()["tools"]
    names = {t["name"] for t in tools}
    assert "platform_whoami" in names
    assert "core_check_proxies" in names
    assert "harbourline_run_research" in names
    assert "core_list_records" in names
    assert "core_inspect_evidence" in names
    assert "harbourline_run_budget_optimization" not in names
    assert "core_trigger_collection_job" not in names
    assert "core_list_accepted_records" not in names
    assert "core_list_quarantined_records" not in names
    assert "core_get_raw_evidence" not in names

    main_path = Path(__file__).resolve().parents[1] / "app" / "main.py"
    tree = ast.parse(main_path.read_text(encoding="utf-8"))
    top_level_imports = [
        node
        for node in tree.body
        if isinstance(node, ast.ImportFrom) and node.module == "fastapi.testclient"
    ]
    assert top_level_imports == []


def test_copilot_chat_derives_base_url_from_request_base_url(
    db_session: Session,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from starlette.requests import Request

    from app.main import CopilotChatRequest, copilot_chat
    from app.models import User

    captured_base_urls: list[str] = []

    class FakeScopedClient:
        def __init__(self, *, base_url: str | None = None, **_kw: Any) -> None:
            captured_base_urls.append(str(base_url))

    monkeypatch.setattr("mcp_server.server.ScopedPlatformClient", FakeScopedClient)
    monkeypatch.setattr(
        "app.main.run_copilot_turn",
        lambda **_kw: {"reply": "ok", "tool_calls": [], "used_llm": False},
    )

    user = db_session.scalar(select(User).where(User.username == "operator"))
    assert user is not None

    scope = {
        "type": "http",
        "method": "POST",
        "path": "/api/copilot/chat",
        "headers": [(b"host", b"127.0.0.1:9001")],
        "scheme": "http",
        "server": ("127.0.0.1", 9001),
        "query_string": b"",
    }
    req = Request(scope)
    copilot_chat(CopilotChatRequest(message="hello"), req, user)
    assert captured_base_urls == ["http://127.0.0.1:9001"]

    proxied_scope = {
        "type": "http",
        "method": "POST",
        "path": "/api/copilot/chat",
        "headers": [(b"host", b"localhost")],
        "scheme": "http",
        "server": ("api", 8000),
        "query_string": b"",
    }
    copilot_chat(CopilotChatRequest(message="hello"), Request(proxied_scope), user)
    assert captured_base_urls[-1] == "http://127.0.0.1:8000"


def test_inspect_and_control_job_allow_running_and_queued_jobs(
    client: Any,
    db_session: Session,
) -> None:
    login_res = client.post(
        "/api/auth/login",
        json={"username": "operator", "password": "operator123"},
    )
    assert login_res.status_code == 200

    source = Source(
        name="Running Control Test Source",
        base_url="https://example.com",
        approval_status="approved",
        is_fixture=False,
    )
    db_session.add(source)
    db_session.flush()
    profile = ProfileVersion(
        source_id=source.id,
        version=1,
        configuration={"item_selector": "div.item", "fields": {"title": "h2"}},
        config_hash="abc1234567890def",
        is_active=True,
    )
    db_session.add(profile)
    db_session.flush()

    running_job = CollectionJob(
        source_id=source.id,
        profile_version_id=profile.id,
        config_hash=profile.config_hash,
        status=JobStatus.RUNNING.value,
    )
    queued_job = CollectionJob(
        source_id=source.id,
        profile_version_id=profile.id,
        config_hash=profile.config_hash,
        status=JobStatus.QUEUED.value,
    )
    db_session.add_all([running_job, queued_job])
    db_session.commit()

    insp = client.get(f"/api/core/jobs/{running_job.id}/inspect")
    assert insp.status_code == 200
    assert insp.json()["job"]["status"] == "running"

    paused = client.post(f"/api/core/jobs/{running_job.id}/pause")
    assert paused.status_code == 200
    assert paused.json()["status"] == "paused"

    cancelled = client.post(f"/api/core/jobs/{queued_job.id}/cancel")
    assert cancelled.status_code == 200
    assert cancelled.json()["status"] == "cancelled"


def test_decode_js_single_quoted_string_handles_surrogates() -> None:
    from app.core.live_discovery import _decode_js_single_quoted_string

    paired = _decode_js_single_quoted_string(r'{"title":"香港美食\uD83D\uDE0B"}')
    assert paired == '{"title":"香港美食😋"}'

    lone = _decode_js_single_quoted_string(r'{"title":"HK\uD800"}')
    assert lone == '{"title":"HK\ufffd"}'


