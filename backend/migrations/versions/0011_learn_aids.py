"""Learning aids on revision items (D70, D71).

`revision_items.learn_aids` holds what a learn session needs beyond the question and answer:
the gap sentence with its right and wrong options, the key terms of the answer, and the
rendered slide image with the quote's position on it. Null for personal items and word cards.

Revision ID: 0011
Revises: 0010
Create Date: 2026-12-01
"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0011"
down_revision: str | None = "0010"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "revision_items", sa.Column("learn_aids", postgresql.JSONB(), nullable=True)
    )


def downgrade() -> None:
    op.drop_column("revision_items", "learn_aids")
