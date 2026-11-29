"""Persist explicitly reviewed company policy assignments."""

from alembic import op
import sqlalchemy as sa


revision = "0036"
down_revision = "0035"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("marketing_companies", sa.Column("commercial_policy", sa.String(32)))
    # Quarantine historical strict activity pending an explicit operator decision.
    # Research receipts and grants do not establish the current policy assignment.
    op.execute("""
        UPDATE marketing_companies AS company SET commercial_policy = 'review-required'
        WHERE EXISTS (
            SELECT 1 FROM company_research_runs AS run
            WHERE run.company_id = company.id AND run.decision_policy IS NOT NULL
        ) OR EXISTS (
            SELECT 1 FROM marketing_intelligence_datasets AS dataset
            WHERE dataset.workspace = company.id AND dataset.mode = 'partner'
              AND dataset.payload -> 'grant' ->> 'reviewed_purposes' IS NOT NULL
        )
    """)


def downgrade():
    op.execute("LOCK TABLE marketing_companies IN ACCESS EXCLUSIVE MODE")
    op.execute("""
        DO $$
        BEGIN
            IF EXISTS (SELECT 1 FROM marketing_companies WHERE commercial_policy IS NOT NULL) THEN
                RAISE EXCEPTION 'Cannot downgrade with protected company policy bindings';
            END IF;
        END;
        $$
    """)
    op.drop_column("marketing_companies", "commercial_policy")
