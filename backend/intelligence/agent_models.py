"""Persistence for explicitly confirmed, read-only agent research."""

from datetime import datetime
from uuid import UUID

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    ForeignKey,
    ForeignKeyConstraint,
    Index,
    String,
    UniqueConstraint,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from backend.persistence.models import Base


class AgentRunRow(Base):
    __tablename__ = "company_agent_runs"
    __table_args__ = (
        CheckConstraint(
            "(parent_id IS NULL AND parent_mode IS NULL) OR "
            "(parent_id IS NOT NULL AND parent_id <> id AND parent_mode IS NOT NULL "
            "AND parent_mode IN ('standard','agent','hybrid'))",
            name="workspace_agent_parent_pair",
        ),
        Index(
            "ix_workspace_agent_parent",
            "company_id",
            "parent_mode",
            "parent_id",
            postgresql_where=text("parent_id IS NOT NULL"),
        ),
        UniqueConstraint("company_id", "request_key", name="uq_company_agent_request"),
        ForeignKeyConstraint(
            ["company_id", "campaign_id"],
            [
                "marketing_company_campaigns.company_id",
                "marketing_company_campaigns.id",
            ],
        ),
        CheckConstraint(
            "phase IN ('queued','planning','executing','terminal')",
            name="agent_run_phase",
        ),
        CheckConstraint(
            "(phase = 'terminal') = (stop_reason IS NOT NULL)", name="agent_run_stop"
        ),
        CheckConstraint(
            "mode IN ('agent','hybrid') AND (mode = 'hybrid' OR hybrid_consent IS NULL)",
            name="agent_run_mode",
        ),
        Index(
            "ix_company_agent_due",
            "due_at",
            postgresql_where=text("phase <> 'terminal'"),
        ),
        Index("ix_company_agent_recent", "company_id", "created_at"),
        Index(
            "uq_company_agent_active",
            "company_id",
            unique=True,
            postgresql_where=text("phase <> 'terminal'"),
        ),
    )

    id: Mapped[UUID] = mapped_column(primary_key=True)
    company_id: Mapped[str] = mapped_column(ForeignKey("marketing_companies.id"))
    campaign_id: Mapped[UUID | None]
    parent_id: Mapped[UUID | None]
    parent_mode: Mapped[str | None] = mapped_column(String(8))
    request_key: Mapped[UUID]
    request_fingerprint: Mapped[str] = mapped_column(String(64))
    actor: Mapped[str] = mapped_column(String(80))
    session_reference: Mapped[str | None] = mapped_column(String(64))
    authorization_until: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    confirmed_criteria: Mapped[dict] = mapped_column(JSONB)
    decision_policy: Mapped[str | None] = mapped_column(String(32))
    planner_version: Mapped[str] = mapped_column(String(32))
    tool_version: Mapped[str] = mapped_column(String(32))
    mode: Mapped[str] = mapped_column(String(8), server_default="agent")
    hybrid_consent: Mapped[dict | None] = mapped_column(JSONB(none_as_null=True))
    phase: Mapped[str] = mapped_column(String(12))
    stop_reason: Mapped[str | None] = mapped_column(String(40))
    revision: Mapped[str | None] = mapped_column(String(64))
    evidence_until: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    budget: Mapped[dict] = mapped_column(JSONB)
    usage: Mapped[dict] = mapped_column(JSONB)
    evidence: Mapped[dict] = mapped_column(JSONB)
    accepted_actions: Mapped[list] = mapped_column(JSONB)
    events: Mapped[list] = mapped_column(JSONB)
    pending: Mapped[dict | None] = mapped_column(JSONB(none_as_null=True))
    claim: Mapped[UUID | None]
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    deadline: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    due_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
