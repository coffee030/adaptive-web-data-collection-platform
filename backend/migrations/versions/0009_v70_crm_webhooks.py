"""v70 creator pipeline CRM and webhook endpoints

Revision ID: 0009_v70_crm
Revises: 0008_v40_sched
Create Date: 2026-12-13
"""

import sqlalchemy as sa
from alembic import op

revision = "0009_v70_crm"
down_revision = "0008_v40_sched"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "creator_pipeline_items",
        sa.Column("id", sa.String(length=36), primary_key=True),
        sa.Column(
            "company_id",
            sa.String(length=64),
            sa.ForeignKey("companies.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("creator_name", sa.String(length=128), nullable=False),
        sa.Column(
            "platform",
            sa.String(length=32),
            nullable=False,
            server_default=sa.text("'YouTube'"),
        ),
        sa.Column(
            "stage",
            sa.String(length=24),
            nullable=False,
            server_default=sa.text("'shortlisted'"),
        ),
        sa.Column("quoted_hkd", sa.Integer(), nullable=True),
        sa.Column("agreed_hkd", sa.Integer(), nullable=True),
        sa.Column("contact_email", sa.String(length=160), nullable=True),
        sa.Column("utm_code", sa.String(length=96), nullable=False),
        sa.Column("promo_code", sa.String(length=48), nullable=False),
        sa.Column("tracking_url", sa.String(length=512), nullable=False),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column("deliverables", sa.JSON(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index(
        "ix_creator_pipeline_items_company_id",
        "creator_pipeline_items",
        ["company_id"],
    )

    op.create_table(
        "webhook_endpoints",
        sa.Column("id", sa.String(length=36), primary_key=True),
        sa.Column("name", sa.String(length=128), nullable=False),
        sa.Column("target_url", sa.String(length=512), nullable=False),
        sa.Column(
            "source_id",
            sa.String(length=36),
            sa.ForeignKey("sources.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("events", sa.JSON(), nullable=False),
        sa.Column(
            "is_enabled",
            sa.Boolean(),
            nullable=False,
            server_default=sa.true(),
        ),
        sa.Column("last_status_code", sa.Integer(), nullable=True),
        sa.Column("last_triggered_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("last_error", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )


def downgrade() -> None:
    op.drop_table("webhook_endpoints")
    op.drop_index("ix_creator_pipeline_items_company_id", table_name="creator_pipeline_items")
    op.drop_table("creator_pipeline_items")
