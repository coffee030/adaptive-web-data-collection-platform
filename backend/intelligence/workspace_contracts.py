"""Versioned company projections. Existing research receipts keep their schemas."""

from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from pydantic import AwareDatetime, Field, JsonValue, StringConstraints, model_validator

from .agent_contracts import AgentResult, Comparison, Gap, Stop
from .contracts import Platform, Ref, StrictModel
from .hybrid_contracts import AcquisitionLimits, GapType, HybridConsent
from .research_contracts import BusinessBrief
from .research_preparation_contracts import (
    ConfirmedResearch,
    Fingerprint,
    ResearchPreparation,
    ResearchPreview,
    ResearchProposal,
)

Mode = Literal["standard", "agent", "hybrid"]
BoundedLimit = Annotated[int, Field(ge=1, le=20)]
Availability = Literal[
    "pending", "available", "restricted", "unavailable", "check_required"
]
Lifecycle = Literal[
    "queued",
    "running",
    "waiting",
    "completed",
    "blocked",
    "cancelled",
    "failed",
    "restricted",
]
Action = Literal[
    "inspect", "compare", "impact", "continue", "start_new", "cancel", "refresh"
]


class RunRef(StrictModel):
    id: UUID
    mode: Mode


class Cursor(StrictModel):
    created_at: AwareDatetime
    id: UUID
    mode: Mode


class RunSummary(RunRef):
    title: str
    created_at: datetime
    updated_at: datetime
    lifecycle: Lifecycle
    findings: Availability
    parent: RunRef | None = None
    synthetic: bool | None = None


class HistoryPage(StrictModel):
    version: Literal["workspace-v1"] = "workspace-v1"
    runs: list[RunSummary]
    next_cursor: Cursor | None = None


class StandardFindings(StrictModel):
    """The accepted Standard report sections, without a second report generator."""

    run_id: UUID
    analyzed_at: datetime
    research: dict[str, JsonValue]
    strategies: list[dict[str, JsonValue]]
    next_steps: list[str]
    objective: str
    audience: str
    product: str
    scenario: dict[str, JsonValue] | None
    outcome_basis: str
    decision_policy: str | None = None


class Milestone(StrictModel):
    at: datetime
    kind: Literal[
        "queued",
        "planning",
        "acquisition_authorized",
        "collection_queued",
        "collection_running",
        "publication_pending",
        "evidence_available",
        "replanned",
        "stopped",
    ]


class Acquisition(StrictModel):
    receipt_id: UUID | None = None
    job_id: UUID
    source_name: str
    state: str
    job_state: str
    requests: int
    pages: int
    records_processed: int
    bytes_received: int
    limits: AcquisitionLimits
    approved_at: datetime


class AcquiredLead(StrictModel):
    id: UUID
    title: str
    source_name: str
    captured_at: datetime
    published_at: datetime
    valid_until: datetime
    platform: Platform
    synthetic: bool


class StandardSource(StrictModel):
    key: str
    name: str
    state: str
    pending: bool
    error: str | None = None
    observed_at: str | None = None


class WorkspaceRun(StrictModel):
    version: Literal["workspace-v1"] = "workspace-v1"
    run: RunSummary
    brief: BusinessBrief | None = None
    confirmed_at: datetime | None = None
    criteria_version: str | None = None
    confirmed_proposal: ResearchProposal | None = None
    campaign_id: UUID | None = None
    decision_policy: str | None = None
    catalog_revision: str | None = None
    result_revision: str | None = None
    track_a_revision: str | None = None
    stop_reason: Stop | None = None
    stage: str
    children: list[RunSummary] = Field(default_factory=list)
    more_children: bool = False
    actions: list[Action]
    agent: AgentResult | None = None
    standard: StandardFindings | None = None
    standard_sources: list[StandardSource] = Field(default_factory=list)
    acquisition: Acquisition | None = None
    activity: list[Milestone] = Field(default_factory=list)
    acquired_leads: list[AcquiredLead] = Field(default_factory=list)


class FollowupPreparation(StrictModel):
    mode: Mode
    request_key: UUID
    preparation: ResearchPreparation


class CriteriaChange(StrictModel):
    field: str
    previous: JsonValue
    proposed: JsonValue


class FollowupPreview(StrictModel):
    version: Literal["workspace-v1"] = "workspace-v1"
    parent: RunRef
    mode: Mode
    proposal: ResearchPreview
    request_key: UUID
    review_token: Fingerprint | None
    changes: list[CriteriaChange] | None


class FollowupStart(StrictModel):
    mode: Mode
    request: ConfirmedResearch
    review_token: Fingerprint
    acquisition: HybridConsent | None = None

    @model_validator(mode="after")
    def only_hybrid_can_acquire(self):
        if self.acquisition is not None and self.mode != "hybrid":
            raise ValueError("Acquisition consent requires Hybrid Research")
        return self


