"""Add the source document to slide-derived items.

Generated items can now cite review material (worksheets, quizzes, answer keys) as well
as lecture slides (D54), so a lecture number and slide number alone no longer say where
the quote is. `source_document` holds the document title; `source_slide` is its page.

Revision ID: 0004
Revises: 0003
Create Date: 2026-11-16
"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0004"
down_revision: str | None = "0003"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("revision_items", sa.Column("source_document", sa.Text(), nullable=True))


def downgrade() -> None:
    op.drop_column("revision_items", "source_document")
