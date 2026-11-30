"""Add explicitly consented Hybrid Research and durable Core delegation."""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision = "pr29b_hybrid_research_01"
down_revision = "pr29a_agent_research_01"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column(
        "company_agent_runs",
        sa.Column("mode", sa.String(8), nullable=False, server_default="agent"),
    )
    op.add_column(
        "company_agent_runs", sa.Column("hybrid_consent", JSONB(none_as_null=True))
    )
    op.create_check_constraint(
        "agent_run_mode",
        "company_agent_runs",
        "mode IN ('agent','hybrid') AND (mode = 'hybrid' OR hybrid_consent IS NULL)",
    )
    op.add_column(
        "collection_jobs",
        sa.Column("delegated", sa.Boolean(), nullable=False, server_default=sa.false()),
    )
    op.create_table(
        "agent_acquisition_capabilities",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "company_id",
            sa.String(),
            sa.ForeignKey("marketing_companies.id"),
            nullable=False,
        ),
        sa.Column("source_id", sa.Uuid(), sa.ForeignKey("sources.id"), nullable=False),
        sa.Column(
            "profile_id",
            sa.Uuid(),
            sa.ForeignKey("profile_versions.id"),
            nullable=False,
        ),
        sa.Column("terms", JSONB(), nullable=False),
        sa.Column("source_pin", sa.String(64), nullable=False),
        sa.Column("profile_hash", sa.String(64), nullable=False),
        sa.Column("approved_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("revoked_at", sa.DateTime(timezone=True)),
    )
    op.create_index(
        "ix_agent_acquisition_company", "agent_acquisition_capabilities", ["company_id"]
    )
    op.create_table(
        "agent_acquisition_operations",
        sa.Column(
            "run_id",
            sa.Uuid(),
            sa.ForeignKey("company_agent_runs.id"),
            primary_key=True,
        ),
        sa.Column("id", sa.Uuid(), unique=True, nullable=False),
        sa.Column(
            "capability_id",
            sa.Uuid(),
            sa.ForeignKey("agent_acquisition_capabilities.id"),
            nullable=False,
        ),
        sa.Column(
            "job_id",
            sa.Uuid(),
            sa.ForeignKey("collection_jobs.id"),
            unique=True,
            nullable=False,
        ),
        sa.Column("grant", JSONB(), nullable=False),
        sa.Column("state", sa.String(32), nullable=False),
        *[
            sa.Column(name, sa.Integer(), nullable=False, server_default="0")
            for name in (
                "requests",
                "pages",
                "robots",
                "redirects",
                "bytes_reserved",
                "bytes_received",
                "records",
            )
        ],
        sa.Column("publication", JSONB(none_as_null=True)),
        sa.CheckConstraint(
            "requests >= 0 AND pages >= 0 AND robots >= 0 AND redirects >= 0 "
            "AND bytes_reserved >= bytes_received AND bytes_received >= 0 AND records >= 0",
            name="agent_acquisition_nonnegative",
        ),
    )
    op.create_index(
        "ix_agent_acquisition_operations_capability_id",
        "agent_acquisition_operations",
        ["capability_id"],
    )


def downgrade():
    if op.get_bind().scalar(
        sa.text(
            "SELECT EXISTS (SELECT 1 FROM company_agent_runs WHERE mode = 'hybrid') OR "
            "EXISTS (SELECT 1 FROM agent_acquisition_capabilities) OR "
            "EXISTS (SELECT 1 FROM collection_jobs WHERE delegated)"
        )
    ):
        raise RuntimeError("Hybrid Research audit data prevents automatic downgrade")
    op.drop_table("agent_acquisition_operations")
    op.drop_table("agent_acquisition_capabilities")
    op.drop_column("collection_jobs", "delegated")
    op.drop_constraint("agent_run_mode", "company_agent_runs", type_="check")
    op.drop_column("company_agent_runs", "hybrid_consent")
    op.drop_column("company_agent_runs", "mode")
