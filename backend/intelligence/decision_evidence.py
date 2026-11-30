"""Compact evidence keys captured by the original commercial evaluation."""

from dataclasses import dataclass, field
from typing import TYPE_CHECKING, Literal

from pydantic import Field

if TYPE_CHECKING:
    from .catalog import Evidence
from .contracts import Ref, StrictModel

EvidenceKey = tuple[Ref, Ref]
HISTORY_REFERENCE_LIMIT = 6


def evidence_key(evidence: "Evidence") -> EvidenceKey:
    return evidence.dataset_id, evidence.row_id


class DecisionBasis(StrictModel):
    identity: EvidenceKey
    ranking_content: list[EvidenceKey] = Field(max_length=4)
    requirements: dict[str, EvidenceKey]
    audience: EvidenceKey | None
    quote: EvidenceKey | None
    historical_measures: list[EvidenceKey] = Field(max_length=HISTORY_REFERENCE_LIMIT)
    historical_count: int


class DecisionReview(StrictModel):
    basis: DecisionBasis | None = None
    shares_full_basis: bool = False
    eligible: bool
    selected: bool
    limitations: list[str]
    blockers: list[str]
    plan: Literal["optimal", "infeasible", "needs_evidence", "search_limit"]
    placements: int


@dataclass
class DecisionLookup:
    creator_id: str
    revision: str | None = None
    reviews: list[DecisionReview | None] = field(default_factory=list)
