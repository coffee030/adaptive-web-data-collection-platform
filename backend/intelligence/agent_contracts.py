"""Versioned inputs, evidence checkpoints and customer projections."""

from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from pydantic import Field, model_validator

from .decision_evidence import DecisionReview
from .analytics import Historical
from .contracts import Currency, Platform, Ref, StrictModel
from .hybrid_contracts import AcquisitionStatus, HybridConsent, Mode, Publication
from .optimizer import Plan
from .research_preparation_contracts import ConfirmedResearch, ResearchProposal

PLANNER_VERSION = "adaptive-research-v2"
TOOL_VERSION = "local-tools-v2"
MAX_LEADS = 20
MAX_BATCH = 8
MAX_COMPARISON = 4
CONTENT_LIMIT = 10

Stop = Literal[
    "completed",
    "needs_evidence",
    "no_relevant_results",
    "budget_exhausted",
    "deadline_exceeded",
    "review_required",
    "authorization_changed",
    "cancelled",
    "failed",
]


class AgentStart(ConfirmedResearch):
    mode: Mode
    planner: Literal["deterministic"] = "deterministic"
    acquisition: HybridConsent | None = None

    @model_validator(mode="after")
    def mode_matches_consent(self):
        if self.mode == "agent" and self.acquisition is not None:
            raise ValueError("Acquisition consent requires Hybrid Research")
        return self


class Budget(StrictModel):
    tool_attempts: int = 12
    planner_decisions: int = 8
    query_expansions: int = 2
    external_requests: int = 0
    model_requests: Literal[0] = 0
    deadline_seconds: int = 180


class Usage(StrictModel):
    tool_attempts: int = 0
    planner_decisions: int = 0
    query_expansions: int = 0
    accepted_results: int = 0
    external_requests: int = 0
    model_requests: Literal[0] = 0


class Search(StrictModel):
    tool: Literal["search_creators"] = "search_creators"
    query_index: int = Field(ge=0, le=2)


class Inspect(StrictModel):
    tool: Literal["inspect_creator"] = "inspect_creator"
    creator_ids: list[Ref] = Field(min_length=1, max_length=MAX_BATCH)


class ContentHistory(StrictModel):
    tool: Literal["read_content_history"] = "read_content_history"
    creator_id: Ref


class Compare(StrictModel):
    tool: Literal["compare_creators"] = "compare_creators"
    creator_ids: list[Ref] = Field(min_length=2, max_length=MAX_COMPARISON)


class Evaluate(StrictModel):
    tool: Literal["evaluate_campaign"] = "evaluate_campaign"
    creator_ids: list[Ref] = Field(min_length=1, max_length=MAX_LEADS)


class Coverage(StrictModel):
    tool: Literal["inspect_catalog_coverage"] = "inspect_catalog_coverage"


class Alternatives(StrictModel):
    tool: Literal["inspect_alternative_channels"] = "inspect_alternative_channels"


Action = Annotated[
    Search | Inspect | ContentHistory | Compare | Evaluate | Coverage | Alternatives,
    Field(discriminator="tool"),
]
Tool = Literal[
    "search_creators",
    "inspect_creator",
    "read_content_history",
    "compare_creators",
    "evaluate_campaign",
    "inspect_catalog_coverage",
    "inspect_alternative_channels",
]


class Reference(StrictModel):
    dataset_id: Ref
    row_id: Ref
    origin: str
    attribution: str | None = None
    observed_at: datetime | None = None


class Lead(StrictModel):
    id: Ref
    name: str
    basis: str
    evidence: Reference


class Inspection(StrictModel):
    id: Ref
    verified_identity: bool
    direct_posts: int
    performance: Literal[
        "verified_organic", "legacy_unverified", "non_comparable", "unavailable"
    ]
    audience_available: bool
    firm_quote_available: bool


class History(StrictModel):
    creator_id: Ref
    posts: list[Reference] = Field(max_length=CONTENT_LIMIT)
    comparable_count: int
    organic_observation_count: int = 0
    compatible_organic_count: int = 0
    verified_linked_count: int = 0


