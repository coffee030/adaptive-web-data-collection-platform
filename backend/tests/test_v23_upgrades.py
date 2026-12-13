import json
import math
from collections.abc import Generator
from pathlib import Path

import httpx
import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session, sessionmaker

from app.config import settings
from app.core.live_discovery import run_live_keyword_scrape
from app.db import Base, build_engine, get_db
from app.harbourline.advisor import (
    build_decision_report,
    get_sector_benchmark,
)
from app.main import app
from app.models import ResearchRun
from app.seed import seed_demo_data

MOCK_YT_DATA = {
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
                                            "videoId": "v23Vid001",
                                            "title": {"runs": [{"text": "香港手作蠟燭工作坊體驗"}]},
                                            "ownerText": {"runs": [{"text": "HK Craft Studio"}]},
                                            "viewCountText": {"simpleText": "5.0萬次觀看"},
                                            "publishedTimeText": {"simpleText": "1 week ago"},
                                            "lengthText": {"simpleText": "10:12"},
                                        }
                                    },
                                    {
                                        "videoRenderer": {
                                            "videoId": "v23Vid002",
                                            "title": {"runs": [{"text": "周末文青市集必買推介"}]},
                                            "ownerText": {"runs": [{"text": "WanChai Life"}]},
                                            "viewCountText": {"simpleText": "25,000 views"},
                                            "publishedTimeText": {"simpleText": "2 weeks ago"},
                                            "lengthText": {"simpleText": "8:45"},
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

MOCK_YT_HTML = (
    f"<html><body><script>var ytInitialData = {json.dumps(MOCK_YT_DATA)};</script></body></html>"
)

MOCK_RSS_XML = """<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel>
  <item>
    <title>本地手作市集人氣急升</title>
    <link>https://news.example.hk/craft-market</link>
    <pubDate>Mon, 01 Dec 2026 08:00:00 GMT</pubDate>
    <source>HK Lifestyle Daily</source>
  </item>
</channel></rss>"""


@pytest.fixture()
def v23_env(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> Generator[sessionmaker[Session], None, None]:
    monkeypatch.setattr(settings, "capture_dir", str(tmp_path / "captures"))
    monkeypatch.setattr(settings, "llm_api_key", "")
    db_path = tmp_path / "test_v23.db"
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


def test_core_active_scrape_rbac_ssrf_and_job_inspector(
    v23_env: sessionmaker[Session],
) -> None:
    def mock_handler(req: httpx.Request) -> httpx.Response:
        if "youtube.com" in str(req.url):
            return httpx.Response(200, text=MOCK_YT_HTML)
        return httpx.Response(200, text=MOCK_RSS_XML)

    with v23_env() as db, httpx.Client(transport=httpx.MockTransport(mock_handler)) as mock_http:
        job, records = run_live_keyword_scrape(
            db, keyword="手作蠟燭", sector="手作蠟燭", http_client=mock_http
        )
        job_id = job.id
        assert len(records) == 3

    with TestClient(app) as adv_client, TestClient(app) as op_client:
        _login(adv_client, "planner_dining", "planner123")
        _login(op_client, "operator", "operator123")

        # RBAC: advertiser cannot access Core active scraping or job inspector
        assert adv_client.get(f"/api/core/jobs/{job_id}/inspect").status_code == 403
        assert (
            adv_client.post(
                "/api/core/scrape/live", json={"keyword": "test", "sector": "General"}
            ).status_code
            == 403
        )
        assert (
            adv_client.post(
                "/api/core/scrape/custom-preview",
                json={
                    "start_url": "https://example.com",
                    "item_selector": "article",
                    "fields": {"title": "h2", "url": "a::attr(href)"},
                },
            ).status_code
            == 403
        )

        # SSRF protection on custom preview & custom run
        for bad_url in [
            "http://127.0.0.1:8000/secret",
            "http://localhost/admin",
            "http://169.254.169.254/latest/meta-data",
            "file:///etc/passwd",
        ]:
            prev_res = op_client.post(
                "/api/core/scrape/custom-preview",
                json={
                    "start_url": bad_url,
                    "item_selector": "article",
                    "fields": {"title": "h2", "url": "a::attr(href)"},
                },
            )
            assert prev_res.status_code == 400
            run_res = op_client.post(
                "/api/core/scrape/custom-run",
                json={
                    "start_url": bad_url,
                    "item_selector": "article",
                    "fields": {"title": "h2", "url": "a::attr(href)"},
                },
            )
            assert run_res.status_code == 400

        # Enriched jobs list shows human-readable target_label and duration_ms
        jobs_res = op_client.get("/api/core/jobs")
        assert jobs_res.status_code == 200
        matched = [j for j in jobs_res.json() if j["id"] == job_id]
        assert len(matched) == 1
        assert "手作蠟燭" in matched[0]["target_label"]
        assert matched[0]["is_fixture"] is False
        assert matched[0]["duration_ms"] is not None

        # Clickable Job Inspector returns records, events, and SHA-256 evidences
        insp = op_client.get(f"/api/core/jobs/{job_id}/inspect")
        assert insp.status_code == 200
        data = insp.json()
        assert data["job"]["id"] == job_id
        assert len(data["records"]) == 3
        assert len(data["events"]) >= 3
        assert len(data["evidences"]) == 2
        assert len(data["evidences"][0]["content_hash"]) == 64

        assert op_client.get("/api/core/jobs/nonexistent-id/inspect").status_code == 404


def test_harbourline_custom_category_and_deterministic_money_report(
    v23_env: sessionmaker[Session],
) -> None:
    # Custom category does not silently fall back to Dining
    custom_bench = get_sector_benchmark("手作蠟燭")
    assert custom_bench["label_zh"] == "手作蠟燭"
    assert custom_bench["is_custom"] is True

    with TestClient(app) as client:
        _login(client, "planner_dining", "planner123")

        # Catalog includes Custom and exposes AOV & margin
        cat = client.get("/api/harbourline/catalog")
        assert cat.status_code == 200
        cats = cat.json()["categories"]
        custom_cat = [c for c in cats if c["id"] == "Custom"]
        assert len(custom_cat) == 1
        assert custom_cat[0]["avg_order_hkd"] > 0
        assert 0 < custom_cat[0]["margin"] <= 1

        # Simulate plan with custom AOV & margin returns exact deterministic money math
        sim_res = client.post(
            "/api/harbourline/simulate-plan",
            json={
                "sector": "手作蠟燭",
                "budget_hkd": 20000,
                "platforms": ["YouTube", "Instagram"],
                "aov_override": 600.0,
                "margin_override": 0.6,
                "selected_kols": [
                    {
                        "creator_name": "HK Craft Studio",
                        "platform": "YouTube",
                        "quote_hkd": 10000,
                        "observed_views": 50000,
                        "pricing_basis": "market_estimate",
                    }
                ],
            },
        )
        assert sim_res.status_code == 200
        sim = sim_res.json()
        base = sim["scenarios"]["base"]
        assert sim["assumptions"]["aov_hkd"] == 600.0
        assert sim["assumptions"]["margin_pct"] == 60.0
        assert base["net_profit_hkd"] == round(base["contribution_profit_hkd"] - 10000, 2)
        assert base["break_even_orders"] == math.ceil(10000 / (600.0 * 0.6))
        assert len(sim["kol_breakdown"]) == 1
        k0 = sim["kol_breakdown"][0]
        assert k0["creator_name"] == "HK Craft Studio"
        assert "YouTube" in k0["active_media"]
        assert k0["cpm_hkd"] == 200.0
        assert k0["rationale"]

        # Edge case: empty selected_kols must not crash or divide by zero
        empty_res = client.post(
            "/api/harbourline/simulate-plan",
            json={
                "sector": "Custom",
                "budget_hkd": 10000,
                "platforms": ["YouTube"],
                "selected_kols": [],
            },
        )
        assert empty_res.status_code == 200
        assert empty_res.json()["total_spend_hkd"] == 0
        assert empty_res.json()["scenarios"]["base"]["break_even_orders"] is None
        assert empty_res.json()["kol_breakdown"] == []


def test_harbourline_export_reflects_exact_kols_aov_margin_and_no_timeline(
    v23_env: sessionmaker[Session],
) -> None:
    def mock_handler(req: httpx.Request) -> httpx.Response:
        if "youtube.com" in str(req.url):
            return httpx.Response(200, text=MOCK_YT_HTML)
        return httpx.Response(200, text=MOCK_RSS_XML)

    with v23_env() as db, httpx.Client(transport=httpx.MockTransport(mock_handler)) as mock_http:
        job, records = run_live_keyword_scrape(
            db, keyword="手作蠟燭", sector="手作蠟燭", http_client=mock_http
        )
        report = build_decision_report(
            sector="手作蠟燭",
            keyword="手作蠟燭",
            goal="conversions",
            language="Cantonese",
            budget_hkd=20000,
            records=records,
            insights_by_record={},
            track_b_rows=[],
            linked_job_id=job.id,
            ai_configured=False,
            platforms=["YouTube", "Instagram"],
        )
        assert "launch_timeline" not in report
        run = ResearchRun(
            company_id="harbour_dining_hk",
            mode="v21_live",
            phase="completed",
            brief_text="[手作蠟燭] 手作蠟燭",
            confirmed_criteria={"sector": "手作蠟燭", "keyword": "手作蠟燭", "budget_hkd": 20000},
            hybrid_consent=True,
            linked_job_id=job.id,
            findings=report["provenance"],
            allocation_result=report,
        )
        db.add(run)
        db.commit()
        run_id = run.id

    with TestClient(app) as dining_client, TestClient(app) as skincare_client:
        _login(dining_client, "planner_dining", "planner123")
        _login(skincare_client, "planner_skincare", "planner123")

        # Export HTML with custom AOV, Margin, and exact selected KOL
        html_res = dining_client.get(
            f"/api/harbourline/analyze/{run_id}/export",
            params={"format": "html", "aov": "650", "margin": "0.65", "kols": "HK Craft Studio"},
        )
        assert html_res.status_code == 200
        body = html_res.text
        assert "HK Craft Studio" in body
        assert "WanChai Life" not in body
        assert "HK$650" in body
        assert "65.0%" in body
        assert "扣除廣告費後淨利潤" in body
        assert "保守底線" in body
        assert "樂觀潛力" in body
        assert "4 星期分階段執行時間表" not in body
        assert "Week 1" not in body

        # Export CSV contains per-KOL money & media columns
        csv_res = dining_client.get(
            f"/api/harbourline/analyze/{run_id}/export",
            params={"format": "csv", "aov": "650", "margin": "0.65", "kols": "HK Craft Studio"},
        )
        assert csv_res.status_code == 200
        assert "Active Media" in csv_res.text
        assert "Net Profit After Ad Spend (HK$)" in csv_res.text
        assert "HK Craft Studio" in csv_res.text
        assert "WanChai Life" not in csv_res.text

        # Company isolation on export
        forbidden = skincare_client.get(f"/api/harbourline/analyze/{run_id}/export")
        assert forbidden.status_code == 404


def test_v23_regression_comma_in_kol_name_negative_hkd_and_fixture_exclusion(
    v23_env: sessionmaker[Session],
) -> None:
    comma_yt = {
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
                                                "videoId": "v23Comma01",
                                                "title": {"runs": [{"text": "香港美食指南"}]},
                                                "ownerText": {
                                                    "runs": [{"text": "HK Food, Wine & Travel"}]
                                                },
                                                "viewCountText": {"simpleText": "12,000 views"},
                                                "publishedTimeText": {"simpleText": "3 days ago"},
                                                "lengthText": {"simpleText": "6:00"},
                                            }
                                        }
                                    ]
                                }
                            }
                        ]
                    }
                }
            }
        }
    }
    comma_html = (
        f"<html><body><script>var ytInitialData = {json.dumps(comma_yt)};</script></body></html>"
    )

    def mock_handler(req: httpx.Request) -> httpx.Response:
        if "youtube.com" in str(req.url):
            return httpx.Response(200, text=comma_html)
        return httpx.Response(200, text=MOCK_RSS_XML)

    with v23_env() as db, httpx.Client(transport=httpx.MockTransport(mock_handler)) as mock_http:
        job, records = run_live_keyword_scrape(
            db, keyword="美食", sector="Dining", http_client=mock_http
        )
        report = build_decision_report(
            sector="Dining",
            keyword="美食",
            goal="conversions",
            language="Cantonese",
            budget_hkd=20000,
            records=records,
            insights_by_record={},
            track_b_rows=[],
            linked_job_id=job.id,
            ai_configured=False,
            platforms=["YouTube"],
        )
        run = ResearchRun(
            company_id="harbour_dining_hk",
            mode="v21_live",
            phase="completed",
            brief_text="[Dining] 美食",
            confirmed_criteria={"sector": "Dining", "keyword": "美食", "budget_hkd": 20000},
            hybrid_consent=True,
            linked_job_id=job.id,
            findings=report["provenance"],
            allocation_result=report,
        )
        db.add(run)
        db.commit()
        run_id = run.id

    with TestClient(app) as dining_client, TestClient(app) as op_client:
        _login(dining_client, "planner_dining", "planner123")
        _login(op_client, "operator", "operator123")

        # Repeated kol= preserves commas in creator names; low AOV formats -HK$ (never HK$-)
        html_res = dining_client.get(
            f"/api/harbourline/analyze/{run_id}/export",
            params=[
                ("format", "html"),
                ("aov", "50"),
                ("margin", "0.2"),
                ("kol", "HK Food, Wine & Travel"),
            ],
        )
        assert html_res.status_code == 200
        assert "HK Food, Wine &amp; Travel" in html_res.text
        assert "-HK$" in html_res.text
        assert "HK$-" not in html_res.text

        # Core jobs & telemetry exclude fixture jobs when include_fixtures=false
        jobs_res = op_client.get("/api/core/jobs", params={"include_fixtures": "false"})
        assert jobs_res.status_code == 200
        non_fixture_jobs = jobs_res.json()
        assert len(non_fixture_jobs) > 0, "Expected at least one non-fixture job"
        assert all(j["is_fixture"] is False for j in non_fixture_jobs)

        tel_res = op_client.get("/api/core/telemetry/overview")
        assert tel_res.status_code == 200
        assert tel_res.json()["total_jobs"] >= 1
