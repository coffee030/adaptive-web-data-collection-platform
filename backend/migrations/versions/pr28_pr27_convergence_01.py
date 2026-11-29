"""Join the accepted PR28E and PR27 migration histories."""

revision = "pr28_pr27_convergence_01"
down_revision = ("pr28e_integration_01", "pr27_integration_01")
branch_labels = None
depends_on = None


def upgrade() -> None:
    pass


def downgrade() -> None:
    pass
