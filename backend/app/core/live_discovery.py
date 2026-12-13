import concurrent.futures
import hashlib
import json
import re
import statistics
import time
import xml.etree.ElementTree as ET
from datetime import UTC, datetime, timedelta
from email.utils import parsedate_to_datetime
from html import unescape as html_unescape
from typing import Any
from urllib.parse import parse_qs, quote_plus, unquote, urlparse

import httpx
from scrapling.parser import Selector
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import settings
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

DUCKDUCKGO_HTML_URL = "https://html.duckduckgo.com/html/"
YOUTUBE_CHANNEL_RSS_URL = "https://www.youtube.com/feeds/videos.xml?channel_id={channel_id}"
YOUTUBE_API_SEARCH_URL = "https://www.googleapis.com/youtube/v3/search"
YOUTUBE_API_VIDEOS_URL = "https://www.googleapis.com/youtube/v3/videos"

VALID_RECENCY_WINDOWS = ("30d", "6m", "12m", "any")
YOUTUBE_RECENCY_SP: dict[str, str] = {
    "30d": "EgIIBA%253D%253D",
    "6m": "EgIIBQ%253D%253D",
    "12m": "EgIIBQ%253D%253D",
}
RECENCY_MAX_DAYS: dict[str, float] = {
    "30d": 30.0,
    "6m": 183.0,
    "12m": 365.0,
}

SOCIAL_SITE_DOMAINS: dict[str, str] = {
    "Instagram": "instagram.com",
    "Threads": "threads.net",
    "X": "x.com",
}


def normalize_recency_window(recency_window: str | None) -> str:
    val = (recency_window or "12m").strip().lower()
    if val in VALID_RECENCY_WINDOWS:
        return val
    return "12m"


def youtube_search_url(query: str, *, recency_window: str = "12m") -> str:
    norm = normalize_recency_window(recency_window)
    base = f"https://www.youtube.com/results?search_query={quote_plus(query)}"
    sp = YOUTUBE_RECENCY_SP.get(norm)
    if sp:
        return f"{base}&sp={sp}"
    return base


def parse_published_age_days(
    published_at: str | None, *, now: datetime | None = None
) -> float | None:
    """Parse relative English/Chinese strings, ISO dates, or RFC2822 dates into age in days."""
    if not published_at:
        return None
    raw = str(published_at).strip()
    if not raw or raw.lower() == "recent":
        return None

    ref_now = now or datetime.now(UTC)
    if ref_now.tzinfo is None:
        ref_now = ref_now.replace(tzinfo=UTC)

    lowered = raw.lower()
    if any(tok in lowered for tok in ("just now", "today")) or any(
        tok in raw for tok in ("剛剛", "刚刚", "今天", "今日")
    ):
        return 0.0
    if "yesterday" in lowered or any(tok in raw for tok in ("昨天", "昨日")):
        return 1.0

    # Relative Chinese dates e.g. "3 年前", "11 個月前", "2 星期前", "5 天前"
    zh_match = re.search(
        r"(\d+)\s*(?:個|个)?\s*(年|月|星期|週|周|天|日|小時|小时|分鐘|分钟|秒)\s*前",
        raw,
    )
    if zh_match:
        num = int(zh_match.group(1))
        unit = zh_match.group(2)
        if unit == "年":
            return float(num) * 365.0 + 1.0
        if unit == "月":
            return float(num) * 30.0
        if unit in ("星期", "週", "周"):
            return float(num) * 7.0
        if unit in ("天", "日"):
            return float(num)
        return 0.0

    # Relative English dates e.g. "2 years ago", "11 months ago", "Streamed 3 weeks ago"
    en_match = re.search(
        r"(\d+)\s*(years?|yrs?|y|months?|mos?|mo|weeks?|wks?|w|days?|d|hours?|hrs?|h|minutes?|mins?|m|seconds?|secs?|s)\s+ago\b",
        lowered,
    )
    if en_match:
        num = int(en_match.group(1))
        unit = en_match.group(2)
        if unit.startswith("y"):
            return float(num) * 365.0 + 1.0
        if unit.startswith("mo"):
            return float(num) * 30.0
        if unit.startswith("w"):
            return float(num) * 7.0
        if unit.startswith("d"):
            return float(num)
        return 0.0

    # ISO-8601 date or datetime
    iso_candidate = raw[:-1] + "+00:00" if raw.endswith("Z") else raw
    try:
        dt = datetime.fromisoformat(iso_candidate)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=UTC)
        return max(0.0, (ref_now - dt).total_seconds() / 86400.0)
    except ValueError:
        pass

    # Date-only prefix YYYY-MM-DD inside longer string
    date_match = re.search(r"\b(\d{4}-\d{2}-\d{2})\b", raw)
    if date_match:
        try:
            dt = datetime.fromisoformat(date_match.group(1)).replace(tzinfo=UTC)
            return max(0.0, (ref_now - dt).total_seconds() / 86400.0)
        except ValueError:
            pass

    # RFC 2822 pubDate
    try:
        dt = parsedate_to_datetime(raw)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=UTC)
        return max(0.0, (ref_now - dt).total_seconds() / 86400.0)
    except (TypeError, ValueError):
        pass

    return None


def is_within_recency_window(
    published_at: str | None,
    recency_window: str = "12m",
    *,
    now: datetime | None = None,
) -> bool:
    norm = normalize_recency_window(recency_window)
    if norm == "any":
        return True
    age_days = parse_published_age_days(published_at, now=now)
    if age_days is None:
        return True
    return age_days <= RECENCY_MAX_DAYS[norm]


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


_YT_INITIAL_DATA_ASSIGN_RE = re.compile(
    r"(?:var\s+|window\[['\"])?ytInitialData(?:['\"]\])?\s*=\s*"
)


def _decode_js_single_quoted_string(raw_escaped: str) -> str:
    """Decode JS single-quoted escapes (\\xNN, \\uXXXX, \\') without corrupting UTF-8 CJK."""
    out = bytearray()
    i = 0
    n = len(raw_escaped)
    simple_escapes = {
        "'": b"'",
        '"': b'"',
        "\\": b"\\",
        "/": b"/",
        "n": b"\n",
        "r": b"\r",
        "t": b"\t",
        "b": b"\b",
        "f": b"\f",
    }
    while i < n:
        ch = raw_escaped[i]
        if ch == "\\" and i + 1 < n:
            nxt = raw_escaped[i + 1]
            if nxt == "x" and i + 3 < n:
                try:
                    out.append(int(raw_escaped[i + 2 : i + 4], 16))
                    i += 4
                    continue
                except ValueError:
                    pass
            if nxt == "u" and i + 5 < n:
                try:
                    cp = int(raw_escaped[i + 2 : i + 6], 16)
                    if (
                        0xD800 <= cp <= 0xDBFF
                        and i + 11 < n
                        and raw_escaped[i + 6 : i + 8] == "\\u"
                    ):
                        try:
                            low = int(raw_escaped[i + 8 : i + 12], 16)
                            if 0xDC00 <= low <= 0xDFFF:
                                full_cp = 0x10000 + ((cp - 0xD800) << 10) + (low - 0xDC00)
                                out.extend(chr(full_cp).encode("utf-8"))
                                i += 12
                                continue
                        except ValueError:
                            pass
                    if 0xD800 <= cp <= 0xDFFF:
                        out.extend(b"\xef\xbf\xbd")
                    else:
                        out.extend(chr(cp).encode("utf-8"))
                    i += 6
                    continue
                except ValueError:
                    pass
            if nxt in simple_escapes:
                out.extend(simple_escapes[nxt])
                i += 2
                continue
            out.extend(nxt.encode("utf-8"))
            i += 2
            continue
        out.extend(ch.encode("utf-8"))
        i += 1
    return out.decode("utf-8", errors="replace")


