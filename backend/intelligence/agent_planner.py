"""Choose one useful local action from the last persisted evidence checkpoint."""

from dataclasses import dataclass

from .agent_contracts import (
    MAX_BATCH,
    MAX_COMPARISON,
    Action,
    Budget,
    Compare,
    ContentHistory,
    Coverage,
    Evaluate,
    EvidenceState,
    Gap,
    Inspect,
    Search,
    Stop,
    Usage,
)


@dataclass(frozen=True)
class Decision:
    action: Action | None = None
    stop: Stop | None = None
    code: str | None = None


def plan(
    state: EvidenceState, query_count: int, budget: Budget, usage: Usage
) -> Decision:
    searched = len(state.searches)
    can_search = searched < query_count and (
        not searched or usage.query_expansions < budget.query_expansions
    )
    if can_search and not state.leads:
        return Decision(
            Search(query_index=searched),
            code="initial_search" if searched == 0 else "expand_within_confirmed_topic",
        )
    if not state.leads:
        if state.coverage is None:
            return Decision(Coverage(), code="check_local_coverage")
        return Decision(stop="no_relevant_results", code="local_search_exhausted")

    known = [item.id for item in state.inspected]
    pending = [lead.id for lead in state.leads if lead.id not in known]
    remaining = budget.planner_decisions - usage.planner_decisions
    if pending and (not known or (remaining >= 3 and len(known) < MAX_BATCH * 2)):
        return Decision(
            Inspect(creator_ids=pending[:MAX_BATCH]), code="inspect_relevant_leads"
        )

    matched = [
        item.id
        for item in state.inspected
        if item.verified_identity
        and item.performance == "verified_organic"
        and item.audience_available
        and item.firm_quote_available
    ]
    if state.comparison is None and len(matched) >= 2 and remaining >= 2:
        return Decision(
            Compare(creator_ids=matched[:MAX_COMPARISON]),
            code="compatible_measurements_found",
        )

    if known != state.evaluated_ids:
        return Decision(Evaluate(creator_ids=known), code="evaluate_confirmed_campaign")

    result = state.recommendation
    if result.full.status == "optimal":
        return Decision(stop="completed", code="supported_bounded_recommendation")
    if state.history is None and remaining >= 2:
        measurement_gap = next(
            (
                item.id
                for item in state.inspected
                if item.direct_posts and item.performance != "verified_organic"
            ),
            None,
        )
        if measurement_gap:
            return Decision(
                ContentHistory(creator_id=measurement_gap), code="check_measurement_gap"
            )
    if can_search and not pending and not state.search_limited and remaining >= 3:
        return Decision(
            Search(query_index=searched), code="look_for_additional_relevant_leads"
        )
    return Decision(stop="needs_evidence", code="local_evidence_insufficient")


GAP_STEPS = {
    "bound_policy_required": (
        "restricted",
        "Ask an operator to review the company's decision policy.",
    ),
    "confirmed_quote_unavailable": (
        "missing",
        "Request a current firm quote for the confirmed currency and deliverable.",
    ),
    "observed_market_survey_required": (
        "missing",
        "Request a current, independently reviewed target-market audience survey.",
    ),
    "target_market_evidence_unavailable": (
        "missing",
        "Request an authorized audience breakdown for the confirmed market.",
    ),
    "comparable_organic_performance_required": (
        "non_comparable",
        "Request comparable, independently reviewed organic measurements for the linked post.",
    ),
    "verified_creator_account_required": (
        "unverified",
        "Ask the partner to verify the creator's account identity.",
    ),
    "required_language_unverified": (
        "unverified",
        "Request reviewed content in the confirmed language.",
    ),
    "linked_reviewed_content_format_required": (
        "unverified",
        "Request reviewed content for the confirmed publication format.",
    ),
    "reviewed_relevant_recent_content_required": (
        "outside_scope",
        "Request reviewed topical content inside the confirmed publication window.",
    ),
    "quote_exceeds_budget": (
        "outside_scope",
        "Request a current firm quote within the confirmed budget.",
    ),
    "eligible_comparison_creators_required": (
        "missing",
        "Obtain enough independently qualified creators for the required comparison.",
    ),
}


def result_gaps(state: EvidenceState, stop: Stop) -> list[Gap]:
    gaps = []
    if state.recommendation:
        result = state.recommendation
        for creator in result.creators:
            for code in creator.limitations:
                disposition, step = GAP_STEPS.get(
                    code,
                    (
                        "missing",
                        "Review this evidence requirement with the creator or partner.",
                    ),
                )
                gaps.append(
                    Gap(
                        code=code,
                        disposition=disposition,
                        next_step=step,
                        creator_id=creator.creator_id,
                    )
                )
        for code in sorted(set(result.blockers) | set(result.test_blockers)):
            disposition, step = GAP_STEPS.get(
                code,
                (
                    "outside_scope",
                    "Review the confirmed requirements against the company's approved policy.",
                ),
            )
            gaps.append(Gap(code=code, disposition=disposition, next_step=step))
        if result.full.status != "optimal" and not gaps:
            gaps.append(
                Gap(
                    code="no_feasible_allocation",
                    disposition="outside_scope",
                    next_step="Review the available quotes against the confirmed budget and creator-count limits.",
                )
            )
    if not state.leads and stop == "no_relevant_results":
        gaps.append(
            Gap(
                code="local_search_exhausted",
                disposition="missing",
                next_step="Obtain separately authorized creator evidence for the confirmed topic and platform.",
            )
        )
    if (
        state.search_limited
        or len(state.leads) != len(state.inspected)
        or stop == "budget_exhausted"
    ):
        gaps.append(
            Gap(
                code="bounded_catalog_inspection",
                disposition="not_inspected",
                next_step="Review the remaining permitted leads with a separately confirmed research run.",
            )
        )
    return gaps
