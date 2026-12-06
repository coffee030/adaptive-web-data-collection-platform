"""v30 source domain_prompt and scheduled_jobs table

Revision ID: 0007_v30_core
Revises: 0006_v22_plans
Create Date: 2026-12-07
"""

import sqlalchemy as sa
from alembic import op

revision = "0007_v30_core"
down_revision = "0006_v22_plans"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("sources") as batch_op:
        batch_op.add_column(sa.Column("domain_prompt", sa.Text(), nullable=True))

    op.create_table(
        "scheduled_jobs",
        sa.Column("id", sa.String(length=36), primary_key=True),
        sa.Column("name", sa.String(length=128), nullable=False),
        sa.Column(
            "source_id",
            sa.String(length=36),
            sa.ForeignKey("sources.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("interval_minutes", sa.Integer(), nullable=False),
        sa.Column("cron_expr", sa.String(length=64), nullable=True),
        sa.Column("is_enabled", sa.Boolean(), nullable=False),
        sa.Column("last_run_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("next_run_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "last_job_id",
            sa.String(length=36),
            sa.ForeignKey("collection_jobs.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_scheduled_jobs_source_id", "scheduled_jobs", ["source_id"])


def downgrade() -> None:
    op.drop_index("ix_scheduled_jobs_source_id", table_name="scheduled_jobs")
    op.drop_table("scheduled_jobs")
    with op.batch_alter_table("sources") as batch_op:
        batch_op.drop_column("domain_prompt")
