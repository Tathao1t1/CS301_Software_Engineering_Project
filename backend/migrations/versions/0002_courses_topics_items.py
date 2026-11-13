"""Create courses, topics, revision items and the learner–item link.

All four tables belong to the Courses & Content module (D29, D45, D52). Review state is
not here: the Review Engine adds its own table, one row per learner_items row.

Revision ID: 0002
Revises: 0001
Create Date: 2026-11-13
"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0002"
down_revision: str | None = "0001"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def _id() -> sa.Column:
    return sa.Column(
        "id", sa.Uuid(), primary_key=True, server_default=sa.text("gen_random_uuid()")
    )


def _timestamp(name: str) -> sa.Column:
    return sa.Column(
        name, sa.DateTime(timezone=True), nullable=False, server_default=sa.text("now()")
    )


def upgrade() -> None:
    op.create_table(
        "courses",
        _id(),
        sa.Column("university_code", sa.Text(), nullable=False),
        sa.Column("course_code", sa.Text(), nullable=False),
        sa.Column("name", sa.Text(), nullable=False),
        # A course is identified by university code + course code (D24).
        sa.UniqueConstraint("university_code", "course_code", name="uq_courses_code"),
    )
    op.create_table(
        "topics",
        _id(),
        sa.Column(
            "course_id",
            sa.Uuid(),
            sa.ForeignKey("courses.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("name", sa.Text(), nullable=False),
        sa.Column("position", sa.Integer(), nullable=False),
        sa.UniqueConstraint("course_id", "name", name="uq_topics_course_name"),
    )
    op.create_table(
        "revision_items",
        _id(),
        # A label only; both formats behave the same (D45).
        sa.Column("format", sa.Text(), nullable=False),
        sa.Column("question", sa.Text(), nullable=False),
        sa.Column("answer", sa.Text(), nullable=False),
        # Empty for slide-derived items (D29).
        sa.Column(
            "author_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True
        ),
        # Empty for personal items outside any course (D29).
        sa.Column(
            "topic_id", sa.Uuid(), sa.ForeignKey("topics.id", ondelete="CASCADE"), nullable=True
        ),
        # Slide citation for generated items (D9): "From Lecture N, slide M" + verbatim quote.
        sa.Column("source_lecture", sa.Integer(), nullable=True),
        sa.Column("source_slide", sa.Integer(), nullable=True),
        sa.Column("source_quote", sa.Text(), nullable=True),
        _timestamp("created_at"),
        _timestamp("updated_at"),
        sa.CheckConstraint(
            "format IN ('vocabulary', 'exam_concept')", name="ck_revision_items_format"
        ),
    )
    op.create_index("ix_revision_items_topic_id", "revision_items", ["topic_id"])
    op.create_table(
        "learner_items",
        _id(),
        sa.Column(
            "user_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False
        ),
        sa.Column(
            "item_id",
            sa.Uuid(),
            sa.ForeignKey("revision_items.id", ondelete="CASCADE"),
            nullable=False,
        ),
        _timestamp("added_at"),
        sa.UniqueConstraint("user_id", "item_id", name="uq_learner_items_user_item"),
    )
    op.create_index("ix_learner_items_item_id", "learner_items", ["item_id"])


def downgrade() -> None:
    op.drop_table("learner_items")
    op.drop_table("revision_items")
    op.drop_table("topics")
    op.drop_table("courses")
