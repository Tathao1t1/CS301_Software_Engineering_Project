"""The users table, owned by the API layer (docs/design/architecture.md, module view)."""

import uuid
from datetime import datetime

from sqlalchemy import Text, select, text
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Mapped, Session, mapped_column

from app.infra.db import Base


class User(Base):
    __tablename__ = "users"

    id: Mapped[uuid.UUID] = mapped_column(
        primary_key=True, server_default=text("gen_random_uuid()")
    )
    firebase_uid: Mapped[str] = mapped_column(Text, unique=True)
    email: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(server_default=text("now()"))


def get_or_create_user(session: Session, firebase_uid: str, email: str | None) -> User:
    """The user row for a Firebase UID, created on first sign-in.

    The app loads several lists at once after sign-in, so the first requests can race to
    create the row; `ON CONFLICT DO NOTHING` lets every one of them succeed. The stored email
    follows the Google account; it is never returned by the API (D4, D43). Does not commit.
    """
    session.execute(
        insert(User)
        .values(firebase_uid=firebase_uid, email=email)
        .on_conflict_do_nothing(index_elements=[User.firebase_uid])
    )
    user = session.scalars(select(User).where(User.firebase_uid == firebase_uid)).one()
    if email is not None and user.email != email:
        user.email = email
    return user