def _extract_yt_initial_data(html: str) -> dict[str, Any] | None:
    if not html or not html.strip():
        return None
    selector = Selector(html)
    decoder = json.JSONDecoder()

    def _try_decode_at(text: str, pos: int) -> dict[str, Any] | None:
        n = len(text)
        while pos < n and text[pos].isspace():
            pos += 1
        if pos >= n:
            return None
        if text[pos] == "{":
            try:
                obj, _ = decoder.raw_decode(text, pos)
                if isinstance(obj, dict):
                    return obj
            except json.JSONDecodeError:
                return None
        if text.startswith("JSON.parse(", pos):
            inner_pos = pos + len("JSON.parse(")
            while inner_pos < n and text[inner_pos].isspace():
                inner_pos += 1
            if inner_pos < n and text[inner_pos] in ('"', "'"):
                quote_char = text[inner_pos]
                if quote_char == '"':
                    try:
                        decoded_str, _ = decoder.raw_decode(text, inner_pos)
                        if isinstance(decoded_str, str):
                            obj = json.loads(decoded_str)
                            if isinstance(obj, dict):
                                return obj
                    except json.JSONDecodeError:
                        return None
                else:
                    # Single-quoted JS string literal e.g. JSON.parse('\x7b...\x7d')
                    end_idx = inner_pos + 1
                    while end_idx < n:
                        ch = text[end_idx]
                        if ch == "\\" and end_idx + 1 < n:
                            end_idx += 2
                            continue
                        if ch == "'":
                            break
                        end_idx += 1
                    raw_escaped = text[inner_pos + 1 : end_idx]
                    try:
                        unescaped = _decode_js_single_quoted_string(raw_escaped)
                        obj = json.loads(unescaped)
                        if isinstance(obj, dict):
                            return obj
                    except Exception:
                        return None
        return None

    for el in selector.css("script#yt-initial-data"):
        raw = (el.text or "").strip()
        parsed = _try_decode_at(raw, 0)
        if parsed is not None:
            return parsed

    for script in selector.css("script"):
        text = script.text or ""
        if not text:
            continue
        for match in _YT_INITIAL_DATA_ASSIGN_RE.finditer(text):
            parsed = _try_decode_at(text, match.end())
            if parsed is not None:
                return parsed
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
    "tv",
    "channel",
    "login",
    "signup",
    "help",
    "support",
    "tos",
    "terms",
    "directory",
    "download",
    "developer",
    "developers",
    "business",
    "ads",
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


_EMAIL_RE = re.compile(
    r"(?<![A-Za-z0-9._%+-])"
    r"([A-Za-z0-9][A-Za-z0-9._%+-]{0,63}@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,24})"
    r"(?![A-Za-z0-9._%+-])"
)

_IGNORED_EMAIL_TLDS = {
    "png",
    "jpg",
    "jpeg",
    "webp",
    "gif",
    "svg",
    "ico",
    "bmp",
    "avif",
    "tiff",
    "tif",
    "js",
    "mjs",
    "cjs",
    "css",
    "scss",
    "map",
    "json",
    "xml",
    "woff",
    "woff2",
    "ttf",
    "otf",
    "eot",
    "mp4",
    "mp3",
    "wav",
    "webm",
    "mov",
    "avi",
    "pdf",
    "zip",
    "gz",
    "wasm",
}

_IGNORED_EMAIL_DOMAINS = (
    "example.com",
    "example.org",
    "example.net",
    "wixpress.com",
    "sentry.io",
    "localhost",
    "invalid",
)

_IGNORED_EMAIL_LOCAL_PREFIXES = (
    "noreply",
    "no-reply",
    "no_reply",
    "donotreply",
    "do-not-reply",
    "do_not_reply",
)

_KNOWN_VALID_TLDS = {
    "com",
    "net",
    "org",
    "edu",
    "gov",
    "mil",
    "int",
    "biz",
    "info",
    "name",
    "pro",
    "mobi",
    "coop",
    "aero",
    "jobs",
    "museum",
    "travel",
    "asia",
    "cat",
    "tel",
    "xyz",
    "club",
    "vip",
    "top",
    "win",
    "icu",
    "lol",
    "fun",
    "run",
    "bar",
    "pub",
    "ink",
    "art",
    "bio",
    "eco",
    "fit",
    "law",
    "tax",
    "vet",
    "pet",
    "car",
    "cars",
    "auto",
    "casa",
    "haus",
    "sale",
    "shop",
    "store",
    "boutique",
    "market",
    "deals",
    "gift",
    "gifts",
    "gold",
    "toys",
    "wine",
    "beer",
    "cafe",
    "coffee",
    "pizza",
    "menu",
    "food",
    "rest",
    "kitchen",
    "cooking",
    "recipes",
    "yoga",
    "golf",
    "bike",
    "ski",
    "surf",
    "team",
    "game",
    "games",
    "play",
    "live",
    "life",
    "love",
    "care",
    "help",
    "chat",
    "social",
    "blog",
    "news",
    "media",
    "press",
    "video",
    "film",
    "movie",
    "music",
    "band",
    "audio",
    "radio",
    "photo",
    "photos",
    "pics",
    "camera",
    "design",
    "studio",
    "agency",
    "works",
    "work",
    "world",
    "earth",
    "space",
    "cloud",
    "tech",
    "dev",
    "app",
    "web",
    "site",
    "online",
    "page",
    "link",
    "click",
    "host",
    "domains",
    "email",
    "codes",
    "code",
    "data",
    "ai",
    "io",
    "co",
    "me",
    "tv",
    "cc",
    "gg",
    "ly",
    "to",
    "fm",
    "sh",
    "ac",
    "im",
    "vc",
    "ws",
    "la",
    "so",
    "nu",
    "cx",
    "bz",
    "ag",
    "sc",
    "st",
    "tc",
    "vg",
    "ms",
    "gs",
    "dj",
    "hk",
    "uk",
    "tw",
    "sg",
    "jp",
    "kr",
    "cn",
    "mo",
    "my",
    "th",
    "vn",
    "ph",
    "id",
    "in",
    "au",
    "nz",
    "us",
    "ca",
    "mx",
    "br",
    "ar",
    "cl",
    "pe",
    "eu",
    "de",
    "fr",
    "es",
    "it",
    "nl",
    "be",
    "ch",
    "at",
    "se",
    "no",
    "dk",
    "fi",
    "ie",
    "pt",
    "pl",
    "cz",
    "gr",
    "hu",
    "ro",
    "ru",
    "ua",
    "tr",
    "il",
    "ae",
    "sa",
    "za",
    "ng",
    "ke",
    "eg",
    "company",
    "community",
    "compare",
    "computer",
    "comcast",
    "coach",
    "college",
    "cologne",
    "condos",
    "construction",
    "consulting",
    "contact",
    "contractors",
    "cool",
    "country",
    "coupons",
    "courses",
    "network",
    "organic",
    "education",
    "academy",
    "digital",
    "solutions",
}

_CAMEL_TLD_PREFIXES = tuple(
    sorted(
        (*_KNOWN_VALID_TLDS, *_IGNORED_EMAIL_TLDS),
        key=len,
        reverse=True,
    )
)

_LOWER_TLD_PREFIXES = tuple(
    sorted(
        (
            "company",
            "community",
            "computer",
            "consulting",
            "contact",
            "coffee",
            "codes",
            "network",
            "organic",
            "education",
            "agency",
            "studio",
            "media",
            "digital",
            "solutions",
            "com",
            "net",
            "org",
            "edu",
            "gov",
            "biz",
            "info",
            "hk",
            "uk",
            "io",
            "co",
            "tw",
            "sg",
            "jp",
            "kr",
            "cn",
            "tv",
            "cc",
            "xyz",
        ),
        key=len,
        reverse=True,
    )
)