class CreatorEvidence(StrictModel):
    kind: Literal["creator"]
    id: Ref


class AcquiredEvidence(StrictModel):
    kind: Literal["acquired_lead"]
    id: UUID


class PublicEvidence(StrictModel):
    kind: Literal["public_finding"]
    id: Annotated[str, StringConstraints(min_length=1, max_length=256)]


class AlternativeEvidence(StrictModel):
    kind: Literal["alternative_lead"]
    id: Ref
    platform: Platform


EvidenceSelector = Annotated[
    CreatorEvidence | AcquiredEvidence | PublicEvidence | AlternativeEvidence,
    Field(discriminator="kind"),
]


class Observation(StrictModel):
    views: int | None
    likes: int | None
    comments: int | None
    window_end: datetime
    scope: str | None


class DecisionUse(StrictModel):
    strategy: Literal["full", "test", "comparison"]
    role: Literal[
        "identity_checked",
        "ranking_content",
        "qualification_requirement",
        "historical_comparison",
        "audience_checked",
        "quotation_checked",
        "allocation_quote",
    ]
    requirement: str | None = None


class StrategyExplanation(StrictModel):
    strategy: Literal["full", "test"]
    eligible: bool
    selected: bool
    limitations: list[str]
    blockers: list[str]
    plan: Literal["optimal", "infeasible", "needs_evidence", "search_limit"]
    placements: int
    historical_observations: int | None = None
    additional_historical_observations: int = 0


class EvidenceCitation(StrictModel):
    id: str
    dataset_id: str | None = None
    category: Literal[
        "identity",
        "creator_content",
        "performance",
        "audience",
        "firm_quote",
        "public_observation",
        "acquired_research_lead",
    ]
    attribution: str | None = None
    observed_at: datetime | None = None
    captured_at: datetime | None = None
    published_at: datetime | None = None
    valid_until: datetime | None = None
    validity: Literal["current"] = "current"
    synthetic: bool | None = None
    verified_linkage: bool | None = None
    compatible: bool | None = None
    observation: Observation | None = None
    measurement_availability: Literal["missing", "observed", "unavailable"] | None = (
        None
    )
    measurement_compatibility: (
        Literal["comparable", "incompatible", "unknown"] | None
    ) = None
    campaign_applicability: (
        Literal[
            "applicable", "not_applicable", "insufficient_evidence", "not_evaluated"
        ]
        | None
    ) = None
    decision_uses: list[DecisionUse] = Field(default_factory=list)
    evidence_role: Literal[
        "decision_basis", "comparison_basis", "additional_evidence", "unconfirmed_basis"
    ] = "unconfirmed_basis"
    excerpt: str | None = None
    limitations: list[str] = Field(default_factory=list)


class EvidenceInspection(StrictModel):
    version: Literal["workspace-v1"] = "workspace-v1"
    title: str
    creator_id: Ref | None = None
    qualification: Literal["qualified", "excluded", "research_lead"]
    verified_linkage: bool | None = None
    limitations: list[str]
    citations: list[EvidenceCitation]
    provenance: Literal["linked", "limited", "no_commercial_assessment"] = (
        "no_commercial_assessment"
    )
    strategies: list[StrategyExplanation] = Field(default_factory=list)
    more_citations: bool = False


class CreatorSelection(StrictModel):
    creator_ids: list[Ref] = Field(min_length=2, max_length=4)

    @model_validator(mode="after")
    def distinct_creators(self):
        if len(set(self.creator_ids)) != len(self.creator_ids):
            raise ValueError("Choose distinct creators")
        return self


class WorkspaceComparison(StrictModel):
    version: Literal["workspace-v1"] = "workspace-v1"
    comparison: Comparison
    unavailable: dict[Ref, Literal["missing", "incompatible"]]


class Impact(StrictModel):
    version: Literal["workspace-v1"] = "workspace-v1"
    disposition: Literal[
        "available",
        "not_applicable",
        "unavailable",
        "restricted",
        "historical_baseline_unavailable",
    ]
    receipt_id: UUID | None = None
    published_at: datetime | None = None
    valid_until: datetime | None = None
    prior_track_a: str | None = None
    resulting_track_a: str | None = None
    prior_track_b: str | None = None
    resulting_track_b: str | None = None
    prior_local_leads: int | None = None
    resulting_local_leads: int | None = None
    new_research_leads: list[AcquiredLead] = Field(default_factory=list)
    duplicates: int | None = None
    irrelevant: int | None = None
    charged_requests: int | None = None
    acquisition_state: str | None = None
    resolved_research_gap: GapType | None = None
    remaining_gaps: list[Gap] = Field(default_factory=list)
