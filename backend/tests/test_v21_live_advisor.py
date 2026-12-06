import json
from collections.abc import Generator
from pathlib import Path

import httpx
import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session, sessionmaker

from app.config import settings
from app.core.live_discovery import (
    parse_hk_rss_xml,
    parse_youtube_search_html,
    run_live_keyword_scrape,
)
from app.db import Base, build_engine, get_db
from app.harbourline.advisor import compute_payback_scenario
from app.main import app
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
                                            "videoId": "hkDimSum001",
                                            "title": {
                                                "runs": [{"text": "深水埗平價點心實測 2026"}]
                                            },
                                            "ownerText": {"runs": [{"text": "HK Foodie Ah Ming"}]},
                                            "viewCountText": {"simpleText": "4.8萬次觀看"},
                                            "publishedTimeText": {"simpleText": "2 weeks ago"},
                                            "lengthText": {"simpleText": "11:24"},
                                        }
                                    },
                                    {
                                        "videoRenderer": {
                                            "videoId": "hkDimSum002",
                                            "title": {"runs": [{"text": "旺角街坊茶樓必點推薦"}]},
                                            "ownerText": {"runs": [{"text": "Kowloon Eats"}]},
                                            "viewCountText": {"simpleText": "22,500 views"},
                                            "publishedTimeText": {"simpleText": "1 month ago"},
                                            "lengthText": {"simpleText": "9:10"},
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
    <title>深水埗地道點心熱潮再起</title>
    <link>https://news.example.hk/ssp-dimsum</link>
    <pubDate>Mon, 01 Dec 2026 08:00:00 GMT</pubDate>
    <source>HK Food Daily</source>
  </item>
</channel></rss>"""


@pytest.fixture()
def db_session(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Generator[Session, None, None]:
    monkeypatch.setattr(settings, "capture_dir", str(tmp_path / "captures"))
    monkeypatch.setattr(settings, "llm_api_key", "")
    engine = build_engine(f"sqlite:///{tmp_path / 'v21.db'}")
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


def test_youtube_and_hk_rss_parsers_extract_real_structure() -> None:
    yt_items = parse_youtube_search_html(MOCK_YT_HTML)
    assert len(yt_items) == 2
    assert yt_items[0]["creator"] == "HK Foodie Ah Ming"
    assert yt_items[0]["views"] == 48_000
    assert yt_items[1]["views"] == 22_500

    rss_items = parse_hk_rss_xml(MOCK_RSS_XML)
    assert len(rss_items) == 1
    assert rss_items[0]["creator"] == "HK Food Daily"


def test_payback_period_calculation() -> None:
    sc = compute_payback_scenario(
        label="Base",
        impressions=100_000,
        ctr=0.02,
        cvr=0.05,
        value_per_conversion_hkd=400.0,
        spend_hkd=10_000.0,
        contribution_margin=0.5,
        campaign_window_days=30,
    )
    assert sc["attributed_revenue_hkd"] == 40_000.0
    assert sc["contribution_profit_hkd"] == 20_000.0
    assert sc["payback_days"] == 15
    assert sc["breaks_even_in_window"] is True


def test_live_keyword_scrape_persists_events_and_provenance(db_session: Session) -> None:
    def mock_handler(req: httpx.Request) -> httpx.Response:
        if "youtube.com" in str(req.url):
            return httpx.Response(200, text=MOCK_YT_HTML)
        return httpx.Response(200, text=MOCK_RSS_XML)

    with httpx.Client(transport=httpx.MockTransport(mock_handler)) as mock_http:
        job, records = run_live_keyword_scrape(
            db_session, keyword="深水埗點心", sector="Dining", http_client=mock_http
        )
    assert job.accepted_count == 3
    assert len(records) == 3
