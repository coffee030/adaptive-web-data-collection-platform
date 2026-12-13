import contextlib
import hashlib
import hmac
import ipaddress
import json
import re
import socket
import time
from collections import deque
from collections.abc import Callable
from datetime import UTC, date, datetime, timedelta
from html.parser import HTMLParser
from pathlib import Path
from typing import Any
from urllib.parse import urljoin, urlparse
from urllib.robotparser import RobotFileParser

import httpx
from scrapling.parser import Selector
from sqlalchemy import delete, func, select, update
from sqlalchemy.orm import Session

from app.config import settings
from app.core.rate_limit import acquire_origin_rate_slot
from app.models import (
    AcceptedRecord,
    CollectionJob,
    ExecutionEvent,
    JobStatus,
    ProfileVersion,
    QuarantinedRecord,
    RawEvidence,
    Source,
    WebhookEndpoint,
    utcnow,
)

ALLOWED_FIXTURE_HOSTS = {"benchmark_site", "test-pub.local"}
MAX_REDIRECT_HOPS = 5
DEFAULT_SCRAPER_HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
        "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
    ),
    "Accept-Language": "zh-HK,zh;q=0.9,en;q=0.8",
}


def compute_config_hash(configuration: dict[str, Any]) -> str:
    canonical = json.dumps(configuration, sort_keys=True, separators=(",", ":"))
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


def validate_target_url(url: str, *, allow_fixture: bool = False) -> None:
    parsed = urlparse(url.strip())
    if parsed.scheme.lower() not in {"http", "https"}:
        raise ValueError(f"Unsupported URL scheme: '{parsed.scheme}'")
    host = (parsed.hostname or "").lower()
    if not host:
        raise ValueError("URL host is required")
    if allow_fixture and host in ALLOWED_FIXTURE_HOSTS:
        return
    if (
        host in {"localhost", "127.0.0.1", "::1"}
        or host in ALLOWED_FIXTURE_HOSTS
        or host.endswith(".local")
        or ("." not in host and ":" not in host)
    ):
        raise ValueError(f"Blocked internal/loopback host: '{host}'")
    try:
        ip = ipaddress.ip_address(host)
        if ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_reserved:
            raise ValueError(f"Blocked private/reserved IP address: '{host}'")
    except ValueError as exc:
        if "Blocked" in str(exc):
            raise
        try:
            for info in socket.getaddrinfo(host, parsed.port or 80, type=socket.SOCK_STREAM):
                resolved = ipaddress.ip_address(info[4][0])
                if (
                    resolved.is_private
                    or resolved.is_loopback
                    or resolved.is_link_local
                    or resolved.is_reserved
                ):
                    raise ValueError(f"Blocked host resolving to internal IP: '{host}'")
        except socket.gaierror:
            pass


def canonicalize_url(raw_url: str, page_url: str) -> str:
    absolute = urljoin(page_url, raw_url.strip())
    parsed = urlparse(absolute)
    if parsed.scheme.lower() not in {"http", "https"}:
        raise ValueError(f"Non-HTTP URL rejected: '{absolute}'")
    path = parsed.path.rstrip("/") or "/"
    query = f"?{parsed.query}" if parsed.query else ""
    return f"{parsed.scheme.lower()}://{parsed.netloc.lower()}{path}{query}"


def same_origin(url_a: str, url_b: str) -> bool:
    a, b = urlparse(url_a), urlparse(url_b)
    return a.scheme.lower() == b.scheme.lower() and a.netloc.lower() == b.netloc.lower()


def fetch_with_validated_redirects(
    client: httpx.Client,
    target_url: str,
    allowed_base_url: str,
    *,
    allow_fixture: bool = False,
) -> httpx.Response:
    current = target_url
    for _ in range(MAX_REDIRECT_HOPS + 1):
        validate_target_url(current, allow_fixture=allow_fixture)
        if not same_origin(current, allowed_base_url):
            raise ValueError(f"Blocked cross-origin request to {current}")
        response = client.get(current, follow_redirects=False)
        if response.is_redirect and "location" in response.headers:
            next_location = urljoin(str(response.url), response.headers["location"])
            validate_target_url(next_location, allow_fixture=allow_fixture)
            if not same_origin(next_location, allowed_base_url):
                raise ValueError(f"Blocked cross-origin redirect to {next_location}")
            current = next_location
            continue
        return response
    raise ValueError(f"Too many redirects fetching {target_url}")


def load_robots_parser(
    client: httpx.Client,
    base_url: str,
    *,
    allow_fixture: bool = False,
    db: Session | None = None,
    proxy_mode: str = "direct",
) -> RobotFileParser | None:
    parsed = urlparse(base_url)
    robots_url = f"{parsed.scheme}://{parsed.netloc}/robots.txt"
    try:
        if db is not None and proxy_mode not in {"", "direct"}:
            from app.core.proxies import fetch_with_proxy_failover

            res, _ = fetch_with_proxy_failover(
                db,
                robots_url,
                base_url,
                allow_fixture=allow_fixture,
                proxy_mode=proxy_mode,
            )
        else:
            res = fetch_with_validated_redirects(
                client, robots_url, base_url, allow_fixture=allow_fixture
            )
        if res.status_code != 200:
            return None
        rp = RobotFileParser()
        rp.parse(res.text.splitlines())
        return rp
    except Exception:
        return None


def css_first_match(node: Any, selector_str: str) -> Any | None:
    matches = node.css(selector_str)
    return matches[0] if matches else None


def extract_field(node: Any, selector_spec: str) -> str:
    spec = selector_spec.strip()
    if not spec:
        return ""
    if "::attr(" in spec and spec.endswith(")"):
        css_part, attr_part = spec.split("::attr(", 1)
        attr_name = attr_part[:-1].strip()
        el = css_first_match(node, css_part.strip()) if css_part.strip() else node
        if el is None:
            return ""
        val = el.attrib.get(attr_name, "")
        return str(val).strip()
    el = css_first_match(node, spec)
    if el is None:
        return ""
    raw_text = el.text if hasattr(el, "text") and el.text is not None else ""
    if not str(raw_text).strip() and hasattr(el, "get_all_text"):
        raw_text = el.get_all_text()
    return str(raw_text).strip()


def validate_and_normalize(
    raw_item: dict[str, str],
    page_url: str,
    *,
    required_fields: list[str] | None = None,
) -> tuple[dict[str, Any] | None, list[dict[str, str]]]:
    problems: list[dict[str, str]] = []
    req_fields = (
        [f.strip() for f in required_fields if f and f.strip()]
        if required_fields is not None
        else ["title", "url"]
    )
    if not req_fields:
        req_fields = ["title", "url"]

    for req_field in req_fields:
        if req_field == "url":
            continue
        if not str(raw_item.get(req_field, "")).strip():
            problems.append({"field": req_field, "reason": "Required field is empty"})

    raw_url = str(raw_item.get("url", "")).strip()
    normalized_url = ""
    if "url" in req_fields and not raw_url:
        problems.append({"field": "url", "reason": "Required URL is missing"})
    elif raw_url:
        try:
            normalized_url = canonicalize_url(raw_url, page_url)
        except ValueError as exc:
            problems.append({"field": "url", "reason": str(exc)})

    views_val: int | None = None
    raw_views = str(raw_item.get("views", "")).replace(",", "").strip()
    if raw_views:
        if raw_views.isdigit():
            views_val = int(raw_views)
        else:
            problems.append({"field": "views", "reason": f"Expected integer, got '{raw_views}'"})

    published_val = str(raw_item.get("published_at", "")).strip()
    if published_val:
        try:
            date.fromisoformat(published_val)
        except ValueError:
            problems.append(
                {
                    "field": "published_at",
                    "reason": f"Expected valid YYYY-MM-DD date, got '{published_val}'",
                }
            )

    if problems:
        return None, problems

    normalized: dict[str, Any] = {
        "title": str(raw_item.get("title", "")).strip() or None,
        "creator": str(raw_item.get("creator", "")).strip() or None,
        "views": views_val,
        "published_at": published_val or None,
        "url": normalized_url or page_url,
        "summary": str(raw_item.get("summary", "")).strip() or None,
    }
    for k, v in raw_item.items():
        if k not in normalized:
            cleaned = str(v).strip()
            normalized[k] = cleaned or None
    return normalized, []


def parse_html_items(
    html: str, page_url: str, config: dict[str, Any]
) -> tuple[list[dict[str, Any]], str | None]:
    selector = Selector(html)
    item_selector = config.get("item_selector", "").strip()
    fields: dict[str, str] = config.get("fields", {})
    raw_req = config.get("required_fields")
    required_fields: list[str] | None = (
        [str(x).strip() for x in raw_req if str(x).strip()]
        if isinstance(raw_req, list) and raw_req
        else None
    )
    nodes = selector.css(item_selector) if item_selector else []

    extracted: list[dict[str, Any]] = []
    for node in nodes:
        raw_item = {field: extract_field(node, spec) for field, spec in fields.items()}
        normalized, problems = validate_and_normalize(
            raw_item, page_url, required_fields=required_fields
        )
        extracted.append(
            {
                "raw": raw_item,
                "normalized": normalized,
                "problems": problems,
                "valid": normalized is not None,
            }
        )

    next_url: str | None = None
    next_selector = str(config.get("next_page_selector", "")).strip()
    if next_selector:
        next_el = css_first_match(selector, next_selector)
        if next_el is not None:
            href = next_el.attrib.get("href", "")
            if href:
                try:
                    next_url = canonicalize_url(str(href), page_url)
                except ValueError:
                    next_url = None

    return extracted, next_url


def _build_playwright_route_guard(
    *,
    base_url: str,
    allow_fixture: bool,
    main_frame: Any,
    blocked_errors: list[str],
) -> Callable[..., None]:
    def _guard(route: Any, *_args: Any) -> None:
        req = route.request
        req_url = str(getattr(req, "url", "") or "").strip()
        lowered = req_url.lower()
        if lowered in {"about:blank", "about:srcdoc"} or lowered.startswith(("data:", "blob:")):
            route.continue_()
            return
        try:
            validate_target_url(req_url, allow_fixture=allow_fixture)
            is_nav = bool(
                getattr(req, "is_navigation_request", lambda: False)()
                and getattr(req, "frame", None) is main_frame
            )
            if is_nav and not same_origin(req_url, base_url):
                raise ValueError(f"Blocked cross-origin JS navigation to {req_url}")
        except ValueError as exc:
            if getattr(req, "frame", None) is main_frame:
                blocked_errors.append(str(exc))
            route.abort("blockedbyclient")
            return
        route.continue_()

    return _guard


