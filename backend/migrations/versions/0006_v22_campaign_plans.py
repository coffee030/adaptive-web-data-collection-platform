"""v22 saved campaign plans and post-campaign ROI actuals tracking

Revision ID: 0006_v22_plans
Revises: 0005_v21_events
Create Date: 2026-12-07
"""

import sqlalchemy as sa
from alembic import op

revision = "0006_v22_plans"
down_revision = "0005_v21_events"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "campaign_plans",
        sa.Column("id", sa.String(length=36), primary_key=True),
        sa.Column(
            "company_id",
            sa.String(length=64),
            sa.ForeignKey("companies.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("name", sa.String(length=160), nullable=False),
        sa.Column("sector", sa.String(length=64), nullable=False),
        sa.Column("keyword", sa.String(length=120), nullable=False),
        sa.Column("platforms", sa.JSON(), nullable=False),
        sa.Column("budget_hkd", sa.Integer(), nullable=False),
        sa.Column("goal", sa.String(length=32), nullable=False),
        sa.Column(
            "linked_run_id",
            sa.String(length=36),
            sa.ForeignKey("research_runs.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("selected_kols", sa.JSON(), nullable=False),
        sa.Column("predicted_summary", sa.JSON(), nullable=False),
        sa.Column("actual_spend_hkd", sa.Integer(), nullable=True),
        sa.Column("actual_clicks", sa.Integer(), nullable=True),
        sa.Column("actual_conversions", sa.Integer(), nullable=True),
        sa.Column("actual_revenue_hkd", sa.Float(), nullable=True),
        sa.Column("actual_notes", sa.Text(), nullable=True),
        sa.Column("actuals_recorded_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_campaign_plans_company_id", "campaign_plans", ["company_id"])


def downgrade() -> None:
    op.drop_index("ix_campaign_plans_company_id", table_name="campaign_plans")
    op.drop_table("campaign_plans")
