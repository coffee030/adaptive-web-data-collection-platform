"""Durable agent lifecycle and the authorization boundary for every tool attempt."""

import logging
from datetime import timedelta
from hashlib import sha256
from time import monotonic
from types import SimpleNamespace
from uuid import UUID, uuid4

from celery.exceptions import SoftTimeLimitExceeded
from kombu.exceptions import OperationalError as BrokerError
from pydantic import ValidationError
from redis.exceptions import RedisError
from sqlalchemy import exists, func, select, text
from sqlalchemy.exc import OperationalError

from backend.application.jobs import TERMINAL, database_now
from backend.core.inputs import InputError
from backend.core.profiles import ProfileError
from backend.marketing.company_models import (
    CompanyCampaignRow,
    CompanyRow,
    CompanySessionRow,
    MemberRow,
)
from backend.marketing.store import MarketingError
from backend.persistence.database import settings
from backend.persistence.models import JobRow

from .agent_contracts import (
    PLANNER_VERSION,
    TOOL_VERSION,
    AgentResult,
    AgentStart,
    AgentStatus,
    AgentSummary,
    Alternatives,
    Attempt,
    Budget,
    Event,
    EvidenceState,
    Gap,
    Search,
    Stop,
    Usage,
)
from .agent_models import AgentRunRow
from .agent_planner import acquisition_gap, plan, result_gaps
from .agent_tools import (
    ACTION,
    MAX_CATALOG_BYTES,
    MAX_CATALOG_ROWS,
    RESPONSE_BYTES,
    STATE_BYTES,
    TOOLS,
    RejectedAction,
    ToolContext,
    authorize,
    queries,
    signature,
)
from .hybrid_acquisition import POLL_DELAY, HybridAcquisition
from .hybrid_contracts import MAX_REQUESTS, AcquisitionBaseline, HybridConsent
from .hybrid_models import AcquisitionOperationRow
from .research_models import ResearchRunRow
from .research_preparation import (
    read_snapshot,
    request_fingerprint,
    validate_confirmation,
)
from .research_preparation_contracts import ConfirmedCriteriaSnapshot, ConfirmedResearch
from .store import IntelligenceStore, Scope, lock_scope

LOGGER = logging.getLogger(__name__)
LEASE = timedelta(seconds=35)
RETRY_DELAY = timedelta(seconds=2)
MAX_EVENTS = 48
DISPATCH_LOCK = 290001
TOOL_LOCK = 290002
PUBLIC_RESULTS = {
    "completed",
    "needs_evidence",
    "no_relevant_results",
    "budget_exhausted",
    "deadline_exceeded",
}


def enabled() -> bool:
    return settings().get("MARKETING_AGENT_RESEARCH", "1") == "1"


def agent_fingerprint(
    body: ConfirmedResearch,
    planner_version: str,
    tool_version: str,
    mode="agent",
    consent: HybridConsent | None = None,
) -> str:
    context = (
        f":hybrid:{consent.model_dump_json() if consent is not None else 'local-only'}"
        if mode == "hybrid"
        else ""
    )
    return sha256(
        f"agent:deterministic:{planner_version}:{tool_version}:{request_fingerprint(body)}{context}".encode()
    ).hexdigest()


def confirmed(row: AgentRunRow) -> ConfirmedCriteriaSnapshot:
    try:
        payload = ConfirmedCriteriaSnapshot.model_validate(row.confirmed_criteria)
    except ValidationError:
        raise MarketingError(
            409,
            "research_snapshot_invalid",
            "The confirmed agent context could not be verified",
        ) from None
    snapshot = read_snapshot(
        SimpleNamespace(
            criteria_version=payload.confirmation.version,
            confirmed_criteria=row.confirmed_criteria,
            company_id=row.company_id,
            campaign_id=row.campaign_id,
            brief=payload.proposal.preparation.brief.model_dump(mode="json"),
            request_key=row.request_key,
        )
    )
    body = ConfirmedResearch(
        **dict(snapshot.proposal.preparation),
        request_key=row.request_key,
        confirmation=snapshot.confirmation,
    )
    try:
        consent = (
            HybridConsent.model_validate(row.hybrid_consent)
            if row.hybrid_consent is not None
            else None
        )
    except ValidationError:
        raise MarketingError(
            409,
            "research_snapshot_invalid",
            "The acquisition consent could not be verified",
        ) from None
    if (
        row.request_fingerprint
        != agent_fingerprint(
            body, row.planner_version, row.tool_version, row.mode, consent
        )
        or row.mode not in {"agent", "hybrid"}
        or (row.mode == "agent" and consent is not None)
    ):
        raise MarketingError(
            409,
            "research_snapshot_invalid",
            "The confirmed agent context could not be verified",
        )
    return snapshot


