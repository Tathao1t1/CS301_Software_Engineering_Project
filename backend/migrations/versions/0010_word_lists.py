"""Word lists (IELTS, HSK) as courses: a course kind and an ungraded answer note.

`courses.kind` is 'course' for university courses and 'word_list' for public vocabulary lists,
which the Courses screen labels as parts and words instead of lectures and slides (D68).
`revision_items.answer_note` is shown with the answer but never graded, e.g. pinyin.

Revision ID: 0010
Revises: 0009
Create Date: 2026-12-01
"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0010"
down_revision: str | None = "0009"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "courses",
        sa.Column("kind", sa.Text(), nullable=False, server_default=sa.text("'course'")),
    )
    op.create_check_constraint("ck_courses_kind", "courses", "kind IN ('course', 'word_list')")
    op.add_column("revision_items", sa.Column("answer_note", sa.Text(), nullable=True))


def downgrade() -> None:
    op.drop_column("revision_items", "answer_note")
    op.drop_constraint("ck_courses_kind", "courses", type_="check")
    op.drop_column("courses", "kind")
