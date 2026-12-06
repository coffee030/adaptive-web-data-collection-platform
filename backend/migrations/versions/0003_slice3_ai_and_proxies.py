"""slice3 ai insights and proxy endpoints

Revision ID: 0003_slice3
Revises: 0002_slice2
Create Date: 2026-12-07
"""

import sqlalchemy as sa
from alembic import op

revision = "0003_slice3"
down_revision = "0002_slice2"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "proxy_endpoints",
        sa.Column("id", sa.String(length=36), primary_key=True),
        sa.Column("name", sa.String(length=128), nullable=False, unique=True),
        sa.Column("proxy_url", sa.String(length=512), nullable=False),
        sa.Column("is_enabled", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("health_status", sa.String(length=16), nullable=False),
        sa.Column("last_latency_ms", sa.Integer(), nullable=True),
        sa.Column("last_error", sa.Text(), nullable=True),
        sa.Column("last_checked_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )

    op.create_table(
        "ai_insights",
        sa.Column("id", sa.String(length=36), primary_key=True),
        sa.Column(
            "accepted_record_id",
            sa.String(length=36),
            sa.ForeignKey("accepted_records.id", ondelete="CASCADE"),
            nullable=False,
            unique=True,
        ),
        sa.Column("job_id", sa.String(length=36), nullable=False),
        sa.Column("raw_evidence_id", sa.String(length=36), nullable=False),
        sa.Column("config_hash", sa.String(length=64), nullable=False),
        sa.Column("provider", sa.String(length=32), nullable=False),
        sa.Column("model", sa.String(length=64), nullable=False),
        sa.Column("status", sa.String(length=24), nullable=False),
        sa.Column("topics", sa.JSON(), nullable=False),
        sa.Column("language", sa.String(length=32), nullable=True),
        sa.Column("hk_relevance_score", sa.Integer(), nullable=True),
        sa.Column("creator_style", sa.String(length=128), nullable=True),
        sa.Column("summary", sa.Text(), nullable=True),
        sa.Column("brand_fit_notes", sa.Text(), nullable=True),
        sa.Column("risk_flags", sa.JSON(), nullable=False),
        sa.Column("error_message", sa.Text(), nullable=True),
        sa.Column("analyzed_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_ai_insights_accepted_record_id", "ai_insights", ["accepted_record_id"])
    op.create_index("ix_ai_insights_job_id", "ai_insights", ["job_id"])


def downgrade() -> None:
    op.drop_index("ix_ai_insights_job_id", table_name="ai_insights")
    op.drop_index("ix_ai_insights_accepted_record_id", table_name="ai_insights")
    op.drop_table("ai_insights")
    op.drop_table("proxy_endpoints")
