"""Joining courses (UC2, D20, D24, D43, D74)."""

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.modules import courses, vocabulary
from app.modules.courses.models import CourseMember, Topic
from app.modules.courses.seed import seed_courses
from tests.joining import join


@pytest.fixture(autouse=True)
def _seeded(session: Session) -> None:
    seed_courses(session)
    vocabulary.load(
        session,
        vocabulary.WordList(
            "HSKT", "HSK test level", "test source", [vocabulary.Card(f"meaning {n}", f"w{n}", None) for n in range(3)]
        ),
    )


def _join(client: TestClient, university: str = "FUV", course: str = "CS301", student_id: str = "2400001"):
    return client.post(
        "/api/courses/join",
        json={"university_code": university, "student_id": student_id, "course_code": course},
    )


def test_a_new_learner_has_no_courses_until_they_join_one(client: TestClient) -> None:
    assert client.get("/api/courses").json() == []

    response = _join(client, university=" fuv ", course="cs 301")

    assert response.status_code == 200
    body = response.json()
    assert body["already_joined"] is False
    assert body["course"]["course_code"] == "CS301"
    assert body["course"]["topics"][-1]["name"] == courses.GENERAL_REVIEW
    assert [c["course_code"] for c in client.get("/api/courses").json()] == ["CS301"]


def test_joining_again_opens_the_course_unchanged(client: TestClient) -> None:
    _join(client)
    again = _join(client, student_id="9999999")
    assert again.status_code == 200 and again.json()["already_joined"] is True
    assert len(client.get("/api/courses").json()) == 1


def test_the_student_id_is_stored_but_never_returned(client: TestClient, session: Session) -> None:
    response = _join(client)
    assert "2400001" not in response.text
    assert "2400001" not in client.get("/api/courses").text
    assert session.scalars(select(CourseMember.student_id)).one() == "2400001"


@pytest.mark.parametrize(
    ("university", "course", "message"),
    [
        ("XYZ", "CS301", "University code “XYZ” is unknown"),
        ("OPEN", "HSKT", "University code “OPEN” is unknown"),
        ("FUV", "CS999", "Course code “CS999” is unknown at FUV"),
    ],
)
def test_unknown_codes_say_which_code_is_wrong(client: TestClient, university, course, message) -> None:
    response = _join(client, university=university, course=course)
    assert response.status_code == 404
    assert message in response.json()["detail"]
    assert client.get("/api/courses").json() == []


@pytest.mark.parametrize("student_id", ["", "   "])
def test_a_student_id_is_required(client: TestClient, student_id: str) -> None:
    assert _join(client, student_id=student_id).status_code == 422


def test_word_lists_are_joined_without_codes(client: TestClient) -> None:
    [listed] = client.get("/api/courses/public").json()
    assert listed | {"id": None} == {
        "id": None,
        "course_code": "HSKT",
        "name": "HSK test level",
        "part_count": 1,
        "word_count": 3,
        "joined": False,
        "languages": ["en"],
    }

    response = client.post(f"/api/courses/{listed['id']}/join")

    assert response.status_code == 200 and response.json()["course"]["kind"] == "word_list"
    assert client.get("/api/courses/public").json()[0]["joined"] is True


def test_a_university_course_cannot_be_joined_without_its_codes(client: TestClient, session: Session) -> None:
    cs301 = courses.find_topic(session, university_code="FUV", course_code="CS301", topic_name="Models")
    course_id = session.scalar(select(Topic.course_id).where(Topic.id == cs301))
    assert client.post(f"/api/courses/{course_id}/join").status_code == 404


def test_own_questions_go_only_under_joined_courses(client: TestClient, session: Session) -> None:
    topic_id = courses.find_topic(
        session, university_code="FUV", course_code="CS203", topic_name=courses.GENERAL_REVIEW
    )
    item = {"question": "Q?", "answer": "A", "topic_id": str(topic_id)}
    assert client.post("/api/items", json=item).status_code == 422

    join(client, "CS203")

    assert client.post("/api/items", json=item).status_code == 201


def test_the_library_counts_courses_questions_lists_and_words_without_sign_in(client: TestClient) -> None:
    before = client.get("/api/library", headers={"Authorization": "Bearer not-a-token"})

    assert before.status_code == 200
    body = before.json()
    assert body["word_lists"] >= 1
    assert body["words"] >= 3
    assert body["university_courses"] >= 1
    assert set(body) == {"university_courses", "course_questions", "word_lists", "words"}
