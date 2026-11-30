"""Retrieve distinct supporting posts, explain ranking, then optimize eligible quotes."""

from collections import Counter
from dataclasses import dataclass
from datetime import datetime
from decimal import Decimal
from hashlib import sha256
from math import log1p
from pathlib import Path
from typing import Literal

from pydantic import BaseModel, Field

from .analytics import Historical, Measure, calculated, history
from .catalog import Catalog, Creator, EligibleContent, Evidence, Observed, PostDetail
from .contracts import Audience, Campaign, Mode, Quote
from .decision_evidence import HISTORY_REFERENCE_LIMIT, DecisionBasis, evidence_key
from .optimizer import Item, Plan, optimize
from .qualification import (
    DecisionPolicy,
    POLICIES,
    Pilot,
    qualifying_measurements,
    qualifying_posts,
)
from .retrieval import (
    TOPICS,
    evidence_match,
    query_topics,
    required_words,
    scores as content_scores,
    semantic_support,
)
from .semantic import INDEX_VERSION

TOP_WEIGHTS = (0.6, 0.3, 0.1)
WEIGHTS = {
    "awareness": dict(
        relevance=45,
        performance=20,
        consistency=10,
        cost=10,
        market=10,
        language=5,
        preferences=5,
    ),
    "engagement": dict(
        relevance=45,
        performance=15,
        consistency=15,
        cost=10,
        market=5,
        language=10,
        preferences=5,
    ),
}


class Support(PostDetail):
    similarity: float


class Recommendation(BaseModel):
    creator_id: str
    name: str
    profile_evidence: Evidence
    utility: float | None
    factors: dict[str, float | None]
    factor_weights: dict[str, int]
    evidence: list[Support]
    requirement_evidence: dict[str, Evidence]
    market_evidence: Observed[Audience] | None
    quote: Observed[Quote] | None
    historical: Historical
    fee_per_thousand_historical_views_minor: Measure
    fee_per_historical_interaction_minor: Measure
    eligible: bool
    limitations: list[str]
    decision_basis: DecisionBasis | None = Field(default=None, exclude=True)


class Categories(BaseModel):
    source: Literal["suggested", "supplied"]
    labels: list[str]


class CampaignResult(BaseModel):
    state: Literal["available", "empty", "incomplete"]
    mode: Mode
    revision: str
    as_of: datetime
    retrieval: Literal["granite_int8", "character_tfidf"]
    model_version: str | None
    indexing: Literal["ready", "preparing", "fallback"]
    allocation_export_receipt: str | None = None
    reviewed_count: int
    exclusions: dict[str, int]
    categories: Categories
    recommendations: list[Recommendation]
    unavailable_shortlist_ids: list[str]
    plan: Plan
    campaign: Campaign
    decision_policy: DecisionPolicy | None = Field(
        default=None, exclude_if=lambda value: value is None
    )
    decision_blockers: list[str] | None = Field(
        default=None, exclude_if=lambda value: value is None
    )
    comparison_eligible_creators: int | None = Field(
        default=None, exclude_if=lambda value: value is None
    )
    comparison_required_creators: int | None = Field(
        default=None, exclude_if=lambda value: value is None
    )


@dataclass(frozen=True)
class Candidate:
    creator: Creator
    posts: list[EligibleContent]
    historical: Historical
    blockers: tuple[str, ...] = ()


def _categories(campaign: Campaign) -> Categories:
    if campaign.category_labels is not None:
        return Categories(
            source="supplied", labels=list(dict.fromkeys(campaign.category_labels))
        )
    return Categories(
        source="suggested",
        labels=sorted(query_topics(campaign.description) & TOPICS.keys()),
    )


def _strongest(
    posts: list[EligibleContent], scores: dict[str, float], floor: float
) -> list[EligibleContent]:
    ordered = sorted(posts, key=lambda post: (-scores[post.key], post.record.data.id))
    distinct = {}
    for post in ordered:
        if scores[post.key] >= floor:
            distinct.setdefault(post.key, post)
    return list(distinct.values())[: len(TOP_WEIGHTS)]


