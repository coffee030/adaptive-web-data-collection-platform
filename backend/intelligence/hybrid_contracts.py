"""Typed contracts for static keyword acquisition and research-only publication."""

from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from pydantic import AwareDatetime, Field, StringConstraints, field_validator

from .contracts import Language, Platform, Ref, StrictModel

Mode = Literal["agent", "hybrid"]
GapType = Literal["relevant_research_leads", "additional_research_context"]
DESTINATION = "run_research"
CAPABILITY_VERSION = "core-static-keyword-v1"
MAX_REQUESTS = 20
MAX_PAGES = 10
MAX_RECORDS = 100
MAX_BYTES = 5 * 1024 * 1024
MAX_BODY = 512_000


class AcquisitionLimits(StrictModel):
    requests: Annotated[int, Field(strict=True, ge=1, le=MAX_REQUESTS)] = MAX_REQUESTS
    pages: Annotated[int, Field(strict=True, ge=1, le=MAX_PAGES)] = MAX_PAGES
    records: Annotated[int, Field(strict=True, ge=1, le=MAX_RECORDS)] = MAX_RECORDS
    bytes: Annotated[int, Field(strict=True, ge=1, le=MAX_BYTES)] = MAX_BYTES


class CapabilityApproval(StrictModel):
    company_id: Ref
    source_id: UUID
    profile_id: UUID
    permission_reference: Ref
    keyword: Annotated[str, StringConstraints(min_length=2, max_length=128)]
    platform: Platform
    market: Annotated[str, StringConstraints(pattern=r"^[A-Z]{2}$")]
    language: Language
    expires_at: AwareDatetime
    limits: AcquisitionLimits = Field(default_factory=AcquisitionLimits)
    retention: Literal["approved_core_storage"]
    synthetic: bool = False

    @field_validator("keyword")
    @classmethod
    def printable_keyword(cls, value):
        if value != " ".join(value.split()) or not value.isprintable():
            raise ValueError("Use a printable approved topic with single spaces")
        return value


class Capability(StrictModel):
    id: UUID
    version: Literal["core-static-keyword-v1"] = CAPABILITY_VERSION
    fingerprint: str
    source_name: str
    origin: str
    paths: tuple[str, ...]
    keyword: str
    platform: Platform
    limits: AcquisitionLimits
    expires_at: datetime
    synthetic: bool
    purpose: Literal["research_leads"] = "research_leads"
    destination: Literal["run_research"] = DESTINATION


class HybridConsent(StrictModel):
    capability_id: UUID
    fingerprint: Annotated[str, StringConstraints(pattern=r"^[a-f0-9]{64}$")]


class AcquisitionGrant(StrictModel):
    capability: Capability
    company_id: Ref
    run_id: UUID
    actor: str
    criteria_fingerprint: str
    decision_policy: str | None
    gap: GapType
    operation: Literal["keyword_search"] = "keyword_search"
    max_jobs: Literal[1] = 1
    source_id: UUID
    profile_id: UUID
    profile_hash: str
    permission_reference: Ref
    retention: Literal["approved_core_storage"]
    approved_by: Literal["data_operations"] = "data_operations"
    source_approved_at: datetime
    consent_at: datetime
    expires_at: datetime


class ResearchEvidence(StrictModel):
    record_id: UUID
    title: Annotated[str, StringConstraints(min_length=1, max_length=240)]
    source_name: str
    source_url: str
    captured_at: datetime
    published_at: AwareDatetime
    platform: Platform
    category: Literal["research_lead"] = "research_lead"
    synthetic: bool


class AcquisitionBaseline(StrictModel):
    version: Literal["workspace-impact-v1"] = "workspace-impact-v1"
    receipt_id: UUID
    local_leads: int
    gap: GapType | None


class Publication(StrictModel):
    id: UUID
    operation_id: UUID
    job_id: UUID
    previous_revision: str
    revision: str
    commercial_revision: str
    published_at: datetime
    evidence_until: datetime
    records: list[ResearchEvidence] = Field(max_length=MAX_RECORDS)
    irrelevant: int
    duplicates: int


class AcquisitionStatus(StrictModel):
    id: UUID
    gap: GapType
    job_id: UUID
    source_name: str
    state: str
    job_state: str
    job_attempt: int
    error_code: str | None
    approved_at: datetime
    expires_at: datetime
    requests: int
    pages: int
    robots: int
    redirects: int
    bytes_reserved: int
    bytes_received: int
    records_processed: int
    accepted_records: int
    invalid_records: int
    duplicate_records: int
    limits: AcquisitionLimits
