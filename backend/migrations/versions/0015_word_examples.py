"""Example sentences on word cards.

Revision ID: 0015
Revises: 0014
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0015"
down_revision: str | None = "0014"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # {"text", "reading", "en", "vi", "source"}: shown with the answer, never in the question.
    op.add_column("revision_items", sa.Column("example", postgresql.JSONB(), nullable=True))


def downgrade() -> None:
    op.drop_column("revision_items", "example")
