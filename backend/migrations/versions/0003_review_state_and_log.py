"""Create review state and the review log.

Both tables belong to the Review Engine (D52). Review state hangs off the learner–item
link (D29); removing an item from a set deletes its state and log with it (D46).

Revision ID: 0003
Revises: 0002
Create Date: 2026-11-13
"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0003"
down_revision: str | None = "0002"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def _learner_item(**kwargs) -> sa.Column:
    return sa.Column(
        "learner_item_id",
        sa.Uuid(),
        sa.ForeignKey("learner_items.id", ondelete="CASCADE"),
        **kwargs,
    )


def _user() -> sa.Column:
    return sa.Column(
        "user_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )


def upgrade() -> None:
    op.create_table(
        "review_states",
        _learner_item(primary_key=True),
        _user(),
        sa.Column("ease_factor", sa.Float(), nullable=False),
        sa.Column("interval_days", sa.Integer(), nullable=False),
        sa.Column("repetitions", sa.Integer(), nullable=False),
        # A calendar date in Vietnam time (D48).
        sa.Column("due_on", sa.Date(), nullable=False),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
    )
    op.create_index("ix_review_states_user_due", "review_states", ["user_id", "due_on"])

    op.create_table(
        "review_log",
        sa.Column("id", sa.Uuid(), primary_key=True, server_default=sa.text("gen_random_uuid()")),
        _learner_item(nullable=False),
        _user(),
        sa.Column("typed_answer", sa.Text(), nullable=False),
        sa.Column("verdict", sa.Text(), nullable=True),
        sa.Column("verdict_source", sa.Text(), nullable=False),
        sa.Column("grader_reason", sa.Text(), nullable=True),
        sa.Column("overridden", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("rating", sa.Text(), nullable=True),
        sa.Column("quality", sa.Integer(), nullable=True),
        sa.Column("ease_factor_before", sa.Float(), nullable=False),
        sa.Column("interval_days_before", sa.Integer(), nullable=False),
        sa.Column("ease_factor_after", sa.Float(), nullable=True),
        sa.Column("interval_days_after", sa.Integer(), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
        sa.CheckConstraint(
            "verdict IN ('correct', 'not_quite')", name="ck_review_log_verdict"
        ),
        sa.CheckConstraint(
            "verdict_source IN ('exact_match', 'grader', 'self_marked')",
            name="ck_review_log_verdict_source",
        ),
        sa.CheckConstraint("rating IN ('hard', 'good', 'easy')", name="ck_review_log_rating"),
    )
    op.create_index("ix_review_log_learner_item", "review_log", ["learner_item_id"])


def downgrade() -> None:
    op.drop_table("review_log")
    op.drop_table("review_states")
