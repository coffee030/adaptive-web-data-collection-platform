"""Bounded run-linked evidence reads over the existing research catalog."""

from backend.application.jobs import database_now
from backend.marketing.store import MarketingError

from .agent_contracts import Compare, EvidenceState, Inspect
from .agent_models import AgentRunRow
from .agent_planner import acquisition_gap
from .agent_runs import confirmed
from .agent_tools import (
    MAX_CATALOG_BYTES,
    MAX_CATALOG_ROWS,
    ToolContext,
    comparison,
    inspect,
)
from .hybrid_contracts import AcquisitionBaseline
from .hybrid_models import AcquisitionOperationRow
from .research_preparation import read_snapshot
from .workspace_contracts import (
    EvidenceCitation,
    EvidenceInspection,
    Impact,
    Observation,
    WorkspaceComparison,
)


def unavailable():
    return MarketingError(
        404,
        "research_evidence_unavailable",
        "This evidence is unavailable for this research",
    )


def current(workspace, ref):
    view = workspace.overview(ref)
    if view.run.findings != "available":
        raise MarketingError(
            409,
            "research_findings_unavailable",
            "Current research findings are unavailable",
        )
    return view


def primary_candidates(view):
    if view.agent:
        evidence = view.agent.evidence
        return {item.id for item in evidence.leads}
    return {
        item["id"]
        for strategy in view.standard.strategies
        if strategy["platform"] == view.brief.campaign.platform
        for item in strategy["candidates"]
    }


def context(workspace, ref):
    row = workspace.owned(ref)
    confirmation = (
        confirmed(row) if isinstance(row, AgentRunRow) else read_snapshot(row)
    )
    if confirmation is None:
        raise MarketingError(
            409,
            "research_confirmation_required",
            "Confirm a continuation to compare campaign measures",
        )
    snapshot = workspace.store.snapshot_in(
        workspace.session,
        workspace.scope,
        lexical_limits=(MAX_CATALOG_ROWS, MAX_CATALOG_BYTES),
    )
    if isinstance(row, AgentRunRow) and snapshot.revision != row.revision:
        raise MarketingError(
            409,
            "research_findings_unavailable",
            "Current research findings are unavailable",
        )
    return ToolContext(snapshot, confirmation)


def citation(evidence, category, *, valid_until_override=None, **fields):
    return EvidenceCitation(
        id=evidence.row_id,
        dataset_id=evidence.dataset_id,
        attribution=evidence.attribution,
        category=category,
        observed_at=evidence.observed_at,
        valid_until=min(evidence.expires_at, valid_until_override)
        if valid_until_override
        else evidence.expires_at,
        synthetic=evidence.origin == "synthetic",
        **fields,
    )


def inspected_creator(workspace, ref, view, key):
    if key not in primary_candidates(view):
        raise unavailable()
    if view.criteria_version is None:
        raise MarketingError(
            409,
            "research_confirmation_required",
            "Confirm a continuation to inspect commercial evidence",
        )
    ctx = context(workspace, ref)
    creator = ctx.catalog.creators.get(key)
    if creator is None:
        raise unavailable()
    readiness = None
    limitations = []
    if view.agent and (recommendation := view.agent.evidence.recommendation):
        assessment = next(
            (item for item in recommendation.creators if item.creator_id == key), None
        )
        if assessment is not None:
            readiness, limitations = assessment.eligible, assessment.limitations
    if view.standard:
        full = view.standard.strategies[0]["candidates"]
        assessment = next((item for item in full if item["id"] == key), None)
        if assessment is not None:
            readiness, limitations = assessment["eligible"], assessment["limitations"]
    account = inspect(ctx, Inspect(creator_ids=[key]), EvidenceState()).inspected[0]
    citations = [
        citation(
            creator.record.evidence,
            "identity",
            verified_linkage=account.verified_identity,
        )
    ]
    verified = creator.verified_accounts(ctx.campaign.platform)
    for post in ctx.posts(creator)[:6]:
        item = post.record
        linked = (item.data.platform, item.data.account_id) in verified
        citations.append(
            citation(
                item.evidence,
                "creator_content",
                published_at=item.data.published_at,
                verified_linkage=linked,
                excerpt=item.data.text[:240],
            )
        )
        qualified = bool(ctx.comparable_posts(creator, [post]))
        measure = post.organic_performance or post.performance or post.other_window
        exclusion = post.non_comparable[0] if post.non_comparable else None
        if measure is None and exclusion is not None:
            measure = exclusion.observation
        if measure is not None:
            data = measure.data
            citations.append(
                citation(
                    measure.evidence,
                    "performance",
                    published_at=item.data.published_at,
                    verified_linkage=linked,
                    compatible=qualified,
                    observation=Observation(
                        views=data.views,
                        likes=data.likes,
                        comments=data.comments,
                        window_end=data.window_end,
                        scope=data.measurement.scope if data.measurement else None,
                    ),
                    limitations=exclusion.reasons
                    if exclusion and exclusion.observation == measure
                    else [],
                )
            )
    for item in creator.audiences:
        if (item.data.platform, item.data.market) == (
            ctx.campaign.platform,
            ctx.campaign.market,
        ):
            citations.append(citation(item.evidence, "audience"))
            break
    for item in creator.active_quotes():
        if (item.data.platform, item.data.deliverable, item.data.currency) == (
            ctx.campaign.platform,
            ctx.campaign.deliverable,
            ctx.campaign.currency,
        ):
            citations.append(
                citation(
                    item.evidence,
                    "firm_quote",
                    valid_until_override=item.data.valid_until,
                )
            )
            break
    return EvidenceInspection(
        title=creator.record.data.name,
        creator_id=key,
        verified_linkage=account.verified_identity,
        qualification="qualified"
        if readiness is True
        else "excluded"
        if readiness is False
        else "research_lead",
        limitations=limitations,
        citations=citations,
    )


