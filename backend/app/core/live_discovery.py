import concurrent.futures
import hashlib
import json
import re
import time
import xml.etree.ElementTree as ET
from datetime import UTC, datetime
from typing import Any
from urllib.parse import quote_plus, unquote

import httpx
from scrapling.parser import Selector
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.scraper import compute_config_hash, save_capture_bytes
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

LIVE_DISCOVERY_SOURCE_NAME = "Live HK KOL & Web Discovery (YouTube + HK News)"
YOUTUBE_HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
        "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
    ),
    "Accept-Language": "zh-HK,zh;q=0.9,en;q=0.8",
}


def log_event(
    db: Session,
    job_id: str,
    stage: str,
    message: str,
    *,
    level: str = "info",
    details: dict[str, Any] | None = None,
) -> None:
    db.add(
        ExecutionEvent(
            job_id=job_id,
            stage=stage,
            level=level,
            message=message,
            details=details or {},
            occurred_at=utcnow(),
        )
    )
    db.commit()


def parse_view_count(text: str) -> int | None:
    cleaned = text.replace(",", "").strip().lower()
    if not cleaned:
        return None
    wan_match = re.search(r"([\d.]+)\s*萬", cleaned)
    if wan_match:
        return int(float(wan_match.group(1)) * 10_000)
    k_match = re.search(r"([\d.]+)\s*k\b", cleaned)
    if k_match:
        return int(float(k_match.group(1)) * 1_000)
    m_match = re.search(r"([\d.]+)\s*m\b", cleaned)
    if m_match:
        return int(float(m_match.group(1)) * 1_000_000)
    digits = re.findall(r"\d+", cleaned)
    if digits:
        return int(digits[0])
    return None


def _extract_yt_initial_data(html: str) -> dict[str, Any] | None:
    selector = Selector(html)
    for script in selector.css("script"):
        text = script.text or ""
        marker = "var ytInitialData = "
        if marker in text:
            start = text.index(marker) + len(marker)
            raw = text[start:].strip()
            end = raw.find(";</script>")
            if end != -1:
                raw = raw[:end]
            elif raw.endswith(";"):
                raw = raw[:-1]
            try:
                return json.loads(raw)
            except json.JSONDecodeError:
                pass
        match = re.search(r"ytInitialData\s*=\s*(\{.*?\});", text, re.DOTALL)
        if match:
            try:
                return json.loads(match.group(1))
            except json.JSONDecodeError:
                continue
    return None


SOCIAL_URL_PATTERNS: list[tuple[str, re.Pattern[str]]] = [
    (
        "instagram",
        re.compile(r"https?://(?:www\.)?instagram\.com/([A-Za-z0-9_.]+)/?", re.IGNORECASE),
    ),
    (
        "threads",
        re.compile(r"https?://(?:www\.)?threads\.net/@?([A-Za-z0-9_.]+)/?", re.IGNORECASE),
    ),
    (
        "x",
        re.compile(r"https?://(?:www\.)?(?:x\.com|twitter\.com)/([A-Za-z0-9_]+)/?", re.IGNORECASE),
    ),
]

_IGNORED_SOCIAL_HANDLES = {
    "p",
    "reel",
    "reels",
    "stories",
    "explore",
    "accounts",
    "about",
    "legal",
    "privacy",
    "intent",
    "share",
    "home",
    "search",
    "i",
    "hashtag",
    "youtube",
}


def extract_social_links(text: str, channel_url: str | None = None) -> dict[str, str]:
    links: dict[str, str] = {}
    if channel_url and channel_url.startswith(("http://", "https://")):
        links["youtube"] = channel_url
    if not text:
        return links
    decoded = unquote(text)
    for platform_key, pattern in SOCIAL_URL_PATTERNS:
        for m in pattern.finditer(decoded):
            handle = m.group(1).strip("._/")
            if not handle or handle.lower() in _IGNORED_SOCIAL_HANDLES:
                continue
            links[platform_key] = m.group(0).rstrip(".,);")
            break
    return links


