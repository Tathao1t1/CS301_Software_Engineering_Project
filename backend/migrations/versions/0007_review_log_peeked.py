"""Record whether the learner looked at the answer first, and allow two new verdict sources.

`peeked` is set on every attempt where the answer was shown first (D58). On an item that had
been reviewed before, a peek also decides the verdict: Not quite, verdict source 'peeked'.
A blank answer ("I don't know") is Not quite with verdict source 'skipped' (D59).

Revision ID: 0007
Revises: 0006
Create Date: 2026-11-20
"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0007"
down_revision: str | None = "0006"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "review_log",
        sa.Column("peeked", sa.Boolean(), nullable=False, server_default=sa.text("false")),
    )
    op.drop_constraint("ck_review_log_verdict_source", "review_log", type_="check")
    op.create_check_constraint(
        "ck_review_log_verdict_source",
        "review_log",
        "verdict_source IN ('exact_match', 'grader', 'self_marked', 'peeked', 'skipped')",
    )


def downgrade() -> None:
    op.execute("DELETE FROM review_log WHERE verdict_source IN ('peeked', 'skipped')")
    op.drop_constraint("ck_review_log_verdict_source", "review_log", type_="check")
    op.create_check_constraint(
        "ck_review_log_verdict_source",
        "review_log",
        "verdict_source IN ('exact_match', 'grader', 'self_marked')",
    )
    op.drop_column("review_log", "peeked")
