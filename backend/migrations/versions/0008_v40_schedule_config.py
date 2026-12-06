"""v40 schedule keyword_override, proxy_mode, max_items

Revision ID: 0008_v40_sched
Revises: 0007_v30_core
Create Date: 2026-12-07
"""

import sqlalchemy as sa
from alembic import op

revision = "0008_v40_sched"
down_revision = "0007_v30_core"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("scheduled_jobs") as batch_op:
        batch_op.add_column(sa.Column("keyword_override", sa.String(length=200), nullable=True))
        batch_op.add_column(
            sa.Column(
                "proxy_mode",
                sa.String(length=32),
                nullable=False,
                server_default=sa.text("'direct'"),
            )
        )
        batch_op.add_column(
            sa.Column(
                "max_items",
                sa.Integer(),
                nullable=False,
                server_default=sa.text("30"),
            )
        )


def downgrade() -> None:
    with op.batch_alter_table("scheduled_jobs") as batch_op:
        batch_op.drop_column("max_items")
        batch_op.drop_column("proxy_mode")
        batch_op.drop_column("keyword_override")