def _truncate_tld_boundary(raw_last_label: str) -> str:
    """Strip unspaced trailing bio words (e.g. .comklook, .comIG, .hkBooking) at TLD boundary."""
    for tld in _CAMEL_TLD_PREFIXES:
        n = len(tld)
        if (
            len(raw_last_label) > n
            and raw_last_label[:n].lower() == tld
            and raw_last_label[n - 1].islower()
            and raw_last_label[n].isupper()
        ):
            return tld
    last_lower = raw_last_label.lower()
    if last_lower in _KNOWN_VALID_TLDS or last_lower in _IGNORED_EMAIL_TLDS:
        return last_lower
    for tld in _LOWER_TLD_PREFIXES:
        if len(last_lower) > len(tld) and last_lower.startswith(tld):
            return tld
    return last_lower


def extract_public_emails(text: str) -> list[str]:
    """Extract deduplicated public business contact emails, filtering static/placeholder noise."""
    if not text or not isinstance(text, str):
        return []
    decoded = html_unescape(unquote(text))
    decoded = re.sub(r"\\[nrt]", " ", decoded)
    decoded = re.sub(r"\\u0040", "@", decoded, flags=re.IGNORECASE)
    decoded = re.sub(r"\\u00(?:3c|3e|26|2f)", " ", decoded, flags=re.IGNORECASE)

    found: list[str] = []
    seen: set[str] = set()
    for match in _EMAIL_RE.finditer(decoded):
        raw_email = match.group(1).strip()
        if not raw_email or ".." in raw_email or "@" not in raw_email:
            continue
        raw_local, raw_domain = raw_email.split("@", 1)
        raw_labels = raw_domain.split(".")
        if len(raw_labels) < 2:
            continue
        truncated_last = _truncate_tld_boundary(raw_labels[-1])
        labels = [lbl.lower() for lbl in raw_labels[:-1]] + [truncated_last]
        local_part = raw_local.lower()
        domain = ".".join(labels)
        email = f"{local_part}@{domain}"
        if len(email) > 160:
            continue
        if (
            not local_part
            or local_part.startswith(".")
            or local_part.endswith(".")
            or local_part.startswith(_IGNORED_EMAIL_LOCAL_PREFIXES)
        ):
            continue
        if domain.startswith(".") or domain.startswith("-") or ".-" in domain or "-." in domain:
            continue
        if labels[-1] in _IGNORED_EMAIL_TLDS:
            continue
        if re.fullmatch(r"\d+(?:\.\d+)?x", labels[0]) or domain.startswith(
            ("1x-", "1x_", "2x-", "2x_", "3x-", "3x_")
        ):
            continue
        if any(domain == d or domain.endswith(f".{d}") for d in _IGNORED_EMAIL_DOMAINS):
            continue
        if email not in seen:
            seen.add(email)
            found.append(email)
    return found


def _merge_contact_emails(existing: Any, new_emails: list[str]) -> list[str]:
    merged: list[str] = []
    seen: set[str] = set()
    for raw in [*(existing if isinstance(existing, list) else []), *new_emails]:
        if not isinstance(raw, str):
            continue
        cleaned = raw.strip().lower()
        if cleaned and cleaned not in seen:
            seen.add(cleaned)
            merged.append(cleaned)
    return merged


def _canonical_social_url(platform_key: str, handle: str) -> str:
    clean_handle = handle.lstrip("@").strip("/")
    if platform_key == "instagram":
        return f"https://www.instagram.com/{clean_handle}/"
    if platform_key == "threads":
        return f"https://www.threads.net/@{clean_handle}"
    return f"https://x.com/{clean_handle}"


def _extract_channel_id_from_html(html: str, channel_url: str | None = None) -> str | None:
    if channel_url:
        m_url = re.search(r"/channel/(UC[A-Za-z0-9_-]{20,})", channel_url)
        if m_url:
            return m_url.group(1)
    if not html:
        return None
    for pat in (
        r'feeds/videos\.xml\?channel_id=(UC[A-Za-z0-9_-]{20,})',
        r'"externalId"\s*:\s*"(UC[A-Za-z0-9_-]{20,})"',
        r'"channelId"\s*:\s*"(UC[A-Za-z0-9_-]{20,})"',
        r'itemprop="identifier"[^>]+content="(UC[A-Za-z0-9_-]{20,})"',
        r"https?://www\.youtube\.com/channel/(UC[A-Za-z0-9_-]{20,})",
    ):
        m = re.search(pat, html)
        if m:
            return m.group(1)
    return None


def _is_wall_response(status_code: int, final_url: str, body_sample: str) -> bool:
    url_lower = final_url.lower()
    if status_code in (401, 403, 429):
        return True
    if any(
        marker in url_lower
        for marker in ("/accounts/login", "/login", "/i/flow/login", "/challenge", "/checkpoint")
    ):
        return True
    lowered = body_sample.lower()
    return any(
        marker in lowered
        for marker in (
            "anomaly-modal",
            "challenge-form",
            "bots use duckduckgo",
            "verify you are human",
            "g-recaptcha",
            "cf-turnstile",
            "hcaptcha",
        )
    )


def is_search_wall_blocked(status_code: int, final_url: str, html_text: str) -> bool:
    if status_code in (401, 403, 429):
        return True
    if _is_wall_response(status_code, final_url, html_text[:6000]):
        sel = Selector(html_text)
        if not sel.css("a.result__a"):
            return True
    return False


def _with_http_client(
    http_client: httpx.Client | None,
    proxy_url: str | None,
    timeout: float,
    fn: Any,
) -> Any:
    if http_client is not None:
        return fn(http_client)
    kwargs: dict[str, Any] = {
        "headers": YOUTUBE_HEADERS,
        "follow_redirects": True,
        "timeout": timeout,
    }
    if proxy_url:
        kwargs["proxy"] = proxy_url
    with httpx.Client(**kwargs) as client:
        return fn(client)


def _fetch_channel_social_links(
    channel_url: str,
    *,
    proxy_url: str | None = None,
    timeout: float = 3.5,
    http_client: httpx.Client | None = None,
) -> dict[str, Any]:
    about_url = (
        channel_url
        if channel_url.rstrip("/").endswith("/about")
        else f"{channel_url.rstrip('/')}/about"
    )

    def _get(client: httpx.Client) -> dict[str, Any]:
        resp = client.get(about_url, timeout=timeout)
        if resp.status_code != 200 and about_url != channel_url:
            resp = client.get(channel_url, timeout=timeout)
        if resp.status_code != 200 or _is_wall_response(
            resp.status_code, str(resp.url), resp.text[:4000]
        ):
            return {"links": {}, "emails": [], "status": "unavailable", "channel_id": None}
        links = extract_social_links(resp.text, channel_url)
        emails = extract_public_emails(resp.text)
        cid = _extract_channel_id_from_html(resp.text, channel_url)
        return {
            "links": {k: v for k, v in links.items() if k != "youtube"},
            "emails": emails,
            "status": "channel_linked" if len(links) > 1 else "youtube_only",
            "channel_id": cid,
        }

    try:
        return _with_http_client(http_client, proxy_url, timeout, _get)
    except Exception:
        return {"links": {}, "emails": [], "status": "timeout", "channel_id": None}


