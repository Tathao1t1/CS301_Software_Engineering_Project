"""Community pool (D1–D7, D79).

`pool_shares` records which courses a learner shares all their questions in (give-to-get,
all-or-nothing per course); `pool_copies` records the classmates' questions a learner copied
into their own set, so a question is copied once. A copy is an ordinary personal item, so it
outlives the source: removing the source or the copy only drops the record.

Revision ID: 0014
Revises: 0013
Create Date: 2026-12-09
"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0014"
down_revision: str | None = "0013"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "pool_shares",
        sa.Column("user_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("course_id", sa.Uuid(), sa.ForeignKey("courses.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("shared_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
    )
    op.create_index("ix_pool_shares_course_id", "pool_shares", ["course_id"])
    op.create_table(
        "pool_copies",
        sa.Column("id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), primary_key=True),
        sa.Column("user_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column(
            "source_item_id",
            sa.Uuid(),
            sa.ForeignKey("revision_items.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "copy_item_id",
            sa.Uuid(),
            sa.ForeignKey("revision_items.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("copied_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.UniqueConstraint("user_id", "source_item_id", name="uq_pool_copies_user_source"),
    )


def downgrade() -> None:
    op.drop_table("pool_copies")
    op.drop_table("pool_shares")
