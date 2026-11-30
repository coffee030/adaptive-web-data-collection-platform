"""Company workspace over the accepted Standard, Agent and Hybrid services."""

import json
from hmac import compare_digest, digest

from fastapi.encoders import jsonable_encoder
from pydantic import HttpUrl, TypeAdapter, ValidationError
from sqlalchemy import String, cast, literal, select, tuple_, union_all

from backend.application.jobs import database_now
from backend.core.inputs import InputError
from backend.core.profiles import ProfileError
from backend.marketing.company_models import CompanyRow
from backend.marketing.store import MarketingError
from backend.persistence.models import JobRow

from .agent_contracts import AgentStart
from .agent_models import AgentRunRow
from .agent_runs import AgentRuns, authority, confirmed, owned as agent_owned
from .contracts import private_source_link
from .hybrid_models import AcquisitionOperationRow
from .research_contracts import BusinessBrief
from .research_models import ResearchRunRow
from .research_preparation import prepare, read_snapshot
from .research_runs import ACTIVE, ResearchRuns, change, owned as standard_owned, start
from .store import Scope, lock_scope
from .workspace_contracts import (
    AcquiredLead,
    Acquisition,
    CriteriaChange,
    Cursor,
    FollowupPreview,
    HistoryPage,
    Milestone,
    RunRef,
    RunSummary,
    StandardFindings,
    StandardSource,
    WorkspaceRun,
)

TITLES = {
    "standard": "Standard research",
    "agent": "Local Agent research",
    "hybrid": "Hybrid research",
}
STANDARD_LIFECYCLE = {
    "queued": "queued",
    "collecting": "waiting",
    "analyzing": "running",
    "ready": "completed",
    "cancelled": "cancelled",
    "failed": "failed",
}
TERMINAL = {
    "completed": "completed",
    "cancelled": "cancelled",
    "failed": "failed",
    "needs_evidence": "blocked",
    "no_relevant_results": "blocked",
    "budget_exhausted": "blocked",
    "deadline_exceeded": "blocked",
    "authorization_changed": "restricted",
    "review_required": "restricted",
}
MILESTONES = set(Milestone.model_fields["kind"].annotation.__args__)
RIGHTS_ERRORS = {
    "catalog_changed",
    "research_evidence_changed",
    "research_policy_changed",
    "commercial_policy_unavailable",
    "research_snapshot_invalid",
}
# The Standard report is also used by a legacy client. The workspace needs evidence
# references and attribution, without raw capture handles or external destinations.
PRIVATE_FIELDS = {
    "url",
    "source_url",
    "profile_url",
    "license_url",
    "credit_url",
    "broadcaster_url",
    "core_record_id",
    "terms",
}


PUBLIC_LINK_FIELDS = {"url", "profile_url", "credit_url", "license_url"}
PUBLIC_EVIDENCE_HOSTS = {
    "api.tvmaze.com",
    "tvmaze.com",
    "www.tvmaze.com",
    "www.inaturalist.org",
    "inaturalist.org",
    "help.inaturalist.org",
    "wordpress.org",
    "video.canadiancivil.com",
    "commons.wikimedia.org",
    "www.wikidata.org",
    "creativecommons.org",
}
HTTP_URL = TypeAdapter(HttpUrl)


def public_link(value):
    if not value:
        return None
    try:
        url = HTTP_URL.validate_python(value)
    except ValidationError:
        return None
    if (
        url.scheme == "https"
        and url.host in PUBLIC_EVIDENCE_HOSTS
        and url.port in (None, 443)
        and not private_source_link(url)
    ):
        return str(url)
    return None


def minimize(value):
    if isinstance(value, dict):
        return {
            key: minimize(child)
            for key, child in value.items()
            if key not in PRIVATE_FIELDS
        }
    if isinstance(value, list):
        return [minimize(child) for child in value]
    return value


def standard_projection(result):
    data = minimize(jsonable_encoder(result))
    for original, example in zip(
        result["research"]["examples"], data["research"]["examples"], strict=True
    ):
        for key in PUBLIC_LINK_FIELDS:
            if url := public_link(original.get(key)):
                example[key] = url
        # Published excerpts need a disclosable original and licence citation.
        if "url" not in example or "license_url" not in example:
            example.pop("excerpt", None)
            example.pop("visual_evidence", None)
    return data


