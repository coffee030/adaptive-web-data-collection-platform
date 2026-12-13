"""v80 core api keys and market watchlists

Revision ID: 0010_v80_keys_watch
Revises: 0009_v70_crm
Create Date: 2026-12-13
"""

import sqlalchemy as sa
from alembic import op

revision = "0010_v80_keys_watch"
down_revision = "0009_v70_crm"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "core_api_keys",
        sa.Column("id", sa.String(length=36), primary_key=True),
        sa.Column("name", sa.String(length=128), nullable=False),
        sa.Column("key_prefix", sa.String(length=24), nullable=False),
        sa.Column("key_hash", sa.String(length=64), nullable=False),
        sa.Column(
            "created_by_user_id",
            sa.String(length=36),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "usage_count",
            sa.Integer(),
            nullable=False,
            server_default=sa.text("0"),
        ),
        sa.Column("last_used_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("revoked_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_core_api_keys_key_hash", "core_api_keys", ["key_hash"], unique=True)
    op.create_index(
        "ix_core_api_keys_created_by_user_id",
        "core_api_keys",
        ["created_by_user_id"],
    )

    op.create_table(
        "market_watchlists",
        sa.Column("id", sa.String(length=36), primary_key=True),
        sa.Column(
            "company_id",
            sa.String(length=64),
            sa.ForeignKey("companies.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("keyword", sa.String(length=160), nullable=False),
        sa.Column(
            "sector",
            sa.String(length=64),
            nullable=False,
            server_default=sa.text("'Dining'"),
        ),
        sa.Column(
            "interval_minutes",
            sa.Integer(),
            nullable=False,
            server_default=sa.text("1440"),
        ),
        sa.Column("webhook_url", sa.String(length=512), nullable=True),
        sa.Column(
            "is_enabled",
            sa.Boolean(),
            nullable=False,
            server_default=sa.true(),
        ),
        sa.Column("last_alert_summary", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_market_watchlists_company_id", "market_watchlists", ["company_id"])


def downgrade() -> None:
    op.drop_index("ix_market_watchlists_company_id", table_name="market_watchlists")
    op.drop_table("market_watchlists")
    op.drop_index("ix_core_api_keys_created_by_user_id", table_name="core_api_keys")
    op.drop_index("ix_core_api_keys_key_hash", table_name="core_api_keys")
    op.drop_table("core_api_keys")
