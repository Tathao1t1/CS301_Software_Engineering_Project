"""Vietnamese questions on word lists (D77).

`revision_items.question_vi` holds a word card's question in Vietnamese (HSK meanings from
CVDICT, IELTS meanings written in Claude Code); `course_members.language` is the language the
learner reads that course's questions in. Answers do not change, so switching keeps progress.

Revision ID: 0013
Revises: 0012
Create Date: 2026-12-08
"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0013"
down_revision: str | None = "0012"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("revision_items", sa.Column("question_vi", sa.Text(), nullable=True))
    op.add_column(
        "course_members",
        sa.Column("language", sa.Text(), server_default=sa.text("'en'"), nullable=False),
    )
    op.create_check_constraint(
        "course_members_language_check", "course_members", "language IN ('en', 'vi')"
    )


def downgrade() -> None:
    op.drop_constraint("course_members_language_check", "course_members")
    op.drop_column("course_members", "language")
    op.drop_column("revision_items", "question_vi")