def audit(row, now, kind, attempt=None, code=None, **measurement):
    event = Event(
        at=now,
        kind=kind,
        tool=attempt.action.tool if attempt else None,
        attempt=attempt.number if attempt else None,
        code=code,
        contribution=TOOLS[attempt.action.tool].contribution if attempt else None,
        **measurement,
    )
    row.events = [*row.events, event.model_dump(mode="json", exclude_none=True)][
        -MAX_EVENTS:
    ]
    row.updated_at = now


def stop(row, now, reason: Stop, code: str | None = None):
    row.phase = "terminal"
    row.stop_reason = reason
    row.claim = row.pending = None
    if reason not in PUBLIC_RESULTS:
        row.evidence = EvidenceState().model_dump(mode="json")
    audit(row, now, "stopped", code=code or reason)


def authority(session, scope, actor, reference, now, *, lock=True):
    if not reference:
        return None
    query = (
        select(CompanySessionRow.expires_at)
        .join(MemberRow, MemberRow.username == CompanySessionRow.username)
        .where(
            CompanySessionRow.digest == reference,
            MemberRow.username == actor,
            MemberRow.company_id == scope.workspace,
            CompanySessionRow.expires_at > now,
        )
    )
    if lock:
        query = query.with_for_update(read=True, of=(MemberRow, CompanySessionRow))
    return session.scalar(query)


def owned(session, company, run_id, *, lock=False):
    query = select(AgentRunRow).where(
        AgentRunRow.id == run_id, AgentRunRow.company_id == company
    )
    row = session.scalar(query.with_for_update() if lock else query)
    if row is None:
        raise MarketingError(
            404,
            "agent_run_unavailable",
            "Agent research is unavailable in this company",
        )
    return row


