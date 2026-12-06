"""slice4 harbourline commercial evidence and research runs

Revision ID: 0004_slice4
Revises: 0003_slice3
Create Date: 2026-12-07
"""

import sqlalchemy as sa
from alembic import op

revision = "0004_slice4"
down_revision = "0003_slice3"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "commercial_evidence",
        sa.Column("id", sa.String(length=36), primary_key=True),
        sa.Column(
            "company_id",
            sa.String(length=64),
            sa.ForeignKey("companies.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("creator_name", sa.String(length=128), nullable=False),
        sa.Column("platform", sa.String(length=32), nullable=False),
        sa.Column("deliverable", sa.String(length=64), nullable=False),
        sa.Column("market", sa.String(length=64), nullable=False),
        sa.Column("verified_linkage", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("median_views", sa.Integer(), nullable=True),
        sa.Column("interaction_rate", sa.Float(), nullable=True),
        sa.Column("hk_audience_share", sa.Float(), nullable=True),
        sa.Column("quote_hkd", sa.Integer(), nullable=True),
        sa.Column("quote_type", sa.String(length=16), nullable=False),
        sa.Column("valid_until", sa.DateTime(timezone=True), nullable=False),
        sa.Column("withdrawn_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("source_reference", sa.String(length=160), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_commercial_evidence_company_id", "commercial_evidence", ["company_id"])

    op.create_table(
        "research_runs",
        sa.Column("id", sa.String(length=36), primary_key=True),
        sa.Column(
            "company_id",
            sa.String(length=64),
            sa.ForeignKey("companies.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("mode", sa.String(length=16), nullable=False),
        sa.Column("phase", sa.String(length=24), nullable=False),
        sa.Column("brief_text", sa.Text(), nullable=False),
        sa.Column("confirmed_criteria", sa.JSON(), nullable=False),
        sa.Column("hybrid_consent", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column(
            "linked_job_id",
            sa.String(length=36),
            sa.ForeignKey("collection_jobs.id", ondelete="SET NULL"),
            nullable=True,
            unique=True,
        ),
        sa.Column("findings", sa.JSON(), nullable=False),
        sa.Column("allocation_result", sa.JSON(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_research_runs_company_id", "research_runs", ["company_id"])


def downgrade() -> None:
    op.drop_index("ix_research_runs_company_id", table_name="research_runs")
    op.drop_table("research_runs")
    op.drop_index("ix_commercial_evidence_company_id", table_name="commercial_evidence")
    op.drop_table("commercial_evidence")
