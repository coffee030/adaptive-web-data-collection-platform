"""Operator-reviewed acquisition capabilities and run-owned delegation receipts."""

from datetime import datetime
from uuid import UUID

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Index, String
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from backend.persistence.models import Base


class AcquisitionCapabilityRow(Base):
    __tablename__ = "agent_acquisition_capabilities"
    __table_args__ = (Index("ix_agent_acquisition_company", "company_id"),)

    id: Mapped[UUID] = mapped_column(primary_key=True)
    company_id: Mapped[str] = mapped_column(ForeignKey("marketing_companies.id"))
    source_id: Mapped[UUID] = mapped_column(ForeignKey("sources.id"))
    profile_id: Mapped[UUID] = mapped_column(ForeignKey("profile_versions.id"))
    terms: Mapped[dict] = mapped_column(JSONB)
    source_pin: Mapped[str] = mapped_column(String(64))
    profile_hash: Mapped[str] = mapped_column(String(64))
    approved_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class AcquisitionOperationRow(Base):
    __tablename__ = "agent_acquisition_operations"
    __table_args__ = (
        CheckConstraint(
            "requests >= 0 AND pages >= 0 AND robots >= 0 AND redirects >= 0 "
            "AND bytes_reserved >= bytes_received AND bytes_received >= 0 AND records >= 0",
            name="agent_acquisition_nonnegative",
        ),
    )

    run_id: Mapped[UUID] = mapped_column(
        ForeignKey("company_agent_runs.id"), primary_key=True
    )
    id: Mapped[UUID] = mapped_column(unique=True)
    capability_id: Mapped[UUID] = mapped_column(
        ForeignKey("agent_acquisition_capabilities.id"), index=True
    )
    job_id: Mapped[UUID] = mapped_column(ForeignKey("collection_jobs.id"), unique=True)
    grant: Mapped[dict] = mapped_column(JSONB)
    state: Mapped[str] = mapped_column(String(32))
    requests: Mapped[int] = mapped_column(server_default="0")
    pages: Mapped[int] = mapped_column(server_default="0")
    robots: Mapped[int] = mapped_column(server_default="0")
    redirects: Mapped[int] = mapped_column(server_default="0")
    bytes_reserved: Mapped[int] = mapped_column(server_default="0")
    bytes_received: Mapped[int] = mapped_column(server_default="0")
    records: Mapped[int] = mapped_column(server_default="0")
    publication: Mapped[dict | None] = mapped_column(JSONB(none_as_null=True))
    workspace_impact: Mapped[dict | None] = mapped_column(JSONB(none_as_null=True))
