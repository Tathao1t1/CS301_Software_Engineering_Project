"""Firebase ID-token verification (D19, D62).

The frontend signs in with Google through Firebase Authentication and sends the Firebase ID
token as `Authorization: Bearer <token>`. This module turns that token into an `Identity`
or rejects it. It uses `google-auth`, already installed with `google-genai`, rather than
`firebase-admin`, which would add a heavy import to every Cloud Run cold start (D18).

Checks follow Firebase's rules for verifying ID tokens with a third-party library: RS256
signature by one of Google's published `securetoken` keys, `aud` = the project ID,
`iss` = https://securetoken.google.com/<project ID>, a non-empty `sub` (the user's UID),
and `exp`, `iat` and `auth_time` consistent with the current time.
"""

import json
import re
import threading
import time
import urllib.request
from collections.abc import Callable
from dataclasses import dataclass
from functools import lru_cache
from typing import Any, Protocol

from google.auth import exceptions as google_exceptions
from google.auth import jwt

from app.config import settings

CERTS_URL = (
    "https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com"
)
# Allowed difference between our clock and Google's when checking token times.
CLOCK_SKEW_SECONDS = 10


@dataclass(frozen=True)
class Identity:
    """Who a verified token belongs to."""

    uid: str
    email: str | None = None


class InvalidToken(Exception):
    """The token is missing a required claim, expired, forged or for another project."""


class AuthUnavailable(Exception):
    """Google's signing keys could not be fetched, so no token can be checked right now."""


class TokenVerifier(Protocol):
    def verify(self, token: str) -> Identity: ...


Certs = dict[str, str]
CertsFetcher = Callable[[], tuple[Certs, float]]


def fetch_google_certs() -> tuple[Certs, float]:
    """Google's current token-signing certificates and how many seconds they may be cached."""
    try:
        with urllib.request.urlopen(CERTS_URL, timeout=5) as response:
            certs = json.load(response)
            cache_control = response.headers.get("Cache-Control", "")
    except (OSError, ValueError) as exc:
        raise AuthUnavailable("Could not fetch Google's token-signing keys.") from exc
    match = re.search(r"max-age=(\d+)", cache_control)
    return certs, float(match.group(1)) if match else 3600.0


def _check_claims(claims: dict[str, Any], project_id: str, now: float) -> Identity:
    if claims.get("aud") != project_id:
        raise InvalidToken("The token is for another project.")
    if claims.get("iss") != f"https://securetoken.google.com/{project_id}":
        raise InvalidToken("The token has the wrong issuer.")
    uid = claims.get("sub")
    if not isinstance(uid, str) or not uid or len(uid) > 128:
        raise InvalidToken("The token has no user ID.")
    for claim in ("exp", "iat", "auth_time"):
        if not isinstance(claims.get(claim), int | float):
            raise InvalidToken(f"The token has no {claim}.")
    if claims["exp"] < now - CLOCK_SKEW_SECONDS:
        raise InvalidToken("The token has expired.")
    if claims["iat"] > now + CLOCK_SKEW_SECONDS or claims["auth_time"] > now + CLOCK_SKEW_SECONDS:
        raise InvalidToken("The token was issued in the future.")
    email = claims.get("email")
    return Identity(uid=uid, email=email if isinstance(email, str) else None)


class FirebaseTokenVerifier:
    """Verifies real Firebase ID tokens against Google's published keys.

    The keys are cached for as long as Google's Cache-Control header allows, so a request
    normally verifies without any network call.
    """

    def __init__(
        self,
        project_id: str,
        fetch_certs: CertsFetcher = fetch_google_certs,
        clock: Callable[[], float] = time.time,
    ) -> None:
        self._project_id = project_id
        self._fetch_certs = fetch_certs
        self._clock = clock
        self._certs: Certs = {}
        self._certs_expire_at = 0.0
        self._lock = threading.Lock()

    def _current_certs(self) -> Certs:
        with self._lock:
            if self._clock() >= self._certs_expire_at:
                certs, max_age = self._fetch_certs()
                self._certs = certs
                self._certs_expire_at = self._clock() + max_age
            return self._certs

    def verify(self, token: str) -> Identity:
        try:
            header = jwt.decode_header(token)
        except (google_exceptions.GoogleAuthError, ValueError) as exc:
            raise InvalidToken("The token is malformed.") from exc
        if header.get("alg") != "RS256":
            raise InvalidToken("The token is not signed with RS256.")
        certs = self._current_certs()
        if header.get("kid") not in certs:
            raise InvalidToken("The token is signed with an unknown key.")
        try:
            claims = jwt.decode(
                token,
                certs=certs,
                audience=self._project_id,
                clock_skew_in_seconds=CLOCK_SKEW_SECONDS,
            )
        except (google_exceptions.GoogleAuthError, ValueError) as exc:
            raise InvalidToken("The token failed verification.") from exc
        return _check_claims(dict(claims), self._project_id, self._clock())


class EmulatorTokenVerifier:
    """Accepts tokens from the Firebase Auth Emulator, which are unsigned.

    Development only: settings refuse to start in production with the emulator configured.
    Every claim except the signature is still checked.
    """

    def __init__(self, project_id: str, clock: Callable[[], float] = time.time) -> None:
        self._project_id = project_id
        self._clock = clock

    def verify(self, token: str) -> Identity:
        try:
            claims = jwt.decode(token, verify=False)
        except (google_exceptions.GoogleAuthError, ValueError) as exc:
            raise InvalidToken("The token is malformed.") from exc
        return _check_claims(dict(claims), self._project_id, self._clock())


@lru_cache
def get_token_verifier() -> TokenVerifier | None:
    """The verifier for this deployment, or None when sign-in is not configured.

    A FastAPI dependency; tests replace it with a fake through `dependency_overrides`.
    """
    if settings.firebase_project_id is None:
        return None
    if settings.firebase_auth_emulator_host:
        return EmulatorTokenVerifier(settings.firebase_project_id)
    return FirebaseTokenVerifier(settings.firebase_project_id)
