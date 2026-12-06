"""v21 execution events for real-time visual scraping telemetry

Revision ID: 0005_v21_events
Revises: 0004_slice4
Create Date: 2026-12-07
"""

import sqlalchemy as sa
from alembic import op

revision = "0005_v21_events"
down_revision = "0004_slice4"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "execution_events",
        sa.Column("id", sa.String(length=36), primary_key=True),
        sa.Column(
            "job_id",
            sa.String(length=36),
            sa.ForeignKey("collection_jobs.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("stage", sa.String(length=32), nullable=False),
        sa.Column("level", sa.String(length=16), nullable=False),
        sa.Column("message", sa.Text(), nullable=False),
        sa.Column("details", sa.JSON(), nullable=False),
        sa.Column("occurred_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_execution_events_job_id", "execution_events", ["job_id"])


def downgrade() -> None:
    op.drop_index("ix_execution_events_job_id", table_name="execution_events")
    op.drop_table("execution_events")
