"""Sign-in (D19, D62): Firebase ID-token checks, the current-user dependency and the
production guard. Tokens are signed here with a throwaway RSA key; nothing calls Google."""

import base64
import json
import time
import uuid
from collections.abc import Iterator
from concurrent.futures import ThreadPoolExecutor

import pytest
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import rsa
from fastapi.testclient import TestClient
from google.auth import crypt, jwt
from pydantic import ValidationError
from sqlalchemy import delete, select, text
from sqlalchemy.orm import Session

from app.api.auth import (
    AuthUnavailable,
    EmulatorTokenVerifier,
    FirebaseTokenVerifier,
    Identity,
    InvalidToken,
    get_token_verifier,
)
from app.api.users import User, get_or_create_user
from app.config import Settings, settings
from app.infra.db import engine
from app.main import app
from app.modules.courses.seed import seed_courses
from tests.joining import join

PROJECT = "demo-test-project"
# Real time: google-auth checks exp and iat against the system clock.
NOW = int(time.time())


def _key_pair() -> tuple[str, str]:
    key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    private = key.private_bytes(
        serialization.Encoding.PEM,
        serialization.PrivateFormat.PKCS8,
        serialization.NoEncryption(),
    ).decode()
    public = key.public_key().public_bytes(
        serialization.Encoding.PEM, serialization.PublicFormat.SubjectPublicKeyInfo
    ).decode()
    return private, public


PRIVATE_KEY, PUBLIC_KEY = _key_pair()
OTHER_PRIVATE_KEY, _ = _key_pair()


def _claims(**overrides) -> dict:
    claims = {
        "iss": f"https://securetoken.google.com/{PROJECT}",
        "aud": PROJECT,
        "sub": "uid-123",
        "email": "learner@example.com",
        "iat": NOW - 60,
        "exp": NOW + 3540,
        "auth_time": NOW - 60,
    }
    claims.update(overrides)
    return {k: v for k, v in claims.items() if v is not None}


def _signed(claims: dict, private_key: str = PRIVATE_KEY, key_id: str = "key-1") -> str:
    signer = crypt.RSASigner.from_string(private_key, key_id=key_id)
    return jwt.encode(signer, claims).decode()


def _unsigned(claims: dict) -> str:
    def part(data: dict) -> str:
        return base64.urlsafe_b64encode(json.dumps(data).encode()).rstrip(b"=").decode()

    return f"{part({'alg': 'none', 'typ': 'JWT'})}.{part(claims)}."


def _verifier(fetches: list[int] | None = None) -> FirebaseTokenVerifier:
    def fetch() -> tuple[dict[str, str], float]:
        if fetches is not None:
            fetches.append(1)
        return {"key-1": PUBLIC_KEY}, 3600.0

    return FirebaseTokenVerifier(PROJECT, fetch_certs=fetch, clock=lambda: NOW)


# --- Firebase token verification ---------------------------------------------------------


def test_valid_token_gives_its_user() -> None:
    assert _verifier().verify(_signed(_claims())) == Identity("uid-123", "learner@example.com")


@pytest.mark.parametrize(
    "overrides",
    [
        pytest.param({"aud": "another-project"}, id="other project"),
        pytest.param({"iss": "https://securetoken.google.com/another-project"}, id="issuer"),
        pytest.param({"exp": NOW - 3600, "iat": NOW - 7200, "auth_time": NOW - 7200}, id="expired"),
        pytest.param({"iat": NOW + 600}, id="issued in the future"),
        pytest.param({"auth_time": NOW + 600}, id="signed in in the future"),
        pytest.param({"sub": ""}, id="empty uid"),
        pytest.param({"sub": None}, id="no uid"),
        pytest.param({"auth_time": None}, id="no auth_time"),
    ],
)
def test_token_with_bad_claims_is_refused(overrides: dict) -> None:
    with pytest.raises(InvalidToken):
        _verifier().verify(_signed(_claims(**overrides)))


def test_token_signed_by_another_key_is_refused() -> None:
    with pytest.raises(InvalidToken):
        _verifier().verify(_signed(_claims(), private_key=OTHER_PRIVATE_KEY))


def test_token_with_unknown_key_id_is_refused() -> None:
    with pytest.raises(InvalidToken):
        _verifier().verify(_signed(_claims(), key_id="key-2"))


@pytest.mark.parametrize("token", ["", "not-a-token", "a.b.c"])
def test_malformed_token_is_refused(token: str) -> None:
    with pytest.raises(InvalidToken):
        _verifier().verify(token)


