"""Meanings and part of speech on word cards, apart from the question's hints.

Revision ID: 0016
Revises: 0015
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0016"
down_revision: str | None = "0015"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # {"en", "vi", "pos", "pos_vi"}: shown with the answer on the word card.
    op.add_column("revision_items", sa.Column("meaning", postgresql.JSONB(), nullable=True))


def downgrade() -> None:
    op.drop_column("revision_items", "meaning")
