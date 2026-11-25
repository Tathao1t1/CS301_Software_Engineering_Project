from typing import Annotated

from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from app.api.auth import (
    AuthUnavailable,
    InvalidToken,
    TokenVerifier,
    get_token_verifier,
)
from app.api.users import User, get_or_create_user
from app.config import settings
from app.infra.db import get_session

DbSession = Annotated[Session, Depends(get_session)]

# auto_error=False: a missing header is handled below (the development stub), not by FastAPI.
_bearer = HTTPBearer(auto_error=False, description="Firebase ID token")


def _unauthorized(detail: str) -> HTTPException:
    return HTTPException(
        status.HTTP_401_UNAUTHORIZED, detail, headers={"WWW-Authenticate": "Bearer"}
    )


def get_current_user(
    session: DbSession,
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(_bearer)],
    verifier: Annotated[TokenVerifier | None, Depends(get_token_verifier)],
) -> User:
    """The signed-in learner (D19, D41, D62).

    A request with a Firebase ID token acts as that token's user; a bad token is refused even
    when the stub is on, so the frontend never silently becomes someone else. A request
    without a token acts as the development stub user named by AUTH_STUB_UID, which settings
    forbid in production; without the stub it is refused.
    """
    if credentials is not None:
        if verifier is None:
            raise _unauthorized("Sign-in is not configured on this server.")
        try:
            identity = verifier.verify(credentials.credentials)
        except InvalidToken:
            raise _unauthorized("Your sign-in has expired. Please sign in again.") from None
        except AuthUnavailable:
            raise HTTPException(
                status.HTTP_503_SERVICE_UNAVAILABLE, "Sign-in is unavailable. Try again shortly."
            ) from None
        uid, email = identity.uid, identity.email
    elif settings.auth_stub_uid is not None:
        uid, email = settings.auth_stub_uid, None
    else:
        raise _unauthorized("Sign in to continue.")

    user = get_or_create_user(session, uid, email)
    session.commit()
    return user


CurrentUser = Annotated[User, Depends(get_current_user)]