def test_unsigned_token_is_refused_outside_the_emulator() -> None:
    with pytest.raises(InvalidToken):
        _verifier().verify(_unsigned(_claims()))


def test_signing_keys_are_fetched_once_while_cached() -> None:
    fetches: list[int] = []
    verifier = _verifier(fetches)
    verifier.verify(_signed(_claims()))
    verifier.verify(_signed(_claims(sub="uid-456")))
    assert len(fetches) == 1


def test_key_fetch_failure_is_not_blamed_on_the_token() -> None:
    def fail() -> tuple[dict[str, str], float]:
        raise AuthUnavailable

    verifier = FirebaseTokenVerifier(PROJECT, fetch_certs=fail, clock=lambda: NOW)
    with pytest.raises(AuthUnavailable):
        verifier.verify(_signed(_claims()))


# --- Emulator tokens ----------------------------------------------------------------------


def test_emulator_token_gives_its_user() -> None:
    verifier = EmulatorTokenVerifier(PROJECT, clock=lambda: NOW)
    assert verifier.verify(_unsigned(_claims())).uid == "uid-123"


def test_emulator_token_still_has_its_claims_checked() -> None:
    verifier = EmulatorTokenVerifier(PROJECT, clock=lambda: NOW)
    with pytest.raises(InvalidToken):
        verifier.verify(_unsigned(_claims(aud="another-project")))
    with pytest.raises(InvalidToken):
        verifier.verify(_unsigned(_claims(exp=NOW - 3600)))


# --- The current-user dependency ----------------------------------------------------------


class FakeVerifier:
    """Accepts the tokens it was given; anything else is invalid."""

    def __init__(self, users: dict[str, Identity]) -> None:
        self._users = users

    def verify(self, token: str) -> Identity:
        if token not in self._users:
            raise InvalidToken
        return self._users[token]


ALICE = {"Authorization": "Bearer token-alice"}
BOB = {"Authorization": "Bearer token-bob"}


@pytest.fixture
def signed_in(client: TestClient, session: Session) -> Iterator[TestClient]:
    seed_courses(session)
    app.dependency_overrides[get_token_verifier] = lambda: FakeVerifier(
        {
            "token-alice": Identity("uid-alice", "alice@example.com"),
            "token-bob": Identity("uid-bob", "bob@example.com"),
        }
    )
    yield client
    app.dependency_overrides.pop(get_token_verifier, None)


def _add_item(client: TestClient, headers: dict) -> dict:
    topic_id = join(client, "CS201", headers)["topics"][-1]["id"]
    item = {"question": "What is a stack?", "answer": "Last in, first out", "topic_id": topic_id}
    response = client.post("/api/items", json=item, headers=headers)
    assert response.status_code == 201
    return response.json()


def test_first_request_creates_the_user(signed_in: TestClient, session: Session) -> None:
    assert signed_in.get("/api/items", headers=ALICE).status_code == 200
    user = session.scalars(select(User).where(User.firebase_uid == "uid-alice")).one()
    assert user.email == "alice@example.com"


def test_later_requests_reuse_the_same_user(signed_in: TestClient, session: Session) -> None:
    signed_in.get("/api/items", headers=ALICE)
    signed_in.get("/api/reviews/due", headers=ALICE)
    users = session.scalars(select(User).where(User.firebase_uid == "uid-alice")).all()
    assert len(users) == 1


def _wait_until_blocked(pid: int, timeout: float = 5) -> None:
    """Return once the database connection `pid` is waiting for another transaction's lock."""
    deadline = time.monotonic() + timeout
    with engine.connect() as connection:
        while time.monotonic() < deadline:
            if connection.scalar(text("SELECT cardinality(pg_blocking_pids(:pid))"), {"pid": pid}):
                return
            time.sleep(0.01)
    raise AssertionError("the second sign-in never overlapped the first")


def test_parallel_first_sign_ins_share_one_user() -> None:
    # Two real connections, because one shared session cannot race. These rows are committed,
    # so they use their own UID and are deleted at the end.
    uid = f"uid-parallel-{uuid.uuid4()}"
    try:
        with (
            ThreadPoolExecutor(1) as pool,
            Session(engine) as first,
            Session(engine) as second,
        ):
            second_pid = second.scalar(text("SELECT pg_backend_pid()"))
            first_id = get_or_create_user(first, uid, None).id

            def sign_in_again() -> uuid.UUID:
                user_id = get_or_create_user(second, uid, None).id
                second.commit()
                return user_id

            other = pool.submit(sign_in_again)
            try:
                _wait_until_blocked(second_pid)
            finally:
                first.commit()  # always release the lock, or the thread would never end
            assert other.result(timeout=5) == first_id
    finally:
        with Session(engine) as cleanup:
            cleanup.execute(delete(User).where(User.firebase_uid == uid))
            cleanup.commit()