def render_js_page(
    target_url: str,
    *,
    base_url: str,
    allow_fixture: bool = False,
    proxy_url: str | None = None,
    timeout_ms: int = 12_000,
    js_renderer: Callable[..., tuple[str, str, int]] | None = None,
) -> tuple[str, str, int, bytes]:
    """Render an approved same-origin JS-dependent URL with bounded resources."""
    validate_target_url(base_url, allow_fixture=allow_fixture)
    validate_target_url(target_url, allow_fixture=allow_fixture)
    if not same_origin(target_url, base_url):
        raise ValueError(f"Blocked cross-origin JS render target: {target_url}")

    bounded_timeout = max(2_000, min(int(timeout_ms), 15_000))
    if js_renderer is not None:
        html, final_url, status_code = js_renderer(
            target_url, proxy_url=proxy_url, timeout_ms=bounded_timeout
        )
    else:
        try:
            from playwright.sync_api import sync_playwright
        except ImportError as exc:
            raise RuntimeError(
                "JS rendering mode requires Playwright Chromium "
                "(install optional extra '.[browser]' and run 'playwright install chromium')."
            ) from exc

        launch_kwargs: dict[str, Any] = {"headless": True}
        if proxy_url:
            launch_kwargs["proxy"] = {"server": proxy_url}
        with sync_playwright() as pw:
            browser = pw.chromium.launch(**launch_kwargs)
            try:
                context = browser.new_context(
                    user_agent=DEFAULT_SCRAPER_HEADERS["User-Agent"],
                    locale="zh-HK",
                )
                page = context.new_page()
                page.set_default_timeout(bounded_timeout)
                blocked_errors: list[str] = []
                page.route(
                    "**/*",
                    _build_playwright_route_guard(
                        base_url=base_url,
                        allow_fixture=allow_fixture,
                        main_frame=page.main_frame,
                        blocked_errors=blocked_errors,
                    ),
                )
                try:
                    resp = page.goto(target_url, wait_until="networkidle", timeout=bounded_timeout)
                except Exception as exc:
                    if blocked_errors:
                        raise ValueError(blocked_errors[0]) from exc
                    raise
                if blocked_errors and not same_origin(page.url, base_url):
                    raise ValueError(blocked_errors[0])
                status_code = resp.status if resp is not None else 200
                final_url = page.url
                html = page.content()
            finally:
                browser.close()

    validate_target_url(final_url, allow_fixture=allow_fixture)
    if not same_origin(final_url, base_url):
        raise ValueError(f"Blocked cross-origin JS redirect to {final_url}")
    return html, final_url, status_code, html.encode("utf-8")


SKIP_CONTAINER_TAGS = {"script", "style", "noscript", "svg", "head", "meta", "link"}
SKIP_LINK_EXTENSIONS = (
    ".png",
    ".jpg",
    ".jpeg",
    ".gif",
    ".webp",
    ".svg",
    ".css",
    ".js",
    ".ico",
    ".pdf",
    ".zip",
    ".woff",
    ".woff2",
)
UTILITY_CLASS_PREFIXES = (
    "col-",
    "row-",
    "flex",
    "grid",
    "p-",
    "px-",
    "py-",
    "pt-",
    "pb-",
    "m-",
    "mx-",
    "my-",
    "mt-",
    "mb-",
    "w-",
    "h-",
    "text-",
    "bg-",
    "border-",
    "rounded",
    "shadow",
    "items-",
    "justify-",
    "gap-",
    "space-",
)
SEMANTIC_GROUP_HINTS = (
    "product",
    "item",
    "card",
    "post",
    "quote",
    "athing",
    "story",
    "listing",
    "result",
    "entry",
    "book",
    "article",
    "row",
    "thread",
    "topic",
    "repo",
)


def _detect_access_wall(html: str, final_url: str, status_code: int) -> str | None:
    lowered = html.lower()
    path = urlparse(final_url).path.lower()
    if any(
        marker in lowered
        for marker in ("cf-turnstile", "g-recaptcha", "h-captcha", "captcha-delivery")
    ):
        return "captcha_blocked"
    if status_code in {401, 403}:
        return "login_walled"
    if (
        '<input type="password"' in lowered or "<input type='password'" in lowered
    ) and any(tok in path for tok in ("login", "signin", "sign-in", "auth", "accounts")):
        return "login_walled"
    return None


def extract_follow_links(
    html: str,
    page_url: str,
    base_url: str,
    *,
    link_selector: str = "",
    allow_fixture: bool = False,
) -> list[str]:
    """Extract same-origin, SSRF-validated links for bounded depth crawling (FR05)."""
    selector = Selector(html)
    raw_hrefs: list[str] = []
    clean_sel = link_selector.strip()
    if clean_sel:
        for el in selector.css(clean_sel):
            href = el.attrib.get("href")
            if not href:
                anchor = css_first_match(el, "a[href]")
                href = anchor.attrib.get("href") if anchor is not None else None
            if href:
                raw_hrefs.append(str(href))
    else:
        for el in selector.css("a[href]"):
            href = el.attrib.get("href")
            if href:
                raw_hrefs.append(str(href))

    seen: set[str] = set()
    results: list[str] = []
    for raw in raw_hrefs:
        trimmed = raw.strip()
        if not trimmed or trimmed.startswith(("#", "javascript:", "mailto:", "tel:")):
            continue
        try:
            canonical = canonicalize_url(trimmed, page_url)
            if not same_origin(canonical, base_url):
                continue
            validate_target_url(canonical, allow_fixture=allow_fixture)
        except ValueError:
            continue
        parsed_path = urlparse(canonical).path.lower()
        if any(parsed_path.endswith(ext) for ext in SKIP_LINK_EXTENSIONS):
            continue
        if canonical not in seen:
            seen.add(canonical)
            results.append(canonical)
    return results


def _split_classes(el: Any) -> list[str]:
    raw = str(el.attrib.get("class", "") or "").strip()
    return [c.strip() for c in raw.split() if c.strip()]


def _is_valid_css_token(token: str) -> bool:
    return bool(re.match(r"^[A-Za-z_-][A-Za-z0-9_-]*$", token))


def _is_stable_class(cls_name: str) -> bool:
    if not _is_valid_css_token(cls_name):
        return False
    low = cls_name.lower()
    if any(low.startswith(pref) for pref in UTILITY_CLASS_PREFIXES):
        return False
    return len(cls_name) <= 48


def _first_good_class(el: Any) -> str | None:
    classes = _split_classes(el)
    for cls in classes:
        if _is_stable_class(cls):
            return cls
    for cls in classes:
        if _is_valid_css_token(cls):
            return cls
    return None


def _parent_scope_selector(parent: Any) -> str | None:
    if parent is None:
        return None
    p_tag = str(getattr(parent, "tag", "") or "").lower()
    if not p_tag or p_tag in {"html", "body", "document"}:
        return None
    p_id = str(parent.attrib.get("id", "") or "").strip()
    if p_id and _is_valid_css_token(p_id):
        return f"#{p_id}"
    p_cls = _first_good_class(parent)
    if p_cls:
        return f"{p_tag}.{p_cls}"
    if p_tag in {"main", "section", "ul", "ol", "table", "tbody"}:
        return p_tag
    return None


def _has_ancestor_tag(el: Any, tags: set[str]) -> bool:
    cur = getattr(el, "parent", None)
    depth = 0
    while cur is not None and depth < 12:
        t = str(getattr(cur, "tag", "") or "").lower()
        if t in tags:
            return True
        cur = getattr(cur, "parent", None)
        depth += 1
    return False


def _detect_next_page_selector(selector: Selector) -> str:
    for candidate in (
        "a[rel='next']",
        "li.next > a",
        "a.next",
        "a.morelink",
        "a.next-page",
    ):
        el = css_first_match(selector, candidate)
        if el is not None and el.attrib.get("href"):
            return candidate
    for a in selector.css("a[href]")[:120]:
        txt = (a.get_all_text() or "").strip().lower()
        if txt in {"next", "next >", "next page", "more", "下一頁", "下頁"}:
            cls = _first_good_class(a)
            if cls:
                return f"a.{cls}"
    return ""


def _build_relative_selector(el: Any) -> str:
    tag = str(getattr(el, "tag", "") or "").lower()
    cls = _first_good_class(el)
    if cls:
        return f"{tag}.{cls}"
    return tag


def _walk_descendants(root: Any, max_depth: int = 5) -> list[Any]:
    out: list[Any] = []
    queue: deque[tuple[Any, int]] = deque([(root, 0)])
    while queue:
        node, d = queue.popleft()
        if d > 0:
            out.append(node)
        if d >= max_depth:
            continue
        for child in getattr(node, "children", []) or []:
            c_tag = str(getattr(child, "tag", "") or "").lower()
            if c_tag and c_tag not in SKIP_CONTAINER_TAGS:
                queue.append((child, d + 1))
    return out


