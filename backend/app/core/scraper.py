import hashlib
import ipaddress
import json
import socket
import time
from collections.abc import Callable
from datetime import UTC, date, datetime, timedelta
from pathlib import Path
from typing import Any
from urllib.parse import urljoin, urlparse
from urllib.robotparser import RobotFileParser

import httpx
from scrapling.parser import Selector
from sqlalchemy import select, update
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
    if host in {"localhost", "127.0.0.1", "::1"} or host.endswith(".local"):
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
    client: httpx.Client, base_url: str, *, allow_fixture: bool = False
) -> RobotFileParser | None:
    parsed = urlparse(base_url)
    robots_url = f"{parsed.scheme}://{parsed.netloc}/robots.txt"
    try:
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
    text = el.text if hasattr(el, "text") and el.text is not None else el.get_all_text()
    return str(text).strip()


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
                resp = page.goto(target_url, wait_until="networkidle", timeout=bounded_timeout)
                status_code = resp.status if resp is not None else 200
                final_url = page.url
                html = page.content()
            finally:
                browser.close()

    validate_target_url(final_url, allow_fixture=allow_fixture)
    if not same_origin(final_url, base_url):
        raise ValueError(f"Blocked cross-origin JS redirect to {final_url}")
    return html, final_url, status_code, html.encode("utf-8")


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
            if status_code >= 400:
                raise ValueError(f"HTTP {status_code} rendering {final_url}")
        else:
            response = fetch_with_validated_redirects(
                client, start_url, base_url, allow_fixture=allow_fixture
            )
            response.raise_for_status()
            html = response.text
            final_url = str(response.url)
            content_bytes = response.content
            status_code = response.status_code
    finally:
        if owns_client:
            client.close()

    items, next_url = parse_html_items(html, final_url, configuration)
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
    }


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
    proxy_mode = str(config.get("proxy_mode") or "auto")
    render_mode = str(config.get("render_mode") or "http").strip().lower()
    start_url = str(config.get("start_url") or source.base_url).strip()
    current_url: str | None = job.next_url or start_url
    visited: set[str] = set(
        db.scalars(select(RawEvidence.url).where(RawEvidence.job_id == job.id)).all()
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
            message=f"Started scraping {start_url} (max_pages={max_pages}, proxy={proxy_mode})",
            details={"start_url": start_url, "max_pages": max_pages, "proxy_mode": proxy_mode},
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

        rp = load_robots_parser(client, source.base_url, allow_fixture=source.is_fixture)

        while current_url and job.pages_fetched < max_pages:
            if not _is_attempt_still_owner(db, job.id, attempt):
                return db.get(CollectionJob, job.id) or job

            canonical_page = canonicalize_url(current_url, source.base_url)
            if canonical_page in visited:
                break
            if rp is not None and not rp.can_fetch("*", canonical_page):
                had_page_error = True
                job.error_message = f"Blocked by robots.txt: {canonical_page}"
                db.add(
                    ExecutionEvent(
                        job_id=job.id,
                        stage="fetching",
                        level="warning",
                        message=job.error_message,
                        details={"url": canonical_page},
                        occurred_at=utcnow(),
                    )
                )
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
                        proxies = [p for p in proxies if p.id == proxy_mode or p.name == proxy_mode]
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
                backoff_retries = 0
                while response.status_code in {429, 403} and backoff_retries < 2:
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
                    is_anti_flag = response.status_code in {429, 403}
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

            job.pages_fetched += 1
            job.next_url = next_url
            job.lease_expires_at = utcnow() + timedelta(minutes=5)
            db.add(
                ExecutionEvent(
                    job_id=job.id,
                    stage="parsing",
                    level="info",
                    message=(
                        f"Page {job.pages_fetched} captured ({len(content_bytes):,} bytes, "
                        f"accepted={page_accepted}, quarantined={page_quarantined}, "
                        f"route={used_proxy or 'direct'}, mode={render_mode})"
                    ),
                    details={
                        "url": rendered_url,
                        "accepted": page_accepted,
                        "quarantined": page_quarantined,
                        "proxy": used_proxy or "direct",
                        "render_mode": render_mode,
                        "rate_limit_wait_ms": rate_wait_ms,
                        "sha256": content_hash[:16],
                    },
                    occurred_at=utcnow(),
                )
            )
            db.commit()
            current_url = next_url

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