def test_bad_token_is_refused_even_with_the_stub(signed_in: TestClient) -> None:
    response = signed_in.get("/api/items", headers={"Authorization": "Bearer forged"})
    assert response.status_code == 401
    assert response.headers["WWW-Authenticate"] == "Bearer"


def test_no_token_and_no_stub_is_refused(
    signed_in: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(settings, "auth_stub_uid", None)
    assert signed_in.get("/api/items").status_code == 401
    assert signed_in.get("/api/items", headers=ALICE).status_code == 200


def test_token_without_configured_sign_in_is_refused(client: TestClient) -> None:
    app.dependency_overrides[get_token_verifier] = lambda: None
    try:
        assert client.get("/api/items", headers=ALICE).status_code == 401
    finally:
        app.dependency_overrides.pop(get_token_verifier, None)


def test_health_needs_no_sign_in(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(settings, "auth_stub_uid", None)
    assert client.get("/api/health").status_code == 200


# --- Authorization: one learner never reaches another's data (D4, D41) -------------------


def test_learners_see_only_their_own_items(signed_in: TestClient) -> None:
    _add_item(signed_in, ALICE)
    assert len(signed_in.get("/api/items", headers=ALICE).json()) == 1
    assert signed_in.get("/api/items", headers=BOB).json() == []
    assert signed_in.get("/api/reviews/due", headers=BOB).json() == []


def test_learner_cannot_change_another_learners_item(signed_in: TestClient) -> None:
    item = _add_item(signed_in, ALICE)
    edit = {"question": "Changed", "answer": "Changed"}

    assert signed_in.patch(f"/api/items/{item['id']}", json=edit, headers=BOB).status_code == 404
    assert signed_in.delete(f"/api/items/{item['id']}", headers=BOB).status_code == 404
    answer = {"item_id": item["id"], "answer": "Last in, first out"}
    assert signed_in.post("/api/reviews", json=answer, headers=BOB).status_code == 404
    assert signed_in.get("/api/items", headers=ALICE).json()[0]["question"] == "What is a stack?"


def test_learner_cannot_record_another_learners_review(signed_in: TestClient) -> None:
    item = _add_item(signed_in, ALICE)
    review = signed_in.post(
        "/api/reviews", json={"item_id": item["id"], "answer": "Last in, first out"}, headers=ALICE
    ).json()

    outcome = signed_in.post(
        f"/api/reviews/{review['review_id']}/outcome", json={"result": "good"}, headers=BOB
    )
    assert outcome.status_code == 404


# --- Production guard ---------------------------------------------------------------------

DB = "postgresql+psycopg://x:y@localhost/z"


@pytest.fixture
def no_auth_env(monkeypatch: pytest.MonkeyPatch) -> None:
    """Settings read the environment too; clear what the test process sets."""
    for name in ("AUTH_STUB_UID", "FIREBASE_PROJECT_ID", "FIREBASE_AUTH_EMULATOR_HOST"):
        monkeypatch.delenv(name, raising=False)


@pytest.mark.parametrize(
    "extra",
    [
        pytest.param({"auth_stub_uid": "dev-user"}, id="stub"),
        pytest.param({"firebase_auth_emulator_host": "localhost:9099"}, id="emulator"),
    ],
)
def test_production_refuses_development_sign_in(extra: dict, no_auth_env: None) -> None:
    with pytest.raises(ValidationError):
        Settings(database_url=DB, app_env="production", firebase_project_id=PROJECT, **extra)


def test_production_needs_a_firebase_project(no_auth_env: None) -> None:
    with pytest.raises(ValidationError):
        Settings(database_url=DB, app_env="production")
    Settings(database_url=DB, app_env="production", firebase_project_id=PROJECT)


def test_development_allows_the_stub_and_emulator(no_auth_env: None) -> None:
    Settings(
        database_url=DB,
        app_env="development",
        auth_stub_uid="dev-user",
        firebase_auth_emulator_host="localhost:9099",
    )


def test_token_times_use_the_real_clock_by_default() -> None:
    claims = _claims(iat=int(time.time()) - 60, exp=int(time.time()) + 3000)
    claims["auth_time"] = claims["iat"]
    assert EmulatorTokenVerifier(PROJECT).verify(_unsigned(claims)).uid == "uid-123"