class AgentRuns:
    def __init__(self, store: IntelligenceStore):
        self.store = store
        self.sessions = store.sessions
        self.hybrid = HybridAcquisition(store)

    def start(
        self, session, company, actor, reference, body: AgentStart, *, parent=None
    ):
        scope = Scope("partner", company)
        session.get(CompanyRow, company, with_for_update={"key_share": True})
        now = database_now(session)
        expires = authority(session, scope, actor, reference, now)
        if not enabled() or expires is None:
            raise MarketingError(
                403, "agent_unavailable", "Agent Research Mode is unavailable"
            )
        if (
            body.campaign_id
            and session.get(CompanyCampaignRow, (company, body.campaign_id)) is None
        ):
            raise MarketingError(
                404, "campaign_unavailable", "Campaign unavailable in this company"
            )
        request = ConfirmedResearch.model_validate(
            body.model_dump(exclude={"mode", "planner", "acquisition"})
        )
        snapshot_fingerprint = request_fingerprint(request)
        fingerprint = agent_fingerprint(
            request, PLANNER_VERSION, TOOL_VERSION, body.mode, body.acquisition
        )
        existing = session.scalar(
            select(AgentRunRow).where(
                AgentRunRow.company_id == company,
                AgentRunRow.request_key == body.request_key,
            )
        )
        if existing is not None:
            original = agent_fingerprint(
                request,
                existing.planner_version,
                existing.tool_version,
                body.mode,
                body.acquisition,
            )
            previous_parent = (
                (existing.parent_mode, existing.parent_id)
                if existing.parent_id
                else None
            )
            if (
                existing.request_fingerprint != original
                or existing.actor != actor
                or previous_parent != parent
            ):
                raise MarketingError(
                    409,
                    "research_request_changed",
                    "This request key belongs to a different confirmed request",
                )
            # No catalog or authority locks are needed to replay the original receipt.
            return self.status(session, existing, include_findings=False)
        legacy = session.scalar(
            select(
                exists().where(
                    ResearchRunRow.company_id == company,
                    ResearchRunRow.request_key == body.request_key,
                )
            )
        )
        if legacy:
            raise MarketingError(
                409,
                "research_request_changed",
                "This request key belongs to legacy research",
            )
        if session.scalar(
            select(
                exists().where(
                    AgentRunRow.company_id == company, AgentRunRow.phase != "terminal"
                )
            )
        ):
            raise MarketingError(
                409,
                "agent_capacity",
                "Finish or cancel the existing agent run before starting another",
            )
        policy = self.store.config.policy(session, scope)
        proposal = validate_confirmation(company, request)
        snapshot = ConfirmedCriteriaSnapshot(
            proposal=proposal,
            confirmation=request.confirmation,
            confirmed_at=now,
            request_fingerprint=snapshot_fingerprint,
        )
        budget = Budget()
        if body.mode == "hybrid":
            requests = 0
            if body.acquisition is not None:
                try:
                    _, cap, _, _ = self.hybrid.consent(
                        session, company, snapshot, body.acquisition, now
                    )
                    requests = min(MAX_REQUESTS, cap.limits.requests)
                except (ProfileError, InputError, ValidationError) as error:
                    raise MarketingError(
                        409,
                        "acquisition_authority_changed",
                        "Review the current approved acquisition scope before starting",
                    ) from error
            budget = Budget(
                planner_decisions=16, external_requests=requests, deadline_seconds=900
            )
        row = AgentRunRow(
            id=uuid4(),
            company_id=company,
            actor=actor,
            session_reference=reference,
            authorization_until=expires,
            request_key=body.request_key,
            parent_mode=parent[0] if parent else None,
            parent_id=parent[1] if parent else None,
            request_fingerprint=fingerprint,
            campaign_id=body.campaign_id,
            confirmed_criteria=snapshot.model_dump(mode="json"),
            decision_policy=policy,
            planner_version=PLANNER_VERSION,
            tool_version=TOOL_VERSION,
            mode=body.mode,
            hybrid_consent=body.acquisition.model_dump(mode="json")
            if body.acquisition
            else None,
            phase="queued",
            budget=budget.model_dump(),
            usage=Usage().model_dump(),
            evidence=EvidenceState().model_dump(mode="json"),
            accepted_actions=[],
            events=[],
            created_at=now,
            updated_at=now,
            due_at=now,
            deadline=now + timedelta(seconds=budget.deadline_seconds),
        )
        audit(row, now, "queued")
        session.add(row)
        session.flush()
        return self.status(session, row, include_findings=False)

    def history(self, session, company, campaign, before, limit):
        query = select(AgentRunRow).where(AgentRunRow.company_id == company)
        if campaign:
            query = query.where(AgentRunRow.campaign_id == campaign)
        if before:
            query = query.where(AgentRunRow.created_at < before)
        rows = session.scalars(
            query.order_by(AgentRunRow.created_at.desc(), AgentRunRow.id.desc()).limit(
                limit
            )
        )
        return [
            AgentSummary(
                id=row.id,
                campaign_id=row.campaign_id,
                created_at=row.created_at,
                phase=row.phase,
                stop_reason=row.stop_reason,
                objective="Hybrid research"
                if row.mode == "hybrid"
                else "Local Agent research",
                mode=row.mode,
            )
            for row in rows
        ]

    def status(self, session, row, *, include_findings=True, viewer=None):
        availability = "pending" if row.phase != "terminal" else "unavailable"
        result = None
        publication = None
        acquisition = None
        receipt = None
        scope = Scope("partner", row.company_id)
        lock_scope(session, scope)
        now = database_now(session)
        reason = self.guard_rights(session, row, scope, now, pin_revision=False)
        restricted = reason is not None or row.stop_reason == "authorization_changed"
        if viewer is not None and authority(session, scope, *viewer, now) is None:
            restricted = True
        if not restricted and row.mode == "hybrid":
            op = session.get(AcquisitionOperationRow, row.id)
            if op is not None:
                job = session.get(JobRow, op.job_id)
                try:
                    grant, _, _ = self.hybrid._current(
                        session, row, op, now, execution=False
                    )
                    if not self.hybrid._job_matches(job, op, grant):
                        restricted = True
                    else:
                        receipt = self.hybrid.current_publication(session, row, op, now)
                        acquisition = self.hybrid.status(op, job)
                except (ProfileError, InputError, ValidationError):
                    restricted = True
        else:
            op = None
        if restricted:
            availability = "restricted"
            acquisition = None
        elif (
            include_findings
            and row.stop_reason in PUBLIC_RESULTS
            and row.revision is not None
        ):
            state = EvidenceState.model_validate(row.evidence)
            gaps = result_gaps(state, row.stop_reason)
            if (
                row.mode == "hybrid"
                and acquisition_gap(state)
                and not state.acquired_research_leads
            ):
                if op is None:
                    gaps.append(
                        Gap(
                            code="approved_source_required",
                            disposition="restricted",
                            next_step="Select a matching reviewed capability or ask Data Operations to approve the required source and research purpose.",
                        )
                    )
                elif op.state != "evidence_available":
                    gaps.append(
                        Gap(
                            code="acquisition_gap_unresolved",
                            disposition="missing",
                            next_step="Review the linked collection outcome for this topic and platform.",
                        )
                    )
            if state.recommendation and state.recommendation.decisions:
                # Stored evidence keys are resolved only by the rights-checked Inspector.
                state.recommendation = state.recommendation.model_copy(
                    update={"decisions": None}
                )
            result = AgentResult(evidence=state, gaps=gaps)
            publication = receipt
            availability = "available"
        return AgentStatus(
            id=row.id,
            mode=row.mode,
            campaign_id=None if restricted else row.campaign_id,
            planner_version=row.planner_version,
            tool_version=row.tool_version,
            phase=row.phase,
            stop_reason=row.stop_reason,
            decision_policy=None if restricted else row.decision_policy,
            catalog_revision=None if restricted else row.revision,
            created_at=row.created_at,
            updated_at=row.updated_at,
            deadline=row.deadline,
            budget=None if restricted else row.budget,
            usage=None
            if restricted
            else {**row.usage, "external_requests": acquisition.requests}
            if acquisition
            else row.usage,
            events=[Event(at=event["at"], kind=event["kind"]) for event in row.events]
            if restricted
            else row.events,
            proposal=None if restricted else confirmed(row).proposal,
            current_findings=availability,
            result=result,
            acquisition=acquisition,
            publication=publication,
        )

    def cancel(self, session, company, run_id, viewer):
        row = owned(session, company, run_id, lock=True)
        scope = Scope("partner", company)
        session.get(
            CompanyRow, company, with_for_update={"read": True, "key_share": True}
        )
        now = database_now(session)
        if authority(session, scope, *viewer, now) is None:
            raise MarketingError(
                401, "company_login_required", "Sign in to your company"
            )
        if row.phase != "terminal":
            stop(row, now, "cancelled")
            if row.mode == "hybrid":
                self.hybrid.cancel(session, row.id)
        return self.status(session, row, include_findings=False)

    def guard_rights(self, session, row, scope, now, *, pin_revision=True):
        try:
            policy = self.store.config.policy(session, scope)
        except MarketingError:
            return "authorization_changed", "company_policy_changed"
        if policy != row.decision_policy:
            return "authorization_changed", "company_policy_changed"
        if (
            not enabled()
            or row.authorization_until <= now
            or authority(session, scope, row.actor, row.session_reference, now) is None
        ):
            return "authorization_changed", "initiating_authority_ended"
        if row.evidence_until is not None and row.evidence_until <= now:
            return "review_required", "evidence_expired"
        revision = self.store.current_revision(session, scope, now, policy)
        if row.revision is None and pin_revision:
            row.revision = revision
        if row.revision is not None and row.revision != revision:
            return "review_required", "catalog_changed"
        return None

    def guard_execution(self, session, row, now):
        if row.deadline <= now:
            stop(row, now, "deadline_exceeded")
            if row.mode == "hybrid":
                self.hybrid.cancel(session, row.id)
            return False
        if row.planner_version != PLANNER_VERSION or row.tool_version != TOOL_VERSION:
            stop(row, now, "review_required", "execution_version_changed")
            return False
        reason = self.guard_rights(session, row, Scope("partner", row.company_id), now)
        if reason:
            stop(row, now, *reason)
            if row.mode == "hybrid":
                self.hybrid.cancel(session, row.id)
            return False
        if row.deadline <= (current := database_now(session)):
            stop(row, current, "deadline_exceeded")
            if row.mode == "hybrid":
                self.hybrid.cancel(session, row.id)
            return False
        return True

    @staticmethod
    def claimed(session, run_id, claim, phase):
        row = session.get(AgentRunRow, run_id, with_for_update=True)
        now = database_now(session)
        if row is None or row.claim != claim or row.phase != phase or row.due_at <= now:
            return None, now
        lock_scope(session, Scope("partner", row.company_id))
        now = database_now(session)
        return (row if row.due_at > now else None), now

    def dispatch(self, publish):
        with self.sessions.begin() as session:
            session.execute(text("SET LOCAL statement_timeout = '4s'"))
            if not session.scalar(
                select(func.pg_try_advisory_xact_lock(DISPATCH_LOCK))
            ):
                return False
            now = database_now(session)
            row = session.scalar(
                select(AgentRunRow)
                .where(AgentRunRow.phase != "terminal", AgentRunRow.deadline <= now)
                .order_by(AgentRunRow.deadline)
                .limit(1)
                .with_for_update(skip_locked=True)
            )
            if row is not None:
                stop(row, now, "deadline_exceeded")
                if row.mode == "hybrid":
                    self.hybrid.cancel(session, row.id)
                return True
            busy = session.scalar(
                select(
                    exists().where(
                        AgentRunRow.claim.is_not(None), AgentRunRow.due_at > now
                    )
                )
            )
            if busy:
                return False
            row = session.scalar(
                select(AgentRunRow)
                .where(AgentRunRow.phase != "terminal", AgentRunRow.due_at <= now)
                .order_by(AgentRunRow.due_at, AgentRunRow.id)
                .limit(1)
                .with_for_update(skip_locked=True)
            )
            if row is None:
                return False
            if row.phase == "executing":
                attempt = Attempt.model_validate(row.pending)
                if attempt.retry:
                    stop(row, now, "failed", "worker_interrupted")
                    return True
                audit(row, now, "action_retry", attempt, "worker_interrupted")
            row.claim, row.phase, row.due_at = uuid4(), "planning", now + LEASE
            run_id, claim = row.id, row.claim
            if (
                row.mode != "hybrid"
                or not row.events
                or row.events[-1]["kind"] != "planning"
            ):
                audit(row, now, "planning")
        try:
            publish(run_id, claim)
        except (BrokerError, RedisError, OSError):
            with self.sessions.begin() as session:
                row = session.get(AgentRunRow, run_id, with_for_update=True)
                if row.claim == claim and row.phase == "planning":
                    row.claim, row.phase = None, "queued"
                    row.due_at = database_now(session) + RETRY_DELAY
            return False
        return True

    def reserve(self, run_id, claim):
        with self.sessions.begin() as session:
            session.execute(text("SET LOCAL statement_timeout = '4s'"))
            row, now = self.claimed(session, run_id, claim, "planning")
            if row is None or not self.guard_execution(session, row, now):
                return None
            try:
                snapshot = confirmed(row)
                state = EvidenceState.model_validate(row.evidence)
                budget, usage = (
                    Budget.model_validate(row.budget),
                    Usage.model_validate(row.usage),
                )
                prior = (
                    Attempt.model_validate(row.pending)
                    if row.pending is not None
                    else None
                )
            except (ValidationError, MarketingError):
                stop(row, now, "review_required", "invalid_checkpoint")
                return None
            if prior is None:
                if row.mode == "hybrid" and self.advance_acquisition(
                    session, row, state, now
                ):
                    return None
                if usage.planner_decisions >= budget.planner_decisions:
                    stop(row, now, "budget_exhausted", "planner_budget_exhausted")
                    return None
                usage.planner_decisions += 1
                row.usage = usage.model_dump()
                args = (state, len(queries(snapshot)), budget, usage)
                decision = (
                    plan(*args, has_alternatives=True)
                    if row.mode == "hybrid"
                    and snapshot.proposal.effective_brief.alternative_platforms
                    else plan(*args)
                )
                if decision.stop:
                    if (
                        row.mode == "hybrid"
                        and decision.stop in {"needs_evidence", "no_relevant_results"}
                        and self.propose_acquisition(session, row, snapshot, state, now)
                    ):
                        return None
                    stop(row, now, decision.stop, decision.code)
                    return None
                proposal, purpose = decision.action, decision.code
            else:
                proposal, purpose = prior.action, "retry_read_only_attempt"
            try:
                action = ACTION.validate_python(
                    proposal.model_dump(mode="json")
                    if hasattr(proposal, "model_dump")
                    else proposal
                )
                if isinstance(action, Alternatives) and row.mode != "hybrid":
                    raise RejectedAction("alternative_outside_agent_mode")
                authorize(action, state, snapshot)
                action_key = signature(action)
                if action_key in row.accepted_actions:
                    raise RejectedAction("equivalent_action_repeated")
            except (ValidationError, RejectedAction) as error:
                code = (
                    str(error)
                    if isinstance(error, RejectedAction)
                    else "invalid_action_proposal"
                )
                audit(row, now, "proposal_rejected", code=code)
                stop(row, now, "review_required", code)
                return None
            expansion = (
                prior is None and isinstance(action, Search) and action.query_index > 0
            )
            if usage.tool_attempts >= budget.tool_attempts or (
                expansion and usage.query_expansions >= budget.query_expansions
            ):
                stop(row, now, "budget_exhausted", "tool_budget_exhausted")
                return None
            usage.tool_attempts += 1
            usage.query_expansions += int(expansion)
            attempt = Attempt(
                action=action,
                signature=action_key,
                number=usage.tool_attempts,
                retry=prior is not None,
            )
            row.pending = attempt.model_dump(mode="json")
            row.usage = usage.model_dump()
            row.phase = "executing"
            row.due_at = now + LEASE
            audit(row, now, "action_started", attempt, purpose)
            return (
                Scope("partner", row.company_id),
                snapshot,
                row.revision,
                row.decision_policy,
                state,
                attempt,
            )

    def execute(self, run_id: UUID, claim: UUID):
        started = monotonic()
        reserved = self.reserve(run_id, claim)
        if reserved is None:
            return
        scope, snapshot, revision, policy, state, attempt = reserved
        try:
            with self.sessions.begin() as session:
                session.execute(
                    text("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY")
                )
                session.execute(text("SET LOCAL statement_timeout = '4s'"))
                if not session.scalar(
                    select(func.pg_try_advisory_xact_lock(TOOL_LOCK))
                ):
                    raise MarketingError(
                        503,
                        "tool_temporarily_unavailable",
                        "Another agent tool is still running",
                    )
                now = database_now(session)
                execution = session.execute(
                    select(AgentRunRow.actor, AgentRunRow.session_reference).where(
                        AgentRunRow.id == run_id,
                        AgentRunRow.claim == claim,
                        AgentRunRow.phase == "executing",
                        AgentRunRow.due_at > now,
                        AgentRunRow.deadline > now,
                        AgentRunRow.authorization_until > now,
                    )
                ).first()
                permitted = (
                    execution
                    and enabled()
                    and authority(session, scope, *execution, now, lock=False)
                )
                if not permitted:
                    raise MarketingError(
                        409,
                        "execution_authority_changed",
                        "Agent execution authority changed",
                    )
                catalog = self.store.snapshot_in(
                    session, scope, lexical_limits=(MAX_CATALOG_ROWS, MAX_CATALOG_BYTES)
                )
                if catalog.revision != revision or catalog.decision_policy != policy:
                    raise MarketingError(
                        409, "catalog_changed", "The current catalog changed"
                    )
                context = ToolContext(catalog, snapshot)
                evidence_until = context.valid_until()
                output = TOOLS[attempt.action.tool].execute(
                    context, attempt.action, state
                )
            updated = EvidenceState.model_validate(output.model_dump(mode="json"))
            previous = state.model_dump(mode="json")

            def projection():
                data = updated.model_dump(mode="json")
                delta = updated.model_dump_json(
                    include={key for key in data if data[key] != previous[key]}
                )
                return (
                    data,
                    len(delta.encode()),
                    len(updated.model_dump_json().encode()),
                )

            data, response_bytes, state_bytes = projection()
            if (
                (response_bytes > RESPONSE_BYTES or state_bytes > STATE_BYTES)
                and updated.recommendation
                and updated.recommendation.decisions
                and attempt.action.tool == "evaluate_campaign"
            ):
                # Preserve accepted tool budgets and the commercial decision. The
                # Inspector reports limited provenance when this optional basis cannot fit.
                updated.recommendation = updated.recommendation.model_copy(
                    update={"decisions": None}
                )
                data, response_bytes, state_bytes = projection()
            if response_bytes > RESPONSE_BYTES or state_bytes > STATE_BYTES:
                self.checkpoint(run_id, claim, attempt, reason="response_limit")
                return
            self.checkpoint(
                run_id,
                claim,
                attempt,
                data=data,
                evidence_until=evidence_until,
                elapsed_ms=round((monotonic() - started) * 1000),
                response_bytes=response_bytes,
            )
        except (OperationalError, SoftTimeLimitExceeded):
            self.checkpoint(
                run_id, claim, attempt, reason="tool_temporarily_unavailable"
            )
        except MarketingError as error:
            reason = (
                error.code
                if error.code
                in {
                    "commercial_policy_unavailable",
                    "agent_catalog_limit",
                    "catalog_changed",
                    "execution_authority_changed",
                    "tool_temporarily_unavailable",
                }
                else "tool_failed"
            )
            self.checkpoint(run_id, claim, attempt, reason=reason)
        except (ValidationError, KeyError, ValueError) as error:
            LOGGER.warning(
                "Agent tool %s returned invalid state (%s)",
                attempt.action.tool,
                type(error).__name__,
            )
            self.checkpoint(run_id, claim, attempt, reason="tool_failed")

    @staticmethod
    def wait_for_acquisition(row, now, delay=POLL_DELAY):
        row.phase, row.claim, row.due_at = "queued", None, now + delay

    def propose_acquisition(self, session, row, snapshot, state, now):
        gap = acquisition_gap(state)
        if (
            gap is None
            or snapshot.proposal.effective_brief.campaign.shortlist
            or session.get(AcquisitionOperationRow, row.id) is not None
        ):
            return False
        if row.hybrid_consent is None:
            audit(row, now, "evidence_gap", code=gap)
            audit(row, now, "publication_rejected", code="approved_source_required")
            return False
        try:
            self.hybrid.stage(session, row, snapshot, now, gap)
        except ProfileError as error:
            if error.code == "acquisition_capacity":
                usage = Usage.model_validate(row.usage)
                usage.planner_decisions -= 1
                row.usage = usage.model_dump()
                self.wait_for_acquisition(row, now)
                return True
            stop(row, now, "authorization_changed", "acquisition_authority_changed")
            return True
        except (InputError, ValidationError):
            stop(row, now, "authorization_changed", "acquisition_authority_changed")
            return True
        audit(row, now, "evidence_gap", code=gap)
        audit(row, now, "acquisition_authorized", code="confirmed_static_keyword_scope")
        audit(row, now, "collection_queued", code="linked_core_job_staged")
        self.wait_for_acquisition(row, now)
        return True

    def advance_acquisition(self, session, row, state, now):
        op = session.get(AcquisitionOperationRow, row.id, with_for_update=True)
        if op is None:
            return False
        try:
            if op.publication is not None:
                receipt = self.hybrid.current_publication(session, row, op, now)
                if op.state == "evidence_available":
                    state.acquired_research_leads = len(receipt.records)
                    row.evidence = state.model_dump(mode="json")
                    op.state = "replanned"
                    audit(
                        row,
                        now,
                        "replanned",
                        code="new_research_leads_require_independent_review",
                    )
                    self.wait_for_acquisition(row, now, timedelta())
                    return True
                return False
            if op.state in {"collection_failed", "cancelled"}:
                return False
            grant, _, _ = self.hybrid._current(session, row, op, now, execution=True)
            job = session.get(JobRow, op.job_id)
            if not self.hybrid._job_matches(job, op, grant):
                raise ProfileError(
                    "acquisition_lineage_invalid",
                    "The linked job did not match its authorization",
                )
            if job.execution_attempt and op.state == "collection_queued":
                op.state = "collection_running"
                audit(row, now, "collection_running", code="worker_attempt_recorded")
            if job.status not in TERMINAL:
                self.wait_for_acquisition(row, now)
                return True
            if job.status not in {"succeeded", "partial"}:
                op.state = "collection_failed"
                audit(
                    row,
                    now,
                    "publication_rejected",
                    code=job.error["code"] if job.error else job.status,
                )
                return False
            if op.state != "publication_pending":
                op.state = "publication_pending"
                audit(row, now, "publication_pending", code="validate_core_records")
                self.wait_for_acquisition(row, now, timedelta())
                return True
            receipt = self.hybrid.publication(session, row, op, job, now)
            op.workspace_impact = AcquisitionBaseline(
                receipt_id=receipt.id,
                local_leads=len(state.leads),
                gap=acquisition_gap(state),
            ).model_dump(mode="json")
            if receipt.records:
                audit(row, now, "evidence_available", code="validated_research_records")
                audit(
                    row,
                    now,
                    "revision_transition",
                    code="attributed_run_research_publication",
                )
            else:
                audit(
                    row, now, "replanned", code="acquisition_added_no_relevant_evidence"
                )
            self.wait_for_acquisition(row, now, timedelta())
            return True
        except (ProfileError, InputError, ValidationError, MarketingError):
            self.hybrid.cancel(session, row.id)
            op.state = "publication_rejected"
            audit(
                row,
                now,
                "publication_rejected",
                code="acquisition_authority_or_lineage_changed",
            )
            stop(row, now, "review_required", "acquisition_rights_changed")
            return True

    def checkpoint(
        self,
        run_id,
        claim,
        attempt,
        *,
        data=None,
        evidence_until=None,
        reason=None,
        elapsed_ms=None,
        response_bytes=None,
    ):
        with self.sessions.begin() as session:
            session.execute(text("SET LOCAL statement_timeout = '4s'"))
            row, now = self.claimed(session, run_id, claim, "executing")
            if (
                row is None
                or row.pending != attempt.model_dump(mode="json")
                or not self.guard_execution(session, row, now)
            ):
                return
            if reason in {"catalog_changed", "commercial_policy_unavailable"} or (
                evidence_until and evidence_until <= now
            ):
                stop(row, now, "review_required", reason or "evidence_expired")
                return
            if reason in {"agent_catalog_limit", "response_limit"}:
                stop(row, now, "budget_exhausted", reason)
                return
            if reason:
                if reason == "tool_temporarily_unavailable" and not attempt.retry:
                    row.phase, row.claim, row.due_at = "queued", None, now + RETRY_DELAY
                    audit(row, now, "action_retry", attempt, reason)
                else:
                    stop(row, now, "failed", reason)
                return
            if evidence_until is not None and (
                row.evidence_until is None or evidence_until < row.evidence_until
            ):
                row.evidence_until = evidence_until
            row.evidence = data
            row.accepted_actions = [*row.accepted_actions, attempt.signature]
            usage = Usage.model_validate(row.usage)
            usage.accepted_results += 1
            row.usage = usage.model_dump()
            row.phase, row.claim, row.pending, row.due_at = "queued", None, None, now
            audit(
                row,
                now,
                "action_accepted",
                attempt,
                elapsed_ms=elapsed_ms,
                response_bytes=response_bytes,
            )
