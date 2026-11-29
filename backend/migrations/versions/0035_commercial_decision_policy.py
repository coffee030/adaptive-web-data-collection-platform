from alembic import op
import sqlalchemy as sa


revision = "0035"
down_revision = "0034"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("company_research_runs", sa.Column("decision_policy", sa.String(32)))


def downgrade():
    op.execute(
        "LOCK TABLE company_research_runs, marketing_intelligence_datasets IN ACCESS EXCLUSIVE MODE"
    )
    op.execute("""
        DO $$
        BEGIN
            IF EXISTS (SELECT 1 FROM company_research_runs WHERE decision_policy IS NOT NULL)
            OR EXISTS (
                SELECT 1 FROM marketing_intelligence_datasets
                WHERE payload -> 'grant' ? 'reviewed_purposes'
            ) THEN
                RAISE EXCEPTION 'Cannot downgrade with reviewed commercial evidence or policy-bound runs';
            END IF;
        END;
        $$
    """)
    op.drop_column("company_research_runs", "decision_policy")