def summary(row) -> RunSummary:
    if row.mode == "standard":
        lifecycle = STANDARD_LIFECYCLE[row.stage]
    else:
        lifecycle = (
            TERMINAL[row.stop]
            if row.stage == "terminal"
            else ("queued" if row.stage == "queued" else "running")
        )
    if lifecycle in {"queued", "waiting", "running"}:
        findings = "pending"
    elif lifecycle == "restricted":
        findings = "restricted"
    elif lifecycle in {"cancelled", "failed"}:
        findings = "unavailable"
    else:
        findings = "check_required"
    return RunSummary(
        id=row.id,
        mode=row.mode,
        title=TITLES[row.mode],
        created_at=row.created_at,
        updated_at=row.updated_at,
        lifecycle=lifecycle,
        findings=findings,
        parent=RunRef(id=row.parent_id, mode=row.parent_mode)
        if row.parent_id
        else None,
    )


def rows(company_id: str, *, parent: RunRef | None = None):
    def query(model, mode, stage, stop):
        result = select(
            model.id,
            mode.label("mode"),
            stage.label("stage"),
            stop.label("stop"),
            model.created_at,
            model.updated_at,
            model.parent_id,
            model.parent_mode,
        ).where(model.company_id == company_id)
        if parent is not None:
            result = result.where(
                model.parent_id == parent.id, model.parent_mode == parent.mode
            )
        return result

    return union_all(
        query(
            ResearchRunRow,
            literal("standard"),
            ResearchRunRow.state,
            cast(literal(None), String),
        ),
        query(
            AgentRunRow, AgentRunRow.mode, AgentRunRow.phase, AgentRunRow.stop_reason
        ),
    ).subquery()


def ordered(projected):
    return select(projected).order_by(
        projected.c.created_at.desc(),
        projected.c.id.desc(),
        projected.c.mode.desc(),
    )


def preview_token(reference, parent, mode, request_key, fingerprint):
    binding = [
        "workspace-v1",
        parent.mode,
        str(parent.id),
        mode,
        str(request_key),
        fingerprint,
    ]
    return digest(
        reference.encode("ascii"), json.dumps(binding).encode(), "sha256"
    ).hex()


def differences(previous, proposed, parent_mode, mode, parent_acquisition):
    if previous is None or proposed is None:
        return None

    def fields(brief):
        content = brief.model_dump(mode="json")
        campaign = content.pop("campaign")
        return {
            **content,
            **{f"campaign.{key}": value for key, value in campaign.items()},
        }

    before, after = fields(previous), fields(proposed)
    before["research_mode"], after["research_mode"] = parent_mode, mode
    changes = [
        CriteriaChange(field=key, previous=before[key], proposed=value)
        for key, value in after.items()
        if value != before[key]
    ]
    if parent_acquisition:
        changes.append(
            CriteriaChange(
                field="acquisition_scope",
                previous="Previously approved scope",
                proposed="Local only unless separately approved",
            )
        )
    return changes