def _infer_recipe_fields(nodes: list[Any]) -> tuple[dict[str, str], list[str]]:
    samples = nodes[:5]
    if not samples:
        return {}, []

    desc_lists = [_walk_descendants(n, max_depth=5) for n in samples]
    first_descs = desc_lists[0]

    def best_spec(candidates: list[str]) -> str | None:
        best_s: str | None = None
        best_hits = 0
        for spec in candidates:
            hits = sum(1 for s in samples if extract_field(s, spec))
            if hits > best_hits:
                best_hits = hits
                best_s = spec
        if best_s and best_hits >= max(1, (len(samples) + 1) // 2):
            return best_s
        return None

    title_candidates: list[str] = []
    url_candidates: list[str] = []
    creator_candidates: list[str] = []
    price_candidates: list[str] = []
    date_candidates: list[str] = []
    summary_candidates: list[str] = []
    tags_candidates: list[str] = []

    for el in first_descs:
        tag = str(getattr(el, "tag", "") or "").lower()
        rel = _build_relative_selector(el)
        cls_joined = " ".join(_split_classes(el)).lower()
        txt = (el.get_all_text() or "").strip()
        el_children = [
            c
            for c in (getattr(el, "children", []) or [])
            if str(getattr(c, "tag", "") or "").lower() not in SKIP_CONTAINER_TAGS
        ]
        is_leaf_like = len(el_children) == 0 or (len(txt) <= 60 and "\n" not in txt)

        if tag in {"h1", "h2", "h3", "h4", "h5"}:
            anchor = css_first_match(el, "a[href]")
            if anchor is not None:
                if anchor.attrib.get("title"):
                    title_candidates.append(f"{rel} > a::attr(title)")
                title_candidates.append(f"{rel} > a")
                url_candidates.append(f"{rel} > a::attr(href)")
            title_candidates.append(rel)

        if any(
            k in cls_joined
            for k in ("title", "headline", "heading", "subject", "name", "text", "quote")
        ):
            anchor = css_first_match(el, "a[href]") if tag != "a" else el
            if tag != "a" and anchor is not None:
                title_candidates.append(f"{rel} > a")
                url_candidates.append(f"{rel} > a::attr(href)")
            title_candidates.append(rel)

        if tag == "a" and el.attrib.get("href"):
            href = str(el.attrib.get("href") or "")
            if not href.startswith(("#", "javascript:", "mailto:")):
                url_candidates.append(f"{rel}::attr(href)")
                if len(txt) >= 8:
                    title_candidates.append(rel)

        if is_leaf_like and (
            any(
                k in cls_joined
                for k in ("author", "creator", "byline", "user", "seller", "brand", "channel")
            )
            or tag in {"cite", "small"}
        ):
            creator_candidates.append(rel)

        if is_leaf_like and any(
            k in cls_joined for k in ("price", "cost", "amount", "currency")
        ):
            price_candidates.insert(0, rel)
        elif is_leaf_like and re.search(r"[$£€¥]|HK\$", txt):
            price_candidates.append(rel)

        if is_leaf_like and (
            tag == "time" or any(k in cls_joined for k in ("date", "time", "published", "age"))
        ):
            date_candidates.append(rel)

        if is_leaf_like and any(
            k in cls_joined for k in ("tag", "badge", "category", "sitestr", "domain")
        ):
            tags_candidates.append(rel)

        if (
            (tag == "p" or is_leaf_like)
            and (
                tag == "p"
                or any(
                    k in cls_joined
                    for k in ("summary", "desc", "excerpt", "snippet", "instock", "avail")
                )
            )
            and not any(k in cls_joined for k in ("price", "star", "rating"))
        ):
            summary_candidates.append(rel)

    if str(getattr(samples[0], "tag", "") or "").lower() == "a" and samples[0].attrib.get("href"):
        url_candidates.insert(0, "::attr(href)")

    # Fallback: longest non-empty text descendant for title if none found yet
    if not title_candidates:
        for el in first_descs:
            rel = _build_relative_selector(el)
            txt = (el.get_all_text() or "").strip()
            if 4 <= len(txt) <= 240:
                title_candidates.append(rel)
                break

    fields: dict[str, str] = {}
    title_spec = best_spec(title_candidates)
    if title_spec:
        fields["title"] = title_spec

    url_spec = best_spec(url_candidates)
    if url_spec:
        fields["url"] = url_spec

    creator_spec = best_spec([c for c in creator_candidates if c != title_spec])
    if creator_spec:
        fields["creator"] = creator_spec

    price_spec = best_spec([p for p in price_candidates if p not in fields.values()])
    if price_spec:
        fields["price"] = price_spec

    date_spec = best_spec([d for d in date_candidates if d not in fields.values()])
    if date_spec:
        sample_dates = [extract_field(s, date_spec) for s in samples]
        non_empty_dates = [d for d in sample_dates if d]
        is_iso = bool(non_empty_dates) and all(
            re.match(r"^\d{4}-\d{2}-\d{2}$", d) for d in non_empty_dates
        )
        fields["published_at" if is_iso else "date_label"] = date_spec

    summary_spec = best_spec([sm for sm in summary_candidates if sm not in fields.values()])
    if summary_spec:
        fields["summary"] = summary_spec

    tags_spec = best_spec([tg for tg in tags_candidates if tg not in fields.values()])
    if tags_spec:
        fields["meta"] = tags_spec

    # Ensure required_fields matches fields actually populated on samples
    req_fields: list[str] = []
    if "title" in fields:
        req_fields.append("title")
    if "url" in fields:
        url_hits = sum(1 for s in samples if extract_field(s, fields["url"]))
        if url_hits == len(samples):
            req_fields.append("url")
    if not req_fields and fields:
        req_fields = [next(iter(fields.keys()))]

    return fields, req_fields


def _recipe_label(item_selector: str, fields: dict[str, str], count: int) -> str:
    if "price" in fields:
        return f"Product / Price Cards ({count} items)"
    if item_selector.startswith("tr") or " > tr" in item_selector:
        return f"Table / Feed Rows ({count} items)"
    if "creator" in fields:
        return f"Author / Directory Cards ({count} items)"
    if "url" in fields and "title" in fields:
        return f"Article / Link List ({count} items)"
    return f"Repeating Group: {item_selector} ({count} items)"


def detect_recipes_from_html(html: str, final_url: str) -> dict[str, Any]:
    """Detect top repeating DOM selector recipes purely from HTML without network calls."""
    selector = Selector(html)
    next_page_sel = _detect_next_page_selector(selector)

    # Discover repeating sibling groups under each container element
    candidate_selectors: list[str] = []
    seen_sel: set[str] = set()
    body_nodes = selector.css("body")
    roots = [body_nodes[0]] + selector.css("body *") if body_nodes else selector.css("*")

    for parent in roots[:600]:
        p_tag = str(getattr(parent, "tag", "") or "").lower()
        if p_tag in SKIP_CONTAINER_TAGS:
            continue
        children = [
            c
            for c in (getattr(parent, "children", []) or [])
            if str(getattr(c, "tag", "") or "").lower() not in SKIP_CONTAINER_TAGS | {"a", "span"}
        ]
        if len(children) < 2:
            continue

        grouped: dict[tuple[str, str | None], list[Any]] = {}
        for child in children:
            c_tag = str(getattr(child, "tag", "") or "").lower()
            if not c_tag:
                continue
            cls = _first_good_class(child)
            grouped.setdefault((c_tag, cls), []).append(child)

        parent_scope = _parent_scope_selector(parent)
        for (c_tag, cls), grp in grouped.items():
            if len(grp) < 2:
                continue
            if cls:
                sel = f"{c_tag}.{cls}"
                matched_global = selector.css(sel)
                if parent_scope and len(matched_global) > max(len(grp) * 2, len(grp) + 6):
                    sel = f"{parent_scope} > {c_tag}.{cls}"
            elif parent_scope and c_tag in {"article", "li", "tr", "div", "blockquote", "section"}:
                sel = f"{parent_scope} > {c_tag}"
            elif c_tag in {"article", "blockquote"}:
                sel = c_tag
            else:
                continue

            if sel not in seen_sel:
                seen_sel.add(sel)
                candidate_selectors.append(sel)

    scored_recipes: list[tuple[float, dict[str, Any]]] = []
    for item_sel in candidate_selectors:
        try:
            matched = selector.css(item_sel)
        except Exception:
            continue
        if len(matched) < 2:
            continue

        fields, req_fields = _infer_recipe_fields(matched)
        if not fields:
            continue

        # Evaluate sample extraction quality
        cfg_candidate: dict[str, Any] = {
            "start_url": final_url,
            "item_selector": item_sel,
            "fields": fields,
            "required_fields": req_fields,
            "next_page_selector": next_page_sel,
        }
        parsed_items, _ = parse_html_items(html, final_url, cfg_candidate)
        valid_rows = [it["normalized"] for it in parsed_items if it["valid"] and it["normalized"]]
        sample_rows = [
            {k: v for k, v in row.items() if v is not None} for row in valid_rows[:5]
        ]
        if not sample_rows:
            sample_rows = [it["raw"] for it in parsed_items[:3]]

        avg_text_len = sum(len((m.get_all_text() or "").strip()) for m in matched[:5]) / min(
            len(matched), 5
        )
        in_nav = _has_ancestor_tag(matched[0], {"nav", "footer"})
        semantic_bonus = 20.0 if any(h in item_sel.lower() for h in SEMANTIC_GROUP_HINTS) else 0.0
        if item_sel.startswith("article"):
            semantic_bonus += 12.0
        nav_penalty = 45.0 if in_nav else 0.0
        short_penalty = 20.0 if avg_text_len < 12 else 0.0
        count_score = min(len(matched), 50) * 1.5
        field_score = len(fields) * 18.0 + (12.0 if valid_rows else 0.0)
        total_score = count_score + field_score + semantic_bonus - nav_penalty - short_penalty

        scored_recipes.append(
            (
                total_score,
                {
                    "label": _recipe_label(item_sel, fields, len(matched)),
                    "item_selector": item_sel,
                    "fields": fields,
                    "required_fields": req_fields,
                    "next_page_selector": next_page_sel,
                    "sample_count": len(matched),
                    "valid_count": len(valid_rows),
                    "sample_rows": sample_rows,
                },
            )
        )

    scored_recipes.sort(key=lambda pair: pair[0], reverse=True)

    # Deduplicate overlapping wrapper/child recipes (e.g. ol.row > li vs article.product_pod)
    top_recipes: list[dict[str, Any]] = []
    seen_signatures: set[tuple[int, str]] = set()
    for _, rec in scored_recipes:
        first_title = str((rec["sample_rows"][0] if rec["sample_rows"] else {}).get("title") or "")
        sig = (rec["sample_count"], first_title[:60])
        if first_title and sig in seen_signatures:
            continue
        seen_signatures.add(sig)
        top_recipes.append(rec)
        if len(top_recipes) >= 3:
            break

    return {
        "next_page_selector": next_page_sel,
        "recipes": top_recipes,
    }


def auto_detect_recipes(
    start_url: str,
    *,
    render_mode: str = "http",
    allow_fixture: bool = False,
    http_client: httpx.Client | None = None,
    proxy_url: str | None = None,
    js_renderer: Callable[..., tuple[str, str, int]] | None = None,
) -> dict[str, Any]:
    """Fetch an approved public URL and detect top 2-3 repeating DOM selector recipes (FR02)."""
    clean_url = start_url.strip()
    mode = (render_mode or "http").strip().lower()
    validate_target_url(clean_url, allow_fixture=allow_fixture)
    parsed = urlparse(clean_url)
    base_url = f"{parsed.scheme.lower()}://{parsed.netloc.lower()}"

    owns_client = http_client is None
    client_kwargs: dict[str, Any] = {
        "headers": DEFAULT_SCRAPER_HEADERS,
        "follow_redirects": False,
        "timeout": 15.0,
    }
    if proxy_url:
        client_kwargs["proxy"] = proxy_url
    client = http_client or httpx.Client(**client_kwargs)
    try:
        rp = load_robots_parser(client, base_url, allow_fixture=allow_fixture)
        if rp is not None and not rp.can_fetch("*", clean_url):
            raise ValueError(f"Blocked by robots.txt: {clean_url}")
        if mode == "js":
            html, final_url, status_code, content_bytes = render_js_page(
                clean_url,
                base_url=base_url,
                allow_fixture=allow_fixture,
                proxy_url=proxy_url,
                js_renderer=js_renderer,
            )
            response = None
        else:
            response = fetch_with_validated_redirects(
                client, clean_url, base_url, allow_fixture=allow_fixture
            )
            html = response.text
            final_url = str(response.url)
            content_bytes = response.content
            status_code = response.status_code
    finally:
        if owns_client:
            client.close()

    wall = _detect_access_wall(html, final_url, status_code)
    if wall is not None:
        raise ValueError(
            f"Target URL stopped cleanly at {wall}; login walls and CAPTCHAs are never bypassed."
        )
    if response is not None:
        response.raise_for_status()
    elif status_code >= 400:
        raise ValueError(f"HTTP {status_code} rendering {final_url}")

    detected = detect_recipes_from_html(html, final_url)
    return {
        "url": final_url,
        "render_mode": mode,
        "http_status": status_code,
        "byte_size": len(content_bytes),
        "content_hash": hashlib.sha256(content_bytes).hexdigest(),
        "next_page_selector": detected["next_page_selector"],
        "recipes": detected["recipes"],
    }


def preview_profile(
    base_url: str,
    configuration: dict[str, Any],
    *,
    allow_fixture: bool = False,
    http_client: httpx.Client | None = None,
    proxy_url: str | None = None,
    js_renderer: Callable[..., tuple[str, str, int]] | None = None,
) -> dict[str, Any]:
    start_url = str(configuration.get("start_url") or base_url).strip()
    render_mode = str(configuration.get("render_mode") or "http").strip().lower()
    validate_target_url(base_url, allow_fixture=allow_fixture)
    validate_target_url(start_url, allow_fixture=allow_fixture)
    if not same_origin(start_url, base_url):
        raise ValueError("start_url must match approved source origin")

    owns_client = http_client is None
    client_kwargs: dict[str, Any] = {
        "headers": DEFAULT_SCRAPER_HEADERS,
        "follow_redirects": False,
        "timeout": 15.0,
    }
    if proxy_url:
        client_kwargs["proxy"] = proxy_url
    client = http_client or httpx.Client(**client_kwargs)
    try:
        rp = load_robots_parser(client, base_url, allow_fixture=allow_fixture)
        if rp is not None and not rp.can_fetch("*", start_url):
            raise ValueError(f"Blocked by robots.txt: {start_url}")
        if render_mode == "js":
            html, final_url, status_code, content_bytes = render_js_page(
                start_url,
                base_url=base_url,
                allow_fixture=allow_fixture,
                proxy_url=proxy_url,
                js_renderer=js_renderer,
            )
            response = None
        else:
            response = fetch_with_validated_redirects(
                client, start_url, base_url, allow_fixture=allow_fixture
            )
            html = response.text
            final_url = str(response.url)
            content_bytes = response.content
            status_code = response.status_code
    finally:
        if owns_client:
            client.close()

    wall = _detect_access_wall(html, final_url, status_code)
    if wall is not None and status_code in {401, 403}:
        raise ValueError(
            f"Target URL stopped cleanly at {wall}; login walls and CAPTCHAs are never bypassed."
        )
    if response is not None:
        response.raise_for_status()
    elif status_code >= 400:
        raise ValueError(f"HTTP {status_code} rendering {final_url}")

    items, next_url = parse_html_items(html, final_url, configuration)
    if wall is not None and not items:
        raise ValueError(
            f"Target URL stopped cleanly at {wall}; login walls and CAPTCHAs are never bypassed."
        )
    max_depth = max(1, min(int(configuration.get("max_depth", 1) or 1), 3))
    link_selector = str(configuration.get("link_selector") or "").strip()
    follow_links = (
        extract_follow_links(
            html,
            final_url,
            base_url,
            link_selector=link_selector,
            allow_fixture=allow_fixture,
        )
        if max_depth > 1 or link_selector
        else []
    )
    valid_count = sum(1 for item in items if item["valid"])
    return {
        "url": final_url,
        "render_mode": render_mode,
        "http_status": status_code,
        "byte_size": len(content_bytes),
        "content_hash": hashlib.sha256(content_bytes).hexdigest(),
        "next_page_url": next_url,
        "total_items": len(items),
        "valid_count": valid_count,
        "invalid_count": len(items) - valid_count,
        "sample_items": items[:10],
        "max_depth": max_depth,
        "discovered_links_count": len(follow_links),
        "sample_discovered_links": follow_links[:10],
    }


MARKDOWN_STRIP_TAGS = {"script", "style", "nav", "footer", "aside", "noscript", "svg"}
_PRE_STRIP_RE = re.compile(
    r"<(script|style|noscript|svg)\b[^>]*>.*?</\1\s*>",
    re.IGNORECASE | re.DOTALL,
)
_SITEMAP_LOC_RE = re.compile(r"<loc>\s*([^<\s]+)\s*</loc>", re.IGNORECASE)


class _LLMMarkdownParser(HTMLParser):
    """Deterministic HTML-to-Markdown converter stripping chrome and boilerplate."""

    def __init__(self, page_url: str) -> None:
        super().__init__(convert_charrefs=True)
        self.page_url = page_url
        self.title_parts: list[str] = []
        self._in_title = False
        self._in_head = False
        self._strip_depth = 0
        self._chunks: list[str] = []
        self._list_stack: list[tuple[str, int]] = []
        self._link_stack: list[tuple[str | None, list[str]]] = []
        self._in_pre = False
        self._in_code = False
        self._in_table = False
        self._table_rows: list[list[str]] = []
        self._current_row: list[str] | None = None
        self._current_cell: list[str] | None = None
        self._heading_level = 0
        self._heading_buf: list[str] | None = None
        self._first_h1 = ""

    def _emit(self, text: str) -> None:
        if self._current_cell is not None:
            self._current_cell.append(text)
        elif self._link_stack:
            self._link_stack[-1][1].append(text)
        elif self._heading_buf is not None:
            self._heading_buf.append(text)
        else:
            self._chunks.append(text)

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        t = tag.lower()
        if t == "head":
            self._in_head = True
            return
        if t == "title" and self._strip_depth == 0:
            self._in_title = True
            return
        if t in MARKDOWN_STRIP_TAGS:
            self._strip_depth += 1
            return
        if self._strip_depth > 0 or self._in_head:
            return

        attr_map = {k.lower(): (v or "") for k, v in attrs}

        if t in {"h1", "h2", "h3", "h4", "h5", "h6"}:
            self._heading_level = int(t[1])
            self._heading_buf = []
        elif t == "p":
            self._emit("\n\n")
        elif t == "br":
            self._emit("\n")
        elif t == "hr":
            self._emit("\n\n---\n\n")
        elif t == "blockquote":
            self._emit("\n\n> ")
        elif t == "pre":
            self._in_pre = True
            self._emit("\n\n```\n")
        elif t == "code" and not self._in_pre:
            self._in_code = True
            self._emit("`")
        elif t == "ul":
            self._list_stack.append(("ul", 0))
            self._emit("\n")
        elif t == "ol":
            self._list_stack.append(("ol", 0))
            self._emit("\n")
        elif t == "li":
            indent = "  " * max(0, len(self._list_stack) - 1)
            if self._list_stack:
                kind, idx = self._list_stack[-1]
                idx += 1
                self._list_stack[-1] = (kind, idx)
                marker = f"{idx}. " if kind == "ol" else "- "
            else:
                marker = "- "
            self._emit(f"\n{indent}{marker}")
        elif t == "a":
            raw_href = attr_map.get("href", "").strip()
            resolved: str | None = None
            if raw_href and not raw_href.startswith(("#", "javascript:", "mailto:", "tel:")):
                try:
                    resolved = canonicalize_url(raw_href, self.page_url)
                except ValueError:
                    resolved = None
            self._link_stack.append((resolved, []))
        elif t == "table":
            self._in_table = True
            self._table_rows = []
        elif t == "tr" and self._in_table:
            self._current_row = []
        elif t in {"th", "td"} and self._current_row is not None:
            self._current_cell = []

    def handle_endtag(self, tag: str) -> None:
        t = tag.lower()
        if t == "head":
            self._in_head = False
            return
        if t == "title":
            self._in_title = False
            return
        if t in MARKDOWN_STRIP_TAGS:
            self._strip_depth = max(0, self._strip_depth - 1)
            return
        if self._strip_depth > 0 or self._in_head:
            return

        if t in {"h1", "h2", "h3", "h4", "h5", "h6"} and self._heading_buf is not None:
            heading_text = " ".join("".join(self._heading_buf).split())
            level = self._heading_level or 1
            self._heading_buf = None
            self._heading_level = 0
            if heading_text:
                if level == 1 and not self._first_h1:
                    self._first_h1 = heading_text
                self._emit(f"\n\n{'#' * level} {heading_text}\n\n")
        elif t in {"p", "blockquote"}:
            self._emit("\n\n")
        elif t == "pre":
            self._in_pre = False
            self._emit("\n```\n\n")
        elif t == "code" and self._in_code:
            self._in_code = False
            self._emit("`")
        elif t in {"ul", "ol"}:
            if self._list_stack:
                self._list_stack.pop()
            self._emit("\n")
        elif t == "a" and self._link_stack:
            resolved, buf = self._link_stack.pop()
            label = " ".join("".join(buf).split())
            if label and resolved:
                self._emit(f"[{label}]({resolved})")
            elif label:
                self._emit(label)
        elif t in {"th", "td"} and self._current_cell is not None:
            cell_text = " ".join("".join(self._current_cell).split()).replace("|", "\\|")
            self._current_cell = None
            if self._current_row is not None:
                self._current_row.append(cell_text)
        elif t == "tr" and self._current_row is not None:
            if any(c.strip() for c in self._current_row):
                self._table_rows.append(self._current_row)
            self._current_row = None
        elif t == "table" and self._in_table:
            self._in_table = False
            if self._table_rows:
                col_count = max(len(r) for r in self._table_rows)
                padded = [r + [""] * (col_count - len(r)) for r in self._table_rows]
                header = "| " + " | ".join(padded[0]) + " |"
                sep = "| " + " | ".join(["---"] * col_count) + " |"
                body = ["| " + " | ".join(r) + " |" for r in padded[1:]]
                table_md = "\n".join([header, sep, *body])
                self._chunks.append(f"\n\n{table_md}\n\n")
            self._table_rows = []

    def handle_data(self, data: str) -> None:
        if self._in_title:
            self.title_parts.append(data)
            return
        if self._strip_depth > 0 or self._in_head:
            return
        if self._in_pre:
            self._emit(data)
            return
        cleaned = re.sub(r"[ \t\r\f\v]+", " ", data)
        if cleaned.strip():
            self._emit(cleaned)
        elif " " in cleaned and self._chunks and not self._chunks[-1].endswith((" ", "\n")):
            self._emit(" ")

    def get_result(self) -> tuple[str, str]:
        title = " ".join("".join(self.title_parts).split()) or self._first_h1
        raw_md = "".join(self._chunks)
        lines = [line.rstrip() for line in raw_md.splitlines()]
        collapsed = re.sub(r"\n{3,}", "\n\n", "\n".join(lines)).strip()
        return title, collapsed


def html_to_llm_markdown(html: str, page_url: str) -> tuple[str, str]:
    """Strip boilerplate chrome/scripts/styles and convert HTML into clean LLM Markdown."""
    cleaned_html = _PRE_STRIP_RE.sub("", html or "")
    parser = _LLMMarkdownParser(page_url)
    parser.feed(cleaned_html)
    parser.close()
    return parser.get_result()


def scrape_url_to_markdown(
    start_url: str,
    *,
    render_mode: str = "http",
    allow_fixture: bool = False,
    http_client: httpx.Client | None = None,
    proxy_url: str | None = None,
    js_renderer: Callable[..., tuple[str, str, int]] | None = None,
) -> dict[str, Any]:
    """Fetch an approved public URL and return LLM-ready Markdown + token metrics."""
    clean_url = start_url.strip()
    mode = (render_mode or "http").strip().lower()
    validate_target_url(clean_url, allow_fixture=allow_fixture)
    parsed = urlparse(clean_url)
    base_url = f"{parsed.scheme.lower()}://{parsed.netloc.lower()}"

    owns_client = http_client is None
    client_kwargs: dict[str, Any] = {
        "headers": DEFAULT_SCRAPER_HEADERS,
        "follow_redirects": False,
        "timeout": 15.0,
    }
    if proxy_url:
        client_kwargs["proxy"] = proxy_url
    client = http_client or httpx.Client(**client_kwargs)
    try:
        rp = load_robots_parser(client, base_url, allow_fixture=allow_fixture)
        if rp is not None and not rp.can_fetch("*", clean_url):
            raise ValueError(f"Blocked by robots.txt: {clean_url}")
        if mode == "js":
            html, final_url, status_code, content_bytes = render_js_page(
                clean_url,
                base_url=base_url,
                allow_fixture=allow_fixture,
                proxy_url=proxy_url,
                js_renderer=js_renderer,
            )
            response = None
        else:
            response = fetch_with_validated_redirects(
                client, clean_url, base_url, allow_fixture=allow_fixture
            )
            html = response.text
            final_url = str(response.url)
            content_bytes = response.content
            status_code = response.status_code
    finally:
        if owns_client:
            client.close()

    wall = _detect_access_wall(html, final_url, status_code)
    if wall is not None:
        raise ValueError(
            f"Target URL stopped cleanly at {wall}; login walls and CAPTCHAs are never bypassed."
        )
    if response is not None:
        response.raise_for_status()
    elif status_code >= 400:
        raise ValueError(f"HTTP {status_code} rendering {final_url}")

    title, markdown = html_to_llm_markdown(html, final_url)
    raw_html_bytes = len(content_bytes)
    markdown_bytes = len(markdown.encode("utf-8"))
    estimated_raw_tokens = max(1, (raw_html_bytes + 3) // 4) if raw_html_bytes > 0 else 0
    estimated_md_tokens = (markdown_bytes + 3) // 4 if markdown_bytes > 0 else 0
    if estimated_raw_tokens > 0:
        raw_savings = (1.0 - (estimated_md_tokens / estimated_raw_tokens)) * 100.0
        token_savings_pct = round(max(0.0, min(100.0, raw_savings)), 1)
    else:
        token_savings_pct = 0.0

    return {
        "url": final_url,
        "title": title,
        "markdown": markdown,
        "raw_html_bytes": raw_html_bytes,
        "markdown_bytes": markdown_bytes,
        "estimated_raw_tokens": estimated_raw_tokens,
        "estimated_md_tokens": estimated_md_tokens,
        "token_savings_pct": token_savings_pct,
        "content_hash": hashlib.sha256(content_bytes).hexdigest(),
        "render_mode": mode,
        "http_status": status_code,
    }


def map_site_urls(
    start_url: str,
    *,
    max_urls: int = 100,
    allow_fixture: bool = False,
    http_client: httpx.Client | None = None,
    proxy_url: str | None = None,
) -> dict[str, Any]:
    """Discover same-origin site URLs from sitemap.xml and start page <a href> links."""
    clean_url = start_url.strip()
    validate_target_url(clean_url, allow_fixture=allow_fixture)
    capped_max = max(1, min(int(max_urls), 100))
    parsed = urlparse(clean_url)
    origin = f"{parsed.scheme.lower()}://{parsed.netloc.lower()}"

    owns_client = http_client is None
    client_kwargs: dict[str, Any] = {
        "headers": DEFAULT_SCRAPER_HEADERS,
        "follow_redirects": False,
        "timeout": 15.0,
    }
    if proxy_url:
        client_kwargs["proxy"] = proxy_url
    client = http_client or httpx.Client(**client_kwargs)

    sitemap_found = False
    seen: set[str] = set()
    urls: list[dict[str, str]] = []

    def _add_url(raw_candidate: str, source_label: str, base_for_join: str) -> None:
        if len(urls) >= capped_max:
            return
        try:
            canonical = canonicalize_url(raw_candidate, base_for_join)
            if not same_origin(canonical, origin):
                return
            validate_target_url(canonical, allow_fixture=allow_fixture)
        except ValueError:
            return
        parsed_c = urlparse(canonical)
        if any(parsed_c.path.lower().endswith(ext) for ext in SKIP_LINK_EXTENSIONS):
            return
        if canonical in seen:
            return
        seen.add(canonical)
        urls.append(
            {
                "url": canonical,
                "source": source_label,
                "path": parsed_c.path or "/",
            }
        )

    final_url = clean_url
    try:
        rp = load_robots_parser(client, origin, allow_fixture=allow_fixture)
        if rp is not None and not rp.can_fetch("*", clean_url):
            raise ValueError(f"Blocked by robots.txt: {clean_url}")

        # 1. Inspect /sitemap.xml if present
        sitemap_url = f"{origin}/sitemap.xml"
        try:
            sm_res = fetch_with_validated_redirects(
                client, sitemap_url, origin, allow_fixture=allow_fixture
            )
            if sm_res.status_code == 200 and "<loc>" in sm_res.text.lower():
                sitemap_found = True
                for loc in _SITEMAP_LOC_RE.findall(sm_res.text):
                    _add_url(loc.strip(), "sitemap", origin)
                    if len(urls) >= capped_max:
                        break
        except Exception:
            pass

        # 2. Fetch start_url and extract same-origin <a href> links
        response = fetch_with_validated_redirects(
            client, clean_url, origin, allow_fixture=allow_fixture
        )
        html = response.text
        final_url = str(response.url)
        wall = _detect_access_wall(html, final_url, response.status_code)
        if wall is not None:
            raise ValueError(
                f"Target URL stopped cleanly at {wall}; "
                "login walls and CAPTCHAs are never bypassed."
            )
        response.raise_for_status()

        _add_url(final_url, "page", origin)
        for link in extract_follow_links(
            html, final_url, origin, allow_fixture=allow_fixture
        ):
            _add_url(link, "page", final_url)
            if len(urls) >= capped_max:
                break
    finally:
        if owns_client:
            client.close()

    return {
        "origin": origin,
        "start_url": final_url,
        "sitemap_found": sitemap_found,
        "total_urls": len(urls),
        "urls": urls,
    }


def sign_webhook_payload(
    body_bytes: bytes, secret: str | None = None
) -> str:
    active_secret = secret if secret is not None else settings.webhook_signing_secret
    digest = hmac.new(active_secret.encode("utf-8"), body_bytes, hashlib.sha256).hexdigest()
    return f"sha256={digest}"


def dispatch_webhook_event(
    db: Session,
    webhook: WebhookEndpoint,
    event: str,
    data: dict[str, Any],
    *,
    http_client: httpx.Client | None = None,
    signing_secret: str | None = None,
) -> dict[str, Any]:
    """Deliver a signed JSON webhook event with strict SSRF validation and bounded timeout."""
    validate_target_url(webhook.target_url, allow_fixture=False)
    payload = {
        "event": event,
        "timestamp": utcnow().isoformat(),
        "webhook_id": webhook.id,
        "data": data,
    }
    body_bytes = json.dumps(payload, sort_keys=True, separators=(",", ":")).encode("utf-8")
    signature = sign_webhook_payload(
        body_bytes, signing_secret or settings.webhook_signing_secret
    )
    headers = {
        "Content-Type": "application/json",
        "X-Platform-Signature": signature,
        "X-Platform-Event": event,
    }

    owns_client = http_client is None
    client = http_client or httpx.Client(timeout=5.0, follow_redirects=False)
    status_code: int | None = None
    error_msg: str | None = None
    ok = False
    try:
        resp = client.post(
            webhook.target_url,
            content=body_bytes,
            headers=headers,
            follow_redirects=False,
        )
        status_code = resp.status_code
        ok = 200 <= resp.status_code < 300
        if not ok:
            error_msg = f"HTTP {resp.status_code}"
    except Exception as exc:
        error_msg = str(exc)[:500]
    finally:
        if owns_client:
            client.close()

    webhook.last_status_code = status_code
    webhook.last_triggered_at = utcnow()
    webhook.last_error = error_msg
    db.commit()
    db.refresh(webhook)
    return {
        "ok": ok,
        "webhook_id": webhook.id,
        "event": event,
        "status_code": status_code,
        "signature": signature,
        "error": error_msg,
    }


def _matching_enabled_webhooks(
    db: Session, source_id: str, event_name: str
) -> list[WebhookEndpoint]:
    hooks = list(
        db.scalars(select(WebhookEndpoint).where(WebhookEndpoint.is_enabled.is_(True))).all()
    )
    matched: list[WebhookEndpoint] = []
    for hook in hooks:
        if hook.source_id is not None and hook.source_id != source_id:
            continue
        subscribed = hook.events or []
        if subscribed and event_name not in subscribed and "*" not in subscribed:
            continue
        matched.append(hook)
    return matched


def dispatch_diff_change_webhooks(
    db: Session,
    source_id: str,
    job_id: str,
    diff_summary: dict[str, Any],
    *,
    added: list[dict[str, Any]] | None = None,
    changed: list[dict[str, Any]] | None = None,
    http_client: httpx.Client | None = None,
) -> list[dict[str, Any]]:
    """Notify enabled webhooks subscribed to change alerts when added/changed records exist."""
    if (diff_summary.get("added_count", 0) <= 0) and (diff_summary.get("changed_count", 0) <= 0):
        return []

    results: list[dict[str, Any]] = []
    for hook in _matching_enabled_webhooks(db, source_id, "job.diff.changed"):
        try:
            res = dispatch_webhook_event(
                db,
                hook,
                "job.diff.changed",
                {
                    "job_id": job_id,
                    "source_id": source_id,
                    "summary": diff_summary,
                    "added_sample": (added or [])[:5],
                    "changed_sample": (changed or [])[:5],
                },
                http_client=http_client,
            )
            results.append(res)
        except Exception as exc:
            results.append(
                {
                    "ok": False,
                    "webhook_id": hook.id,
                    "event": "job.diff.changed",
                    "status_code": None,
                    "error": str(exc),
                }
            )
    return results


def _dispatch_job_completed_webhooks(db: Session, job: CollectionJob) -> None:
    """Non-fatally fire `job.completed` webhooks when a job finishes completed or partial."""
    for hook in _matching_enabled_webhooks(db, job.source_id, "job.completed"):
        with contextlib.suppress(Exception):
            dispatch_webhook_event(
                db,
                hook,
                "job.completed",
                {
                    "job_id": job.id,
                    "source_id": job.source_id,
                    "status": job.status,
                    "accepted_count": job.accepted_count,
                    "quarantined_count": job.quarantined_count,
                    "duplicate_count": job.duplicate_count,
                    "pages_fetched": job.pages_fetched,
                },
            )


def save_capture_bytes(job_id: str, evidence_id: str, content: bytes) -> str:
    base_dir = Path(settings.capture_dir) / job_id
    base_dir.mkdir(parents=True, exist_ok=True)
    target = base_dir / f"{evidence_id}.html"
    target.write_bytes(content)
    return str(target)


def _claim_job_atomically(
    db: Session, job_id: str, worker_id: str
) -> tuple[CollectionJob, int] | None:
    job = db.get(CollectionJob, job_id)
    if job is None:
        raise ValueError(f"Collection job not found: {job_id}")

    now = utcnow()
    if job.status in {
        JobStatus.CANCELLED.value,
        JobStatus.PAUSED.value,
        JobStatus.COMPLETED.value,
        JobStatus.PARTIAL.value,
        JobStatus.FAILED.value,
    }:
        return None

    if job.status == JobStatus.RUNNING.value and job.lease_expires_at is not None:
        lease = job.lease_expires_at
        if lease.tzinfo is None:
            lease = lease.replace(tzinfo=UTC)
        if lease > now:
            return None

    expected_attempt = job.execution_attempt
    new_attempt = expected_attempt + 1
    res = db.execute(
        update(CollectionJob)
        .where(
            CollectionJob.id == job_id,
            CollectionJob.execution_attempt == expected_attempt,
            CollectionJob.status.in_([JobStatus.QUEUED.value, JobStatus.RUNNING.value]),
        )
        .values(
            execution_attempt=new_attempt,
            worker_instance_id=worker_id,
            status=JobStatus.RUNNING.value,
            lease_expires_at=now + timedelta(minutes=5),
            error_message=None,
            updated_at=now,
        )
    )
    db.commit()
    if res.rowcount != 1:
        return None

    db.refresh(job)
    return job, new_attempt


def _is_attempt_still_owner(db: Session, job_id: str, attempt: int) -> bool:
    row = db.execute(
        select(CollectionJob.execution_attempt, CollectionJob.status).where(
            CollectionJob.id == job_id
        )
    ).first()
    if row is None:
        return False
    current_attempt, current_status = row
    return current_attempt == attempt and current_status == JobStatus.RUNNING.value


def execute_collection_job(
    db: Session,
    job_id: str,
    worker_id: str,
    http_client: httpx.Client | None = None,
    js_renderer: Callable[..., tuple[str, str, int]] | None = None,
) -> CollectionJob:
    claimed = _claim_job_atomically(db, job_id, worker_id)
    if claimed is None:
        existing = db.get(CollectionJob, job_id)
        if existing is None:
            raise ValueError(f"Collection job not found: {job_id}")
        return existing

    job, attempt = claimed
    source = db.get(Source, job.source_id)
    profile = db.get(ProfileVersion, job.profile_version_id)
    if source is None or profile is None:
        job.status = JobStatus.FAILED.value
        job.error_message = "Pinned source or profile version missing"
        db.commit()
        return job

    if source.approval_status != "approved":
        job.status = JobStatus.FAILED.value
        job.error_message = f"Source '{source.name}' is not approved"
        db.commit()
        return job

    config = profile.configuration
    max_pages = max(1, min(int(config.get("max_pages", 3)), 20))
    max_depth = max(1, min(int(config.get("max_depth", 1) or 1), 3))
    link_selector = str(config.get("link_selector") or "").strip()
    proxy_mode = str(config.get("proxy_mode") or "auto")
    render_mode = str(config.get("render_mode") or "http").strip().lower()
    start_url = str(config.get("start_url") or source.base_url).strip()
    initial_url = job.next_url or start_url
    visited: set[str] = set()
    for ev_url in db.scalars(select(RawEvidence.url).where(RawEvidence.job_id == job.id)).all():
        try:
            visited.add(canonicalize_url(ev_url, source.base_url))
        except ValueError:
            visited.add(ev_url)
    url_queue: deque[tuple[str, int]] = deque([(initial_url, 1)]) if initial_url else deque()
    queued_urls: set[str] = (
        {canonicalize_url(initial_url, source.base_url)} if initial_url else set()
    )
    seen_dedup_keys: set[str] = set(
        db.scalars(
            select(AcceptedRecord.deduplication_key).where(AcceptedRecord.job_id == job.id)
        ).all()
    )

    db.add(
        ExecutionEvent(
            job_id=job.id,
            stage="fetching",
            level="info",
            message=(
                f"Started scraping {start_url} "
                f"(max_pages={max_pages}, max_depth={max_depth}, proxy={proxy_mode})"
            ),
            details={
                "start_url": start_url,
                "max_pages": max_pages,
                "max_depth": max_depth,
                "link_selector": link_selector or None,
                "proxy_mode": proxy_mode,
            },
            occurred_at=utcnow(),
        )
    )
    db.commit()

    owns_client = http_client is None
    client = http_client or httpx.Client(
        headers=DEFAULT_SCRAPER_HEADERS, follow_redirects=False, timeout=15.0
    )
    had_page_error = False

    try:
        from app.core.proxies import fetch_with_proxy_failover

        rp = load_robots_parser(
            client,
            source.base_url,
            allow_fixture=source.is_fixture,
            db=db if http_client is None else None,
            proxy_mode=proxy_mode,
        )

        while url_queue and job.pages_fetched < max_pages:
            if not _is_attempt_still_owner(db, job.id, attempt):
                return db.get(CollectionJob, job.id) or job

            raw_next_url, current_depth = url_queue.popleft()
            canonical_page = canonicalize_url(raw_next_url, source.base_url)
            if canonical_page in visited:
                continue
            try:
                validate_target_url(canonical_page, allow_fixture=source.is_fixture)
                if not same_origin(canonical_page, source.base_url):
                    raise ValueError(f"Blocked cross-origin link: {canonical_page}")
            except ValueError as sec_exc:
                db.add(
                    ExecutionEvent(
                        job_id=job.id,
                        stage="fetching",
                        level="warning",
                        message=str(sec_exc),
                        details={"url": canonical_page, "depth": current_depth},
                        occurred_at=utcnow(),
                    )
                )
                continue

            if rp is not None and not rp.can_fetch("*", canonical_page):
                msg = f"Blocked by robots.txt: {canonical_page}"
                db.add(
                    ExecutionEvent(
                        job_id=job.id,
                        stage="fetching",
                        level="warning",
                        message=msg,
                        details={"url": canonical_page, "depth": current_depth},
                        occurred_at=utcnow(),
                    )
                )
                if current_depth > 1:
                    continue
                had_page_error = True
                job.error_message = msg
                break

            visited.add(canonical_page)
            origin_key = urlparse(source.base_url).netloc.lower()
            rate_wait_ms = 0
            if http_client is None and source.rate_limit_ms > 0:
                rate_wait_ms = int(
                    round(acquire_origin_rate_slot(origin_key, source.rate_limit_ms) * 1000)
                )

            if render_mode == "js":
                proxy_url: str | None = None
                if http_client is None and proxy_mode != "direct":
                    from app.core.proxies import ordered_enabled_proxies

                    proxies = ordered_enabled_proxies(db)
                    if proxy_mode not in {"", "auto"}:
                        pm_low = proxy_mode.lower()
                        proxies = [
                            p
                            for p in proxies
                            if p.id == proxy_mode
                            or p.name == proxy_mode
                            or pm_low in p.proxy_url.lower()
                        ]
                    proxy_url = proxies[0].proxy_url if proxies else None

                rendered_html, rendered_url, rendered_status, content_bytes = render_js_page(
                    canonical_page,
                    base_url=source.base_url,
                    allow_fixture=source.is_fixture,
                    proxy_url=proxy_url,
                    js_renderer=js_renderer,
                )
                used_proxy = proxy_url
                if rendered_status >= 400:
                    had_page_error = True
                    job.next_url = canonical_page
                    wall = _detect_access_wall(rendered_html, rendered_url, rendered_status)
                    if wall is not None:
                        job.error_message = (
                            f"Stopped cleanly at {wall} ({rendered_url}); no bypass attempted"
                        )
                        db.add(
                            ExecutionEvent(
                                job_id=job.id,
                                stage=wall,
                                level="warning",
                                message=job.error_message,
                                details={
                                    "url": rendered_url,
                                    "status": rendered_status,
                                    "wall": wall,
                                    "render_mode": "js",
                                    "depth": current_depth,
                                },
                                occurred_at=utcnow(),
                            )
                        )
                    else:
                        job.error_message = f"HTTP {rendered_status} rendering {canonical_page}"
                        db.add(
                            ExecutionEvent(
                                job_id=job.id,
                                stage="fetching",
                                level="error",
                                message=job.error_message,
                                details={
                                    "url": canonical_page,
                                    "status": rendered_status,
                                    "render_mode": "js",
                                    "depth": current_depth,
                                },
                                occurred_at=utcnow(),
                            )
                        )
                    break
            else:
                response, used_proxy = fetch_with_proxy_failover(
                    db,
                    canonical_page,
                    source.base_url,
                    allow_fixture=source.is_fixture,
                    http_client=http_client,
                    proxy_mode=proxy_mode,
                )
                wall = _detect_access_wall(
                    response.text, str(response.url), response.status_code
                )
                if wall is not None and (
                    response.status_code in {401, 403} or wall == "captcha_blocked"
                ):
                    had_page_error = True
                    job.next_url = canonical_page
                    job.error_message = (
                        f"Stopped cleanly at {wall} ({response.url}); no bypass attempted"
                    )
                    db.add(
                        ExecutionEvent(
                            job_id=job.id,
                            stage=wall,
                            level="warning",
                            message=job.error_message,
                            details={
                                "url": str(response.url),
                                "status": response.status_code,
                                "wall": wall,
                                "depth": current_depth,
                            },
                            occurred_at=utcnow(),
                        )
                    )
                    db.commit()
                    break

                backoff_retries = 0
                while response.status_code == 429 and backoff_retries < 2:
                    backoff_retries += 1
                    retry_after_hdr = response.headers.get("retry-after", "")
                    try:
                        wait_sec = min(float(retry_after_hdr), 2.0)
                    except ValueError:
                        wait_sec = 0.2 * (2 ** (backoff_retries - 1))
                    db.add(
                        ExecutionEvent(
                            job_id=job.id,
                            stage="anti_flag",
                            level="warning",
                            message=(
                                f"HTTP {response.status_code} anti-flag response at "
                                f"{canonical_page}; adaptive backoff {wait_sec:.2f}s "
                                f"(retry {backoff_retries}/2)"
                            ),
                            details={
                                "url": canonical_page,
                                "status": response.status_code,
                                "retry": backoff_retries,
                                "backoff_sec": wait_sec,
                            },
                            occurred_at=utcnow(),
                        )
                    )
                    db.commit()
                    if http_client is None:
                        time.sleep(wait_sec)
                    response, used_proxy = fetch_with_proxy_failover(
                        db,
                        canonical_page,
                        source.base_url,
                        allow_fixture=source.is_fixture,
                        http_client=http_client,
                        proxy_mode=proxy_mode,
                    )

                if response.status_code >= 400:
                    had_page_error = True
                    job.next_url = canonical_page
                    wall = _detect_access_wall(
                        response.text, str(response.url), response.status_code
                    )
                    if wall is not None:
                        job.error_message = (
                            f"Stopped cleanly at {wall} ({response.url}); no bypass attempted"
                        )
                        db.add(
                            ExecutionEvent(
                                job_id=job.id,
                                stage=wall,
                                level="warning",
                                message=job.error_message,
                                details={
                                    "url": str(response.url),
                                    "status": response.status_code,
                                    "wall": wall,
                                    "depth": current_depth,
                                },
                                occurred_at=utcnow(),
                            )
                        )
                    else:
                        is_anti_flag = response.status_code == 429
                        job.error_message = (
                            f"Circuit breaker tripped on HTTP {response.status_code} at "
                            f"{canonical_page} (checkpoint saved for resume)"
                            if is_anti_flag
                            else f"HTTP {response.status_code} at {canonical_page}"
                        )
                        db.add(
                            ExecutionEvent(
                                job_id=job.id,
                                stage="circuit_breaker" if is_anti_flag else "fetching",
                                level="error",
                                message=job.error_message,
                                details={
                                    "url": canonical_page,
                                    "status": response.status_code,
                                    "checkpoint_next_url": canonical_page,
                                },
                                occurred_at=utcnow(),
                            )
                        )
                    break

                content_bytes = response.content
                rendered_html = response.text
                rendered_url = str(response.url)
                rendered_status = response.status_code

            if not _is_attempt_still_owner(db, job.id, attempt):
                db.rollback()
                return db.get(CollectionJob, job.id) or job

            content_hash = hashlib.sha256(content_bytes).hexdigest()
            evidence = RawEvidence(
                job_id=job.id,
                url=rendered_url,
                http_status=rendered_status,
                content_hash=content_hash,
                storage_path="",
                byte_size=len(content_bytes),
                captured_at=utcnow(),
            )
            db.add(evidence)
            db.flush()
            evidence.storage_path = save_capture_bytes(job.id, evidence.id, content_bytes)

            items, next_url = parse_html_items(rendered_html, rendered_url, config)
            wall = _detect_access_wall(rendered_html, rendered_url, rendered_status)
            if wall is not None and not items:
                had_page_error = True
                job.next_url = canonical_page
                job.error_message = (
                    f"Stopped cleanly at {wall} ({rendered_url}); no bypass attempted"
                )
                db.add(
                    ExecutionEvent(
                        job_id=job.id,
                        stage=wall,
                        level="warning",
                        message=job.error_message,
                        details={"url": rendered_url, "wall": wall, "depth": current_depth},
                        occurred_at=utcnow(),
                    )
                )
                db.commit()
                break

            page_accepted = 0
            page_quarantined = 0
            for item in items:
                if not item["valid"]:
                    db.add(
                        QuarantinedRecord(
                            job_id=job.id,
                            raw_evidence_id=evidence.id,
                            config_hash=job.config_hash,
                            raw_payload=item["raw"],
                            problems=item["problems"],
                            captured_at=utcnow(),
                        )
                    )
                    job.quarantined_count += 1
                    page_quarantined += 1
                    continue

                normalized = item["normalized"]
                dedup_basis = (
                    normalized["url"]
                    if normalized.get("url") and normalized["url"] != rendered_url
                    else json.dumps(normalized, sort_keys=True, ensure_ascii=False)
                )
                dedup_key = hashlib.sha256(dedup_basis.encode("utf-8")).hexdigest()
                if dedup_key in seen_dedup_keys:
                    job.duplicate_count += 1
                    continue
                seen_dedup_keys.add(dedup_key)

                db.add(
                    AcceptedRecord(
                        job_id=job.id,
                        raw_evidence_id=evidence.id,
                        source_id=source.id,
                        config_hash=job.config_hash,
                        deduplication_key=dedup_key,
                        url=str(normalized.get("url") or rendered_url),
                        payload=normalized,
                        captured_at=utcnow(),
                    )
                )
                job.accepted_count += 1
                page_accepted += 1

            # Enqueue pagination link (same depth) and depth-bounded follow links (FR05)
            if next_url and same_origin(next_url, source.base_url):
                try:
                    canon_next = canonicalize_url(next_url, source.base_url)
                    if canon_next not in visited and canon_next not in queued_urls:
                        queued_urls.add(canon_next)
                        url_queue.appendleft((canon_next, current_depth))
                except ValueError:
                    pass

            follow_added = 0
            if current_depth < max_depth:
                discovered = extract_follow_links(
                    rendered_html,
                    rendered_url,
                    source.base_url,
                    link_selector=link_selector,
                    allow_fixture=source.is_fixture,
                )
                for link in discovered:
                    if link not in visited and link not in queued_urls:
                        queued_urls.add(link)
                        url_queue.append((link, current_depth + 1))
                        follow_added += 1

            job.pages_fetched += 1
            job.next_url = url_queue[0][0] if url_queue else None
            job.lease_expires_at = utcnow() + timedelta(minutes=5)
            db.add(
                ExecutionEvent(
                    job_id=job.id,
                    stage="parsing",
                    level="info",
                    message=(
                        f"Page {job.pages_fetched} captured ({len(content_bytes):,} bytes, "
                        f"accepted={page_accepted}, quarantined={page_quarantined}, "
                        f"depth={current_depth}/{max_depth}, route={used_proxy or 'direct'}, "
                        f"mode={render_mode})"
                    ),
                    details={
                        "url": rendered_url,
                        "accepted": page_accepted,
                        "quarantined": page_quarantined,
                        "proxy": used_proxy or "direct",
                        "render_mode": render_mode,
                        "depth": current_depth,
                        "max_depth": max_depth,
                        "links_queued": follow_added,
                        "rate_limit_wait_ms": rate_wait_ms,
                        "sha256": content_hash[:16],
                    },
                    occurred_at=utcnow(),
                )
            )
            db.commit()

        if not _is_attempt_still_owner(db, job.id, attempt):
            return db.get(CollectionJob, job.id) or job

        db.refresh(job)
        if had_page_error and job.accepted_count == 0:
            job.status = JobStatus.FAILED.value
        elif had_page_error or job.quarantined_count > 0:
            job.status = JobStatus.PARTIAL.value
        else:
            job.status = JobStatus.COMPLETED.value
        job.lease_expires_at = None
        job.updated_at = datetime.now(UTC)
        event_level = (
            "warning" if job.status in {JobStatus.PARTIAL.value, JobStatus.FAILED.value} else "info"
        )
        db.add(
            ExecutionEvent(
                job_id=job.id,
                stage="completed",
                level=event_level,
                message=(
                    f"Finished job ({job.status}): {job.accepted_count} accepted, "
                    f"{job.quarantined_count} quarantined, {job.pages_fetched} pages"
                ),
                details={
                    "status": job.status,
                    "accepted": job.accepted_count,
                    "quarantined": job.quarantined_count,
                    "pages": job.pages_fetched,
                },
                occurred_at=utcnow(),
            )
        )
        db.commit()
        if job.status in {JobStatus.COMPLETED.value, JobStatus.PARTIAL.value}:
            _dispatch_job_completed_webhooks(db, job)
    except Exception as exc:
        db.rollback()
        refreshed = db.get(CollectionJob, job_id)
        if refreshed is not None and refreshed.execution_attempt == attempt:
            refreshed.status = JobStatus.FAILED.value
            refreshed.error_message = str(exc)
            refreshed.lease_expires_at = None
            db.commit()
            return refreshed
    finally:
        if owns_client:
            client.close()

    return job


def analyze_job_drift(db: Session, job_id: str) -> dict[str, Any]:
    """Compare job counts against prior run and suggest CSS repair offline."""
    job = db.get(CollectionJob, job_id)
    if job is None:
        raise ValueError(f"Job not found: {job_id}")

    actual_accepted = (
        db.scalar(
            select(func.count()).select_from(AcceptedRecord).where(AcceptedRecord.job_id == job.id)
        )
        or 0
    )
    actual_quarantined = (
        db.scalar(
            select(func.count())
            .select_from(QuarantinedRecord)
            .where(QuarantinedRecord.job_id == job.id)
        )
        or 0
    )
    if actual_accepted > 0 or actual_quarantined > 0:
        accepted_count = int(actual_accepted)
        quarantined_count = int(actual_quarantined)
    else:
        accepted_count = int(job.accepted_count or 0)
        quarantined_count = int(job.quarantined_count or 0)

    done_statuses = [JobStatus.COMPLETED.value, JobStatus.PARTIAL.value]
    prev_job = db.scalar(
        select(CollectionJob)
        .where(
            CollectionJob.source_id == job.source_id,
            CollectionJob.id != job.id,
            CollectionJob.status.in_(done_statuses),
            CollectionJob.created_at <= job.created_at,
        )
        .order_by(CollectionJob.created_at.desc())
    )
    prev_accepted = int(prev_job.accepted_count) if prev_job is not None else None

    zero_accepted_with_quarantine = accepted_count == 0 and quarantined_count > 0
    drop_over_50pct_with_quarantine = (
        prev_accepted is not None
        and prev_accepted > 0
        and accepted_count < (prev_accepted * 0.5)
        and quarantined_count > 0
    )
    drift_detected = bool(zero_accepted_with_quarantine or drop_over_50pct_with_quarantine)

    drop_pct: float | None = None
    if prev_accepted is not None and prev_accepted > 0:
        drop_pct = round(max(0.0, (1.0 - (accepted_count / prev_accepted)) * 100.0), 1)

    reason: str | None = None
    if zero_accepted_with_quarantine:
        reason = (
            f"0 accepted records with {quarantined_count} quarantined row(s); "
            "DOM selectors likely drifted."
        )
    elif drop_over_50pct_with_quarantine:
        reason = (
            f"Accepted count dropped {drop_pct}% ({prev_accepted} -> {accepted_count}) "
            f"with {quarantined_count} quarantined row(s)."
        )

    evidences = list(
        db.scalars(
            select(RawEvidence)
            .where(RawEvidence.job_id == job.id)
            .order_by(RawEvidence.captured_at.asc())
        ).all()
    )
    saved_evidence: RawEvidence | None = None
    saved_html: str | None = None
    for ev in evidences:
        p = Path(ev.storage_path)
        if p.is_file():
            saved_evidence = ev
            saved_html = p.read_text(encoding="utf-8", errors="replace")
            break

    suggested_recipe: dict[str, Any] | None = None
    if saved_html is not None and saved_evidence is not None:
        detected = detect_recipes_from_html(saved_html, saved_evidence.url)
        recipes = detected.get("recipes") or []
        if recipes:
            suggested_recipe = recipes[0]

    profile = db.get(ProfileVersion, job.profile_version_id)
    return {
        "job_id": job.id,
        "source_id": job.source_id,
        "accepted_count": accepted_count,
        "quarantined_count": quarantined_count,
        "previous_job_id": prev_job.id if prev_job else None,
        "previous_accepted_count": prev_accepted,
        "drop_pct": drop_pct,
        "drift_detected": drift_detected,
        "reason": reason,
        "has_saved_html": saved_html is not None,
        "evidence_count": len(evidences),
        "current_configuration": profile.configuration if profile else {},
        "suggested_recipe": suggested_recipe,
    }


class JobConflictError(ValueError):
    """Raised when a state-mutating or diff operation conflicts with job status."""


def replay_job_offline(
    db: Session,
    job_id: str,
    *,
    item_selector: str,
    title_selector: str = "",
    link_selector: str = "",
    required_fields: list[str] | None = None,
    extra_selectors: dict[str, str] | None = None,
) -> dict[str, Any]:
    """Re-parse saved RawEvidence HTML files on disk with repaired selectors (0 network calls)."""
    job = db.get(CollectionJob, job_id)
    if job is None:
        raise ValueError(f"Job not found: {job_id}")
    if job.status == JobStatus.RUNNING.value:
        raise JobConflictError("Cannot replay a job while it is running")

    clean_item_sel = item_selector.strip()
    if not clean_item_sel:
        raise ValueError("item_selector is required")

    fields: dict[str, str] = {}
    if title_selector.strip():
        fields["title"] = title_selector.strip()
    if link_selector.strip():
        fields["url"] = link_selector.strip()
    if extra_selectors:
        for k, v in extra_selectors.items():
            ck = str(k).strip()
            cv = str(v).strip()
            if ck and cv:
                fields[ck] = cv
    if not fields:
        raise ValueError("At least one field selector is required for offline replay")

    evidences = list(
        db.scalars(
            select(RawEvidence)
            .where(RawEvidence.job_id == job.id)
            .order_by(RawEvidence.captured_at.asc())
        ).all()
    )
    if not evidences:
        raise ValueError("No saved RawEvidence snapshots exist for this job")

    seen_dedup_keys: set[str] = set(
        db.scalars(
            select(AcceptedRecord.deduplication_key).where(AcceptedRecord.job_id == job.id)
        ).all()
    )

    replay_cfg: dict[str, Any] = {
        "item_selector": clean_item_sel,
        "fields": fields,
    }
    if required_fields:
        clean_req = [f.strip() for f in required_fields if f and f.strip()]
        if clean_req:
            replay_cfg["required_fields"] = clean_req
    replay_config_hash = compute_config_hash(replay_cfg)
    replay_profile = db.scalar(
        select(ProfileVersion).where(
            ProfileVersion.source_id == job.source_id,
            ProfileVersion.config_hash == replay_config_hash,
        )
    )
    if replay_profile is None:
        latest_ver = db.scalar(
            select(ProfileVersion)
            .where(ProfileVersion.source_id == job.source_id)
            .order_by(ProfileVersion.version.desc())
        )
        replay_profile = ProfileVersion(
            source_id=job.source_id,
            version=(latest_ver.version + 1) if latest_ver else 1,
            config_hash=replay_config_hash,
            configuration=replay_cfg,
            is_active=False,
        )
        db.add(replay_profile)
        db.flush()

    replayed_evidence_count = 0
    newly_accepted_count = 0

    for ev in evidences:
        path = Path(ev.storage_path)
        if not path.is_file():
            continue
        raw_bytes = path.read_bytes()
        disk_hash = hashlib.sha256(raw_bytes).hexdigest()
        if ev.content_hash and disk_hash != ev.content_hash:
            raise ValueError(f"Saved HTML SHA-256 mismatch for evidence {ev.id}")

        replayed_evidence_count += 1
        html = raw_bytes.decode("utf-8", errors="replace")
        items, _ = parse_html_items(html, ev.url, replay_cfg)

        if items:
            db.execute(
                delete(QuarantinedRecord).where(
                    QuarantinedRecord.job_id == job.id,
                    QuarantinedRecord.raw_evidence_id == ev.id,
                )
            )

        for item in items:
            if not item["valid"]:
                db.add(
                    QuarantinedRecord(
                        job_id=job.id,
                        raw_evidence_id=ev.id,
                        config_hash=replay_config_hash,
                        raw_payload=item["raw"],
                        problems=item["problems"],
                        captured_at=utcnow(),
                    )
                )
                continue

            normalized = item["normalized"]
            dedup_basis = (
                normalized["url"]
                if normalized.get("url") and normalized["url"] != ev.url
                else json.dumps(normalized, sort_keys=True, ensure_ascii=False)
            )
            dedup_key = hashlib.sha256(dedup_basis.encode("utf-8")).hexdigest()
            if dedup_key in seen_dedup_keys:
                continue
            seen_dedup_keys.add(dedup_key)

            db.add(
                AcceptedRecord(
                    job_id=job.id,
                    raw_evidence_id=ev.id,
                    source_id=job.source_id,
                    config_hash=replay_config_hash,
                    deduplication_key=dedup_key,
                    url=str(normalized.get("url") or ev.url),
                    payload=normalized,
                    captured_at=utcnow(),
                )
            )
            newly_accepted_count += 1

    if replayed_evidence_count == 0:
        raise ValueError("No readable RawEvidence HTML files found on disk")

    db.flush()
    total_accepted = int(
        db.scalar(
            select(func.count()).select_from(AcceptedRecord).where(AcceptedRecord.job_id == job.id)
        )
        or 0
    )
    total_quarantined = int(
        db.scalar(
            select(func.count())
            .select_from(QuarantinedRecord)
            .where(QuarantinedRecord.job_id == job.id)
        )
        or 0
    )
    job.profile_version_id = replay_profile.id
    job.config_hash = replay_config_hash
    job.accepted_count = total_accepted
    job.quarantined_count = total_quarantined
    if total_accepted > 0 and total_quarantined == 0:
        job.status = JobStatus.COMPLETED.value
        job.error_message = None
    elif total_accepted > 0 and total_quarantined > 0:
        job.status = JobStatus.PARTIAL.value
    job.updated_at = datetime.now(UTC)

    db.add(
        ExecutionEvent(
            job_id=job.id,
            stage="offline_replay",
            level="info",
            message=(
                f"Offline quarantine replay ({replayed_evidence_count} snapshot(s), "
                f"0 network requests): rescued {newly_accepted_count} record(s), "
                f"{total_quarantined} remaining quarantined"
            ),
            details={
                "replayed_evidence_count": replayed_evidence_count,
                "newly_accepted_count": newly_accepted_count,
                "remaining_quarantined_count": total_quarantined,
                "network_requests_made": 0,
                "item_selector": clean_item_sel,
                "fields": fields,
            },
            occurred_at=utcnow(),
        )
    )
    db.commit()
    db.refresh(job)

    return {
        "job_id": job.id,
        "replayed_evidence_count": replayed_evidence_count,
        "newly_accepted_count": newly_accepted_count,
        "remaining_quarantined_count": total_quarantined,
        "network_requests_made": 0,
    }