def _fetch_public_social_og(
    url: str,
    *,
    proxy_url: str | None = None,
    timeout: float = 2.5,
    http_client: httpx.Client | None = None,
) -> dict[str, str]:
    def _get(client: httpx.Client) -> dict[str, str]:
        resp = client.get(url, timeout=timeout, follow_redirects=True)
        loc = str(resp.headers.get("location") or "")
        final_url = f"{resp.url} {loc}".lower()
        if _is_wall_response(resp.status_code, final_url, resp.text[:4000]):
            return {"status": "login_walled"}
        if resp.status_code != 200:
            return {"status": f"http_{resp.status_code}"}
        if not resp.text or not resp.text.strip():
            return {"status": "channel_linked"}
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
        result: dict[str, str] = {
            "status": "public_metadata",
            "title": og_title,
            "snippet": og_desc,
        }
        for _, pat in SOCIAL_URL_PATTERNS:
            m = pat.search(url)
            if m:
                result["handle"] = f"@{m.group(1).lstrip('@')}"
                break
        return result

    try:
        return _with_http_client(http_client, proxy_url, timeout, _get)
    except Exception:
        return {"status": "channel_linked"}


def enrich_public_social_links(
    records: list[AcceptedRecord],
    *,
    proxy_url: str | None = None,
    timeout_s: float = 7.0,
    max_channels: int = 25,
    max_og_probes: int = 10,
    http_client: httpx.Client | None = None,
) -> dict[str, int]:
    """Enrich top YouTube creator records with real public IG/Threads/X links & OG snippets."""
    channels: dict[str, list[AcceptedRecord]] = {}
    for rec in records:
        if rec.payload.get("platform") != "YouTube":
            continue
        ch = rec.payload.get("channel_url")
        if isinstance(ch, str) and ch.startswith(("http://", "https://")):
            channels.setdefault(ch, []).append(rec)

    top_channels = list(channels.keys())[:max_channels]
    if not top_channels:
        return {"channels_checked": 0, "links_found": 0, "public_og": 0}

    links_found = 0
    public_og = 0
    executor = concurrent.futures.ThreadPoolExecutor(max_workers=min(8, len(top_channels)))
    try:
        fut_to_ch = {
            executor.submit(
                _fetch_channel_social_links, ch, proxy_url=proxy_url, http_client=http_client
            ): ch
            for ch in top_channels
        }
        done, _ = concurrent.futures.wait(fut_to_ch.keys(), timeout=max(1.5, timeout_s * 0.65))
        discovered_profiles: list[tuple[str, str, str]] = []
        for fut, ch in fut_to_ch.items():
            if fut not in done:
                continue
            try:
                res = fut.result()
            except Exception:
                continue
            found_links: dict[str, str] = res.get("links") or {}
            found_emails: list[str] = res.get("emails") or []
            found_cid: str | None = res.get("channel_id")
            if found_cid or found_emails:
                for rec in channels.get(ch, []):
                    payload = dict(rec.payload)
                    changed = False
                    if found_cid and not payload.get("channel_id"):
                        payload["channel_id"] = found_cid
                        changed = True
                    if found_emails:
                        payload["contact_emails"] = _merge_contact_emails(
                            payload.get("contact_emails"), found_emails
                        )
                        changed = True
                    if changed:
                        rec.payload = payload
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
                if len(discovered_profiles) < max_og_probes:
                    discovered_profiles.append((ch, plat, url))

        if discovered_profiles:
            og_futs = {
                executor.submit(
                    _fetch_public_social_og, url, proxy_url=proxy_url, http_client=http_client
                ): (ch, plat, url)
                for ch, plat, url in discovered_profiles
            }
            done_og, _ = concurrent.futures.wait(og_futs.keys(), timeout=3.0)
            for fut in done_og:
                ch, plat, url = og_futs[fut]
                try:
                    og = fut.result()
                except Exception:
                    continue
                if og.get("status") == "public_metadata":
                    public_og += 1
                og_emails = (
                    extract_public_emails(og.get("snippet") or "")
                    if og.get("status") == "public_metadata"
                    else []
                )
                for rec in channels.get(ch, []):
                    payload = dict(rec.payload)
                    profiles = dict(payload.get("social_profiles") or {})
                    profiles[plat] = {"url": url, **og}
                    payload["social_profiles"] = profiles
                    if og.get("status") in ("public_metadata", "login_walled"):
                        payload["social_enrichment_status"] = og["status"]
                    if og_emails:
                        payload["contact_emails"] = _merge_contact_emails(
                            payload.get("contact_emails"), og_emails
                        )
                    rec.payload = payload
    finally:
        executor.shutdown(wait=False, cancel_futures=True)

    return {
        "channels_checked": len(top_channels),
        "links_found": links_found,
        "public_og": public_og,
    }


def _local_tag(tag: str) -> str:
    return tag.rsplit("}", 1)[-1]


def _find_local_text(elem: ET.Element, target_names: tuple[str, ...]) -> str:
    for node in elem.iter():
        if _local_tag(node.tag) in target_names and node.text and node.text.strip():
            return node.text.strip()
    return ""


def parse_youtube_channel_rss_xml(
    xml_text: str,
    *,
    limit: int = 15,
    recency_window: str = "any",
    now: datetime | None = None,
) -> list[dict[str, Any]]:
    """Parse official YouTube Channel Atom feed XML (feeds/videos.xml?channel_id=...)."""
    try:
        root = ET.fromstring(xml_text)
    except ET.ParseError:
        return []

    videos: list[dict[str, Any]] = []
    entries = [el for el in root if _local_tag(el.tag) == "entry"]
    for entry in entries:
        if len(videos) >= limit:
            break
        video_id = _find_local_text(entry, ("videoId",))
        title = _find_local_text(entry, ("title",))
        published_at = _find_local_text(entry, ("published", "updated"))
        if not is_within_recency_window(published_at, recency_window, now=now):
            continue

        link_href = ""
        views: int | None = None
        for node in entry.iter():
            ltag = _local_tag(node.tag)
            if ltag == "link" and not link_href:
                rel = node.attrib.get("rel", "alternate")
                href = (node.attrib.get("href") or "").strip()
                if rel == "alternate" and href:
                    link_href = href
            elif ltag == "statistics" and views is None:
                raw_views = node.attrib.get("views")
                if raw_views and raw_views.isdigit():
                    views = int(raw_views)

        if not link_href and video_id:
            link_href = f"https://www.youtube.com/watch?v={video_id}"
        if not title or not link_href:
            continue

        desc = _find_local_text(entry, ("description",))
        desc_links = extract_social_links(desc) if desc else {}
        desc_emails = extract_public_emails(desc) if desc else []
        videos.append(
            {
                "video_id": video_id or None,
                "title": title,
                "url": link_href,
                "views": views,
                "published_at": published_at or None,
                "social_links": desc_links,
                "contact_emails": desc_emails,
            }
        )
    return videos


def _fetch_channel_rss_feed(
    channel_id: str,
    *,
    recency_window: str = "12m",
    proxy_url: str | None = None,
    timeout: float = 3.2,
    http_client: httpx.Client | None = None,
    now: datetime | None = None,
) -> list[dict[str, Any]]:
    rss_url = YOUTUBE_CHANNEL_RSS_URL.format(channel_id=channel_id)

    def _get(client: httpx.Client) -> list[dict[str, Any]]:
        resp = client.get(rss_url, timeout=timeout)
        if resp.status_code != 200:
            return []
        return parse_youtube_channel_rss_xml(
            resp.text, limit=15, recency_window=recency_window, now=now
        )

    try:
        return _with_http_client(http_client, proxy_url, timeout, _get)
    except Exception:
        return []