class Compared(StrictModel):
    creator_id: Ref
    historical: Historical
    evidence: list[Reference] = Field(max_length=CONTENT_LIMIT)


class Comparison(StrictModel):
    platform: Platform
    metric_definition: str | None
    creators: list[Compared] = Field(max_length=MAX_COMPARISON)


class Readiness(StrictModel):
    creator_id: Ref
    eligible: bool
    limitations: list[str]
    evidence: dict[str, Reference]
    quote_minor: int | None = None
    quote_valid_until: datetime | None = None


class Recommendation(StrictModel):
    currency: Currency
    full_cap_minor: int
    test_cap_minor: int
    full: Plan
    test: Plan
    reviewed_count: int
    comparison_eligible_creators: int | None
    comparison_required_creators: int | None
    blockers: list[str]
    test_blockers: list[str]
    creators: list[Readiness] = Field(max_length=MAX_LEADS)
    decisions: dict[Ref, tuple[DecisionReview, DecisionReview]] | None = Field(
        default=None, max_length=MAX_LEADS, exclude_if=lambda value: value is None
    )


class CatalogCoverage(StrictModel):
    profiles: int
    campaign_platform_profiles: int
    direct_content_profiles: int


class AlternativeFindings(StrictModel):
    platform: Platform
    leads: list[Lead] = Field(max_length=MAX_BATCH)


class EvidenceState(StrictModel):
    searches: list[int] = Field(default_factory=list, max_length=3)
    leads: list[Lead] = Field(default_factory=list, max_length=MAX_LEADS)
    inspected: list[Inspection] = Field(default_factory=list, max_length=MAX_LEADS)
    history: History | None = None
    comparison: Comparison | None = None
    recommendation: Recommendation | None = None
    coverage: CatalogCoverage | None = None
    search_limited: bool = False
    evaluated_ids: list[Ref] = Field(default_factory=list, max_length=MAX_LEADS)
    alternatives: list[AlternativeFindings] | None = None
    acquired_research_leads: int = 0


class Attempt(StrictModel):
    action: Action
    signature: str
    number: int
    retry: bool = False


class Event(StrictModel):
    at: datetime
    kind: Literal[
        "queued",
        "planning",
        "action_started",
        "action_accepted",
        "action_retry",
        "proposal_rejected",
        "stopped",
        "evidence_gap",
        "acquisition_authorized",
        "collection_queued",
        "collection_running",
        "publication_pending",
        "publication_rejected",
        "evidence_available",
        "revision_transition",
        "replanned",
    ]
    tool: Tool | None = None
    attempt: int | None = None
    code: str | None = None
    contribution: str | None = None
    elapsed_ms: int | None = None
    response_bytes: int | None = None


class Gap(StrictModel):
    code: str
    disposition: Literal[
        "missing",
        "unverified",
        "non_comparable",
        "outside_scope",
        "not_inspected",
        "restricted",
    ]
    next_step: str
    creator_id: Ref | None = None


class AgentResult(StrictModel):
    evidence: EvidenceState
    gaps: list[Gap]


class AgentStatus(StrictModel):
    id: UUID
    campaign_id: UUID | None
    mode: Mode = "agent"
    planner: Literal["deterministic"] = "deterministic"
    planner_version: str
    tool_version: str
    phase: Literal["queued", "planning", "executing", "terminal"]
    stop_reason: Stop | None
    decision_policy: str | None
    catalog_revision: str | None
    created_at: datetime
    updated_at: datetime
    deadline: datetime
    budget: Budget | None
    usage: Usage | None
    events: list[Event]
    proposal: ResearchProposal | None
    current_findings: Literal["pending", "available", "restricted", "unavailable"]
    result: AgentResult | None = None
    acquisition: AcquisitionStatus | None = None
    publication: Publication | None = None


class AgentSummary(StrictModel):
    id: UUID
    campaign_id: UUID | None
    created_at: datetime
    phase: Literal["queued", "planning", "executing", "terminal"]
    stop_reason: Stop | None
    objective: str
    mode: Mode = "agent"
