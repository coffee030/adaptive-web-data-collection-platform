"""Bounded run-linked evidence reads over the existing research catalog."""

from collections import defaultdict

from backend.application.jobs import database_now
from backend.marketing.store import MarketingError

from .agent_contracts import Compare, EvidenceState
from .agent_models import AgentRunRow
from .agent_planner import acquisition_gap
from .agent_runs import confirmed
from .agent_tools import (
    MAX_CATALOG_BYTES,
    MAX_CATALOG_ROWS,
    ToolContext,
    comparison,
)
from .catalog import measurement_exclusions
from .decision_evidence import DecisionLookup, evidence_key
from .hybrid_contracts import AcquisitionBaseline
from .hybrid_models import AcquisitionOperationRow
from .qualification import FORMATS
from .research_preparation import read_snapshot
from .workspace_contracts import (
    DecisionUse,
    EvidenceCitation,
    EvidenceInspection,
    Impact,
    Observation,
    StrategyExplanation,
    WorkspaceComparison,
)


def unavailable():
    return MarketingError(
        404,
        "research_evidence_unavailable",
        "This evidence is unavailable for this research",
    )


def current(workspace, ref, *, decision=None):
    view = workspace.overview(ref, decision=decision)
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


def context(workspace, ref, *, expected_revision=None):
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
    if isinstance(row, AgentRunRow):
        expected_revision = row.revision
    if expected_revision is not None and snapshot.revision != expected_revision:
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


def measurement_citation(ctx, creator, post, measure, reasons):
    item = post.record.data
    if measure is None:
        return None
    data = measure.data
    assessed = any(
        value is not None for value in (data.views, data.likes, data.comments)
    )
    reasons = list(reasons)
    if not reasons:
        reasons = measurement_exclusions(measure, item)
    linkage = (item.platform, item.account_id) in creator.verified_accounts(
        item.platform
    )
    if not linkage:
        reasons.append("verified_creator_account_required")
    incompatible = any(
        reason.startswith(("measurement_scope_", "measurement_window_"))
        or reason in {"incompatible_metric_definition", "measurement_account_mismatch"}
        for reason in reasons
    )
    return citation(
        measure.evidence,
        "performance",
        published_at=item.published_at,
        verified_linkage=linkage,
        # Retain the v1 campaign comparison indicator for existing consumers.
        compatible=post.organic_performance is measure
        and bool(ctx.comparable_posts(creator, [post])),
        measurement_availability="observed" if assessed else "unavailable",
        measurement_compatibility="incompatible"
        if incompatible
        else "unknown"
        if reasons
        else "comparable",
        observation=Observation(
            views=data.views,
            likes=data.likes,
            comments=data.comments,
            window_end=data.window_end,
            scope=data.measurement.scope if data.measurement else None,
        ),
        limitations=reasons,
    )


def decision_explanations(reviews):
    uses, explanations = defaultdict(list), []
    full_basis = reviews[0].basis if reviews and reviews[0] else None
    for mode, review in zip(("full", "test"), reviews):
        if review is None:
            continue
        basis = full_basis if review.shares_full_basis else review.basis
        explanations.append(
            StrategyExplanation(
                strategy=mode,
                eligible=review.eligible,
                selected=review.selected,
                limitations=review.limitations,
                blockers=review.blockers,
                plan=review.plan,
                placements=review.placements,
                historical_observations=basis.historical_count if basis else None,
                additional_historical_observations=(
                    basis.historical_count - len(basis.historical_measures)
                    if basis
                    else 0
                ),
            )
        )
        if basis is None:
            continue

        def add(key, role, requirement=None, *, strategy=mode):
            if key is not None:
                uses[key].append(
                    DecisionUse(strategy=strategy, role=role, requirement=requirement)
                )

        add(basis.identity, "identity_checked")
        for key in basis.ranking_content:
            add(key, "ranking_content")
        for reason, key in basis.requirements.items():
            add(key, "qualification_requirement", reason)
        for key in basis.historical_measures:
            add(key, "historical_comparison")
        add(basis.audience, "audience_checked")
        add(basis.quote, "allocation_quote" if review.selected else "quotation_checked")
    return uses, explanations


