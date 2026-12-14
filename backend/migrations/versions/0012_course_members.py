"""Joined courses (D24, D74).

`course_members` records which courses a learner has joined, with the self-declared student
ID for university courses (stored only to count pilot participants, D43). Learners who had
already started a topic or written an item in a course are added to it, without a student ID,
so their Courses screen keeps what it showed before join course existed (D56).

Revision ID: 0012
Revises: 0011
Create Date: 2026-12-02
"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0012"
down_revision: str | None = "0011"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "course_members",
        sa.Column("user_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("course_id", sa.Uuid(), sa.ForeignKey("courses.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("student_id", sa.Text(), nullable=True),
        sa.Column("joined_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
    )
    op.execute(
        """
        INSERT INTO course_members (user_id, course_id)
        SELECT lt.user_id, t.course_id FROM learner_topics lt JOIN topics t ON t.id = lt.topic_id
        UNION
        SELECT r.author_id, t.course_id FROM revision_items r JOIN topics t ON t.id = r.topic_id
        WHERE r.author_id IS NOT NULL
        ON CONFLICT DO NOTHING
        """
    )


def downgrade() -> None:
    op.drop_table("course_members")
