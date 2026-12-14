"""Why the grader could not be reached, on self-marked review log rows.

Revision ID: 0017
Revises: 0016
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0017"
down_revision: str | None = "0016"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # e.g. "429 RESOURCE_EXHAUSTED ..." or "timed out": never shown to learners.
    op.add_column("review_log", sa.Column("grader_error", sa.Text(), nullable=True))


def downgrade() -> None:
    op.drop_column("review_log", "grader_error")
