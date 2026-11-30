"""Company-local lexical adapters over Harbourline's reviewed catalog services."""

from dataclasses import dataclass
from datetime import UTC, datetime, time, timedelta
from hashlib import sha256
from typing import Callable

from pydantic import TypeAdapter

from .agent_contracts import (
    CONTENT_LIMIT,
    MAX_BATCH,
    MAX_LEADS,
    Action,
    AlternativeFindings,
    Alternatives,
    CatalogCoverage,
    Compare,
    Compared,
    Comparison,
    ContentHistory,
    Coverage,
    Evaluate,
    EvidenceState,
    History,
    Inspect,
    Inspection,
    Lead,
    Readiness,
    Recommendation,
    Reference,
    Search,
)
from .analytics import history
from .catalog import (
    AUDIENCE_WINDOW,
    METRIC_DEFINITIONS,
    Evidence,
    performance_availability,
)
from .contracts import DiscoveryFilter
from .discovery import discover
from .optimizer import Plan
from .qualification import POLICIES, Pilot, qualifying_measurements, qualifying_posts
from .decision_evidence import DecisionReview
from .recommend import recommend
from .research_analysis import discovery_queries, reviewed_catalog
from .research_preparation_contracts import ConfirmedCriteriaSnapshot
from .store import Snapshot

ACTION = TypeAdapter(Action)
RESPONSE_BYTES = 48 * 1024
STATE_BYTES = 192 * 1024
TOOL_TIMEOUT_SECONDS = 10
MAX_CATALOG_ROWS = 5_000
MAX_CATALOG_BYTES = 24 * 1024 * 1024


class RejectedAction(ValueError):
    pass


def queries(confirmation: ConfirmedCriteriaSnapshot) -> list[str]:
    _, terms = discovery_queries(confirmation.proposal.effective_brief)
    return list(
        dict.fromkeys(
            term.strip().casefold() for term in terms if len(term.strip()) >= 2
        )
    )[:3]


def signature(action: Action) -> str:
    values = action.model_dump()
    if hasattr(action, "creator_ids"):
        values["creator_ids"] = sorted(action.creator_ids)
    return sha256(ACTION.dump_json(ACTION.validate_python(values))).hexdigest()


def authorize(
    action: Action, state: EvidenceState, confirmation: ConfirmedCriteriaSnapshot
) -> None:
    spec = TOOLS.get(action.tool)
    if spec is None or not isinstance(action, spec.input):
        raise RejectedAction("tool_unavailable")
    if isinstance(action, Search) and action.query_index >= len(queries(confirmation)):
        raise RejectedAction("query_outside_confirmed_scope")
    if (
        isinstance(action, Alternatives)
        and not confirmation.proposal.effective_brief.alternative_platforms
    ):
        raise RejectedAction("alternative_outside_confirmed_scope")
    candidates = {lead.id for lead in state.leads}
    inspected = {item.id for item in state.inspected}
    if isinstance(action, (Inspect, Compare, Evaluate)):
        ids = set(action.creator_ids)
        allowed = candidates if isinstance(action, Inspect) else inspected
        if not ids <= allowed or len(ids) != len(action.creator_ids):
            raise RejectedAction("creator_outside_research_scope")
    if isinstance(action, ContentHistory) and action.creator_id not in inspected:
        raise RejectedAction("creator_outside_research_scope")


def reference(evidence: Evidence) -> Reference:
    return Reference(
        dataset_id=evidence.dataset_id,
        row_id=evidence.row_id,
        origin=evidence.origin,
        attribution=evidence.attribution,
        observed_at=evidence.observed_at,
    )


class ToolContext:
    def __init__(self, snapshot: Snapshot, confirmation: ConfirmedCriteriaSnapshot):
        self.brief = confirmation.proposal.effective_brief
        self.campaign = self.brief.campaign
        self.catalog = reviewed_catalog(snapshot, self.brief, confirmed=confirmation)
        self.snapshot = snapshot
        self.confirmation = confirmation

    def posts(self, creator):
        return [
            post
            for post in creator.posts
            if post.record.data.platform == self.campaign.platform
        ]

    def verified_posts(self, creator, posts):
        verified = creator.verified_accounts(self.campaign.platform)
        return [
            post
            for post in posts
            if (self.campaign.platform, post.record.data.account_id) in verified
        ]

    def comparable_posts(self, creator, posts=None):
        posts = self.posts(creator) if posts is None else posts
        pilot = POLICIES.get(self.snapshot.decision_policy)
        if pilot:
            posts, _ = qualifying_posts(
                creator, posts, self.campaign, pilot, self.snapshot.as_of
            )
        else:
            posts = self.verified_posts(creator, posts)
        return qualifying_measurements(posts, self.campaign, pilot or Pilot())

    def valid_until(self):
        """Conservatively invalidate a projection at the next evidence time boundary."""
        boundaries = [item.body.grant.expires_at for item in self.snapshot.datasets]
        for creator in self.catalog.creators.values():
            boundaries.extend(item.data.valid_until for item in creator.quotes)
            boundaries.extend(
                item.data.period_end + AUDIENCE_WINDOW for item in creator.audiences
            )
            if self.snapshot.decision_policy:
                boundaries.extend(
                    end
                    for post in creator.posts
                    if (end := post.record.data.published_at + timedelta(days=90))
                    > self.snapshot.as_of
                )
            if self.brief.max_evidence_age_days is not None:
                age = timedelta(days=self.brief.max_evidence_age_days)
                boundaries.extend(
                    datetime.combine(
                        post.record.data.published_at.date() + age + timedelta(days=1),
                        time(),
                        UTC,
                    )
                    for post in creator.posts
                )
        return min(boundaries, default=None)


