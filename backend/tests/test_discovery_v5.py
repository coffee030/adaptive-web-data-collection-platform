import json
from collections.abc import Generator
from datetime import UTC, datetime
from pathlib import Path
from urllib.parse import unquote

import httpx
import pytest
from sqlalchemy.orm import Session, sessionmaker

from app.config import settings
from app.core.live_discovery import (
    enrich_public_social_links,
    enrich_youtube_channel_rss,
    is_search_wall_blocked,
    is_within_recency_window,
    parse_duckduckgo_html,
    parse_published_age_days,
    parse_youtube_channel_rss_xml,
    parse_youtube_search_html,
    run_live_keyword_scrape,
    youtube_search_url,
)
from app.db import Base, build_engine
from app.models import AcceptedRecord, ExecutionEvent, RawEvidence
from app.seed import seed_demo_data


@pytest.fixture()
def db_session(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Generator[Session, None, None]:
    monkeypatch.setattr(settings, "capture_dir", str(tmp_path / "captures"))
    monkeypatch.setattr(settings, "llm_api_key", "")
    monkeypatch.setattr(settings, "youtube_api_key", "")
    engine = build_engine(f"sqlite:///{tmp_path / 'v5_discovery.db'}")
    Base.metadata.create_all(bind=engine)
    session_factory = sessionmaker(bind=engine, autoflush=False, autocommit=False)
    session = session_factory()
    seed_demo_data(session)
    try:
        yield session
    finally:
        session.close()
        engine.dispose()


def _make_yt_html(videos: list[dict]) -> str:
    payload = {
        "contents": {
            "twoColumnSearchResultsRenderer": {
                "primaryContents": {
                    "sectionListRenderer": {
                        "contents": [{"itemSectionRenderer": {"contents": videos}}]
                    }
                }
            }
        }
    }
    return f"<html><body><script>var ytInitialData = {json.dumps(payload)};</script></body></html>"


def _make_video_renderer(
    vid: str,
    title: str,
    creator: str,
    published: str,
    views: str = "18,000 views",
    channel_id: str | None = None,
    canon: str | None = None,
) -> dict:
    browse: dict[str, str] = {}
    if channel_id:
        browse["browseId"] = channel_id
    if canon:
        browse["canonicalBaseUrl"] = canon
    owner_run: dict = {"text": creator}
    if browse:
        owner_run["navigationEndpoint"] = {"browseEndpoint": browse}
    return {
        "videoRenderer": {
            "videoId": vid,
            "title": {"runs": [{"text": title}]},
            "ownerText": {"runs": [owner_run]},
            "viewCountText": {"simpleText": views},
            "publishedTimeText": {"simpleText": published},
            "lengthText": {"simpleText": "10:15"},
        }
    }


def _make_channel_rss(channel_id: str, entries: list[tuple[str, str, str, int]]) -> str:
    items_xml = "\n".join(
        f"""
        <entry>
          <id>yt:video:{vid}</id>
          <yt:videoId>{vid}</yt:videoId>
          <title>{title}</title>
          <link rel="alternate" href="https://www.youtube.com/watch?v={vid}"/>
          <published>{pub}</published>
          <media:group>
            <media:description>IG https://instagram.com/hkdimsum_official</media:description>
            <media:community>
              <media:statistics views="{views}"/>
            </media:community>
          </media:group>
        </entry>"""
        for vid, title, pub, views in entries
    )
    return f"""<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns:yt="http://www.youtube.com/xml/schemas/2015"
      xmlns:media="http://search.yahoo.com/mrss/"
      xmlns="http://www.w3.org/2005/Atom">
  <yt:channelId>{channel_id}</yt:channelId>
  <title>HK DimSum Channel</title>
  {items_xml}
</feed>"""


def test_youtube_recency_sp_params_and_post_parse_filtering(db_session: Session) -> None:
    url_30d = youtube_search_url("深水埗點心 香港", recency_window="30d")
    url_6m = youtube_search_url("深水埗點心 香港", recency_window="6m")
    url_12m = youtube_search_url("深水埗點心 香港", recency_window="12m")
    url_any = youtube_search_url("深水埗點心 香港", recency_window="any")

    assert "sp=EgIIBA%253D%253D" in url_30d
    assert "sp=EgIIBQ%253D%253D" in url_6m
    assert "sp=EgIIBQ%253D%253D" in url_12m
    assert "sp=" not in url_any

    ref_now = datetime(2026, 12, 12, tzinfo=UTC)
    assert parse_published_age_days("2 years ago", now=ref_now) > 700
    assert parse_published_age_days("3 年前", now=ref_now) > 1000
    assert parse_published_age_days("11 months ago", now=ref_now) == 330.0

    assert is_within_recency_window("11 months ago", "12m", now=ref_now) is True
    assert is_within_recency_window("11 months ago", "6m", now=ref_now) is False
    assert is_within_recency_window("2 years ago", "12m", now=ref_now) is False
    assert is_within_recency_window("3 年前", "12m", now=ref_now) is False
    assert is_within_recency_window("1 year ago", "12m", now=ref_now) is False
    assert is_within_recency_window("2024-01-15T08:00:00Z", "12m", now=ref_now) is False
    assert is_within_recency_window("2026-11-25T08:00:00Z", "30d", now=ref_now) is True
    assert is_within_recency_window("3 年前", "any", now=ref_now) is True

    yt_html = _make_yt_html(
        [
            _make_video_renderer("old1", "Old 2023 Video", "OldChan", "3 年前"),
            _make_video_renderer("old2", "Old 2024 Video", "OldChan2", "2 years ago"),
            _make_video_renderer("fresh1", "11 Months Video", "FreshChan", "11 months ago"),
            _make_video_renderer("fresh2", "2 Weeks Video", "FreshChan2", "2 weeks ago"),
        ]
    )

    filtered = parse_youtube_search_html(yt_html, limit=10, recency_window="12m", now=ref_now)
    assert [v["title"] for v in filtered] == ["11 Months Video", "2 Weeks Video"]

    unfiltered = parse_youtube_search_html(yt_html, limit=10, recency_window="any", now=ref_now)
    assert len(unfiltered) == 4

    seen_urls: list[str] = []

    def handler(req: httpx.Request) -> httpx.Response:
        seen_urls.append(str(req.url))
        if "youtube.com/results" in str(req.url):
            return httpx.Response(200, text=yt_html)
        return httpx.Response(200, text="<rss version='2.0'><channel></channel></rss>")

    with httpx.Client(transport=httpx.MockTransport(handler)) as mock_http:
        _, records = run_live_keyword_scrape(
            db_session,
            keyword="深水埗點心",
            sector="Dining",
            http_client=mock_http,
        )

    assert any("sp=EgIIBQ%253D%253D" in u for u in seen_urls)
    titles = [r.payload["title"] for r in records]
    assert "Old 2023 Video" not in titles
    assert "Old 2024 Video" not in titles
    assert "11 Months Video" in titles
    assert "2 Weeks Video" in titles


def test_official_youtube_channel_rss_enrichment_populates_recent_videos_and_median(
    db_session: Session,
) -> None:
    cid = "UC1234567890abcdefghij"
    yt_html = _make_yt_html(
        [
            _make_video_renderer(
                "vid01",
                "深水埗點心實測",
                "HK DimSum Lab",
                "2 weeks ago",
                views="15,000 views",
                channel_id=cid,
                canon="/@hkdimsumlab",
            )
        ]
    )
    entries = [
        ("vid01", "深水埗點心實測", "2026-11-28T10:00:00+00:00", 15000),
        ("vid02", "旺角茶樓評測", "2026-11-20T10:00:00+00:00", 20000),
        ("vid03", "灣仔燒味飯", "2026-11-10T10:00:00+00:00", 25000),
        ("vid04", "銅鑼灣拉麵", "2026-11-01T10:00:00+00:00", 30000),
        ("vid05", "佐敦糖水", "2026-10-20T10:00:00+00:00", 35000),
        ("vid06", "觀塘工廈Cafe", "2026-10-10T10:00:00+00:00", 40000),
        ("vid07", "元朗街坊小店", "2026-10-01T10:00:00+00:00", 45000),
        ("old99", "Multi-year old video", "2023-01-01T10:00:00+00:00", 999999),
    ]
    rss_xml = _make_channel_rss(cid, entries)

    parsed_rss = parse_youtube_channel_rss_xml(
        rss_xml,
        limit=15,
        recency_window="12m",
        now=datetime(2026, 12, 12, tzinfo=UTC),
    )
    assert len(parsed_rss) == 7
    assert parsed_rss[0]["published_at"] == "2026-11-28T10:00:00+00:00"

    def handler(req: httpx.Request) -> httpx.Response:
        u = str(req.url)
        if "youtube.com/results" in u:
            return httpx.Response(200, text=yt_html)
        if f"feeds/videos.xml?channel_id={cid}" in u:
            return httpx.Response(200, text=rss_xml)
        if "/@hkdimsumlab" in u:
            return httpx.Response(200, text=f"<html><body>externalId\":\"{cid}\"</body></html>")
        return httpx.Response(200, text="<rss version='2.0'><channel></channel></rss>")

    with httpx.Client(transport=httpx.MockTransport(handler)) as mock_http:
        _, records = run_live_keyword_scrape(
            db_session,
            keyword="點心",
            sector="Dining",
            http_client=mock_http,
        )

    assert len(records) == 1
    payload = records[0].payload
    assert payload["channel_id"] == cid
    assert payload["recent_video_count"] == 7
    assert len(payload["recent_videos"]) == 7
    # Median of [15000, 20000, 25000, 30000, 35000, 40000, 45000] is 30000 (old 999999 dropped)
    assert payload["median_views"] == 30000
    assert payload["published_at"] == "2026-11-28T10:00:00+00:00"
    assert payload["social_links"]["instagram"] == "https://instagram.com/hkdimsum_official"

    # Direct unit test of enrich_youtube_channel_rss max_channels=15 cap
    many_recs = [
        AcceptedRecord(
            job_id="j1",
            raw_evidence_id="e1",
            source_id="s1",
            config_hash="h" * 64,
            deduplication_key=f"k{i:02d}" + "0" * 61,
            url=f"https://www.youtube.com/watch?v=v{i}",
            payload={
                "platform": "YouTube",
                "title": f"V{i}",
                "channel_id": f"UC{i:022d}",
                "views": 1000,
            },
        )
        for i in range(18)
    ]

    def fast_rss(req: httpx.Request) -> httpx.Response:
        return httpx.Response(200, text=rss_xml)

    with httpx.Client(transport=httpx.MockTransport(fast_rss)) as rss_http:
        stats = enrich_youtube_channel_rss(
            many_recs, recency_window="any", max_channels=15, http_client=rss_http
        )
    assert stats["channels_checked"] == 15


def test_duckduckgo_social_discovery_expanded_about_and_login_wall_stop(
    db_session: Session,
) -> None:
    ddg_ig_html = """
    <html><body>
      <div class="result">
        <a class="result__a"
           href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fwww.instagram.com%2Fp%2FABC123%2F">
          Post
        </a>
        <a class="result__snippet">Single post should be skipped</a>
      </div>
      <div class="result">
        <a class="result__a"
           href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fwww.instagram.com%2Fhkdimsum.guide%2F">
          <b>HK DimSum</b> Guide (@hkdimsum.guide) • Instagram
        </a>
        <a class="result__snippet">
          Hong Kong food &amp; <b>dim sum</b> hidden gems in Sham Shui Po.
        </a>
      </div>
    </body></html>
    """
    ddg_threads_html = """
    <html><body>
      <div class="result">
        <a class="result__a"
           href="https://www.threads.net/@hkcafe_diary/post/C999">
          HK Cafe Diary (@hkcafe_diary) on Threads
        </a>
        <a class="result__snippet">Daily HK cafe and yum cha notes.</a>
      </div>
    </body></html>
    """
    captcha_html = "<html><body><div id='anomaly-modal'>Bots use DuckDuckGo</div></body></html>"
    assert is_search_wall_blocked(202, "https://html.duckduckgo.com/html/", captcha_html) is True

    ig_items = parse_duckduckgo_html(ddg_ig_html, platform_filter="Instagram")
    assert len(ig_items) == 1
    assert ig_items[0]["handle"] == "@hkdimsum.guide"
    assert ig_items[0]["creator"] == "HK DimSum Guide"
    assert ig_items[0]["url"] == "https://www.instagram.com/hkdimsum.guide/"
    assert "hidden gems in Sham Shui Po" in ig_items[0]["snippet"]
    assert ig_items[0]["views"] is None

    threads_items = parse_duckduckgo_html(ddg_threads_html, platform_filter="Threads")
    assert len(threads_items) == 1
    assert threads_items[0]["url"] == "https://www.threads.net/@hkcafe_diary"
    assert threads_items[0]["handle"] == "@hkcafe_diary"

    # Verify top 25 channels + top 10 OG probes in enrich_public_social_links
    recs_26 = [
        AcceptedRecord(
            job_id="j1",
            raw_evidence_id="e1",
            source_id="s1",
            config_hash="h" * 64,
            deduplication_key=f"d{i:02d}" + "0" * 61,
            url=f"https://www.youtube.com/watch?v=v{i}",
            payload={
                "platform": "YouTube",
                "title": f"Vid {i}",
                "channel_url": f"https://www.youtube.com/@chan{i}",
            },
        )
        for i in range(26)
    ]
    probed_og_urls: list[str] = []

    def about_handler(req: httpx.Request) -> httpx.Response:
        u = str(req.url)
        if "youtube.com/@chan" in u:
            idx = u.split("@chan", 1)[1].split("/", 1)[0]
            return httpx.Response(
                200,
                text=f'<a href="https://www.instagram.com/ig_creator_{idx}/">IG</a>',
            )
        if "instagram.com/" in u:
            if "accounts/login" in u:
                return httpx.Response(200, text="<html><body>Instagram Login</body></html>")
            probed_og_urls.append(u)
            if "ig_creator_0" in u:
                return httpx.Response(
                    302,
                    headers={"location": "https://www.instagram.com/accounts/login/"},
                )
            return httpx.Response(
                200,
                text=(
                    '<meta property="og:title" content="Creator">'
                    '<meta property="og:description" content="HK Foodie">'
                ),
            )
        return httpx.Response(404)

    with httpx.Client(transport=httpx.MockTransport(about_handler)) as about_http:
        stats = enrich_public_social_links(recs_26, http_client=about_http)

    assert stats["channels_checked"] == 25
    assert len(probed_og_urls) == 10
    assert recs_26[0].payload["social_profiles"]["instagram"]["status"] == "login_walled"
    assert recs_26[1].payload["social_profiles"]["instagram"]["status"] == "public_metadata"

    # End-to-end run_live_keyword_scrape uses DDG HTML (not news.google.com for social)
    requested_urls: list[str] = []

    def e2e_handler(req: httpx.Request) -> httpx.Response:
        u = str(req.url)
        requested_urls.append(unquote(u))
        if "youtube.com/results" in u:
            return httpx.Response(
                200,
                text=_make_yt_html(
                    [_make_video_renderer("yt1", "HK Cafe", "CafeHK", "1 week ago")]
                ),
            )
        if "news.google.com/rss" in u:
            return httpx.Response(200, text="<rss version='2.0'><channel></channel></rss>")
        if "html.duckduckgo.com/html" in u:
            if "instagram.com" in u:
                return httpx.Response(200, text=ddg_ig_html)
            if "threads.net" in u:
                return httpx.Response(200, text=ddg_threads_html)
            if "x.com" in u:
                return httpx.Response(403, text=captcha_html)
        if "instagram.com/accounts/login" in u:
            return httpx.Response(200, text="<html><body>Instagram Login</body></html>")
        if "instagram.com/hkdimsum.guide" in u:
            return httpx.Response(
                302,
                headers={"location": "https://www.instagram.com/accounts/login/"},
            )
        if "threads.net/@hkcafe_diary" in u:
            return httpx.Response(
                200,
                text=(
                    '<meta property="og:title" content="HK Cafe Diary">'
                    '<meta property="og:description" content="Bio">'
                ),
            )
        return httpx.Response(404)

    with httpx.Client(transport=httpx.MockTransport(e2e_handler)) as e2e_http:
        job, records = run_live_keyword_scrape(
            db_session,
            keyword="點心",
            sector="Dining",
            platforms=["YouTube", "Instagram", "Threads", "X"],
            http_client=e2e_http,
        )

    assert any(
        "html.duckduckgo.com/html/" in u and "site:instagram.com" in u for u in requested_urls
    )
    assert not any(
        "news.google.com/rss" in u and "site:instagram.com" in u for u in requested_urls
    )

    platforms_found = {r.payload["platform"] for r in records}
    assert {"YouTube", "Instagram", "Threads"} <= platforms_found
    assert "X" not in platforms_found  # stopped cleanly at 403/CAPTCHA wall

    events = (
        db_session.query(ExecutionEvent)
        .filter(ExecutionEvent.job_id == job.id, ExecutionEvent.level == "warning")
        .all()
    )
    assert any("login/CAPTCHA wall" in e.message for e in events)


def test_optional_youtube_api_key_and_seamless_fallback(
    db_session: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    assert hasattr(settings, "youtube_api_key")
    env_example = (Path(__file__).resolve().parents[2] / ".env.example").read_text(encoding="utf-8")
    assert "YOUTUBE_API_KEY=" in env_example

    secret_yt_key = "AIzaSyFakeTestKey123456789"
    monkeypatch.setattr(settings, "youtube_api_key", secret_yt_key)

    cid = "UCaaaaaaaaaaaaaaaaaaaaaa"
    api_search_json = {
        "items": [{"id": {"videoId": "apiVid001"}}],
    }
    api_videos_json = {
        "items": [
            {
                "id": "apiVid001",
                "snippet": {
                    "title": "API Dim Sum Tour",
                    "channelTitle": "HK API Foodie",
                    "channelId": cid,
                    "publishedAt": "2026-12-01T09:00:00Z",
                    "description": "Follow https://instagram.com/hkapifoodie",
                },
                "statistics": {"viewCount": "64200"},
                "contentDetails": {"duration": "PT8M45S"},
            }
        ]
    }
    rss_xml = _make_channel_rss(
        cid,
        [("apiVid001", "API Dim Sum Tour", "2026-12-01T09:00:00+00:00", 64200)],
    )

    def api_ok_handler(req: httpx.Request) -> httpx.Response:
        u = str(req.url)
        if "googleapis.com/youtube/v3/search" in u:
            return httpx.Response(200, json=api_search_json)
        if "googleapis.com/youtube/v3/videos" in u:
            return httpx.Response(200, json=api_videos_json)
        if f"feeds/videos.xml?channel_id={cid}" in u:
            return httpx.Response(200, text=rss_xml)
        return httpx.Response(200, text="<rss version='2.0'><channel></channel></rss>")

    with httpx.Client(transport=httpx.MockTransport(api_ok_handler)) as api_http:
        job1, recs1 = run_live_keyword_scrape(
            db_session,
            keyword="點心",
            sector="Dining",
            http_client=api_http,
        )

    assert len(recs1) == 1
    assert recs1[0].payload["creator"] == "HK API Foodie"
    assert recs1[0].payload["views"] == 64200
    assert recs1[0].payload["duration"] == "8:45"
    assert recs1[0].payload["social_links"]["instagram"] == "https://instagram.com/hkapifoodie"

    # API key must never leak in RawEvidence.url
    evs = db_session.query(RawEvidence).filter(RawEvidence.job_id == job1.id).all()
    assert len(evs) > 0, "Expected at least one RawEvidence row for job1"
    assert all(secret_yt_key not in ev.url for ev in evs)

    # Seamless fallback to public scraper when YouTube Data API returns 403 quotaExceeded
    fallback_html = _make_yt_html(
        [_make_video_renderer("fb01", "Fallback Scraper Video", "FallbackHK", "3 days ago")]
    )

    def api_fail_handler(req: httpx.Request) -> httpx.Response:
        u = str(req.url)
        if "googleapis.com/youtube/v3/search" in u:
            return httpx.Response(403, json={"error": {"message": "quotaExceeded"}})
        if "youtube.com/results" in u:
            return httpx.Response(200, text=fallback_html)
        return httpx.Response(200, text="<rss version='2.0'><channel></channel></rss>")

    with httpx.Client(transport=httpx.MockTransport(api_fail_handler)) as fb_http:
        job2, recs2 = run_live_keyword_scrape(
            db_session,
            keyword="點心",
            sector="Dining",
            http_client=fb_http,
        )

    assert job2.accepted_count == 1
    assert recs2[0].payload["creator"] == "FallbackHK"
    assert recs2[0].payload["title"] == "Fallback Scraper Video"


def test_extract_yt_initial_data_variants() -> None:
    payload = {
        "contents": {
            "twoColumnSearchResultsRenderer": {
                "primaryContents": {
                    "sectionListRenderer": {
                        "contents": [
                            {
                                "itemSectionRenderer": {
                                    "contents": [
                                        _make_video_renderer(
                                            "var01",
                                            "Variant Video",
                                            "HK Tester",
                                            "2 days ago",
                                        )
                                    ]
                                }
                            }
                        ]
                    }
                }
            }
        }
    }
    raw_json = json.dumps(payload)

    # 1. <script id="yt-initial-data" type="application/json">{...}</script>
    html_script_id = (
        f'<html><body><script id="yt-initial-data" type="application/json">'
        f"{raw_json}</script></body></html>"
    )
    items1 = parse_youtube_search_html(html_script_id)
    assert len(items1) == 1
    assert items1[0]["title"] == "Variant Video"

    # 2. window['ytInitialData'] = {...}; var trailing = 1; (with }; inside JSON)
    html_window_bracket = (
        f"<html><body><script>window['ytInitialData'] = {raw_json}; "
        "var trailing = {a: 1};</script></body></html>"
    )
    items2 = parse_youtube_search_html(html_window_bracket)
    assert len(items2) == 1

    # 3. window["ytInitialData"] = JSON.parse("...");
    escaped_json = json.dumps(raw_json)
    html_json_parse = (
        f'<html><body><script>window["ytInitialData"] = JSON.parse({escaped_json});'
        "</script></body></html>"
    )
    items3 = parse_youtube_search_html(html_json_parse)
    assert len(items3) == 1