def enrich_youtube_channel_rss(
    records: list[AcceptedRecord],
    *,
    recency_window: str = "12m",
    max_channels: int = 15,
    timeout_s: float = 4.0,
    proxy_url: str | None = None,
    http_client: httpx.Client | None = None,
    now: datetime | None = None,
) -> dict[str, int]:
    """Fetch official YouTube Channel RSS feeds to populate 5-15 recent videos & median views."""
    by_channel: dict[str, list[AcceptedRecord]] = {}
    for rec in records:
        if rec.payload.get("platform") != "YouTube":
            continue
        cid = str(rec.payload.get("channel_id") or "").strip()
        if not cid and isinstance(rec.payload.get("channel_url"), str):
            m = re.search(r"/channel/(UC[A-Za-z0-9_-]{20,})", rec.payload["channel_url"])
            if m:
                cid = m.group(1)
        if cid.startswith("UC"):
            by_channel.setdefault(cid, []).append(rec)

    target_cids = list(by_channel.keys())[:max_channels]
    if not target_cids:
        return {"channels_checked": 0, "channels_enriched": 0, "videos_populated": 0}

    bounded_timeout = min(max(1.0, timeout_s), 4.0)
    per_req_timeout = min(3.2, bounded_timeout)
    channels_enriched = 0
    videos_populated = 0

    executor = concurrent.futures.ThreadPoolExecutor(max_workers=min(6, len(target_cids)))
    try:
        futs = {
            executor.submit(
                _fetch_channel_rss_feed,
                cid,
                recency_window=recency_window,
                proxy_url=proxy_url,
                timeout=per_req_timeout,
                http_client=http_client,
                now=now,
            ): cid
            for cid in target_cids
        }
        done, _ = concurrent.futures.wait(futs.keys(), timeout=bounded_timeout)
        for fut in done:
            cid = futs[fut]
            try:
                rss_videos = fut.result()
            except Exception:
                continue
            if not rss_videos:
                continue
            channels_enriched += 1
            videos_populated += len(rss_videos)

            rss_by_url: dict[str, dict[str, Any]] = {v["url"]: v for v in rss_videos}
            channel_records = by_channel.get(cid, [])

            # Merge RSS videos with already-scraped videos for this channel, deduplicated by URL
            merged_by_url: dict[str, dict[str, Any]] = {}
            extra_social: dict[str, str] = {}
            extra_emails: list[str] = []
            for v in rss_videos:
                for sk, sv in (v.get("social_links") or {}).items():
                    if sv and sk not in extra_social:
                        extra_social[sk] = sv
                if v.get("contact_emails"):
                    extra_emails = _merge_contact_emails(extra_emails, v["contact_emails"])
                merged_by_url[v["url"]] = {
                    "title": v["title"],
                    "url": v["url"],
                    "views": v["views"],
                    "published_at": v["published_at"],
                }
            for rec in channel_records:
                if rec.url not in merged_by_url:
                    merged_by_url[rec.url] = {
                        "title": str(rec.payload.get("title") or ""),
                        "url": rec.url,
                        "views": rec.payload.get("views"),
                        "published_at": rec.payload.get("published_at"),
                    }

            merged_videos = list(merged_by_url.values())[:15]
            view_samples = [v["views"] for v in merged_videos if isinstance(v.get("views"), int)]
            median_views = int(statistics.median(view_samples)) if view_samples else None
            latest_iso = next(
                (v["published_at"] for v in rss_videos if v.get("published_at")), None
            )

            for rec in channel_records:
                payload = dict(rec.payload)
                payload["channel_id"] = cid
                payload["recent_videos"] = merged_videos
                payload["recent_video_count"] = len(merged_videos)
                payload["median_views"] = median_views
                if latest_iso:
                    payload["latest_published_at"] = latest_iso
                matched_rss = rss_by_url.get(rec.url)
                if matched_rss:
                    if matched_rss.get("published_at"):
                        payload["published_at"] = matched_rss["published_at"]
                    if isinstance(matched_rss.get("views"), int) and payload.get("views") is None:
                        payload["views"] = matched_rss["views"]
                if extra_social:
                    social = dict(payload.get("social_links") or {})
                    for sk, sv in extra_social.items():
                        social.setdefault(sk, sv)
                    payload["social_links"] = social
                if extra_emails:
                    payload["contact_emails"] = _merge_contact_emails(
                        payload.get("contact_emails"), extra_emails
                    )
                rec.payload = payload
    finally:
        executor.shutdown(wait=False, cancel_futures=True)

    return {
        "channels_checked": len(target_cids),
        "channels_enriched": channels_enriched,
        "videos_populated": videos_populated,
    }


