"""Versioned company projections. Existing research receipts keep their schemas."""

from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from pydantic import AwareDatetime, Field, JsonValue, model_validator

from .agent_contracts import AgentResult, Stop
from .contracts import StrictModel
from .hybrid_contracts import AcquisitionLimits, HybridConsent
from .research_contracts import BusinessBrief
from .research_preparation_contracts import (
    ConfirmedResearch,
    Fingerprint,
    ResearchPreparation,
    ResearchPreview,
)

Mode = Literal["standard", "agent", "hybrid"]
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
Action = Literal["inspect", "compare", "impact", "continue", "start_new", "cancel"]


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


class WorkspaceRun(StrictModel):
    version: Literal["workspace-v1"] = "workspace-v1"
    run: RunSummary
    brief: BusinessBrief | None = None
    confirmed_at: datetime | None = None
    criteria_version: str | None = None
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
    acquisition: Acquisition | None = None
    activity: list[Milestone] = Field(default_factory=list)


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


BoundedLimit = Annotated[int, Field(ge=1, le=20)]
