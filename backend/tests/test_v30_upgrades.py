import json
from collections.abc import Generator
from pathlib import Path
from typing import Any

import httpx
import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session, sessionmaker

from app.ai.analyzer import analyze_record, resolve_llm_config
from app.config import settings
from app.core.live_discovery import parse_youtube_search_html
from app.core.scraper import compute_config_hash, execute_collection_job, parse_html_items
from app.db import Base, build_engine, get_db
from app.main import app
from app.models import CollectionJob, JobStatus, ProfileVersion, Source
from app.seed import seed_demo_data


@pytest.fixture()
def v30_env(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> Generator[sessionmaker[Session], None, None]:
    monkeypatch.setattr(settings, "capture_dir", str(tmp_path / "captures"))
    monkeypatch.setattr(settings, "llm_api_key", "")
    monkeypatch.setattr(settings, "llm_provider", "gemini")
    monkeypatch.setattr(settings, "llm_model", "gemini-2.5-flash")
    db_path = tmp_path / "test_v30.db"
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


def test_openrouter_auto_detect_fallback_domain_prompt_and_redaction(
    v30_env: sessionmaker[Session], monkeypatch: pytest.MonkeyPatch
) -> None:
    secret_key = "sk-or-v1-testsecret999888"
    monkeypatch.setattr(settings, "llm_provider", "gemini")
    monkeypatch.setattr(settings, "llm_model", "gemini-2.5-flash")
    monkeypatch.setattr(settings, "llm_api_key", secret_key)

    cfg = resolve_llm_config()
    assert cfg["provider"] == "openrouter"
    assert cfg["base_url"] == "https://openrouter.ai/api/v1"
    assert cfg["auto_detected"] is True
    assert cfg["model"] == "openrouter/free"
    assert len(cfg["fallback_models"]) >= 3

    # Seed an e-commerce source with custom domain_prompt & custom required_fields
    with v30_env() as db:
        src = Source(
            name="HK Property & Retail Demo",
            base_url="http://test-pub.local",
            approval_status="approved",
            is_fixture=True,
            rate_limit_ms=0,
            domain_prompt="Analyze HK retail product pricing and stock value.",
        )
        db.add(src)
        db.flush()
        p_cfg = {
            "start_url": "http://test-pub.local/shop",
            "item_selector": "div.prod",
            "fields": {"product_name": "h3", "price": "span.price"},
            "required_fields": ["product_name", "price"],
            "next_page_selector": "",
            "max_pages": 1,
        }
        prof = ProfileVersion(
            source_id=src.id,
            version=1,
            config_hash=compute_config_hash(p_cfg),
            configuration=p_cfg,
            is_active=True,
        )
        db.add(prof)
        db.flush()
        job = CollectionJob(
            source_id=src.id,
            profile_version_id=prof.id,
            config_hash=prof.config_hash,
            status=JobStatus.QUEUED.value,
        )
        db.add(job)
        db.commit()

        shop_html = """<html><body>
          <div class="prod"><h3>HK Coffee Grinder</h3><span class="price">HK$890</span></div>
          <div class="prod"><h3>Missing Price Item</h3><span class="price"></span></div>
        </body></html>"""

        def shop_handler(req: httpx.Request) -> httpx.Response:
            if str(req.url).endswith("/robots.txt"):
                return httpx.Response(200, text="User-agent: *\nAllow: /\n")
            return httpx.Response(200, text=shop_html)

        with httpx.Client(transport=httpx.MockTransport(shop_handler)) as mock_http:
            res_job = execute_collection_job(db, job.id, worker_id="w-v30", http_client=mock_http)
        assert res_job.accepted_count == 1
        assert res_job.quarantined_count == 1

        from app.models import AcceptedRecord

        rec = db.query(AcceptedRecord).filter(AcceptedRecord.job_id == job.id).first()
        assert rec is not None
        assert rec.payload["product_name"] == "HK Coffee Grinder"
        assert rec.payload["price"] == "HK$890"

        # Test OpenRouter fallback: 1st model returns 429, 2nd succeeds with <think> wrapper
        seen_models: list[str] = []
        seen_system_prompts: list[str] = []

        def or_handler(req: httpx.Request) -> httpx.Response:
            assert "openrouter.ai/api/v1/chat/completions" in str(req.url)
            body = json.loads(req.content.decode("utf-8"))
            seen_models.append(body["model"])
            seen_system_prompts.append(body["messages"][0]["content"])
            if len(seen_models) == 1:
                return httpx.Response(429, json={"error": "rate limited"})
            reply_json = json.dumps(
                {
                    "topics": ["Coffee Gear", "HK Retail"],
                    "language": "English",
                    "hk_relevance_score": 88,
                    "creator_style": "Specialty Coffee Equipment",
                    "summary": "Mid-range coffee grinder priced at HK$890.",
                    "brand_fit_notes": "Competitive price point for HK home brewers.",
                    "risk_flags": [],
                }
            )
            return httpx.Response(
                200,
                json={
                    "model": "google/gemma-4-31b-it:free",
                    "choices": [
                        {"message": {"content": f"<think>ok</think>\n```json\n{reply_json}\n```"}}
                    ],
                },
            )

        with httpx.Client(transport=httpx.MockTransport(or_handler)) as mock_or:
            ins = analyze_record(db, rec, http_client=mock_or)

        assert ins.status == "completed"
        assert ins.provider == "openrouter"
        assert ins.model == "google/gemma-4-31b-it:free"
        assert len(seen_models) == 2
        assert "HK retail product pricing" in seen_system_prompts[0]


def test_copilot_mcp_tool_execution_and_rbac_enforcement(
    v30_env: sessionmaker[Session], monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(settings, "llm_api_key", "sk-or-v1-copilot-test")

    def fake_llm(messages, **kwargs):
        sys_msg = messages[0]["content"]
        if "Respond with ONLY a valid JSON object" in sys_msg:
            user_text = messages[-1]["content"]
            if "sneaky_core_call" in user_text:
                return (
                    json.dumps(
                        {
                            "thought": "attempt core tool",
                            "tool_calls": [{"name": "core_list_sources", "arguments": {}}],
                        }
                    ),
                    "openrouter",
                    "openrouter/free",
                )
            return (
                json.dumps(
                    {
                        "thought": "fetch evidence",
                        "tool_calls": [
                            {"name": "harbourline_list_commercial_evidence", "arguments": {}}
                        ],
                    }
                ),
                "openrouter",
                "openrouter/free",
            )
        return ("已為你查核最新 Track B 商業報價數據。", "openrouter", "openrouter/free")

    monkeypatch.setattr("app.ai.copilot.call_llm_text", fake_llm)

    with TestClient(app) as adv_client:
        _login(adv_client, "planner_dining", "planner123")
        tools_res = adv_client.get("/api/copilot/tools")
        assert tools_res.status_code == 200
        tool_names = {t["name"] for t in tools_res.json()["tools"]}
        assert "harbourline_list_commercial_evidence" in tool_names
        assert "core_list_sources" not in tool_names

        # Legitimate Harbourline MCP call succeeds
        chat_res = adv_client.post(
            "/api/copilot/chat", json={"message": "查下我哋有咩商業報價", "history": []}
        )
        assert chat_res.status_code == 200
        data = chat_res.json()
        assert len(data["tool_calls"]) == 1
        assert data["tool_calls"][0]["status"] == "ok"
        assert data["tool_calls"][0]["tool_name"] == "harbourline_list_commercial_evidence"

        # Attempting a Core tool as an advertiser is strictly blocked by HTTP 403 RBAC
        forb_res = adv_client.post(
            "/api/copilot/chat", json={"message": "sneaky_core_call", "history": []}
        )
        assert forb_res.status_code == 200
        assert forb_res.json()["tool_calls"][0]["status"] == "forbidden"


def test_harbourline_subcategories_x_platform_and_real_social_links(
    v30_env: sessionmaker[Session],
) -> None:
    snippet_text = "IG: https://instagram.com/hkfood_official X: https://x.com/hkfood"
    yt_data = {
        "contents": {
            "twoColumnSearchResultsRenderer": {
                "primaryContents": {
                    "sectionListRenderer": {
                        "contents": [
                            {
                                "itemSectionRenderer": {
                                    "contents": [
                                        {
                                            "videoRenderer": {
                                                "videoId": "socVid1",
                                                "title": {"runs": [{"text": "香港茶餐廳推介"}]},
                                                "ownerText": {
                                                    "runs": [
                                                        {
                                                            "text": "HK Food Channel",
                                                            "navigationEndpoint": {
                                                                "browseEndpoint": {
                                                                    "canonicalBaseUrl": "/@hkfood"
                                                                }
                                                            },
                                                        }
                                                    ]
                                                },
                                                "detailedMetadataSnippets": [
                                                    {
                                                        "snippetText": {
                                                            "runs": [{"text": snippet_text}]
                                                        }
                                                    }
                                                ],
                                                "viewCountText": {"simpleText": "32,000 views"},
                                                "publishedTimeText": {"simpleText": "2 days ago"},
                                                "lengthText": {"simpleText": "9:15"},
                                            }
                                        },
                                        {
                                            "videoRenderer": {
                                                "videoId": "socVid2",
                                                "title": {"runs": [{"text": "普通影片"}]},
                                                "ownerText": {"runs": [{"text": "Plain Creator"}]},
                                                "viewCountText": {"simpleText": "5,000 views"},
                                                "publishedTimeText": {"simpleText": "1 week ago"},
                                                "lengthText": {"simpleText": "5:00"},
                                            }
                                        },
                                    ]
                                }
                            }
                        ]
                    }
                }
            }
        }
    }
    html = f"<html><body><script>var ytInitialData = {json.dumps(yt_data)};</script></body></html>"
    items = parse_youtube_search_html(html, limit=10)
    assert len(items) == 2
    assert items[0]["channel_url"] == "https://www.youtube.com/@hkfood"
    assert items[0]["social_links"]["youtube"] == "https://www.youtube.com/@hkfood"
    assert items[0]["social_links"]["instagram"] == "https://instagram.com/hkfood_official"
    assert items[0]["social_links"]["x"] == "https://x.com/hkfood"
    # Zero fabricated links when absent
    assert items[1]["channel_url"] is None
    assert items[1]["social_links"] == {}

    with TestClient(app) as client:
        _login(client, "planner_dining", "planner123")
        cat = client.get("/api/harbourline/catalog").json()
        dining = next(c for c in cat["categories"] if c["id"] == "Dining")
        assert len(dining["subcategories"]) >= 3
        p_ids = {p["id"] for p in cat["platforms"]}
        assert "X" in p_ids
        assert "Xiaohongshu" not in p_ids


def test_core_anti_flag_circuit_breaker_schedules_and_settings(
    v30_env: sessionmaker[Session],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    # Verify custom required_fields in parse_html_items
    items, _ = parse_html_items(
        "<html><body><div class='row'><span class='sku'>SKU-1</span></div></body></html>",
        "https://shop.example.com/list",
        {
            "item_selector": "div.row",
            "fields": {"sku": "span.sku"},
            "required_fields": ["sku"],
        },
    )
    assert len(items) == 1
    assert items[0]["valid"] is True
    assert items[0]["normalized"]["sku"] == "SKU-1"

    # Anti-flag 429 circuit breaker saves next_url checkpoint
    with v30_env() as db:
        src = Source(
            name="AntiFlag Site",
            base_url="http://test-pub.local",
            approval_status="approved",
            is_fixture=True,
            rate_limit_ms=0,
        )
        db.add(src)
        db.flush()
        cfg = {
            "start_url": "http://test-pub.local/p1",
            "item_selector": "article",
            "fields": {"title": "h2", "url": "a::attr(href)"},
            "next_page_selector": "a.next",
            "max_pages": 2,
        }
        prof = ProfileVersion(
            source_id=src.id,
            version=1,
            config_hash=compute_config_hash(cfg),
            configuration=cfg,
            is_active=True,
        )
        db.add(prof)
        db.flush()
        job = CollectionJob(
            source_id=src.id,
            profile_version_id=prof.id,
            config_hash=prof.config_hash,
            status=JobStatus.QUEUED.value,
        )
        db.add(job)
        db.commit()
        src_id = src.id

        p2_calls = 0

        def rate_limit_handler(req: httpx.Request) -> httpx.Response:
            nonlocal p2_calls
            u = str(req.url)
            if u.endswith("/robots.txt"):
                return httpx.Response(200, text="User-agent: *\nAllow: /\n")
            if u.endswith("/p1"):
                return httpx.Response(
                    200,
                    text=(
                        "<html><body><article><h2>Item 1</h2><a href='/i1'>1</a></article>"
                        "<a class='next' href='/p2'>Next</a></body></html>"
                    ),
                )
            p2_calls += 1
            return httpx.Response(429, headers={"Retry-After": "0.01"})

        with httpx.Client(transport=httpx.MockTransport(rate_limit_handler)) as mock_http:
            res_job = execute_collection_job(db, job.id, worker_id="w-af", http_client=mock_http)
        assert res_job.status == JobStatus.PARTIAL.value
        assert res_job.accepted_count == 1
        assert res_job.next_url == "http://test-pub.local/p2"
        assert p2_calls == 3  # initial + 2 adaptive backoff retries

    with TestClient(app) as op_client, TestClient(app) as adv_client:
        _login(op_client, "operator", "operator123")
        _login(adv_client, "planner_dining", "planner123")

        # Settings update (req_per_min + domain_prompt)
        upd = op_client.patch(
            f"/api/core/sources/{src_id}/settings",
            json={"req_per_min": 30, "domain_prompt": "Analyze property listings"},
        )
        assert upd.status_code == 200
        assert upd.json()["rate_limit_ms"] == 2000
        assert upd.json()["domain_prompt"] == "Analyze property listings"

        # Schedules CRUD + RBAC
        assert adv_client.get("/api/core/schedules").status_code == 403
        created = op_client.post(
            "/api/core/schedules",
            json={"name": "Hourly HK Monitor", "source_id": src_id, "interval_minutes": 60},
        )
        assert created.status_code == 201
        sched_id = created.json()["id"]

        toggled = op_client.post(f"/api/core/schedules/{sched_id}/toggle")
        assert toggled.status_code == 200
        assert toggled.json()["is_enabled"] is False

        listed = op_client.get("/api/core/schedules")
        assert listed.status_code == 200
        assert any(s["id"] == sched_id for s in listed.json())

        assert op_client.delete(f"/api/core/schedules/{sched_id}").status_code == 204

        # Worker control & Proxy failover demo endpoints
        from app.celery_app import celery_app

        def _offline_inspect(*_args: Any, **_kwargs: Any) -> Any:
            raise ConnectionError("broker offline in unit test")

        monkeypatch.setattr(celery_app.control, "inspect", _offline_inspect)
        wc = op_client.get("/api/core/workers/control")
        assert wc.status_code == 200
        assert wc.json()["max_concurrency"] == 8

        orig_get = httpx.Client.get

        def _fast_proxy_get(
            self: httpx.Client, url: Any, *args: Any, **kwargs: Any
        ) -> httpx.Response:
            if str(url).startswith(("http://proxy_", "https://proxy_")):
                return httpx.Response(200, json={"status": "ok"})
            return orig_get(self, url, *args, **kwargs)

        monkeypatch.setattr(httpx.Client, "get", _fast_proxy_get)
        fo = op_client.post("/api/core/proxies/failover-demo")
        assert fo.status_code == 200
        assert "steps" in fo.json()


def test_v30_review_regressions_ai_pagination_beat_and_mcp_catalog(
    v30_env: sessionmaker[Session],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from datetime import timedelta

    from app.ai.analyzer import analyze_pending_records
    from app.celery_app import dispatch_due_scheduled_jobs
    from app.models import AcceptedRecord, RawEvidence, ScheduledJob, utcnow

    monkeypatch.setattr(settings, "llm_api_key", "sk-or-v1-test-pagination-key")

    with v30_env() as db:
        src = Source(
            name="Pagination Test Source",
            base_url="https://shop.example.com",
            approval_status="approved",
            is_fixture=False,
        )
        db.add(src)
        db.flush()
        cfg = {"start_url": "https://shop.example.com", "item_selector": "div", "fields": {}}
        prof = ProfileVersion(
            source_id=src.id,
            version=1,
            config_hash=compute_config_hash(cfg),
            configuration=cfg,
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
            url="https://shop.example.com",
            http_status=200,
            content_hash="b" * 64,
            storage_path="",
            byte_size=10,
        )
        db.add(ev)
        db.flush()
        t0 = utcnow()
        r1 = AcceptedRecord(
            job_id=job.id,
            raw_evidence_id=ev.id,
            source_id=src.id,
            config_hash=prof.config_hash,
            deduplication_key="p1" * 32,
            url="https://shop.example.com/1",
            payload={"title": "Item 1"},
            captured_at=t0 - timedelta(minutes=2),
        )
        r2 = AcceptedRecord(
            job_id=job.id,
            raw_evidence_id=ev.id,
            source_id=src.id,
            config_hash=prof.config_hash,
            deduplication_key="p2" * 32,
            url="https://shop.example.com/2",
            payload={"title": "Item 2"},
            captured_at=t0 - timedelta(minutes=1),
        )
        db.add_all([r1, r2])
        db.commit()

        def ok_handler(req: httpx.Request) -> httpx.Response:
            return httpx.Response(
                200,
                json={
                    "model": "google/gemma-4-31b-it:free",
                    "choices": [
                        {
                            "message": {
                                "content": json.dumps(
                                    {
                                        "topics": ["shop"],
                                        "language": "Cantonese",
                                        "hk_relevance_score": 80,
                                        "creator_style": "Store",
                                        "summary": "OK",
                                        "brand_fit_notes": "Good",
                                        "risk_flags": [],
                                    }
                                )
                            }
                        }
                    ],
                },
            )

        with httpx.Client(transport=httpx.MockTransport(ok_handler)) as mock_http:
            first = analyze_pending_records(db, job_id=job.id, limit=1, http_client=mock_http)
            second = analyze_pending_records(db, job_id=job.id, limit=1, http_client=mock_http)
            third = analyze_pending_records(db, job_id=job.id, limit=1, http_client=mock_http)

        assert first == {"completed": 1, "unconfigured": 0, "failed": 0, "total": 1}
        assert second == {"completed": 1, "unconfigured": 0, "failed": 0, "total": 1}
        assert third == {"completed": 0, "unconfigured": 0, "failed": 0, "total": 0}

        # Verify Beat dispatcher picks up due ScheduledJob
        due_sched = ScheduledJob(
            name="Due Beat Schedule",
            source_id=src.id,
            interval_minutes=30,
            is_enabled=True,
            next_run_at=utcnow() - timedelta(minutes=1),
        )
        db.add(due_sched)
        db.commit()
        dispatched = dispatch_due_scheduled_jobs(db, enqueue_async=False)
        assert dispatched == 1
        db.refresh(due_sched)
        assert due_sched.last_job_id is not None

    with TestClient(app) as op_client:
        _login(op_client, "operator", "operator123")
        cat = op_client.get("/api/core/mcp/catalog")
        assert cat.status_code == 200
        names = {t["name"] for t in cat.json()["tools"]}
        assert "core_list_schedules" in names


def test_analyze_top_cohort_priority_and_worker_live_concurrency(
    v30_env: sessionmaker[Session],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from app.ai.analyzer import analyze_top_cohort
    from app.models import AcceptedRecord, AIInsight, RawEvidence

    monkeypatch.setattr(settings, "llm_api_key", "sk-or-v1-cohort-test")

    with v30_env() as db:
        src = Source(
            name="Cohort Test Source",
            base_url="https://cohort.example.com",
            approval_status="approved",
            is_fixture=False,
        )
        db.add(src)
        db.flush()
        cfg = {"start_url": "https://cohort.example.com", "item_selector": "div", "fields": {}}
        prof = ProfileVersion(
            source_id=src.id,
            version=1,
            config_hash=compute_config_hash(cfg),
            configuration=cfg,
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
            url="https://cohort.example.com",
            http_status=200,
            content_hash="c" * 64,
            storage_path="",
            byte_size=10,
        )
        db.add(ev)
        db.flush()

        specs = [
            ("low_creator", "Low Creator", 500),
            ("top_a_1", "Creator A", 90_000),
            ("top_a_2", "Creator A", 80_000),
            ("top_b", "Creator B", 55_000),
            ("top_c", "Creator C", 30_000),
        ]
        recs: list[AcceptedRecord] = []
        for idx, (slug, creator, views) in enumerate(specs):
            r = AcceptedRecord(
                job_id=job.id,
                raw_evidence_id=ev.id,
                source_id=src.id,
                config_hash=prof.config_hash,
                deduplication_key=f"{idx:02d}" + ("d" * 62),
                url=f"https://cohort.example.com/{slug}",
                payload={"title": f"Video {slug}", "creator": creator, "views": views},
            )
            recs.append(r)
        db.add_all(recs)
        db.commit()

        analyzed_urls: list[str] = []

        def cohort_handler(req: httpx.Request) -> httpx.Response:
            body = json.loads(req.content.decode("utf-8"))
            user_payload = json.loads(body["messages"][1]["content"])
            analyzed_urls.append(user_payload["url"])
            return httpx.Response(
                200,
                json={
                    "model": "google/gemma-4-31b-it:free",
                    "choices": [
                        {
                            "message": {
                                "content": json.dumps(
                                    {
                                        "topics": ["Dining"],
                                        "language": "Cantonese",
                                        "hk_relevance_score": 90,
                                        "creator_style": "HK Food Vlog",
                                        "summary": "High-view HK dining creator.",
                                        "brand_fit_notes": "Strong dining fit.",
                                        "risk_flags": [],
                                    }
                                )
                            }
                        }
                    ],
                },
            )

        with httpx.Client(transport=httpx.MockTransport(cohort_handler)) as mock_http:
            res = analyze_top_cohort(
                db,
                recs,
                limit=3,
                total_budget_seconds=10.0,
                http_client=mock_http,
            )

        assert res["completed"] == 3
        assert res["failed"] == 0
        # Top 3 distinct creators by views: Creator A (90k), Creator B (55k), Creator C (30k)
        assert analyzed_urls == [
            "https://cohort.example.com/top_a_1",
            "https://cohort.example.com/top_b",
            "https://cohort.example.com/top_c",
        ]
        stored = db.query(AIInsight).filter(AIInsight.job_id == job.id).all()
        assert len(stored) == 3

    # Verify live worker concurrency uses len(pool['processes']) instead of static max-concurrency
    pool_state = {"processes": [101, 102, 103, 104]}
    shrink_calls: list[dict] = []
    grow_calls: list[dict] = []

    class FakeInspector:
        def stats(self):
            return {
                "celery@worker1": {
                    "pool": {
                        "max-concurrency": 2,
                        "processes": list(pool_state["processes"]),
                    }
                }
            }

        def active(self):
            return {"celery@worker1": []}

    class FakeControl:
        def inspect(self, timeout=1.5):
            return FakeInspector()

        def pool_grow(self, n=1, destination=None, reply=False, timeout=None):
            grow_calls.append({"n": n, "destination": destination, "reply": reply})
            for i in range(n):
                pool_state["processes"].append(200 + i)
            return [{"celery@worker1": {"ok": "pool will grow"}}]

        def pool_shrink(self, n=1, destination=None, reply=False, timeout=None):
            shrink_calls.append({"n": n, "destination": destination, "reply": reply})
            pool_state["processes"] = pool_state["processes"][:-n]
            return [{"celery@worker1": {"ok": "pool will shrink"}}]

    from app.celery_app import celery_app

    monkeypatch.setattr(celery_app, "control", FakeControl())

    with TestClient(app) as op_client:
        _login(op_client, "operator", "operator123")
        ctrl = op_client.get("/api/core/workers/control")
        assert ctrl.status_code == 200
        assert ctrl.json()["total_concurrency"] == 4
        assert ctrl.json()["workers"][0]["max_concurrency"] == 4

        # Requesting 4x when already at 4 live processes should be a no-op (delta=0)
        noop = op_client.post("/api/core/workers/concurrency", json={"target_concurrency": 4})
        assert noop.status_code == 200
        assert noop.json()["adjusted"][0]["delta"] == 0
        assert grow_calls == []
        assert shrink_calls == []

        # Shrinking from 4 live processes to 2 should call pool_shrink(n=2, reply=True)
        shr = op_client.post("/api/core/workers/concurrency", json={"target_concurrency": 2})
        assert shr.status_code == 200
        assert shr.json()["adjusted"][0]["delta"] == -2
        assert shrink_calls == [{"n": 2, "destination": ["celery@worker1"], "reply": True}]

        ctrl_after = op_client.get("/api/core/workers/control")
        assert ctrl_after.status_code == 200
        assert ctrl_after.json()["total_concurrency"] == 2


def test_advisor_preserves_top_video_insight_and_cohort_timeout_handling(
    v30_env: sessionmaker[Session],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    import time

    from app.ai.analyzer import analyze_top_cohort
    from app.harbourline.advisor import build_decision_report
    from app.models import AcceptedRecord, AIInsight, RawEvidence

    monkeypatch.setattr(settings, "llm_api_key", "sk-or-v1-timeout-test")

    with v30_env() as db:
        src = Source(
            name="Multi-Video Insight Source",
            base_url="https://multi.example.com",
            approval_status="approved",
            is_fixture=False,
        )
        db.add(src)
        db.flush()
        cfg = {"start_url": "https://multi.example.com", "item_selector": "div", "fields": {}}
        prof = ProfileVersion(
            source_id=src.id,
            version=1,
            config_hash=compute_config_hash(cfg),
            configuration=cfg,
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
            url="https://multi.example.com",
            http_status=200,
            content_hash="e" * 64,
            storage_path="",
            byte_size=10,
        )
        db.add(ev)
        db.flush()

        # Lower-view video appears FIRST; higher-view video for the SAME creator appears SECOND.
        # Plus an HK Web / Editorial item with huge views that must NOT displace KOLs.
        low_rec = AcceptedRecord(
            job_id=job.id,
            raw_evidence_id=ev.id,
            source_id=src.id,
            config_hash=prof.config_hash,
            deduplication_key="m1" * 32,
            url="https://multi.example.com/low",
            payload={
                "title": "Low View Clip",
                "creator": "HK Foodie",
                "views": 2_000,
                "platform": "YouTube",
            },
        )
        high_rec = AcceptedRecord(
            job_id=job.id,
            raw_evidence_id=ev.id,
            source_id=src.id,
            config_hash=prof.config_hash,
            deduplication_key="m2" * 32,
            url="https://multi.example.com/high",
            payload={
                "title": "Viral Cha Chaan Teng Tour",
                "creator": "HK Foodie",
                "views": 120_000,
                "platform": "YouTube",
            },
        )
        editorial_rec = AcceptedRecord(
            job_id=job.id,
            raw_evidence_id=ev.id,
            source_id=src.id,
            config_hash=prof.config_hash,
            deduplication_key="m3" * 32,
            url="https://multi.example.com/news",
            payload={
                "title": "HK Media Article",
                "creator": "HK01",
                "views": 999_999,
                "platform": "HK Web / Editorial",
            },
        )
        db.add_all([low_rec, high_rec, editorial_rec])
        db.commit()

        # 1. httpx.ReadTimeout must count as skipped_timeout (not failed) and not write failed rows
        def timeout_handler(req: httpx.Request) -> httpx.Response:
            raise httpx.ReadTimeout("simulated timeout", request=req)

        with httpx.Client(transport=httpx.MockTransport(timeout_handler)) as mock_timeout:
            t_res = analyze_top_cohort(
                db,
                [low_rec, high_rec, editorial_rec],
                limit=1,
                total_budget_seconds=5.0,
                http_client=mock_timeout,
            )
        assert t_res["skipped_timeout"] == 1
        assert t_res["failed"] == 0
        assert db.query(AIInsight).filter(AIInsight.job_id == job.id).count() == 0

        # 2. ThreadPoolExecutor path (http_client=None) respects total_budget_seconds on slow calls
        import threading

        stop_evt = threading.Event()

        def slow_fetch(*_args, **_kwargs):
            stop_evt.wait(1.5)
            raise TimeoutError("too slow")

        monkeypatch.setattr("app.ai.analyzer._fetch_structured_insight_bounded", slow_fetch)
        t0 = time.monotonic()
        try:
            b_res = analyze_top_cohort(
                db,
                [low_rec, high_rec],
                limit=2,
                total_budget_seconds=0.6,
                http_client=None,
            )
        finally:
            stop_evt.set()
        elapsed = time.monotonic() - t0
        assert elapsed < 1.8
        assert b_res["skipped_timeout"] == 2
        assert b_res["failed"] == 0
        monkeypatch.undo()
        monkeypatch.setattr(settings, "llm_api_key", "sk-or-v1-timeout-test")

        # 3. Top cohort picks high_rec (NOT editorial_rec) and build_decision_report preserves it
        seen_urls: list[str] = []

        def ok_handler(req: httpx.Request) -> httpx.Response:
            body = json.loads(req.content.decode("utf-8"))
            seen_urls.append(json.loads(body["messages"][1]["content"])["url"])
            return httpx.Response(
                200,
                json={
                    "model": "google/gemma-4-31b-it:free",
                    "choices": [
                        {
                            "message": {
                                "content": json.dumps(
                                    {
                                        "topics": ["Cha Chaan Teng"],
                                        "language": "Cantonese",
                                        "hk_relevance_score": 95,
                                        "creator_style": "HK Food Review",
                                        "summary": "Viral HK dining tour.",
                                        "brand_fit_notes": "Ideal for HK F&B launches.",
                                        "risk_flags": [],
                                    }
                                )
                            }
                        }
                    ],
                },
            )

        with httpx.Client(transport=httpx.MockTransport(ok_handler)) as mock_ok:
            ok_res = analyze_top_cohort(
                db,
                [low_rec, high_rec, editorial_rec],
                limit=1,
                total_budget_seconds=5.0,
                http_client=mock_ok,
            )
        assert ok_res["completed"] == 1
        assert seen_urls == ["https://multi.example.com/high"]

        insights_by_record = {
            ins.accepted_record_id: ins
            for ins in db.query(AIInsight).filter(AIInsight.job_id == job.id).all()
        }
        report = build_decision_report(
            sector="Dining",
            keyword="茶餐廳",
            goal="conversions",
            language="Cantonese",
            budget_hkd=20000,
            records=[low_rec, high_rec, editorial_rec],
            insights_by_record=insights_by_record,
            track_b_rows=[],
            linked_job_id=job.id,
            ai_configured=True,
            platforms=["YouTube"],
        )
        kol = report["kol_recommendations"][0]
        assert kol["creator_name"] == "HK Foodie"
        assert kol["observed_views"] == 120_000
        assert kol["record_id"] == high_rec.id
        assert kol["sample_title"] == "Viral Cha Chaan Teng Tour"
        assert kol["sample_url"] == "https://multi.example.com/high"
        assert kol["ai_insight"] is not None
        assert kol["ai_insight"]["status"] == "completed"
        assert kol["ai_insight"]["summary"] == "Viral HK dining tour."


def test_live_discovery_parallel_youtube_waves(
    v30_env: sessionmaker[Session],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    import threading

    from app.core.live_discovery import run_live_keyword_scrape

    monkeypatch.setattr(settings, "youtube_api_key", "")
    active_yt = 0
    max_concurrent_yt = 0
    lock = threading.Lock()
    wave_barrier = threading.Barrier(3, timeout=2.0)

    def _make_yt_html(vid: str, creator: str) -> str:
        vr = {
            "videoId": vid,
            "title": {"runs": [{"text": f"HK Review {vid}"}]},
            "ownerText": {"runs": [{"text": creator}]},
            "viewCountText": {"simpleText": "15,000 views"},
            "publishedTimeText": {"simpleText": "3 days ago"},
        }
        payload = {
            "contents": {
                "twoColumnSearchResultsRenderer": {
                    "primaryContents": {
                        "sectionListRenderer": {
                            "contents": [
                                {"itemSectionRenderer": {"contents": [{"videoRenderer": vr}]}}
                            ]
                        }
                    }
                }
            }
        }
        return (
            "<html><body><script>"
            f"var ytInitialData = {json.dumps(payload)};"
            "</script></body></html>"
        )

    class FakeClient:
        def __init__(self, **_kwargs: Any) -> None:
            pass

        def get(self, url: str, **_kwargs: Any) -> httpx.Response:
            nonlocal active_yt, max_concurrent_yt
            if "youtube.com/results" in url:
                with lock:
                    active_yt += 1
                    max_concurrent_yt = max(max_concurrent_yt, active_yt)
                try:
                    # All 3 waves must arrive concurrently; sequential execution would time out
                    wave_barrier.wait()
                finally:
                    with lock:
                        active_yt -= 1
                idx = "w1"
                if "%E6%8E%A8%E4%BB%8B" in url:
                    idx = "w2"
                elif "%E9%96%8B%E7%AE%B1" in url:
                    idx = "w3"
                return httpx.Response(
                    200,
                    request=httpx.Request("GET", url),
                    text=_make_yt_html(f"vid_{idx}", f"Creator_{idx}"),
                )
            return httpx.Response(
                200, request=httpx.Request("GET", url), text="<rss><channel/></rss>"
            )

        def close(self) -> None:
            pass

    monkeypatch.setattr("app.core.live_discovery.httpx.Client", FakeClient)

    with v30_env() as db:
        job, rows = run_live_keyword_scrape(
            db,
            keyword="咖啡",
            sector="Dining",
            language="Cantonese",
            enrich_social=False,
            enrich_channel_rss=False,
        )
        assert max_concurrent_yt == 3
        assert job.status == JobStatus.COMPLETED.value
        assert len(rows) == 3
        assert {r.payload["creator"] for r in rows} == {"Creator_w1", "Creator_w2", "Creator_w3"}