def _fetch_channel_social_links(
    channel_url: str, *, proxy_url: str | None = None, timeout: float = 3.5
) -> dict[str, Any]:
    kwargs: dict[str, Any] = {
        "headers": YOUTUBE_HEADERS,
        "follow_redirects": True,
        "timeout": timeout,
    }
    if proxy_url:
        kwargs["proxy"] = proxy_url
    try:
        with httpx.Client(**kwargs) as client:
            resp = client.get(channel_url)
            if resp.status_code != 200:
                return {"links": {}, "status": "unavailable"}
            links = extract_social_links(resp.text, channel_url)
            return {
                "links": {k: v for k, v in links.items() if k != "youtube"},
                "status": "channel_linked" if len(links) > 1 else "youtube_only",
            }
    except Exception:
        return {"links": {}, "status": "timeout"}


def _fetch_public_social_og(
    url: str, *, proxy_url: str | None = None, timeout: float = 2.5
) -> dict[str, str]:
    kwargs: dict[str, Any] = {
        "headers": YOUTUBE_HEADERS,
        "follow_redirects": True,
        "timeout": timeout,
    }
    if proxy_url:
        kwargs["proxy"] = proxy_url
    try:
        with httpx.Client(**kwargs) as client:
            resp = client.get(url)
            final_url = str(resp.url).lower()
            if resp.status_code in (401, 403) or any(
                marker in final_url for marker in ("/accounts/login", "/login", "/i/flow/login")
            ):
                return {"status": "login_walled"}
            if resp.status_code != 200:
                return {"status": f"http_{resp.status_code}"}
            sel = Selector(resp.text)
            og_title = ""
            og_desc = ""
            for meta in sel.css("meta"):
                prop = (meta.attrib.get("property") or meta.attrib.get("name") or "").lower()
                content = (meta.attrib.get("content") or "").strip()
                if prop == "og:title" and content:
                    og_title = content[:160]
                elif prop in ("og:description", "description") and content:
                    og_desc = content[:260]
            if not og_title and not og_desc:
                if "login" in resp.text[:4000].lower():
                    return {"status": "login_walled"}
                return {"status": "channel_linked"}
            return {"status": "public_metadata", "title": og_title, "snippet": og_desc}
    except Exception:
        return {"status": "channel_linked"}


def enrich_public_social_links(
    records: list[AcceptedRecord],
    *,
    proxy_url: str | None = None,
    timeout_s: float = 5.5,
) -> dict[str, int]:
    """Enrich top YouTube creator records with real public IG/Threads/X links & OG snippets."""
    channels: dict[str, list[AcceptedRecord]] = {}
    for rec in records:
        if rec.payload.get("platform") == "HK Web / Editorial":
            continue
        ch = rec.payload.get("channel_url")
        if isinstance(ch, str) and ch.startswith(("http://", "https://")):
            channels.setdefault(ch, []).append(rec)

    top_channels = list(channels.keys())[:8]
    if not top_channels:
        return {"channels_checked": 0, "links_found": 0, "public_og": 0}

    links_found = 0
    public_og = 0
    executor = concurrent.futures.ThreadPoolExecutor(max_workers=min(6, len(top_channels)))
    try:
        fut_to_ch = {
            executor.submit(_fetch_channel_social_links, ch, proxy_url=proxy_url): ch
            for ch in top_channels
        }
        done, _ = concurrent.futures.wait(fut_to_ch.keys(), timeout=max(1.5, timeout_s * 0.65))
        discovered_profiles: list[tuple[str, str, str]] = []
        for fut in done:
            ch = fut_to_ch[fut]
            try:
                res = fut.result()
            except Exception:
                continue
            found_links: dict[str, str] = res.get("links") or {}
            if not found_links:
                continue
            links_found += len(found_links)
            for rec in channels.get(ch, []):
                payload = dict(rec.payload)
                existing = dict(payload.get("social_links") or {})
                existing.update(found_links)
                payload["social_links"] = existing
                payload["social_enrichment_status"] = res.get("status", "channel_linked")
                rec.payload = payload
            for plat, url in found_links.items():
                if len(discovered_profiles) < 4:
                    discovered_profiles.append((ch, plat, url))

        if discovered_profiles:
            og_futs = {
                executor.submit(_fetch_public_social_og, url, proxy_url=proxy_url): (ch, plat, url)
                for ch, plat, url in discovered_profiles
            }
            done_og, _ = concurrent.futures.wait(og_futs.keys(), timeout=2.5)
            for fut in done_og:
                ch, plat, url = og_futs[fut]
                try:
                    og = fut.result()
                except Exception:
                    continue
                if og.get("status") == "public_metadata":
                    public_og += 1
                for rec in channels.get(ch, []):
                    payload = dict(rec.payload)
                    profiles = dict(payload.get("social_profiles") or {})
                    profiles[plat] = {"url": url, **og}
                    payload["social_profiles"] = profiles
                    if og.get("status") in ("public_metadata", "login_walled"):
                        payload["social_enrichment_status"] = og["status"]
                    rec.payload = payload
    finally:
        executor.shutdown(wait=False, cancel_futures=True)

    return {
        "channels_checked": len(top_channels),
        "links_found": links_found,
        "public_og": public_og,
    }


