from typing import Annotated

from fastapi import Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.users import User
from app.config import settings
from app.infra.db import get_session

DbSession = Annotated[Session, Depends(get_session)]


def get_current_user(session: DbSession) -> User:
    """The signed-in learner.

    Development stub (D41): until Firebase auth is built, every request acts as the one
    user named by AUTH_STUB_UID. Without that variable there is no way to sign in, so a
    deployment that forgets to configure auth refuses requests instead of sharing one user.
    The auth slice replaces the body of this function and nothing else.
    """
    uid = settings.auth_stub_uid
    if uid is None:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Sign-in is not available yet.")
    user = session.scalar(select(User).where(User.firebase_uid == uid))
    if user is None:
        user = User(firebase_uid=uid)
        session.add(user)
        session.commit()
    return user


CurrentUser = Annotated[User, Depends(get_current_user)]
