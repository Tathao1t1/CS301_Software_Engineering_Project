from fastapi.testclient import TestClient
from sqlalchemy import text
from sqlalchemy.orm import Session


def test_health_reports_database_ok(client: TestClient) -> None:
    response = client.get("/api/health")

    assert response.status_code == 200
    assert response.json() == {"status": "ok", "database": "ok"}


def test_tests_run_against_the_migrated_test_database(session: Session) -> None:
    assert session.scalar(text("SELECT current_database()")).endswith("_test")
    assert session.scalar(text("SELECT count(*) FROM users")) == 0


def test_changes_are_rolled_back_between_tests_write(session: Session) -> None:
    session.execute(text("INSERT INTO users (firebase_uid) VALUES ('rollback-check')"))
    session.commit()
    assert session.scalar(text("SELECT count(*) FROM users")) == 1


def test_changes_are_rolled_back_between_tests_read(session: Session) -> None:
    assert session.scalar(text("SELECT count(*) FROM users")) == 0