def evidence(workspace, ref, selector):
    view = current(workspace, ref)
    if selector.kind == "creator":
        return inspected_creator(workspace, ref, view, selector.id)
    if selector.kind == "acquired_lead":
        item = next(
            (item for item in view.acquired_leads if item.id == selector.id), None
        )
        if item is None:
            raise unavailable()
        return EvidenceInspection(
            title=item.title,
            qualification="research_lead",
            verified_linkage=False,
            limitations=["independent_commercial_review_required"],
            citations=[
                EvidenceCitation(
                    id=str(item.id),
                    attribution=item.source_name,
                    category="acquired_research_lead",
                    published_at=item.published_at,
                    captured_at=item.captured_at,
                    valid_until=item.valid_until,
                    synthetic=item.synthetic,
                    verified_linkage=False,
                )
            ],
        )
    if selector.kind == "alternative_lead" and view.agent:
        for channel in view.agent.evidence.alternatives or []:
            if channel.platform != selector.platform:
                continue
            item = next(
                (item for item in channel.leads if item.id == selector.id), None
            )
            if item:
                ref = item.evidence
                return EvidenceInspection(
                    title=item.name,
                    qualification="research_lead",
                    limitations=["outside_primary_campaign_scope"],
                    citations=[
                        EvidenceCitation(
                            id=ref.row_id,
                            dataset_id=ref.dataset_id,
                            attribution=ref.attribution,
                            category="creator_content",
                            observed_at=ref.observed_at,
                            synthetic=ref.origin == "synthetic",
                        )
                    ],
                )
    if selector.kind == "public_finding" and view.standard:
        item = next(
            (
                item
                for item in view.standard.research["examples"]
                if item["id"] == selector.id
            ),
            None,
        )
        if item:
            return EvidenceInspection(
                title=item["title"],
                qualification="research_lead",
                limitations=["public_activity_only"],
                citations=[
                    EvidenceCitation(
                        id=item["id"],
                        attribution=item.get("attribution") or item["platform"],
                        category="public_observation",
                        published_at=item.get("published_at"),
                        observed_at=item.get("observed_at"),
                        valid_until=item.get("expires_at"),
                        excerpt=item.get("excerpt"),
                    )
                ],
            )
    raise unavailable()


def compare(workspace, ref, request):
    view = current(workspace, ref)
    if not set(request.creator_ids) <= primary_candidates(view):
        raise unavailable()
    ctx = context(workspace, ref)
    if not set(request.creator_ids) <= ctx.catalog.creators.keys():
        raise unavailable()
    result = comparison(
        ctx, Compare(creator_ids=request.creator_ids), EvidenceState()
    ).comparison
    missing = {}
    for item in result.creators:
        if item.historical.median_views.value is None:
            creator = ctx.catalog.creators[item.creator_id]
            missing[item.creator_id] = (
                "incompatible"
                if any(
                    post.performance or post.non_comparable or post.other_window
                    for post in ctx.posts(creator)
                )
                else "missing"
            )
    return WorkspaceComparison(comparison=result, unavailable=missing)


def impact(workspace, ref):
    if ref.mode != "hybrid":
        workspace.now()
        workspace.owned(ref)
        return Impact(disposition="not_applicable")
    view = workspace.overview(ref)
    if view.run.findings == "restricted":
        return Impact(disposition="restricted")
    if view.run.findings != "available" or "impact" not in view.actions:
        return Impact(disposition="unavailable")
    row = workspace.owned(ref)
    op = workspace.session.get(AcquisitionOperationRow, row.id)
    if op.workspace_impact is None:
        return Impact(disposition="historical_baseline_unavailable")
    before = AcquisitionBaseline.model_validate(op.workspace_impact)
    receipt = workspace.agent.hybrid.current_publication(
        workspace.session, row, op, database_now(workspace.session)
    )
    state = view.agent.evidence
    if before.receipt_id != receipt.id or state.acquired_research_leads != len(
        receipt.records
    ):
        return Impact(disposition="unavailable")
    remaining = acquisition_gap(state)
    return Impact(
        disposition="available",
        receipt_id=receipt.id,
        published_at=receipt.published_at,
        valid_until=receipt.evidence_until,
        prior_track_a=receipt.previous_revision,
        resulting_track_a=receipt.revision,
        prior_track_b=receipt.commercial_revision,
        resulting_track_b=receipt.commercial_revision,
        prior_local_leads=before.local_leads,
        resulting_local_leads=len(state.leads),
        new_research_leads=view.acquired_leads,
        duplicates=receipt.duplicates,
        irrelevant=receipt.irrelevant,
        charged_requests=op.requests,
        acquisition_state=view.acquisition.state,
        resolved_research_gap=before.gap
        if remaining is None and receipt.records
        else None,
        remaining_gaps=view.agent.gaps,
    )
