"""Every revision item has a topic.

Personal items now go under a course topic or the course's General Review topic instead
of a per-learner personal group (D56, replacing D42). General Review topics are created by
the course seed, like every other topic.

No personal item without a topic should exist (nothing has been deployed). If one does,
the upgrade stops rather than guess which course it belongs to: move it to a topic, or
delete it, and run the upgrade again.

Revision ID: 0005
Revises: 0004
Create Date: 2026-11-19
"""
from collections.abc import Sequence

from alembic import op
from sqlalchemy import text

revision: str = "0005"
down_revision: str | None = "0004"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    orphans = op.get_bind().scalar(
        text("SELECT count(*) FROM revision_items WHERE topic_id IS NULL")
    )
    if orphans:
        raise RuntimeError(
            f"{orphans} revision item(s) have no topic. Give each a topic (a course topic or "
            "its General Review, D56) or delete them, then run this migration again."
        )
    op.alter_column("revision_items", "topic_id", nullable=False)


def downgrade() -> None:
    op.alter_column("revision_items", "topic_id", nullable=True)
