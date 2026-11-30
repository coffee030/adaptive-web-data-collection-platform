"""Add independent company agent runs over the PR27–PR28 convergence head."""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = "pr29a_agent_research_01"
down_revision = "pr28_pr27_convergence_01"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "company_agent_runs",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "company_id",
            sa.String(64),
            sa.ForeignKey("marketing_companies.id"),
            nullable=False,
        ),
        sa.Column("campaign_id", sa.Uuid()),
        sa.Column("request_key", sa.Uuid(), nullable=False),
        sa.Column("request_fingerprint", sa.String(64), nullable=False),
        sa.Column("actor", sa.String(80), nullable=False),
        sa.Column("session_reference", sa.String(64)),
        sa.Column("authorization_until", sa.DateTime(timezone=True), nullable=False),
        sa.Column("confirmed_criteria", postgresql.JSONB(), nullable=False),
        sa.Column("decision_policy", sa.String(32)),
        sa.Column("planner_version", sa.String(32), nullable=False),
        sa.Column("tool_version", sa.String(32), nullable=False),
        sa.Column("phase", sa.String(12), nullable=False),
        sa.Column("stop_reason", sa.String(40)),
        sa.Column("revision", sa.String(64)),
        sa.Column("evidence_until", sa.DateTime(timezone=True)),
        sa.Column("budget", postgresql.JSONB(), nullable=False),
        sa.Column("usage", postgresql.JSONB(), nullable=False),
        sa.Column("evidence", postgresql.JSONB(), nullable=False),
        sa.Column("accepted_actions", postgresql.JSONB(), nullable=False),
        sa.Column("events", postgresql.JSONB(), nullable=False),
        sa.Column("pending", postgresql.JSONB(none_as_null=True)),
        sa.Column("claim", sa.Uuid()),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("deadline", sa.DateTime(timezone=True), nullable=False),
        sa.Column("due_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(
            ["company_id", "campaign_id"],
            [
                "marketing_company_campaigns.company_id",
                "marketing_company_campaigns.id",
            ],
        ),
        sa.UniqueConstraint(
            "company_id", "request_key", name="uq_company_agent_request"
        ),
        sa.CheckConstraint(
            "phase IN ('queued','planning','executing','terminal')",
            name="agent_run_phase",
        ),
        sa.CheckConstraint(
            "(phase = 'terminal') = (stop_reason IS NOT NULL)", name="agent_run_stop"
        ),
    )
    active = sa.text("phase <> 'terminal'")
    op.create_index(
        "ix_company_agent_due",
        "company_agent_runs",
        ["due_at"],
        postgresql_where=active,
    )
    op.create_index(
        "ix_company_agent_recent", "company_agent_runs", ["company_id", "created_at"]
    )
    op.create_index(
        "uq_company_agent_active",
        "company_agent_runs",
        ["company_id"],
        unique=True,
        postgresql_where=active,
    )


def downgrade():
    op.execute("LOCK TABLE company_agent_runs IN ACCESS EXCLUSIVE MODE")
    op.execute("""
        DO $$ BEGIN
            IF EXISTS (SELECT 1 FROM company_agent_runs) THEN
                RAISE EXCEPTION 'Cannot downgrade with durable agent research history';
            END IF;
        END $$
    """)
    op.drop_table("company_agent_runs")