def parse_youtube_search_html(html: str, *, limit: int = 12) -> list[dict[str, Any]]:
    data = _extract_yt_initial_data(html)
    if not data:
        return []

    results: list[dict[str, Any]] = []
    seen_ids: set[str] = set()

    def walk(obj: Any) -> None:
        if len(results) >= limit:
            return
        if isinstance(obj, dict):
            vr = obj.get("videoRenderer")
            if isinstance(vr, dict):
                vid = vr.get("videoId")
                if vid and vid not in seen_ids:
                    title_runs = vr.get("title", {}).get("runs", [])
                    title = "".join(r.get("text", "") for r in title_runs).strip()
                    owner_runs = vr.get("ownerText", {}).get("runs", [])
                    creator = "".join(r.get("text", "") for r in owner_runs).strip()

                    channel_url: str | None = None
                    if owner_runs and isinstance(owner_runs[0], dict):
                        browse = (
                            owner_runs[0].get("navigationEndpoint", {}).get("browseEndpoint", {})
                        )
                        canon = str(browse.get("canonicalBaseUrl") or "").strip()
                        bid = str(browse.get("browseId") or "").strip()
                        if canon.startswith("/"):
                            channel_url = f"https://www.youtube.com{canon}"
                        elif bid.startswith("UC"):
                            channel_url = f"https://www.youtube.com/channel/{bid}"

                    snippet_parts: list[str] = []
                    for snip in vr.get("detailedMetadataSnippets") or []:
                        runs = snip.get("snippetText", {}).get("runs", [])
                        snippet_parts.append("".join(r.get("text", "") for r in runs))
                    desc_runs = vr.get("descriptionSnippet", {}).get("runs", [])
                    if desc_runs:
                        snippet_parts.append("".join(r.get("text", "") for r in desc_runs))
                    social_links = extract_social_links(" ".join(snippet_parts), channel_url)

                    views_text = vr.get("viewCountText", {}).get("simpleText") or "".join(
                        r.get("text", "") for r in vr.get("viewCountText", {}).get("runs", [])
                    )
                    published_text = vr.get("publishedTimeText", {}).get("simpleText", "")
                    length_text = vr.get("lengthText", {}).get("simpleText", "")
                    if title and creator:
                        seen_ids.add(vid)
                        results.append(
                            {
                                "title": title,
                                "creator": creator,
                                "channel_url": channel_url,
                                "social_links": social_links,
                                "views": parse_view_count(views_text or ""),
                                "views_raw": views_text or "",
                                "published_at": published_text
                                or datetime.now(UTC).strftime("%Y-%m-%d"),
                                "duration": length_text,
                                "platform": "YouTube",
                                "url": f"https://www.youtube.com/watch?v={vid}",
                                "summary": (
                                    f"YouTube ({length_text or 'video'}) · "
                                    f"{published_text or 'recent'}"
                                ),
                            }
                        )
            for v in obj.values():
                walk(v)
        elif isinstance(obj, list):
            for item in obj:
                walk(item)

    walk(data)
    return results


def parse_hk_rss_xml(xml_text: str, *, limit: int = 8) -> list[dict[str, Any]]:
    results: list[dict[str, Any]] = []
    try:
        root = ET.fromstring(xml_text)
    except ET.ParseError:
        return results

    for item in root.findall(".//item")[:limit]:
        title = (item.findtext("title") or "").strip()
        link = (item.findtext("link") or "").strip()
        pub_date = (item.findtext("pubDate") or "").strip()
        source_el = item.find("source")
        publisher = (
            (source_el.text or "HK Web Publication").strip()
            if source_el is not None
            else "HK Web Publication"
        )
        if title and link.startswith(("http://", "https://")):
            results.append(
                {
                    "title": title,
                    "creator": publisher,
                    "views": None,
                    "published_at": pub_date[:16]
                    if pub_date
                    else datetime.now(UTC).strftime("%Y-%m-%d"),
                    "platform": "HK Web / Editorial",
                    "url": link,
                    "summary": f"Public HK editorial coverage from {publisher}.",
                }
            )
    return results


