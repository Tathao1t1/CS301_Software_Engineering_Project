"""Joining courses in tests: the course list shows only joined courses (D74)."""

import uuid

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.modules import courses
from app.modules.courses.seed import COURSES


def join(client: TestClient, course_code: str, headers: dict | None = None) -> dict:
    """Join a seeded FUV course and return it as /api/courses lists it."""
    response = client.post(
        "/api/courses/join",
        json={"university_code": "FUV", "student_id": "2400001", "course_code": course_code},
        headers=headers or {},
    )
    assert response.status_code == 200, response.text
    return response.json()["course"]


def join_all(client: TestClient, headers: dict | None = None) -> None:
    for course in COURSES:
        join(client, course["course_code"], headers)


def join_public(client: TestClient, course_code: str) -> dict:
    listed = client.get("/api/courses/public").json()
    course_id = next(c["id"] for c in listed if c["course_code"] == course_code)
    response = client.post(f"/api/courses/{course_id}/join")
    assert response.status_code == 200, response.text
    return response.json()["course"]


def join_all_as(session: Session, user_id: uuid.UUID) -> None:
    """Join every seeded FUV course as another learner, through the module interface."""
    for course in COURSES:
        courses.join_course(
            session, user_id, university_code="FUV", course_code=course["course_code"], student_id="2400002"
        )
