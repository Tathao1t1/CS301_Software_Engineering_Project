"""Tables owned by the Community Pool. No other module queries them (D52).

User and item IDs are plain columns here; the foreign keys exist in the database
(migration 0014), as for the other modules.
"""

import uuid
from datetime import datetime

from sqlalchemy import text
from sqlalchemy.orm import Mapped, mapped_column

from app.infra.db import Base


class PoolShare(Base):
    """A learner shares all their questions in this course (all-or-nothing, D1, D2)."""

    __tablename__ = "pool_shares"

    user_id: Mapped[uuid.UUID] = mapped_column(primary_key=True)
    course_id: Mapped[uuid.UUID] = mapped_column(primary_key=True)
    shared_at: Mapped[datetime] = mapped_column(server_default=text("now()"))


class PoolCopy(Base):
    """A pool question the learner copied into their own set (D79). The copy is an ordinary
    personal item owned by the copier, so it stays when the source's author stops sharing."""

    __tablename__ = "pool_copies"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, server_default=text("gen_random_uuid()"))
    user_id: Mapped[uuid.UUID]
    source_item_id: Mapped[uuid.UUID]
    copy_item_id: Mapped[uuid.UUID]
    copied_at: Mapped[datetime] = mapped_column(server_default=text("now()"))
