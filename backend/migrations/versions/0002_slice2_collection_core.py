"""slice2 collection core

Revision ID: 0002_slice2
Revises: 0001_slice1
Create Date: 2026-12-07
"""

import sqlalchemy as sa
from alembic import op

revision = "0002_slice2"
down_revision = "0001_slice1"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "sources",
        sa.Column("id", sa.String(length=36), primary_key=True),
        sa.Column("name", sa.String(length=128), nullable=False, unique=True),
        sa.Column("base_url", sa.String(length=512), nullable=False),
        sa.Column("approval_status", sa.String(length=16), nullable=False),
        sa.Column("is_fixture", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("rate_limit_ms", sa.Integer(), nullable=False, server_default="200"),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )

    op.create_table(
        "profile_versions",
        sa.Column("id", sa.String(length=36), primary_key=True),
        sa.Column(
            "source_id",
            sa.String(length=36),
            sa.ForeignKey("sources.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("version", sa.Integer(), nullable=False),
        sa.Column("config_hash", sa.String(length=64), nullable=False),
        sa.Column("configuration", sa.JSON(), nullable=False),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("source_id", "version", name="uq_profile_source_version"),
        sa.UniqueConstraint("source_id", "id", "config_hash", name="uq_profile_pin"),
    )

    op.create_table(
        "collection_jobs",
        sa.Column("id", sa.String(length=36), primary_key=True),
        sa.Column("source_id", sa.String(length=36), nullable=False),
        sa.Column("profile_version_id", sa.String(length=36), nullable=False),
        sa.Column("config_hash", sa.String(length=64), nullable=False),
        sa.Column("status", sa.String(length=16), nullable=False),
        sa.Column("execution_attempt", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("worker_instance_id", sa.String(length=128), nullable=True),
        sa.Column("lease_expires_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("pages_fetched", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("next_url", sa.String(length=2048), nullable=True),
        sa.Column("accepted_count", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("quarantined_count", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("duplicate_count", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("error_message", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(
            ["source_id", "profile_version_id", "config_hash"],
            ["profile_versions.source_id", "profile_versions.id", "profile_versions.config_hash"],
            name="fk_job_profile_pin",
            ondelete="RESTRICT",
        ),
    )

    op.create_table(
        "raw_evidence",
        sa.Column("id", sa.String(length=36), primary_key=True),
        sa.Column(
            "job_id",
            sa.String(length=36),
            sa.ForeignKey("collection_jobs.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("url", sa.String(length=2048), nullable=False),
        sa.Column("http_status", sa.Integer(), nullable=False),
        sa.Column("content_hash", sa.String(length=64), nullable=False),
        sa.Column("storage_path", sa.String(length=512), nullable=False),
        sa.Column("byte_size", sa.Integer(), nullable=False),
        sa.Column("captured_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("job_id", "id", name="uq_raw_evidence_job_id"),
    )
    op.create_index("ix_raw_evidence_job_id", "raw_evidence", ["job_id"])

    op.create_table(
        "accepted_records",
        sa.Column("id", sa.String(length=36), primary_key=True),
        sa.Column("job_id", sa.String(length=36), nullable=False),
        sa.Column("raw_evidence_id", sa.String(length=36), nullable=False),
        sa.Column(
            "source_id",
            sa.String(length=36),
            sa.ForeignKey("sources.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column("config_hash", sa.String(length=64), nullable=False),
        sa.Column("deduplication_key", sa.String(length=64), nullable=False),
        sa.Column("url", sa.String(length=2048), nullable=False),
        sa.Column("payload", sa.JSON(), nullable=False),
        sa.Column("captured_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(
            ["job_id", "raw_evidence_id"],
            ["raw_evidence.job_id", "raw_evidence.id"],
            name="fk_accepted_raw_evidence",
            ondelete="CASCADE",
        ),
        sa.UniqueConstraint("job_id", "deduplication_key", name="uq_accepted_job_dedup"),
    )
    op.create_index("ix_accepted_records_job_id", "accepted_records", ["job_id"])

    op.create_table(
        "quarantined_records",
        sa.Column("id", sa.String(length=36), primary_key=True),
        sa.Column("job_id", sa.String(length=36), nullable=False),
        sa.Column("raw_evidence_id", sa.String(length=36), nullable=False),
        sa.Column("config_hash", sa.String(length=64), nullable=False),
        sa.Column("raw_payload", sa.JSON(), nullable=False),
        sa.Column("problems", sa.JSON(), nullable=False),
        sa.Column("captured_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(
            ["job_id", "raw_evidence_id"],
            ["raw_evidence.job_id", "raw_evidence.id"],
            name="fk_quarantined_raw_evidence",
            ondelete="CASCADE",
        ),
    )
    op.create_index("ix_quarantined_records_job_id", "quarantined_records", ["job_id"])


def downgrade() -> None:
    op.drop_index("ix_quarantined_records_job_id", table_name="quarantined_records")
    op.drop_table("quarantined_records")
    op.drop_index("ix_accepted_records_job_id", table_name="accepted_records")
    op.drop_table("accepted_records")
    op.drop_index("ix_raw_evidence_job_id", table_name="raw_evidence")
    op.drop_table("raw_evidence")
    op.drop_table("collection_jobs")
    op.drop_table("profile_versions")
    op.drop_table("sources")
