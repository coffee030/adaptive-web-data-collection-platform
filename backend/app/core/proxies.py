import ipaddress
import time
from urllib.parse import urlparse

import httpx
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.scraper import DEFAULT_SCRAPER_HEADERS, fetch_with_validated_redirects
from app.models import ProxyEndpoint, utcnow

ALLOWED_INTERNAL_PROXIES = {"proxy_a", "proxy_b"}


def validate_proxy_url(proxy_url: str) -> str:
    cleaned = proxy_url.strip().rstrip("/")
    parsed = urlparse(cleaned)
    if parsed.scheme.lower() not in {"http", "https"} or not parsed.hostname:
        raise ValueError("Proxy URL must be a valid http:// or https:// endpoint")
    if parsed.username or parsed.password:
        raise ValueError("Embedded credentials in proxy_url are not permitted")
    if parsed.path not in {"", "/"} or parsed.query or parsed.fragment:
        raise ValueError("Proxy URL must not contain a path, query, or fragment")
    host = parsed.hostname.lower()
    if host not in ALLOWED_INTERNAL_PROXIES:
        if host in {"localhost", "127.0.0.1", "::1"} or host.endswith(".local"):
            raise ValueError(f"Blocked internal/loopback proxy host: '{host}'")
        try:
            ip = ipaddress.ip_address(host)
            if ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_reserved:
                raise ValueError(f"Blocked private/reserved proxy IP: '{host}'")
        except ValueError as exc:
            if "Blocked" in str(exc):
                raise
    return cleaned


def check_proxy_health(
    db: Session,
    proxy: ProxyEndpoint,
    http_client: httpx.Client | None = None,
) -> ProxyEndpoint:
    health_url = f"{proxy.proxy_url.rstrip('/')}/health"
    start = time.perf_counter()
    owns_client = http_client is None
    client = http_client or httpx.Client(follow_redirects=False, timeout=3.0)
    try:
        res = client.get(health_url)
        elapsed_ms = max(1, int((time.perf_counter() - start) * 1000))
        if res.status_code == 200:
            proxy.health_status = "healthy"
            proxy.last_latency_ms = elapsed_ms
            proxy.last_error = None
        else:
            proxy.health_status = "unhealthy"
            proxy.last_latency_ms = elapsed_ms
            proxy.last_error = f"Health check returned HTTP {res.status_code}"
    except Exception as exc:
        proxy.health_status = "unhealthy"
        proxy.last_latency_ms = None
        proxy.last_error = str(exc)
    finally:
        if owns_client:
            client.close()
    proxy.last_checked_at = utcnow()
    db.commit()
    db.refresh(proxy)
    return proxy


def ordered_enabled_proxies(db: Session) -> list[ProxyEndpoint]:
    proxies = list(
        db.scalars(select(ProxyEndpoint).where(ProxyEndpoint.is_enabled.is_(True))).all()
    )
    proxies.sort(
        key=lambda p: (
            0 if p.health_status == "healthy" else (1 if p.health_status == "unknown" else 2),
            p.last_latency_ms if p.last_latency_ms is not None else 999_999,
            p.name,
        )
    )
    return proxies


def fetch_with_proxy_failover(
    db: Session,
    target_url: str,
    allowed_base_url: str,
    *,
    allow_fixture: bool = False,
    http_client: httpx.Client | None = None,
    proxy_mode: str = "auto",
) -> tuple[httpx.Response, str | None]:
    if http_client is not None:
        resp = fetch_with_validated_redirects(
            http_client, target_url, allowed_base_url, allow_fixture=allow_fixture
        )
        return resp, None

    if proxy_mode == "direct":
        with httpx.Client(
            headers=DEFAULT_SCRAPER_HEADERS, follow_redirects=False, timeout=15.0
        ) as direct:
            resp = fetch_with_validated_redirects(
                direct, target_url, allowed_base_url, allow_fixture=allow_fixture
            )
            return resp, None

    proxies = ordered_enabled_proxies(db)
    if proxy_mode not in {"", "auto"}:
        proxies = [p for p in proxies if p.id == proxy_mode or p.name == proxy_mode]
        if not proxies:
            raise RuntimeError(f"Requested proxy route '{proxy_mode}' is not enabled or not found")

    if not proxies:
        with httpx.Client(
            headers=DEFAULT_SCRAPER_HEADERS, follow_redirects=False, timeout=15.0
        ) as direct:
            resp = fetch_with_validated_redirects(
                direct, target_url, allowed_base_url, allow_fixture=allow_fixture
            )
            return resp, None

    last_error = "No approved proxy succeeded"
    for proxy in proxies:
        start = time.perf_counter()
        try:
            with httpx.Client(
                proxy=proxy.proxy_url,
                headers=DEFAULT_SCRAPER_HEADERS,
                follow_redirects=False,
                timeout=10.0,
            ) as proxied:
                resp = fetch_with_validated_redirects(
                    proxied, target_url, allowed_base_url, allow_fixture=allow_fixture
                )
            elapsed_ms = max(1, int((time.perf_counter() - start) * 1000))
            if resp.status_code in {502, 503, 504}:
                proxy.health_status = "unhealthy"
                proxy.last_error = f"Upstream proxy HTTP {resp.status_code}"
                proxy.last_checked_at = utcnow()
                db.commit()
                last_error = proxy.last_error
                continue
            proxy.health_status = "healthy"
            proxy.last_latency_ms = elapsed_ms
            proxy.last_error = None
            proxy.last_checked_at = utcnow()
            db.commit()
            return resp, proxy.name
        except ValueError:
            raise
        except Exception as exc:
            proxy.health_status = "unhealthy"
            proxy.last_latency_ms = None
            proxy.last_error = str(exc)
            proxy.last_checked_at = utcnow()
            db.commit()
            last_error = f"{proxy.name}: {exc}"

    raise RuntimeError(f"All approved proxy endpoints failed ({last_error})")