class Workspace:
    def __init__(self, session, store, user, reference: str):
        self.session = session
        self.store = store
        self.company = user.id
        self.scope = Scope("partner", user.id)
        self.viewer = (user.username, reference)
        self.agent = AgentRuns(store)

    def now(self):
        now = database_now(self.session)
        if authority(self.session, self.scope, *self.viewer, now) is None:
            raise MarketingError(
                401, "company_login_required", "Sign in to your company"
            )
        return now

    def history(self, limit, before):
        self.now()
        projected = rows(self.company)
        query = ordered(projected)
        if before is not None:
            query = query.where(
                tuple_(projected.c.created_at, projected.c.id, projected.c.mode)
                < tuple_(before.created_at, before.id, before.mode)
            )
        page = list(self.session.execute(query.limit(limit + 1)))
        last = page[limit - 1] if len(page) > limit else None
        return HistoryPage(
            runs=[summary(row) for row in page[:limit]],
            next_cursor=Cursor(created_at=last.created_at, id=last.id, mode=last.mode)
            if last
            else None,
        )

    def owned(self, ref: RunRef):
        if ref.mode == "standard":
            return standard_owned(self.session, self.company, ref.id)
        row = agent_owned(self.session, self.company, ref.id)
        if row.mode != ref.mode:
            raise MarketingError(
                404, "research_unavailable", "Research is unavailable in this company"
            )
        return row

    def overview(self, ref: RunRef):
        now = self.now()
        row = self.owned(ref)
        status = summary(RunSummaryRow(row, ref.mode))
        related = list(
            self.session.execute(ordered(rows(self.company, parent=ref)).limit(11))
        )
        view = WorkspaceRun(
            run=status,
            stage=row.state if ref.mode == "standard" else row.phase,
            children=[summary(child) for child in related[:10]],
            more_children=len(related) > 10,
            actions=[],
        )
        active = (
            row.state in ACTIVE if ref.mode == "standard" else row.phase != "terminal"
        )
        if active:
            view.actions.append("cancel")
        else:
            view.actions.append("start_new")
            try:
                policy = self.store.config.policy(self.session, self.scope)
            except MarketingError:
                pass
            else:
                view.actions.append("continue")
                if (
                    ref.mode == "standard"
                    and not related
                    and row.decision_policy == policy
                ):
                    view.actions.append("refresh")
        if view.run.lifecycle == "restricted":
            return view
        try:
            if ref.mode == "standard":
                self.standard_view(row, view)
            else:
                self.agent_view(row, view, now)
        except MarketingError as error:
            if error.code not in RIGHTS_ERRORS:
                raise
            self.restrict(view)
        return view

    @staticmethod
    def restrict(view):
        view.run.lifecycle = "restricted"
        view.run.findings = "restricted"
        view.run.synthetic = None

    def standard_view(self, row, view):
        from .research_runs import require_current_policy

        lock_scope(self.session, self.scope)
        policy = self.store.config.policy(self.session, self.scope, lock=False)
        require_current_policy(row, policy)
        snapshot = read_snapshot(row)
        if row.state == "ready":
            result = ResearchRuns(self.store.sessions, self.store.config).results(
                self.session, self.company, row.id
            )
            result.pop("criteria_version", None)
            result.pop("confirmed_criteria", None)
            view.standard = StandardFindings.model_validate(standard_projection(result))
            view.run.findings = "available"
            view.actions.append("inspect")
            if snapshot is not None:
                view.actions.append("compare")
            view.result_revision = row.revision
            view.standard_sources = [
                StandardSource.model_validate(item) for item in row.sources
            ]
        self.show_brief(view, row, snapshot)

    def agent_view(self, row, view, now):
        lock_scope(self.session, self.scope)
        if self.agent.guard_rights(
            self.session, row, self.scope, now, pin_revision=False
        ):
            self.restrict(view)
            return
        snapshot = confirmed(row)
        op = (
            self.session.get(AcquisitionOperationRow, row.id)
            if row.mode == "hybrid"
            else None
        )
        acquisition = publication = None
        if op is not None:
            try:
                grant, _, _ = self.agent.hybrid._current(
                    self.session, row, op, now, execution=False
                )
                job = self.session.get(JobRow, op.job_id)
                if not self.agent.hybrid._job_matches(job, op, grant):
                    self.restrict(view)
                    return
                publication = self.agent.hybrid.current_publication(
                    self.session, row, op, now
                )
                acquisition = self.agent.hybrid.status(op, job)
            except (InputError, ProfileError, ValidationError):
                self.restrict(view)
                return
            view.run.synthetic = grant.capability.synthetic
        status = self.agent.status(self.session, row, viewer=self.viewer)
        if status.current_findings == "restricted":
            self.restrict(view)
            return
        self.show_brief(view, row, snapshot)
        view.stop_reason = status.stop_reason
        view.catalog_revision = status.catalog_revision
        view.run.findings = status.current_findings
        view.agent = status.result
        view.activity = [
            Milestone(at=event.at, kind=event.kind)
            for event in status.events
            if event.kind in MILESTONES
        ]
        if status.result:
            view.actions.extend(("inspect", "compare"))
            if view.run.synthetic is None:
                origins = [
                    lead.evidence.origin for lead in status.result.evidence.leads
                ]
                view.run.synthetic = (
                    any(origin == "synthetic" for origin in origins)
                    if origins
                    else None
                )
        if acquisition is not None:
            if view.run.findings == "pending":
                view.run.lifecycle = "waiting"
            view.stage = acquisition.state
            view.acquisition = Acquisition(
                **acquisition.model_dump(include=set(Acquisition.model_fields)),
                receipt_id=publication.id if publication else None,
            )
        if publication is not None and view.run.findings == "available":
            view.track_a_revision = publication.revision
            view.acquired_leads = [
                AcquiredLead(
                    **record.model_dump(
                        exclude={"record_id", "source_url", "category"}
                    ),
                    id=record.record_id,
                    valid_until=publication.evidence_until,
                )
                for record in publication.records
            ]
            view.actions.append("impact")

    @staticmethod
    def show_brief(view, row, snapshot):
        view.brief = (
            snapshot.proposal.effective_brief
            if snapshot
            else BusinessBrief.model_validate(row.brief)
        )
        view.run.title = view.brief.product
        view.confirmed_at = snapshot.confirmed_at if snapshot else None
        view.confirmed_proposal = snapshot.proposal if snapshot else None
        view.criteria_version = snapshot.confirmation.version if snapshot else None
        view.campaign_id = row.campaign_id
        view.decision_policy = row.decision_policy

    def continuation_parent(self, ref):
        row = self.owned(ref)
        active = (
            row.state in ACTIVE if ref.mode == "standard" else row.phase != "terminal"
        )
        if active:
            raise MarketingError(
                409,
                "research_parent_active",
                "Finish or cancel the parent research before continuing",
            )
        return row

    def prepare(self, ref, request):
        self.now()
        row = self.continuation_parent(ref)
        self.store.config.policy(self.session, self.scope)
        view = self.overview(ref)
        proposal = prepare(self.company, request.preparation)
        return FollowupPreview(
            parent=ref,
            mode=request.mode,
            proposal=proposal,
            request_key=request.request_key,
            review_token=preview_token(
                self.viewer[1],
                ref,
                request.mode,
                request.request_key,
                proposal.fingerprint,
            )
            if proposal.effective_brief is not None
            else None,
            changes=differences(
                view.brief,
                proposal.effective_brief,
                ref.mode,
                request.mode,
                view.brief is not None
                and ref.mode == "hybrid"
                and row.hybrid_consent is not None,
            ),
        )

    def start(self, ref, body):
        self.now()
        self.session.get(CompanyRow, self.company, with_for_update={"key_share": True})
        self.continuation_parent(ref)
        request = body.request
        expected = preview_token(
            self.viewer[1],
            ref,
            body.mode,
            request.request_key,
            request.confirmation.proposal_fingerprint,
        )
        if not compare_digest(expected, body.review_token):
            raise MarketingError(
                409,
                "research_confirmation_stale",
                "Review and confirm the current continuation",
            )
        parent = (ref.mode, ref.id)
        if body.mode == "standard":
            result = start(
                self.session,
                self.company,
                request,
                config=self.store.config,
                parent=parent,
            )
            run_id = result["id"]
        else:
            result = self.agent.start(
                self.session,
                self.company,
                *self.viewer,
                AgentStart(
                    **request.model_dump(), mode=body.mode, acquisition=body.acquisition
                ),
                parent=parent,
            )
            run_id = result.id
        return RunRef(id=run_id, mode=body.mode)

    def refresh(self, ref):
        self.now()
        if ref.mode != "standard":
            raise MarketingError(
                409,
                "research_action_unsupported",
                "This mode requires a new continuation",
            )
        change(self.session, self.company, ref.id, "resume", config=self.store.config)
        return ref

    def cancel(self, ref):
        self.now()
        self.owned(ref)
        if ref.mode == "standard":
            change(self.session, self.company, ref.id, "cancel")
        else:
            self.agent.cancel(self.session, self.company, ref.id, self.viewer)
        return ref


class RunSummaryRow:
    def __init__(self, row, mode):
        self.id, self.mode = row.id, mode
        self.created_at, self.updated_at = row.created_at, row.updated_at
        self.parent_id, self.parent_mode = row.parent_id, row.parent_mode
        self.stage = row.state if mode == "standard" else row.phase
        self.stop = None if mode == "standard" else row.stop_reason
