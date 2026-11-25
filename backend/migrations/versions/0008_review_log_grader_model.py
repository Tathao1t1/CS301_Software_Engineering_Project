"""Record which model gave a grader verdict, so models can be compared from the log (D39, D61).

Revision ID: 0008
Revises: 0007
Create Date: 2026-11-23
"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0008"
down_revision: str | None = "0007"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("review_log", sa.Column("grader_model", sa.Text(), nullable=True))


def downgrade() -> None:
    op.drop_column("review_log", "grader_model")