def _assess(
    candidate: Candidate,
    campaign: Campaign,
    scores: dict[str, float],
    floor: float,
    scale: float,
    supported: list[EligibleContent],
    pilot: Pilot | None,
    capture_basis: bool,
) -> Recommendation:
    creator, posts, historical = (
        candidate.creator,
        candidate.posts,
        candidate.historical,
    )
    awareness = campaign.objective == "awareness"
    strongest = _strongest(supported, scores, floor)
    ranking_content = strongest
    weights = TOP_WEIGHTS[: len(strongest)]
    relevance = (
        sum(
            weight * scores[post.key]
            for weight, post in zip(weights, strongest, strict=True)
        )
        / sum(weights)
        if strongest
        else None
    )
    quote = next(
        (
            item
            for item in creator.active_quotes()
            if item.data.platform == campaign.platform
            and (pilot is None or item.evidence.reviewed)
            and item.data.currency == campaign.currency
            and item.data.deliverable == campaign.deliverable
        ),
        None,
    )
    fee = quote.data.amount_minor if quote else None
    market = next(
        (
            item
            for item in creator.audiences
            if item.data.platform == campaign.platform
            and item.data.market == campaign.market
            and (pilot is None or item.evidence.reviewed)
        ),
        None,
    )
    share = market.data.share if market else None
    language = next(
        (
            post.record.evidence
            for post in posts
            if campaign.language in post.record.data.languages
        ),
        None,
    )
    facts = {
        fact: post.record.evidence
        for post in posts
        for fact in post.record.data.reviewed_facts
    }
    proof = {
        fact: facts[fact]
        for fact in sorted(set(campaign.required_facts))
        if fact in facts
    }
    if language and campaign.require_language:
        proof[f"language:{campaign.language}"] = language
    limitations = list(candidate.blockers)
    if relevance is None:
        limitations.append("insufficient_relevant_content")
    if fee is None:
        limitations.append("confirmed_quote_unavailable")
    elif fee > campaign.budget_minor:
        limitations.append("quote_exceeds_budget")
    if campaign.minimum_market_share is not None and (
        share is None or share < campaign.minimum_market_share
    ):
        limitations.append(
            "required_market_share_unverified"
            if share is None
            else "required_market_share_below_minimum"
        )
    if campaign.require_language and language is None:
        limitations.append("required_language_unverified")
    limitations.extend(
        f"required_fact_unverified:{fact}"
        for fact in sorted(set(campaign.required_facts) - facts.keys())
    )
    if pilot is not None:
        basis = next(iter(qualifying_measurements(posts, campaign, pilot)), None)
        if basis is None:
            limitations.append("comparable_organic_performance_required")
        else:
            proof["organic_performance"] = basis.organic_performance.evidence
            if basis not in strongest:
                strongest = [*strongest, basis]
        if share is None:
            limitations.append("observed_market_survey_required")
    eligible = not limitations
    if fee is not None and fee == 0:
        cost_fit = 1.0
    elif fee is not None and campaign.budget_minor:
        cost_fit = max(0.0, 1 - fee / campaign.budget_minor)
    else:
        cost_fit = None
    performance = (
        historical.median_views.value
        if awareness
        else historical.median_interactions.value
    )
    consistency = (
        historical.views_consistency.value
        if awareness
        else historical.interaction_consistency.value
    )
    preferences = set(campaign.preferred_facts)
    factors = {
        "relevance": relevance,
        "performance": log1p(performance) / scale
        if performance is not None and scale
        else (0.0 if performance == 0 else None),
        "consistency": float(consistency) if consistency is not None else None,
        "cost": cost_fit,
        "market": float(share) if share is not None else None,
        "language": (1.0 if language else None) if campaign.language else None,
        "preferences": len(preferences & facts.keys()) / len(preferences)
        if preferences
        else None,
    }
    factor_weights = WEIGHTS[campaign.objective]
    known = {key: value for key, value in factors.items() if value is not None}
    utility = (
        sum(factor_weights[k] * v for k, v in known.items())
        / sum(factor_weights[k] for k in known)
        if relevance is not None
        else None
    )
    if campaign.market and share is None and campaign.minimum_market_share is None:
        limitations.append("target_market_evidence_unavailable")
    if campaign.language and language is None and not campaign.require_language:
        limitations.append("target_language_evidence_unavailable")
    historical_views = historical.median_views.value
    decision_basis = None
    if capture_basis:
        historical_measures = []
        historical_count = 0
        # This is the input cohort for the historical values used in ranking.
        for post in posts:
            measure = post.organic_performance if pilot else post.performance
            if measure is None:
                continue
            historical_count += 1
            if len(historical_measures) < HISTORY_REFERENCE_LIMIT:
                historical_measures.append(evidence_key(measure.evidence))
        decision_basis = DecisionBasis(
            identity=evidence_key(creator.record.evidence),
            ranking_content=[
                evidence_key(post.record.evidence) for post in ranking_content
            ],
            requirements={
                **{reason: evidence_key(item) for reason, item in proof.items()},
                **(
                    {"qualifying_content": evidence_key(basis.record.evidence)}
                    if pilot is not None and basis is not None
                    else {}
                ),
            },
            audience=evidence_key(market.evidence) if market else None,
            quote=evidence_key(quote.evidence) if quote else None,
            historical_measures=historical_measures,
            historical_count=historical_count,
        )
    return Recommendation(
        decision_basis=decision_basis,
        creator_id=creator.id,
        name=creator.record.data.name,
        profile_evidence=creator.record.evidence,
        utility=utility,
        factors=factors,
        factor_weights=factor_weights,
        requirement_evidence=proof,
        market_evidence=market,
        quote=quote,
        historical=historical,
        fee_per_thousand_historical_views_minor=calculated(
            Decimal(fee * 1000) / historical_views
            if fee is not None and historical_views
            else None,
            historical.median_views.observations,
        ),
        fee_per_historical_interaction_minor=calculated(
            Decimal(fee) / historical.median_interactions.value
            if fee is not None and historical.median_interactions.value
            else None,
            historical.median_interactions.observations,
        ),
        evidence=[
            Support(
                content=post.record,
                performance=post.performance,
                other_window=post.other_window,
                non_comparable=post.non_comparable or None,
                similarity=scores[post.key],
            )
            for post in strongest
        ],
        eligible=eligible,
        limitations=limitations,
    )


