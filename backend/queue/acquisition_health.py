"""Bounded, local transport diagnostics for acquisition operations."""

from hashlib import sha256

from redis import Redis

from .celery_app import app

DISPATCHER_STATUS = "harbourline:acquisition:dispatcher"
STATUS_TTL = 30


def queue_client():
    return Redis.from_url(
        app.conf.broker_url, socket_timeout=1, socket_connect_timeout=1
    )


def policy_fingerprint(company: str, policy: str) -> str:
    return sha256(f"{company}={policy}".encode()).hexdigest()
