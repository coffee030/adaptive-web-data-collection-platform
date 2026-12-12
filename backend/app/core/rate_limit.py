from __future__ import annotations

import threading
import time
from collections.abc import Callable
from typing import Any

import redis

from app.config import settings

_LOCK = threading.Lock()
_LOCAL_NEXT_ALLOWED_MS: dict[str, int] = {}
_LOCAL_ETAG_CACHE: dict[str, tuple[str, float]] = {}

_RATE_LIMIT_LUA = """
local key = KEYS[1]
local now_ms = tonumber(ARGV[1])
local gap_ms = tonumber(ARGV[2])
local cur = tonumber(redis.call('GET', key) or '0')
local reserved = math.max(now_ms, cur)
local next_allowed = reserved + gap_ms
redis.call('SET', key, tostring(next_allowed), 'PX', math.max(gap_ms * 4, 10000))
return reserved - now_ms
"""


def _get_redis_client() -> redis.Redis | None:
    try:
        client = redis.Redis.from_url(
            settings.redis_url,
            socket_connect_timeout=0.5,
            socket_timeout=0.5,
            decode_responses=True,
        )
        client.ping()
        return client
    except Exception:
        return None


def acquire_origin_rate_slot(
    origin: str,
    rate_limit_ms: int,
    *,
    redis_client: Any | None = None,
    now_ms_fn: Callable[[], int] | None = None,
    sleep_fn: Callable[[float], None] = time.sleep,
) -> float:
    """Reserve a globally spaced slot for an origin across concurrent workers.

    Uses Redis atomic Lua spacing when reachable and falls back to a thread-safe
    in-process clock map when Redis is unavailable. Returns seconds slept.
    """
    if rate_limit_ms <= 0:
        return 0.0

    clock = now_ms_fn or (lambda: int(time.monotonic() * 1000))
    now_ms = clock()
    wait_ms = 0

    client = redis_client if redis_client is not None else _get_redis_client()
    if client is not None:
        try:
            key = f"platform:ratelimit:{origin.lower()}"
            wait_ms = int(client.eval(_RATE_LIMIT_LUA, 1, key, now_ms, rate_limit_ms))
        except Exception:
            client = None

    if client is None:
        with _LOCK:
            cur_next = _LOCAL_NEXT_ALLOWED_MS.get(origin.lower(), 0)
            reserved = max(now_ms, cur_next)
            _LOCAL_NEXT_ALLOWED_MS[origin.lower()] = reserved + rate_limit_ms
            wait_ms = max(0, reserved - now_ms)

    if wait_ms > 0:
        waited_s = wait_ms / 1000.0
        sleep_fn(waited_s)
        return waited_s
    return 0.0


def reset_local_rate_limits() -> None:
    with _LOCK:
        _LOCAL_NEXT_ALLOWED_MS.clear()
        _LOCAL_ETAG_CACHE.clear()


def get_cached_etag(url: str, *, redis_client: Any | None = None) -> str | None:
    key = f"platform:etag:{url}"
    client = redis_client if redis_client is not None else _get_redis_client()
    if client is not None:
        try:
            val = client.get(key)
            return str(val) if val else None
        except Exception:
            pass
    with _LOCK:
        entry = _LOCAL_ETAG_CACHE.get(url)
        if entry is None:
            return None
        etag, expires_at = entry
        if expires_at <= time.time():
            _LOCAL_ETAG_CACHE.pop(url, None)
            return None
        return etag


def set_cached_etag(
    url: str,
    etag: str,
    *,
    ttl_seconds: int = 3600,
    redis_client: Any | None = None,
) -> None:
    cleaned = etag.strip()
    if not cleaned:
        return
    key = f"platform:etag:{url}"
    client = redis_client if redis_client is not None else _get_redis_client()
    if client is not None:
        try:
            client.set(key, cleaned, ex=max(60, ttl_seconds))
            return
        except Exception:
            pass
    with _LOCK:
        _LOCAL_ETAG_CACHE[url] = (cleaned, time.time() + max(60, ttl_seconds))
