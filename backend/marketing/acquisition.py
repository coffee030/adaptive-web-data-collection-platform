"""Operator-only readiness using local receipts and the existing service transport."""

import json
from typing import Literal
from uuid import UUID

from fastapi import Request
from kombu.exceptions import OperationalError as BrokerError
from redis.exceptions import RedisError
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError

from backend.application.jobs import database_now
from backend.core.profiles import ProfileError
from backend.intelligence.contracts import Ref
from backend.intelligence.store import Scope, partner_token
from backend.marketing.company_models import CompanyRow
from backend.persistence.database import settings
from backend.queue.acquisition_health import (
    DISPATCHER_STATUS,
    policy_fingerprint,
    queue_client,
)
from backend.queue.celery_app import app

from .models import ProviderRow
from .pipeline import SEARCH_LIMIT, STANDARD_LIMIT, _next_reset, _provider_day
from .store import MarketingError, acquisition_blocker

Operation = Literal[
    "m1-discovery", "m1-refresh", "core-collection", "m2-intake", "m2-refresh"
]


def _transport(checks, *, needs_dispatcher, needs_worker):
    if not needs_dispatcher and not needs_worker:
        return None, []
    try:
        with queue_client() as broker:
            broker.ping()
            raw = broker.get(DISPATCHER_STATUS) if needs_dispatcher else None
        checks["queue"] = "available"
    except (RedisError, ValueError, OSError):
        checks["queue"] = "queue_unavailable"
        return None, []
    try:
        status = json.loads(raw) if raw else None
    except (ValueError, UnicodeError):
        status = None
    dispatcher = status if isinstance(status, dict) else None
    if needs_dispatcher:
        checks["dispatcher"] = "available" if dispatcher else "dispatcher_unavailable"
    workers = []
    if needs_worker:
        try:
            workers = [
                status
                for node in app.control.broadcast(
                    "acquisition_status", reply=True, timeout=2
                )
                for status in node.values()
                if isinstance(status, dict) and "credential_present" in status
            ]
        except (BrokerError, RedisError, OSError):
            pass
        checks["worker"] = "available" if workers else "worker_unavailable"
    return dispatcher, workers


def readiness(
    request: Request,
    operation: Operation,
    company: Ref | None = None,
    source: UUID | None = None,
    profile: UUID | None = None,
    provider_access_reviewed: bool = False,
) -> dict:
    state = request.app.state
    checks: dict[str, str] = {}
    details = {}
    policy = None
    youtube = operation.startswith("m1-")
    core = operation == "core-collection"
    if youtube:
        kind = operation.removeprefix("m1-")
        checks["approval"] = (
            acquisition_blocker(state.marketing.config, kind) or "approved"
        )
    try:
        with state.sessions() as session:
            session.execute(text("SELECT 1"))
            checks["database"] = "available"
            if youtube:
                provider = session.get(ProviderRow, 1)
                if provider is None:
                    checks["database"] = "database_unavailable"
                else:
                    now = database_now(session)
                    if provider.blocked:
                        checks["provider"] = "provider_access_blocked"
                    elif provider.resume_at and provider.resume_at > now:
                        checks["provider"] = "provider_cooldown"
                        details["available_after"] = provider.resume_at
                    else:
                        used = 0
                        limit = SEARCH_LIMIT if kind == "discovery" else STANDARD_LIMIT
                        if provider.quota_day == _provider_day(session):
                            used = (
                                provider.search_calls
                                if kind == "discovery"
                                else provider.standard_units
                            )
                        details["local_quota_remaining"] = max(0, limit - used)
                        if used >= limit:
                            checks["provider"] = "quota_limited"
                            details["available_after"] = _next_reset(session)
                        else:
                            checks["provider"] = (
                                "access_reviewed"
                                if provider_access_reviewed
                                else "provider_access_unverified"
                            )
            elif not core:
                cfg = state.intelligence.config
                if (
                    not company
                    or session.get(CompanyRow, company) is None
                    or not (
                        settings().get("MARKETING_PILOT_PASSWORD")
                        and partner_token(cfg)
                    )
                ):
                    checks["company"] = "partner_company_unavailable"
                else:
                    checks["company"] = "registered"
                    try:
                        policy = cfg.policy(session, Scope("partner", company))
                    except MarketingError as error:
                        checks["policy"] = error.code
                    else:
                        checks["policy"] = (
                            "verified" if policy else "commercial_policy_missing"
                        )
        if core:
            if not source or not profile:
                checks["approval"] = "source_or_profile_missing"
            else:
                try:
                    record = state.profiles.get_source(source)
                    version = state.profiles.get_version(source, profile)
                except ProfileError:
                    checks["approval"] = "source_or_profile_missing"
                else:
                    checks["approval"] = (
                        "approved"
                        if record.approval_status
                        == version.approval_status
                        == "approved"
                        else "source_approval_missing"
                    )
    except SQLAlchemyError:
        checks["database"] = "database_unavailable"
    dispatcher, workers = _transport(
        checks, needs_dispatcher=operation != "m2-intake", needs_worker=youtube or core
    )
    if youtube:
        if dispatcher and dispatcher.get(kind):
            checks["dispatcher"] = dispatcher[kind]
        if workers:
            checks["credential"] = (
                "present"
                if all(worker["credential_present"] for worker in workers)
                else "credentials_missing"
            )
            if any(worker.get(kind) for worker in workers):
                checks["worker"] = next(
                    worker[kind] for worker in workers if worker.get(kind)
                )
        else:
            checks["credential"] = "unknown"
    if operation == "m2-refresh" and dispatcher:
        if not dispatcher.get("partner_refresh"):
            checks["inbox"] = "partner_refresh_unconfigured"
        if (
            company
            and policy
            and policy_fingerprint(company, policy)
            not in dispatcher.get("policies", [])
        ):
            checks["dispatcher"] = "commercial_policy_unavailable"
    successful = {
        "approved",
        "available",
        "access_reviewed",
        "registered",
        "verified",
        "present",
    }
    blockers = list(
        dict.fromkeys(value for value in checks.values() if value not in successful)
    )
    return {
        "operation": operation,
        "status": "blocked" if blockers else "ready",
        "checks": checks,
        "blockers": blockers,
        **details,
    }