def ensure_live_discovery_source(db: Session) -> tuple[Source, ProfileVersion]:
    source = db.scalar(select(Source).where(Source.name == LIVE_DISCOVERY_SOURCE_NAME))
    if source is None:
        source = Source(
            name=LIVE_DISCOVERY_SOURCE_NAME,
            base_url="https://www.youtube.com",
            approval_status="approved",
            is_fixture=False,
            rate_limit_ms=200,
        )
        db.add(source)
        db.flush()

    profile = db.scalar(
        select(ProfileVersion)
        .where(ProfileVersion.source_id == source.id, ProfileVersion.is_active.is_(True))
        .order_by(ProfileVersion.version.desc())
    )
    if profile is None:
        cfg = {
            "start_url": "https://www.youtube.com/results",
            "item_selector": "script:ytInitialData + HK Google News RSS",
            "fields": {
                "title": "title",
                "creator": "ownerText",
                "views": "viewCountText",
                "url": "videoId",
            },
            "next_page_selector": "",
            "max_pages": 2,
        }
        profile = ProfileVersion(
            source_id=source.id,
            version=1,
            config_hash=compute_config_hash(cfg),
            configuration=cfg,
            is_active=True,
        )
        db.add(profile)
        db.flush()
    return source, profile


def run_live_keyword_scrape(
    db: Session,
    *,
    keyword: str,
    sector: str,
    language: str = "Cantonese",
    max_youtube_items: int = 50,
    max_rss_items: int = 15,
    platforms: list[str] | None = None,
    enrich_social: bool = True,
    proxy_url: str | None = None,
    http_client: httpx.Client | None = None,
) -> tuple[CollectionJob, list[AcceptedRecord]]:
    source, profile = ensure_live_discovery_source(db)
    job = CollectionJob(
        source_id=source.id,
        profile_version_id=profile.id,
        config_hash=profile.config_hash,
        status=JobStatus.RUNNING.value,
        execution_attempt=1,
        worker_instance_id="scrapling-live-discovery",
    )
    db.add(job)
    db.commit()
    db.refresh(job)

    base_kw = keyword.strip()
    is_cantonese = language.lower() == "cantonese"
    query_suffix = " 香港" if is_cantonese and "香港" not in base_kw else ""
    search_query = f"{base_kw}{query_suffix}".strip()

    if http_client is not None:
        yt_queries = [
            (
                search_query,
                f"https://www.youtube.com/results?search_query={quote_plus(search_query)}",
            )
        ]
    else:
        q2 = f"{base_kw} 香港 推介 實測" if is_cantonese else f"{base_kw} hong kong review"
        q3 = f"{base_kw} 香港 開箱 評測" if is_cantonese else f"{base_kw} hong kong vlog"
        yt_queries = [
            (
                search_query,
                f"https://www.youtube.com/results?search_query={quote_plus(search_query)}",
            ),
            (
                q2,
                f"https://www.youtube.com/results?search_query={quote_plus(q2)}",
            ),
            (
                q3,
                f"https://www.youtube.com/results?search_query={quote_plus(q3)}",
            ),
        ]

    rss_url = (
        f"https://news.google.com/rss/search?q={quote_plus(search_query)}"
        "&hl=zh-HK&gl=HK&ceid=HK:zh-Hant"
    )

    log_event(
        db,
        job.id,
        "queued",
        f"Dispatched deep keyword discovery for '{search_query}' "
        f"({len(yt_queries)} YouTube waves + HK News, sector: {sector})",
        details={"keyword": search_query, "sector": sector, "proxy": proxy_url or "direct"},
    )

    owns_client = http_client is None
    client_kwargs: dict[str, Any] = {
        "headers": YOUTUBE_HEADERS,
        "follow_redirects": True,
        "timeout": 12.0,
    }
    if proxy_url:
        client_kwargs["proxy"] = proxy_url
    client = http_client or httpx.Client(**client_kwargs)
    accepted_rows: list[AcceptedRecord] = []
    seen_keys: set[str] = set()
    yt_cap = max(1, min(max_youtube_items, 80))
    yt_collected = 0

    try:
        # 1. Scrape real YouTube public search pages across multiple HK intent angles
        for wave_idx, (wave_query, yt_url) in enumerate(yt_queries, start=1):
            if yt_collected >= yt_cap:
                break
            t0 = time.perf_counter()
            log_event(
                db,
                job.id,
                "fetching",
                f"Wave {wave_idx}/{len(yt_queries)}: Scrapling fetching YouTube '{wave_query}'",
            )
            try:
                yt_resp = client.get(yt_url)
                yt_ms = int((time.perf_counter() - t0) * 1000)
                if yt_resp.status_code == 200:
                    content_bytes = yt_resp.content
                    ev = RawEvidence(
                        job_id=job.id,
                        url=str(yt_resp.url),
                        http_status=yt_resp.status_code,
                        content_hash=hashlib.sha256(content_bytes).hexdigest(),
                        storage_path="",
                        byte_size=len(content_bytes),
                        captured_at=utcnow(),
                    )
                    db.add(ev)
                    db.flush()
                    ev.storage_path = save_capture_bytes(job.id, ev.id, content_bytes)
                    job.pages_fetched += 1

                    remaining = max(1, yt_cap - yt_collected)
                    yt_items = parse_youtube_search_html(yt_resp.text, limit=min(30, remaining))
                    added_in_wave = 0
                    for item in yt_items:
                        if yt_collected >= yt_cap:
                            break
                        item["query_keyword"] = base_kw
                        item["sector"] = sector
                        dedup_key = hashlib.sha256(item["url"].encode("utf-8")).hexdigest()
                        if dedup_key in seen_keys:
                            job.duplicate_count += 1
                            continue
                        seen_keys.add(dedup_key)
                        rec = AcceptedRecord(
                            job_id=job.id,
                            raw_evidence_id=ev.id,
                            source_id=source.id,
                            config_hash=job.config_hash,
                            deduplication_key=dedup_key,
                            url=item["url"],
                            payload=item,
                            captured_at=utcnow(),
                        )
                        db.add(rec)
                        accepted_rows.append(rec)
                        job.accepted_count += 1
                        yt_collected += 1
                        added_in_wave += 1
                    db.commit()
                    log_event(
                        db,
                        job.id,
                        "parsing",
                        f"Wave {wave_idx}: Scrapling extracted {added_in_wave} new YouTube videos "
                        f"({yt_collected} total) in {yt_ms}ms",
                        details={
                            "source": "youtube",
                            "wave": wave_idx,
                            "count": added_in_wave,
                            "latency_ms": yt_ms,
                        },
                    )
            except Exception as exc:
                log_event(
                    db,
                    job.id,
                    "fetching",
                    f"YouTube wave {wave_idx} skipped/failed: {exc}",
                    level="warning",
                )

        # 2. Scrape real HK public editorial RSS feed
        t1 = time.perf_counter()
        log_event(
            db, job.id, "fetching", f"Fetching Hong Kong public news/editorial feed: {search_query}"
        )
        try:
            rss_resp = client.get(rss_url)
            rss_ms = int((time.perf_counter() - t1) * 1000)
            if rss_resp.status_code == 200:
                content_bytes = rss_resp.content
                ev2 = RawEvidence(
                    job_id=job.id,
                    url=str(rss_resp.url),
                    http_status=rss_resp.status_code,
                    content_hash=hashlib.sha256(content_bytes).hexdigest(),
                    storage_path="",
                    byte_size=len(content_bytes),
                    captured_at=utcnow(),
                )
                db.add(ev2)
                db.flush()
                ev2.storage_path = save_capture_bytes(job.id, ev2.id, content_bytes)
                job.pages_fetched += 1

                rss_items = parse_hk_rss_xml(rss_resp.text, limit=max(1, min(max_rss_items, 20)))
                log_event(
                    db,
                    job.id,
                    "parsing",
                    f"Extracted {len(rss_items)} HK public editorial articles in {rss_ms}ms",
                    details={
                        "source": "hk_news_rss",
                        "count": len(rss_items),
                        "latency_ms": rss_ms,
                    },
                )
                for item in rss_items:
                    item["query_keyword"] = keyword.strip()
                    item["sector"] = sector
                    dedup_key = hashlib.sha256(item["url"].encode("utf-8")).hexdigest()
                    if dedup_key in seen_keys:
                        job.duplicate_count += 1
                        continue
                    seen_keys.add(dedup_key)
                    rec = AcceptedRecord(
                        job_id=job.id,
                        raw_evidence_id=ev2.id,
                        source_id=source.id,
                        config_hash=job.config_hash,
                        deduplication_key=dedup_key,
                        url=item["url"],
                        payload=item,
                        captured_at=utcnow(),
                    )
                    db.add(rec)
                    accepted_rows.append(rec)
                    job.accepted_count += 1
                db.commit()
        except Exception as exc:
            log_event(
                db,
                job.id,
                "fetching",
                f"HK editorial RSS fetch skipped/failed: {exc}",
                level="warning",
            )

        # 3. Optional bounded public social discovery (YouTube About + IG/Threads/X index)
        if http_client is None and enrich_social and accepted_rows:
            social_stats = enrich_public_social_links(
                accepted_rows,
                proxy_url=proxy_url,
                timeout_s=5.0,
            )
            requested_social = [p for p in (platforms or []) if p in {"Instagram", "Threads", "X"}]
            if requested_social:
                site_clauses = " OR ".join(
                    "site:instagram.com"
                    if p == "Instagram"
                    else ("site:threads.net" if p == "Threads" else "site:x.com")
                    for p in requested_social
                )
                social_q = f"({site_clauses}) {search_query}"
                social_rss = (
                    f"https://news.google.com/rss/search?q={quote_plus(social_q)}"
                    "&hl=zh-HK&gl=HK&ceid=HK:zh-Hant"
                )
                try:
                    sr = client.get(social_rss, timeout=5.0)
                    if sr.status_code == 200:
                        s_items = parse_hk_rss_xml(sr.text, limit=6)
                        if s_items:
                            s_bytes = sr.content
                            ev3 = RawEvidence(
                                job_id=job.id,
                                url=str(sr.url),
                                http_status=sr.status_code,
                                content_hash=hashlib.sha256(s_bytes).hexdigest(),
                                storage_path="",
                                byte_size=len(s_bytes),
                                captured_at=utcnow(),
                            )
                            db.add(ev3)
                            db.flush()
                            ev3.storage_path = save_capture_bytes(job.id, ev3.id, s_bytes)
                            job.pages_fetched += 1
                            for s_it in s_items:
                                link_u = s_it["url"].lower()
                                plat = "HK Web / Editorial"
                                if "instagram.com" in link_u:
                                    plat = "Instagram"
                                elif "threads.net" in link_u:
                                    plat = "Threads"
                                elif "x.com" in link_u or "twitter.com" in link_u:
                                    plat = "X"
                                s_it["platform"] = plat
                                s_it["query_keyword"] = keyword.strip()
                                s_it["sector"] = sector
                                s_it["social_links"] = extract_social_links(s_it["url"])
                                dedup_key = hashlib.sha256(s_it["url"].encode("utf-8")).hexdigest()
                                if dedup_key in seen_keys:
                                    continue
                                seen_keys.add(dedup_key)
                                rec = AcceptedRecord(
                                    job_id=job.id,
                                    raw_evidence_id=ev3.id,
                                    source_id=source.id,
                                    config_hash=job.config_hash,
                                    deduplication_key=dedup_key,
                                    url=s_it["url"],
                                    payload=s_it,
                                    captured_at=utcnow(),
                                )
                                db.add(rec)
                                accepted_rows.append(rec)
                                job.accepted_count += 1
                except Exception:
                    pass
            db.commit()
            log_event(
                db,
                job.id,
                "parsing",
                f"Social link enrichment checked {social_stats['channels_checked']} channels "
                f"({social_stats['links_found']} IG/Threads/X links found, "
                f"{social_stats['public_og']} public OG metadata)",
                details=social_stats,
            )

        job.status = (
            JobStatus.COMPLETED.value if job.accepted_count > 0 else JobStatus.PARTIAL.value
        )
        job.updated_at = utcnow()
        db.commit()
        log_event(
            db,
            job.id,
            "completed",
            f"Completed live capture: {job.accepted_count} records with SHA-256 provenance",
            details={"accepted": job.accepted_count, "pages": job.pages_fetched},
        )
    finally:
        if owns_client:
            client.close()

    return job, accepted_rows