def parse_youtube_search_html(
    html: str,
    *,
    limit: int = 12,
    recency_window: str = "any",
    now: datetime | None = None,
) -> list[dict[str, Any]]:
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
                    channel_id: str | None = None
                    if owner_runs and isinstance(owner_runs[0], dict):
                        browse = (
                            owner_runs[0].get("navigationEndpoint", {}).get("browseEndpoint", {})
                        )
                        canon = str(browse.get("canonicalBaseUrl") or "").strip()
                        bid = str(browse.get("browseId") or "").strip()
                        if bid.startswith("UC"):
                            channel_id = bid
                        if canon.startswith("/"):
                            channel_url = f"https://www.youtube.com{canon}"
                        elif bid.startswith("UC"):
                            channel_url = f"https://www.youtube.com/channel/{bid}"

                    if not channel_id:
                        thumb_browse = (
                            vr.get("channelThumbnailSupportedRenderers", {})
                            .get("channelThumbnailWithLinkRenderer", {})
                            .get("navigationEndpoint", {})
                            .get("browseEndpoint", {})
                        )
                        t_bid = str(thumb_browse.get("browseId") or "").strip()
                        if t_bid.startswith("UC"):
                            channel_id = t_bid
                            if not channel_url:
                                channel_url = f"https://www.youtube.com/channel/{t_bid}"

                    snippet_parts: list[str] = []
                    for snip in vr.get("detailedMetadataSnippets") or []:
                        runs = snip.get("snippetText", {}).get("runs", [])
                        snippet_parts.append("".join(r.get("text", "") for r in runs))
                    desc_runs = vr.get("descriptionSnippet", {}).get("runs", [])
                    if desc_runs:
                        snippet_parts.append("".join(r.get("text", "") for r in desc_runs))
                    snippet_text = " ".join(snippet_parts)
                    social_links = extract_social_links(snippet_text, channel_url)
                    contact_emails = extract_public_emails(snippet_text)

                    views_text = vr.get("viewCountText", {}).get("simpleText") or "".join(
                        r.get("text", "") for r in vr.get("viewCountText", {}).get("runs", [])
                    )
                    published_text = vr.get("publishedTimeText", {}).get("simpleText", "")
                    length_text = vr.get("lengthText", {}).get("simpleText", "")
                    if title and creator:
                        seen_ids.add(vid)
                        if is_within_recency_window(published_text, recency_window, now=now):
                            results.append(
                                {
                                    "title": title,
                                    "creator": creator,
                                    "channel_id": channel_id,
                                    "channel_url": channel_url,
                                    "social_links": social_links,
                                    "contact_emails": contact_emails,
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


def _unwrap_ddg_href(raw_href: str) -> str:
    href = (raw_href or "").strip()
    if not href:
        return ""
    if href.startswith("//"):
        href = f"https:{href}"
    parsed = urlparse(href)
    if "duckduckgo.com" in parsed.netloc and parsed.path.startswith("/l/"):
        qs = parse_qs(parsed.query)
        uddg = qs.get("uddg")
        if uddg and uddg[0]:
            return unquote(uddg[0])
    return href


def _extract_ddg_creator_name(title: str, handle: str) -> str:
    cleaned = title.strip()
    for sep in ("(@", "•", "|", " - ", " on X", " on Instagram", " on Threads"):
        if sep in cleaned:
            candidate = cleaned.split(sep, 1)[0].strip()
            if candidate:
                return candidate[:80]
    return cleaned[:80] if cleaned else f"@{handle}"


def parse_duckduckgo_html(
    html_text: str,
    *,
    platform_filter: str | None = None,
    limit: int = 8,
) -> list[dict[str, Any]]:
    """Parse DuckDuckGo public HTML results for IG / Threads / X creator profiles."""
    if not html_text:
        return []
    sel = Selector(html_text)
    results: list[dict[str, Any]] = []
    seen_urls: set[str] = set()

    blocks = sel.css("div.result") or sel.css("div.results_links")
    if not blocks:
        blocks = sel.css("a.result__a")

    for block in blocks:
        if len(results) >= limit:
            break
        if hasattr(block, "tag") and block.tag == "a":
            anchor = block
            snippet_el = None
        else:
            anchors = block.css("a.result__a")
            if not anchors:
                continue
            anchor = anchors[0]
            snippets = block.css("a.result__snippet") or block.css("div.result__snippet")
            snippet_el = snippets[0] if snippets else None

        raw_href = anchor.attrib.get("href") or ""
        target_url = _unwrap_ddg_href(raw_href)
        if not target_url.startswith(("http://", "https://")):
            continue

        matched_plat_key: str | None = None
        matched_handle: str | None = None
        for plat_key, pattern in SOCIAL_URL_PATTERNS:
            m = pattern.search(target_url)
            if m:
                handle = m.group(1).strip("._/")
                if handle and handle.lower() not in _IGNORED_SOCIAL_HANDLES:
                    matched_plat_key = plat_key
                    matched_handle = handle
                break

        if not matched_plat_key or not matched_handle:
            continue

        plat_name = (
            "Instagram"
            if matched_plat_key == "instagram"
            else ("Threads" if matched_plat_key == "threads" else "X")
        )
        if platform_filter and plat_name != platform_filter:
            continue

        profile_url = _canonical_social_url(matched_plat_key, matched_handle)
        if profile_url in seen_urls:
            continue
        seen_urls.add(profile_url)

        raw_title = (
            anchor.get_all_text() if hasattr(anchor, "get_all_text") else (anchor.text or "")
        )
        title = " ".join(raw_title.split()).strip()
        raw_snippet = (
            (
                snippet_el.get_all_text()
                if hasattr(snippet_el, "get_all_text")
                else (snippet_el.text or "")
            )
            if snippet_el is not None
            else ""
        )
        snippet = " ".join(raw_snippet.split()).strip()
        if not title:
            title = f"@{matched_handle} ({plat_name})"
        creator = _extract_ddg_creator_name(title, matched_handle)
        handle_str = f"@{matched_handle.lstrip('@')}"

        results.append(
            {
                "title": title,
                "creator": creator,
                "handle": handle_str,
                "channel_url": profile_url,
                "views": None,
                "published_at": datetime.now(UTC).strftime("%Y-%m-%d"),
                "platform": plat_name,
                "url": profile_url,
                "summary": snippet[:260] if snippet else f"{plat_name} public profile {handle_str}",
                "snippet": snippet[:260],
                "social_links": {matched_plat_key: profile_url},
                "social_profiles": {
                    matched_plat_key: {
                        "url": profile_url,
                        "handle": handle_str,
                        "title": title[:160],
                        "snippet": snippet[:260],
                        "status": "public_metadata",
                    }
                },
                "social_enrichment_status": "public_metadata",
            }
        )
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


def _parse_iso_duration(iso_dur: str) -> str:
    m = re.match(r"PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?", (iso_dur or "").strip())
    if not m:
        return ""
    hours = int(m.group(1) or 0)
    minutes = int(m.group(2) or 0)
    seconds = int(m.group(3) or 0)
    if hours > 0:
        return f"{hours}:{minutes:02d}:{seconds:02d}"
    return f"{minutes}:{seconds:02d}"


def _redact_api_key(text: str, api_key: str) -> str:
    if not api_key:
        return text
    return text.replace(api_key, "***REDACTED***")


def fetch_youtube_api_v3(
    client: httpx.Client,
    *,
    query: str,
    api_key: str,
    max_results: int = 25,
    is_cantonese: bool = True,
    recency_window: str = "12m",
    now: datetime | None = None,
) -> tuple[list[dict[str, Any]], list[tuple[str, int, bytes]]]:
    """Query YouTube Data API v3 search + videos endpoints cleanly when YOUTUBE_API_KEY is set."""
    norm = normalize_recency_window(recency_window)
    ref_now = now or datetime.now(UTC)
    if ref_now.tzinfo is None:
        ref_now = ref_now.replace(tzinfo=UTC)

    search_params: dict[str, Any] = {
        "part": "snippet",
        "type": "video",
        "q": query,
        "maxResults": max(1, min(max_results, 50)),
        "regionCode": "HK",
        "relevanceLanguage": "zh-Hant" if is_cantonese else "en",
        "key": api_key,
    }
    if norm in RECENCY_MAX_DAYS:
        cutoff = ref_now - timedelta(days=int(RECENCY_MAX_DAYS[norm]))
        search_params["publishedAfter"] = cutoff.strftime("%Y-%m-%dT%H:%M:%SZ")

    evidences: list[tuple[str, int, bytes]] = []
    search_resp = client.get(YOUTUBE_API_SEARCH_URL, params=search_params)
    evidences.append(
        (
            _redact_api_key(str(search_resp.url), api_key),
            search_resp.status_code,
            search_resp.content,
        )
    )
    if search_resp.status_code != 200:
        return [], evidences

    search_data = search_resp.json()
    video_ids: list[str] = []
    for item in search_data.get("items") or []:
        vid = (item.get("id") or {}).get("videoId")
        if isinstance(vid, str) and vid and vid not in video_ids:
            video_ids.append(vid)
    if not video_ids:
        return [], evidences

    videos_resp = client.get(
        YOUTUBE_API_VIDEOS_URL,
        params={
            "part": "snippet,statistics,contentDetails",
            "id": ",".join(video_ids[:50]),
            "key": api_key,
        },
    )
    evidences.append(
        (
            _redact_api_key(str(videos_resp.url), api_key),
            videos_resp.status_code,
            videos_resp.content,
        )
    )
    if videos_resp.status_code != 200:
        return [], evidences

    items: list[dict[str, Any]] = []
    for v in videos_resp.json().get("items") or []:
        vid = str(v.get("id") or "").strip()
        snip = v.get("snippet") or {}
        stats = v.get("statistics") or {}
        details = v.get("contentDetails") or {}
        title = str(snip.get("title") or "").strip()
        creator = str(snip.get("channelTitle") or "").strip()
        channel_id = str(snip.get("channelId") or "").strip() or None
        published_at = str(snip.get("publishedAt") or "").strip()
        if not vid or not title or not creator:
            continue
        if not is_within_recency_window(published_at, norm, now=ref_now):
            continue
        channel_url = f"https://www.youtube.com/channel/{channel_id}" if channel_id else None
        raw_views = stats.get("viewCount")
        views = (
            int(raw_views)
            if isinstance(raw_views, (int, str)) and str(raw_views).isdigit()
            else None
        )
        duration = _parse_iso_duration(str(details.get("duration") or ""))
        desc = str(snip.get("description") or "")
        social_links = extract_social_links(desc, channel_url)
        contact_emails = extract_public_emails(desc)
        items.append(
            {
                "title": title,
                "creator": creator,
                "channel_id": channel_id,
                "channel_url": channel_url,
                "social_links": social_links,
                "contact_emails": contact_emails,
                "views": views,
                "views_raw": str(views) if views is not None else "",
                "published_at": published_at or ref_now.strftime("%Y-%m-%d"),
                "duration": duration,
                "platform": "YouTube",
                "url": f"https://www.youtube.com/watch?v={vid}",
                "summary": (
                    f"YouTube Data API ({duration or 'video'}) · "
                    f"{published_at[:10] if published_at else 'recent'}"
                ),
            }
        )
    return items, evidences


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
    recency_window: str = "12m",
    enrich_channel_rss: bool = True,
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
        lease_expires_at=utcnow() + timedelta(minutes=5),
    )
    db.add(job)
    db.commit()
    db.refresh(job)

    norm_recency = normalize_recency_window(recency_window)
    base_kw = keyword.strip()
    is_cantonese = language.lower() == "cantonese"
    query_suffix = " 香港" if is_cantonese and "香港" not in base_kw else ""
    search_query = f"{base_kw}{query_suffix}".strip()

    if http_client is not None:
        yt_queries = [
            (
                search_query,
                youtube_search_url(search_query, recency_window=norm_recency),
            )
        ]
    else:
        q2 = f"{base_kw} 香港 推介 實測" if is_cantonese else f"{base_kw} hong kong review"
        q3 = f"{base_kw} 香港 開箱 評測" if is_cantonese else f"{base_kw} hong kong vlog"
        yt_queries = [
            (
                search_query,
                youtube_search_url(search_query, recency_window=norm_recency),
            ),
            (
                q2,
                youtube_search_url(q2, recency_window=norm_recency),
            ),
            (
                q3,
                youtube_search_url(q3, recency_window=norm_recency),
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
        f"({len(yt_queries)} YouTube waves + HK News, recency={norm_recency}, sector: {sector})",
        details={
            "keyword": search_query,
            "sector": sector,
            "recency_window": norm_recency,
            "proxy": proxy_url or "direct",
        },
    )

    owns_client = http_client is None
    client_kwargs: dict[str, Any] = {
        "headers": YOUTUBE_HEADERS,
        "follow_redirects": True,
        "timeout": 12.0,
    }
    if proxy_url:
        client_kwargs["proxy"] = proxy_url
    client: httpx.Client | None = None
    accepted_rows: list[AcceptedRecord] = []
    seen_keys: set[str] = set()
    yt_cap = max(1, min(max_youtube_items, 80))
    yt_collected = 0
    api_key = settings.youtube_api_key.strip()

    def _persist_items(
        items: list[dict[str, Any]], ev_id: str, kw_label: str, *, count_yt: bool
    ) -> int:
        nonlocal yt_collected
        added = 0
        for item in items:
            if count_yt and yt_collected >= yt_cap:
                break
            item["query_keyword"] = kw_label
            item["sector"] = sector
            item["recency_window"] = norm_recency
            dedup_key = hashlib.sha256(item["url"].encode("utf-8")).hexdigest()
            if dedup_key in seen_keys:
                job.duplicate_count += 1
                continue
            seen_keys.add(dedup_key)
            rec = AcceptedRecord(
                job_id=job.id,
                raw_evidence_id=ev_id,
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
            if count_yt:
                yt_collected += 1
            added += 1
        return added

    def _save_raw_evidence(url: str, http_status: int, content_bytes: bytes) -> str:
        ev = RawEvidence(
            job_id=job.id,
            url=url,
            http_status=http_status,
            content_hash=hashlib.sha256(content_bytes).hexdigest(),
            storage_path="",
            byte_size=len(content_bytes),
            captured_at=utcnow(),
        )
        db.add(ev)
        db.flush()
        ev.storage_path = save_capture_bytes(job.id, ev.id, content_bytes)
        job.pages_fetched += 1
        return ev.id

    def _fetch_youtube_wave(
        wave_idx: int, wave_query: str, yt_url: str, *, per_wave_timeout: float = 8.0
    ) -> tuple[int, str, str, int, bytes, list[dict[str, Any]], int, Exception | None]:
        t0 = time.perf_counter()
        try:
            if http_client is not None:
                resp = http_client.get(yt_url, timeout=per_wave_timeout)
            else:
                wave_kwargs = {**client_kwargs, "timeout": per_wave_timeout}
                wave_client = httpx.Client(**wave_kwargs)
                try:
                    resp = wave_client.get(yt_url, timeout=per_wave_timeout)
                finally:
                    wave_client.close()
            yt_ms = int((time.perf_counter() - t0) * 1000)
            if resp.status_code != 200:
                return wave_idx, wave_query, str(resp.url), resp.status_code, b"", [], yt_ms, None
            content_bytes = resp.content
            parsed_items = parse_youtube_search_html(
                resp.text,
                limit=min(30, yt_cap),
                recency_window=norm_recency,
            )
            return (
                wave_idx,
                wave_query,
                str(resp.url),
                resp.status_code,
                content_bytes,
                parsed_items,
                yt_ms,
                None,
            )
        except Exception as exc:
            yt_ms = int((time.perf_counter() - t0) * 1000)
            return wave_idx, wave_query, yt_url, 0, b"", [], yt_ms, exc

    try:
        client = http_client or httpx.Client(**client_kwargs)
        # 1a. Optional YouTube Data API v3 when YOUTUBE_API_KEY is configured
        used_yt_api = False
        if api_key:
            try:
                api_items, api_evs = fetch_youtube_api_v3(
                    client,
                    query=search_query,
                    api_key=api_key,
                    max_results=min(25, yt_cap),
                    is_cantonese=is_cantonese,
                    recency_window=norm_recency,
                )
                last_ev_id: str | None = None
                for ev_url, ev_status, ev_bytes in api_evs:
                    last_ev_id = _save_raw_evidence(ev_url, ev_status, ev_bytes)
                if api_items and last_ev_id:
                    added_api = _persist_items(api_items, last_ev_id, base_kw, count_yt=True)
                    db.commit()
                    used_yt_api = added_api > 0
                    log_event(
                        db,
                        job.id,
                        "parsing",
                        f"YouTube Data API v3 returned {added_api} recent videos",
                        details={"source": "youtube_api_v3", "count": added_api},
                    )
                else:
                    db.commit()
                    log_event(
                        db,
                        job.id,
                        "fetching",
                        "YouTube Data API v3 returned no usable items; "
                        "falling back to public scraper",
                        level="warning",
                    )
            except Exception as exc:
                safe_msg = _redact_api_key(str(exc), api_key)
                log_event(
                    db,
                    job.id,
                    "fetching",
                    f"YouTube Data API v3 fallback triggered: {safe_msg}",
                    level="warning",
                )

        # 1b. Scrape real YouTube public search pages (parallel waves when API unset/fallback)
        if not used_yt_api and yt_queries:
            wave_results: dict[
                int, tuple[int, str, str, int, bytes, list[dict[str, Any]], int, Exception | None]
            ] = {}
            if len(yt_queries) == 1:
                w_idx, w_q, w_url = 1, yt_queries[0][0], yt_queries[0][1]
                log_event(
                    db,
                    job.id,
                    "fetching",
                    f"Wave {w_idx}/1: Scrapling fetching YouTube '{w_q}'",
                )
                wave_results[1] = _fetch_youtube_wave(w_idx, w_q, w_url)
            else:
                for wave_idx, (wave_query, _) in enumerate(yt_queries, start=1):
                    log_event(
                        db,
                        job.id,
                        "fetching",
                        f"Wave {wave_idx}/{len(yt_queries)}: "
                        f"Scrapling fetching YouTube '{wave_query}'",
                    )
                wave_executor = concurrent.futures.ThreadPoolExecutor(
                    max_workers=min(3, len(yt_queries))
                )
                try:
                    fut_to_idx = {
                        wave_executor.submit(_fetch_youtube_wave, w_idx, w_q, w_url): w_idx
                        for w_idx, (w_q, w_url) in enumerate(yt_queries, start=1)
                    }
                    done_waves, _ = concurrent.futures.wait(fut_to_idx.keys(), timeout=10.0)
                    for fut, w_idx in fut_to_idx.items():
                        if fut in done_waves:
                            try:
                                wave_results[w_idx] = fut.result()
                            except Exception as exc:
                                w_q, w_url = yt_queries[w_idx - 1]
                                wave_results[w_idx] = (w_idx, w_q, w_url, 0, b"", [], 0, exc)
                        else:
                            w_q, w_url = yt_queries[w_idx - 1]
                            wave_results[w_idx] = (
                                w_idx,
                                w_q,
                                w_url,
                                0,
                                b"",
                                [],
                                10000,
                                TimeoutError("YouTube wave timed out after 10.0s"),
                            )
                finally:
                    wave_executor.shutdown(wait=False, cancel_futures=True)

            for wave_idx in range(1, len(yt_queries) + 1):
                if yt_collected >= yt_cap:
                    break
                _, _, resp_url, status_code, content_bytes, yt_items, yt_ms, exc = wave_results[
                    wave_idx
                ]
                if exc is not None:
                    log_event(
                        db,
                        job.id,
                        "fetching",
                        f"YouTube wave {wave_idx} skipped/failed: {exc}",
                        level="warning",
                    )
                    continue
                if status_code == 200:
                    ev_id = _save_raw_evidence(resp_url, status_code, content_bytes)
                    added_in_wave = _persist_items(yt_items, ev_id, base_kw, count_yt=True)
                    db.commit()
                    log_event(
                        db,
                        job.id,
                        "parsing",
                        f"Wave {wave_idx}: Scrapling extracted {added_in_wave} "
                        f"new YouTube videos ({yt_collected} total) in {yt_ms}ms",
                        details={
                            "source": "youtube",
                            "wave": wave_idx,
                            "count": added_in_wave,
                            "latency_ms": yt_ms,
                        },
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
                ev2_id = _save_raw_evidence(
                    str(rss_resp.url), rss_resp.status_code, rss_resp.content
                )
                rss_items = parse_hk_rss_xml(rss_resp.text, limit=max(1, min(max_rss_items, 20)))
                added_rss = _persist_items(rss_items, ev2_id, base_kw, count_yt=False)
                db.commit()
                log_event(
                    db,
                    job.id,
                    "parsing",
                    f"Extracted {added_rss} HK public editorial articles in {rss_ms}ms",
                    details={
                        "source": "hk_news_rss",
                        "count": added_rss,
                        "latency_ms": rss_ms,
                    },
                )
        except Exception as exc:
            log_event(
                db,
                job.id,
                "fetching",
                f"HK editorial RSS fetch skipped/failed: {exc}",
                level="warning",
            )

        # 3. Bounded public social discovery (About + Channel RSS + DuckDuckGo HTML)
        social_stats: dict[str, int] = {"channels_checked": 0, "links_found": 0, "public_og": 0}
        rss_stats: dict[str, int] = {
            "channels_checked": 0,
            "channels_enriched": 0,
            "videos_populated": 0,
        }

        if enrich_social and accepted_rows:
            social_stats = enrich_public_social_links(
                accepted_rows,
                proxy_url=proxy_url,
                timeout_s=7.0,
                max_channels=25,
                max_og_probes=10,
                http_client=http_client,
            )
            db.commit()

        if enrich_channel_rss and accepted_rows:
            rss_stats = enrich_youtube_channel_rss(
                accepted_rows,
                recency_window=norm_recency,
                max_channels=15,
                timeout_s=4.0,
                proxy_url=proxy_url,
                http_client=http_client,
            )
            db.commit()
            if rss_stats["channels_checked"] > 0:
                log_event(
                    db,
                    job.id,
                    "parsing",
                    f"YouTube Channel RSS enriched {rss_stats['channels_enriched']}/"
                    f"{rss_stats['channels_checked']} channels "
                    f"({rss_stats['videos_populated']} recent videos)",
                    details=rss_stats,
                )

        requested_social = [p for p in (platforms or []) if p in SOCIAL_SITE_DOMAINS]
        if enrich_social and requested_social:
            og_probes_used = 0
            for plat in requested_social:
                domain = SOCIAL_SITE_DOMAINS[plat]
                social_q = f"site:{domain} {search_query}"
                ddg_url = f"{DUCKDUCKGO_HTML_URL}?q={quote_plus(social_q)}"
                try:
                    sr = client.get(ddg_url, timeout=5.0)
                    if is_search_wall_blocked(sr.status_code, str(sr.url), sr.text):
                        log_event(
                            db,
                            job.id,
                            "fetching",
                            f"{plat} public web search stopped at login/CAPTCHA wall "
                            f"(HTTP {sr.status_code})",
                            level="warning",
                            details={"platform": plat, "status": "login_walled"},
                        )
                        continue
                    if sr.status_code != 200:
                        continue
                    s_items = parse_duckduckgo_html(sr.text, platform_filter=plat, limit=6)
                    if not s_items:
                        continue
                    ev3_id = _save_raw_evidence(str(sr.url), sr.status_code, sr.content)

                    for s_it in s_items:
                        if og_probes_used < 10:
                            og = _fetch_public_social_og(
                                s_it["url"],
                                proxy_url=proxy_url,
                                http_client=http_client,
                            )
                            og_probes_used += 1
                            plat_key = next(iter(s_it["social_links"].keys()), plat.lower())
                            if og.get("status") == "login_walled":
                                s_it["social_enrichment_status"] = "login_walled"
                                s_it["social_profiles"][plat_key]["og_status"] = "login_walled"
                            elif og.get("status") == "public_metadata":
                                if og.get("snippet") and not s_it.get("snippet"):
                                    s_it["snippet"] = og["snippet"]
                                    s_it["summary"] = og["snippet"]
                                s_it["social_profiles"][plat_key].update(
                                    {k: v for k, v in og.items() if v}
                                )
                    _persist_items(s_items, ev3_id, base_kw, count_yt=False)
                except Exception as exc:
                    log_event(
                        db,
                        job.id,
                        "fetching",
                        f"{plat} public search skipped/failed: {exc}",
                        level="warning",
                    )
            db.commit()

        if enrich_social and social_stats["channels_checked"] > 0:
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
        job.lease_expires_at = None
        job.updated_at = utcnow()
        db.commit()
        log_event(
            db,
            job.id,
            "completed",
            f"Completed live capture: {job.accepted_count} records with SHA-256 provenance",
            details={"accepted": job.accepted_count, "pages": job.pages_fetched},
        )
    except Exception as exc:
        db.rollback()
        failed_job = db.get(CollectionJob, job.id) or job
        failed_job.status = JobStatus.FAILED.value
        failed_job.error_message = str(exc)[:1000]
        failed_job.lease_expires_at = None
        failed_job.updated_at = utcnow()
        db.add(
            ExecutionEvent(
                job_id=failed_job.id,
                stage="failed",
                level="error",
                message=f"Live keyword discovery failed: {exc}",
                details={"error": str(exc)[:500]},
                occurred_at=utcnow(),
            )
        )
        db.commit()
        raise
    finally:
        if owns_client and client is not None:
            client.close()

    return job, accepted_rows