def search(context: ToolContext, action: Search, state: EvidenceState) -> EvidenceState:
    campaign = context.campaign
    filters = DiscoveryFilter(
        query=queries(context.confirmation)[action.query_index],
        platform=campaign.platform,
        # An absent target-market survey is an evidence gap, so retain topical leads.
        language=campaign.language if campaign.require_language else None,
        shortlist=",".join(campaign.shortlist) if campaign.shortlist else None,
        limit=MAX_LEADS,
    )
    _, matches = discover(context.catalog, filters, None)
    relevant = [match for match in matches if context.posts(match.creator)]
    leads = {lead.id: lead for lead in state.leads}
    for match in relevant[:MAX_LEADS]:
        creator = match.creator
        leads.setdefault(
            creator.id,
            Lead(
                id=creator.id,
                name=creator.record.data.name,
                basis=match.basis or "reviewed_topic",
                evidence=reference(context.posts(creator)[0].record.evidence),
            ),
        )
    return state.model_copy(
        update={
            "searches": [*state.searches, action.query_index],
            "leads": list(leads.values())[:MAX_LEADS],
            "search_limited": state.search_limited
            or len(relevant) > MAX_LEADS
            or len(leads) > MAX_LEADS,
        }
    )


def inspect(
    context: ToolContext, action: Inspect, state: EvidenceState
) -> EvidenceState:
    inspections = {item.id: item for item in state.inspected}
    campaign = context.campaign
    for key in action.creator_ids:
        creator = context.catalog.creators[key]
        posts = context.posts(creator)
        inspections[key] = Inspection(
            id=key,
            verified_identity=bool(creator.verified_accounts(campaign.platform)),
            direct_posts=len(posts),
            performance=(
                "verified_organic"
                if context.comparable_posts(creator)
                else "non_comparable"
                if creator.strict_organic
                and any(post.organic_performance for post in posts)
                else performance_availability(posts, creator.strict_organic)
            ),
            audience_available=any(
                item.data.platform == campaign.platform
                and item.data.market == campaign.market
                and item.data.share is not None
                for item in creator.audiences
            ),
            firm_quote_available=any(
                item.data.platform == campaign.platform
                and item.data.currency == campaign.currency
                and item.data.deliverable == campaign.deliverable
                for item in creator.active_quotes()
            ),
        )
    return state.model_copy(update={"inspected": list(inspections.values())})


def content_history(
    context: ToolContext, action: ContentHistory, state: EvidenceState
) -> EvidenceState:
    creator = context.catalog.creators[action.creator_id]
    posts = context.posts(creator)[:CONTENT_LIMIT]
    return state.model_copy(
        update={
            "history": History(
                creator_id=action.creator_id,
                posts=[reference(post.record.evidence) for post in posts],
                comparable_count=len(context.comparable_posts(creator, posts)),
                compatible_organic_count=sum(
                    post.organic_performance is not None for post in posts
                ),
                organic_observation_count=sum(
                    post.organic_performance is not None
                    or any(
                        item.observation.data.measurement
                        and item.observation.data.measurement.scope == "organic"
                        for item in post.non_comparable
                    )
                    for post in posts
                ),
                verified_linked_count=len(context.verified_posts(creator, posts)),
            )
        }
    )


def comparison(
    context: ToolContext, action: Compare, state: EvidenceState
) -> EvidenceState:
    platform = context.campaign.platform
    items = []
    for key in action.creator_ids:
        creator = context.catalog.creators[key]
        posts = context.comparable_posts(creator)
        items.append(
            Compared(
                creator_id=key,
                historical=history([post.organic_performance.data for post in posts]),
                evidence=[
                    reference(post.organic_performance.evidence)
                    for post in posts[:CONTENT_LIMIT]
                ],
            )
        )
    return state.model_copy(
        update={
            "comparison": Comparison(
                platform=platform,
                metric_definition=METRIC_DEFINITIONS.get(platform)
                if context.snapshot.decision_policy
                else None,
                creators=items,
            )
        }
    )