def inspected_creator(workspace, ref, view, lookup):
    key = lookup.creator_id
    if key not in primary_candidates(view):
        raise unavailable()
    readiness = None
    limitations = []
    reviews = lookup.reviews
    comparison_refs = []
    if view.agent:
        state = view.agent.evidence
        if state.comparison:
            entry = next(
                (row for row in state.comparison.creators if row.creator_id == key),
                None,
            )
            comparison_refs = entry.evidence if entry else []
        if view.decision_policy and (recommendation := state.recommendation):
            assessment = next(
                (item for item in recommendation.creators if item.creator_id == key),
                None,
            )
            if assessment is not None:
                readiness, limitations = assessment.eligible, assessment.limitations
                stored = EvidenceState.model_validate(workspace.owned(ref).evidence)
                reviews = (stored.recommendation.decisions or {}).get(key, ())
    else:
        assessment = next(
            (
                item
                for strategy in view.standard.strategies[:2]
                for item in strategy["candidates"]
                if item["id"] == key
            ),
            None,
        )
        if assessment is None:
            raise unavailable()
        readiness, limitations = assessment["eligible"], assessment["limitations"]
        if view.criteria_version is None:
            return EvidenceInspection(
                title=assessment["name"],
                creator_id=key,
                qualification="qualified" if readiness else "excluded",
                provenance="limited",
                limitations=limitations,
                citations=[],
            )
    ctx = context(workspace, ref, expected_revision=lookup.revision)
    creator = ctx.catalog.creators.get(key)
    if creator is None:
        raise unavailable()
    posts = ctx.posts(creator)
    verified = creator.verified_accounts(ctx.campaign.platform)
    uses, explanations = decision_explanations(reviews)
    commercial_refs = set(uses)
    for entry in comparison_refs:
        uses[entry.dataset_id, entry.row_id].append(
            DecisionUse(strategy="comparison", role="historical_comparison")
        )

    decisive = {}
    additional = {}
    more_citations = False

    def include(evidence, render, *args, **kwargs):
        nonlocal more_citations
        ref = evidence_key(evidence)
        if ref in uses:
            if ref not in decisive:
                decisive[ref] = render(*args, **kwargs)
        elif ref not in additional:
            if len(additional) < 13:
                additional[ref] = render(*args, **kwargs)
            else:
                more_citations = True

    identity = creator.record.evidence
    include(identity, citation, identity, "identity", verified_linkage=bool(verified))
    for item in creator.audiences[:3]:
        include(
            item.evidence,
            citation,
            item.evidence,
            "audience",
            campaign_applicability="not_applicable"
            if (item.data.platform, item.data.market)
            != (ctx.campaign.platform, ctx.campaign.market)
            else "not_evaluated",
        )
    # Decisive commercial references always take precedence over the contextual sample.
    for index, item in enumerate(creator.active_quotes()):
        if index >= 3 and evidence_key(item.evidence) not in uses:
            more_citations = True
            continue
        include(
            item.evidence,
            citation,
            item.evidence,
            "firm_quote",
            valid_until_override=item.data.valid_until,
            campaign_applicability="not_applicable"
            if (item.data.platform, item.data.deliverable, item.data.currency)
            != (ctx.campaign.platform, ctx.campaign.deliverable, ctx.campaign.currency)
            else "not_evaluated",
        )
    for item in creator.audiences[3:]:
        if evidence_key(item.evidence) in uses:
            include(item.evidence, citation, item.evidence, "audience")
        else:
            more_citations = True
    for post in posts:
        item = post.record
        linked = (item.data.platform, item.data.account_id) in verified
        include(
            item.evidence,
            citation,
            item.evidence,
            "creator_content",
            published_at=item.data.published_at,
            verified_linkage=linked,
            excerpt=item.data.text[:240],
            measurement_availability="missing"
            if not (
                post.organic_performance
                or post.performance
                or post.other_window
                or post.non_comparable
            )
            else None,
            campaign_applicability="not_applicable"
            if (
                item.evidence.reviewed
                and item.data.format_review is not None
                and item.data.format_review != FORMATS[ctx.campaign.deliverable]
            )
            else None,
        )
        measure = post.organic_performance or post.performance or post.other_window
        if measure is not None:
            include(
                measure.evidence, measurement_citation, ctx, creator, post, measure, []
            )
        for excluded in post.non_comparable:
            include(
                excluded.observation.evidence,
                measurement_citation,
                ctx,
                creator,
                post,
                excluded.observation,
                excluded.reasons,
            )

    linked = bool(commercial_refs) and commercial_refs <= decisive.keys()
    for ref, item in decisive.items():
        item.decision_uses = uses[ref]
        item.evidence_role = (
            "decision_basis" if ref in commercial_refs else "comparison_basis"
        )
        if any(
            use.role
            in {
                "qualification_requirement",
                "historical_comparison",
                "audience_checked",
                "quotation_checked",
                "allocation_quote",
            }
            for use in item.decision_uses
        ):
            item.campaign_applicability = "applicable"
    for item in additional.values():
        if item.campaign_applicability is None:
            item.campaign_applicability = "not_evaluated"
        item.evidence_role = (
            "additional_evidence"
            if linked or readiness is None
            else "unconfirmed_basis"
        )
    return EvidenceInspection(
        title=creator.record.data.name,
        creator_id=key,
        verified_linkage=bool(verified),
        qualification="qualified"
        if readiness is True
        else "excluded"
        if readiness is False
        else "research_lead",
        provenance="linked"
        if linked
        else "limited"
        if readiness is not None
        else "no_commercial_assessment",
        limitations=limitations,
        strategies=explanations,
        citations=[*decisive.values(), *additional.values()],
        more_citations=more_citations
        or any(entry.additional_historical_observations for entry in explanations),
    )


def evidence(workspace, ref, selector):
    lookup = DecisionLookup(selector.id) if selector.kind == "creator" else None
    view = current(workspace, ref, decision=lookup if ref.mode == "standard" else None)
    if lookup is not None:
        return inspected_creator(workspace, ref, view, lookup)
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
                    evidence_role="additional_evidence",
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
                            evidence_role="additional_evidence",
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
                        evidence_role="additional_evidence",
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
                    post.organic_performance
                    or post.performance
                    or post.non_comparable
                    or post.other_window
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
