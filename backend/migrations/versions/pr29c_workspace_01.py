"""Persist workspace lineage and the attributable pre-publication measure."""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision = "pr29c_workspace_01"
down_revision = "pr29b_hybrid_research_01"
branch_labels = None
depends_on = None

RUN_TABLES = (
    ("company_research_runs", "standard"),
    ("company_agent_runs", "agent"),
)


def upgrade():
    for table, kind in RUN_TABLES:
        op.add_column(table, sa.Column("parent_id", sa.Uuid()))
        op.add_column(table, sa.Column("parent_mode", sa.String(8)))
        op.create_check_constraint(
            f"workspace_{kind}_parent_pair",
            table,
            "(parent_id IS NULL AND parent_mode IS NULL) OR "
            "(parent_id IS NOT NULL AND parent_id <> id AND parent_mode IS NOT NULL "
            "AND parent_mode IN ('standard','agent','hybrid'))",
        )
        op.create_index(
            f"ix_workspace_{kind}_parent",
            table,
            ["company_id", "parent_mode", "parent_id"],
            postgresql_where=sa.text("parent_id IS NOT NULL"),
        )
    op.add_column(
        "agent_acquisition_operations",
        sa.Column("workspace_impact", JSONB(none_as_null=True)),
    )


def downgrade():
    connection = op.get_bind()
    lineage = any(
        connection.scalar(
            sa.text(
                f"SELECT EXISTS (SELECT 1 FROM {table} WHERE parent_id IS NOT NULL)"
            )
        )
        for table, _ in RUN_TABLES
    )
    impact = connection.scalar(
        sa.text(
            "SELECT EXISTS (SELECT 1 FROM agent_acquisition_operations WHERE workspace_impact IS NOT NULL)"
        )
    )
    if lineage or impact:
        raise RuntimeError("Downgrade would discard research lineage or impact history")
    op.drop_column("agent_acquisition_operations", "workspace_impact")
    for table, kind in RUN_TABLES:
        op.drop_index(f"ix_workspace_{kind}_parent", table_name=table)
        op.drop_constraint(f"workspace_{kind}_parent_pair", table, type_="check")
        op.drop_column(table, "parent_mode")
        op.drop_column(table, "parent_id")