def recommend(
    catalog: Catalog,
    campaign: Campaign,
    mode: Mode,
    model_dir: Path | None,
    *,
    expected_cap: int | None = None,
    include_ids: frozenset[str] = frozenset(),
    evidence_ids: frozenset[str] = frozenset(),
) -> CampaignResult:
    decision_policy = catalog.snapshot.decision_policy
    pilot = POLICIES[decision_policy] if decision_policy else None
    shortlist = set(campaign.shortlist or [])
    candidates = [
        Candidate(
            creator,
            [
                post
                for post in creator.posts
                if post.record.data.platform == campaign.platform
            ],
            creator.history(campaign.platform),
        )
        for creator in catalog.creators.values()
        if (not shortlist or creator.id in shortlist)
        and any(
            account.platform == campaign.platform
            for account in creator.record.data.accounts
        )
    ]
    method, scores = content_scores(
        campaign.description,
        [post for candidate in candidates for post in candidate.posts],
        model_dir if pilot is None else None,
    )
    floor = 0.20 if method == "granite_int8" else 0.04
    labels = query_topics(campaign.description)
    words = required_words(campaign.description)
    semantic = semantic_support(method, scores) if not labels else set()
    supports = {
        item.creator.id: [
            post
            for post in item.posts
            if post.key in semantic
            or evidence_match(post, labels, words, all_terms=False)
        ]
        for item in candidates
    }
    if pilot is not None:
        qualified = []
        for item in candidates:
            posts, blockers = qualifying_posts(
                item.creator,
                supports[item.creator.id],
                campaign,
                pilot,
                catalog.snapshot.as_of,
            )
            qualified.append(
                Candidate(
                    item.creator,
                    posts,
                    history(
                        [
                            post.organic_performance.data
                            for post in posts
                            if post.organic_performance
                        ]
                    ),
                    tuple(blockers),
                )
            )
            if posts:
                supports[item.creator.id] = posts
        candidates = qualified
    awareness = campaign.objective == "awareness"
    scale = log1p(
        max(
            (
                (
                    candidate.historical.median_views.value
                    if awareness
                    else candidate.historical.median_interactions.value
                )
                or 0
                for candidate in candidates
            ),
            default=0,
        )
    )
    results = [
        _assess(
            item,
            campaign,
            scores,
            floor,
            scale,
            supports[item.creator.id],
            pilot,
            item.creator.id in evidence_ids,
        )
        for item in candidates
    ]
    results.sort(
        key=lambda item: (item.utility is None, -(item.utility or 0), item.creator_id)
    )
    decision_blockers = pilot.blockers(campaign) if pilot else []
    if expected_cap is not None and campaign.budget_minor != expected_cap:
        decision_blockers.append("campaign_cap_outside_bound_policy")
    comparison_count = None
    if pilot and pilot.comparison_creators is not None:
        comparison_count = sum(
            row.eligible
            or (
                row.quote is not None
                and row.quote.data.amount_minor <= pilot.full_cap
                and set(row.limitations) == {"quote_exceeds_budget"}
            )
            for row in results
        )
        if comparison_count < pilot.comparison_creators:
            decision_blockers.append("eligible_comparison_creators_required")
    items = [
        Item(
            item.creator_id,
            item.quote.data.amount_minor,
            round(item.utility * 1_000_000),
        )
        for item in results
        if item.eligible and not decision_blockers
    ]
    plan = optimize(
        items,
        campaign.budget_minor,
        campaign.minimum_creators,
        campaign.maximum_creators,
    )
    selected = set(plan.selected)
    visible = {item.creator_id for item in results if item.creator_id in selected}
    for item in results:
        if len(visible) >= 40:
            break
        visible.add(item.creator_id)
    states = {dataset.state for dataset in catalog.snapshot.datasets}
    if pilot or model_dir is None or "fallback" in states:
        indexing = "fallback"
    elif states & {"lexical", "running"}:
        indexing = "preparing"
    else:
        indexing = "ready"
    export_receipt = None
    if mode == "partner" and candidates and (pilot is None or plan.status == "optimal"):
        evaluated = {item.creator.id for item in candidates}
        grants = [
            dataset.body.grant
            for dataset in catalog.snapshot.datasets
            if any(
                row.creator_id in evaluated
                and getattr(row, "platform", campaign.platform) == campaign.platform
                and row.observed_at <= catalog.snapshot.as_of
                for row in dataset.body.records
            )
        ]
        if grants and all(grant.company_plan_export for grant in grants):
            reviewed = "\n".join(
                (
                    catalog.snapshot.revision,
                    campaign.model_dump_json(),
                    method,
                    plan.model_dump_json(),
                )
            )
            if decision_policy:
                reviewed += f"\n{decision_policy}"
            export_receipt = sha256(reviewed.encode()).hexdigest()
    return CampaignResult(
        allocation_export_receipt=export_receipt,
        state="empty"
        if not candidates
        else ("available" if plan.status == "optimal" else "incomplete"),
        mode=mode,
        revision=catalog.snapshot.revision,
        as_of=catalog.snapshot.as_of,
        retrieval=method,
        model_version=INDEX_VERSION if method == "granite_int8" else None,
        indexing=indexing,
        reviewed_count=len(results),
        exclusions=dict(
            Counter(
                reason
                for row in results
                if not row.eligible
                for reason in set(row.limitations)
                if not reason.startswith("target_")
            )
        ),
        categories=_categories(campaign),
        recommendations=[
            item
            for item in results
            if item.creator_id in visible or item.creator_id in include_ids
        ],
        unavailable_shortlist_ids=sorted(shortlist - catalog.creators.keys()),
        plan=plan,
        campaign=campaign,
        decision_policy=decision_policy,
        decision_blockers=decision_blockers if pilot else None,
        comparison_eligible_creators=comparison_count,
        comparison_required_creators=pilot.comparison_creators if pilot else None,
    )
