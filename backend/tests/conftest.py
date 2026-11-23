"""Test setup: a separate `<name>_test` database, migrated once, rolled back after each test.

Tests never touch the development database. The test database lives on the same
PostgreSQL server and is created on first use.
"""

import os
from collections.abc import Iterator

import pytest
from sqlalchemy import create_engine, make_url, text

# Point the app at the test database before anything imports app.config.
_dev_url = make_url(os.environ["DATABASE_URL"])
_test_url = _dev_url.set(database=f"{_dev_url.database}_test")
os.environ["DATABASE_URL"] = _test_url.render_as_string(hide_password=False)
os.environ["APP_ENV"] = "test"
# Requests without a token act as this stub user (D41); test_auth.py covers real tokens.
os.environ["AUTH_STUB_UID"] = "test-user"
# Tokens are checked by a fake verifier installed per test, never by Google or the emulator.
os.environ.pop("FIREBASE_AUTH_EMULATOR_HOST", None)

from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.api.routes.reviews import get_grader
from app.infra.db import engine, get_session
from app.main import app
from app.modules.review import NoGrader


@pytest.fixture(scope="session", autouse=True)
def _migrated_test_database() -> None:
    """Create the test database if it is missing and bring it to the latest migration."""
    admin = create_engine(_dev_url, isolation_level="AUTOCOMMIT")
    with admin.connect() as connection:
        exists = connection.scalar(
            text("SELECT 1 FROM pg_database WHERE datname = :name"),
            {"name": _test_url.database},
        )
        if not exists:
            connection.execute(text(f'CREATE DATABASE "{_test_url.database}"'))
    admin.dispose()

    command.upgrade(Config("alembic.ini"), "head")


@pytest.fixture
def session() -> Iterator[Session]:
    """A database session whose changes are rolled back when the test ends.

    The session runs inside an outer transaction; commits made by the code under test
    become savepoints, so nothing reaches the database.
    """
    with engine.connect() as connection:
        transaction = connection.begin()
        with Session(connection, join_transaction_mode="create_savepoint") as db_session:
            yield db_session
        transaction.rollback()


@pytest.fixture
def client(session: Session) -> Iterator[TestClient]:
    """An API client whose requests use the rolled-back test session.

    Answers are self-marked unless a test installs a grader, so tests never call Gemini.
    """
    app.dependency_overrides[get_session] = lambda: session
    app.dependency_overrides[get_grader] = NoGrader
    with TestClient(app) as test_client:
        yield test_client
    app.dependency_overrides.clear()