def evaluate(
    context: ToolContext, action: Evaluate, state: EvidenceState
) -> EvidenceState:
    # Limit the catalog's candidate view and keep the original campaign constraints.
    context.catalog.creators = {
        key: context.catalog.creators[key] for key in action.creator_ids
    }
    campaign = context.campaign
    policy = POLICIES.get(context.snapshot.decision_policy)
    test_cap = campaign.budget_minor * context.brief.test_share // 100
    evidence_ids = frozenset(action.creator_ids) if policy else frozenset()
    full = recommend(
        context.catalog,
        campaign,
        "partner",
        None,
        expected_cap=policy.full_cap if policy else None,
        evidence_ids=evidence_ids,
    )
    test = recommend(
        context.catalog,
        campaign.model_copy(update={"budget_minor": test_cap}),
        "partner",
        None,
        expected_cap=policy.test_cap if policy else None,
        evidence_ids=evidence_ids,
    )
    decisions = {}
    if policy:

        def review(report, row, *, shared=False):
            return DecisionReview(
                basis=None if shared else row.decision_basis,
                shares_full_basis=shared,
                eligible=row.eligible,
                selected=row.creator_id in report.plan.selected,
                limitations=row.limitations,
                blockers=report.decision_blockers or [],
                plan=report.plan.status,
                placements=len(report.plan.selected),
            )

        test_rows = {row.creator_id: row for row in test.recommendations}
        for row in full.recommendations:
            test_row = test_rows[row.creator_id]
            decisions[row.creator_id] = (
                review(full, row),
                review(
                    test, test_row, shared=row.decision_basis == test_row.decision_basis
                ),
            )
    summary = Recommendation(
        decisions=decisions or None,
        currency=campaign.currency,
        full_cap_minor=campaign.budget_minor,
        test_cap_minor=test_cap,
        full=full.plan if policy else Plan(status="infeasible"),
        test=test.plan if policy else Plan(status="infeasible"),
        reviewed_count=full.reviewed_count,
        comparison_eligible_creators=full.comparison_eligible_creators,
        comparison_required_creators=full.comparison_required_creators,
        blockers=(full.decision_blockers or [])
        if policy
        else ["bound_policy_required"],
        test_blockers=(test.decision_blockers or [])
        if policy
        else ["bound_policy_required"],
        creators=[
            Readiness(
                creator_id=row.creator_id,
                eligible=bool(policy and row.eligible),
                limitations=row.limitations,
                evidence={
                    key: reference(item)
                    for key, item in row.requirement_evidence.items()
                },
                quote_minor=row.quote.data.amount_minor if row.quote else None,
                quote_valid_until=row.quote.data.valid_until if row.quote else None,
            )
            for row in full.recommendations
        ],
    )
    return state.model_copy(
        update={"recommendation": summary, "evaluated_ids": list(action.creator_ids)}
    )


def coverage(
    context: ToolContext, action: Coverage, state: EvidenceState
) -> EvidenceState:
    platform = context.campaign.platform
    creators = context.catalog.creators.values()
    return state.model_copy(
        update={
            "coverage": CatalogCoverage(
                profiles=len(creators),
                campaign_platform_profiles=sum(
                    any(
                        account.platform == platform
                        for account in creator.record.data.accounts
                    )
                    for creator in creators
                ),
                direct_content_profiles=sum(
                    bool(context.posts(creator)) for creator in creators
                ),
            )
        }
    )


def alternatives(context: ToolContext, action: Alternatives, state: EvidenceState):
    findings = []
    for platform in context.brief.alternative_platforms:
        leads = []
        for creator in context.catalog.creators.values():
            if (
                context.campaign.shortlist
                and creator.id not in context.campaign.shortlist
            ):
                continue
            post = next(
                (
                    post
                    for post in creator.posts
                    if post.record.data.platform == platform
                ),
                None,
            )
            if post is not None:
                leads.append(
                    Lead(
                        id=creator.id,
                        name=creator.record.data.name,
                        basis="confirmed_alternative",
                        evidence=reference(post.record.evidence),
                    )
                )
                if len(leads) == MAX_BATCH:
                    break
        findings.append(AlternativeFindings(platform=platform, leads=leads))
    return state.model_copy(update={"alternatives": findings})


@dataclass(frozen=True)
class ToolSpec:
    input: type
    contribution: str
    execute: Callable[[ToolContext, Action, EvidenceState], EvidenceState]


# All entries use the same company commercial lexical purpose and read-only boundary.
TOOLS = {
    "search_creators": ToolSpec(Search, "discover_relevant_company_creators", search),
    "inspect_creator": ToolSpec(Inspect, "identify_available_evidence", inspect),
    "read_content_history": ToolSpec(
        ContentHistory, "verify_direct_content_and_measurements", content_history
    ),
    "compare_creators": ToolSpec(
        Compare, "compare_compatible_company_measurements", comparison
    ),
    "evaluate_campaign": ToolSpec(
        Evaluate, "apply_authoritative_campaign_qualification", evaluate
    ),
    "inspect_catalog_coverage": ToolSpec(Coverage, "explain_local_coverage", coverage),
    "inspect_alternative_channels": ToolSpec(
        Alternatives, "inspect_confirmed_alternative_channels", alternatives
    ),
}
