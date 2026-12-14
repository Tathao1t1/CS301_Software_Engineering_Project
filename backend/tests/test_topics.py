"""Starting a topic puts its slide-derived items in the learner's set (D47)."""

import uuid

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.modules import courses
from app.modules.courses.seed import seed_courses
from tests.joining import join_all, join_all_as

TOPIC = "Project Planning"


@pytest.fixture(autouse=True)
def _seeded(session: Session) -> None:
    seed_courses(session)


def _topic(session: Session, name: str = TOPIC) -> uuid.UUID:
    return courses.find_topic(
        session, university_code="FUV", course_code="CS301", topic_name=name
    )


def _load_slides(session: Session, count: int = 2) -> uuid.UUID:
    topic_id = _topic(session)
    courses.add_slide_items(
        session,
        topic_id,
        [
            courses.SlideItem(
                format="exam_concept",
                question=f"Slide question {n}?",
                answer=f"Answer {n}",
                source_document="Lecture 3 slides",
                source_lecture=3,
                source_slide=n,
                source_quote=f"Quote {n}",
            )
            for n in range(1, count + 1)
        ],
    )
    return topic_id


def _listed_topic(client: TestClient, topic_id: uuid.UUID) -> dict:
    join_all(client)
    for course in client.get("/api/courses").json():
        for topic in course["topics"]:
            if topic["id"] == str(topic_id):
                return topic
    raise AssertionError("topic not listed")


def test_starting_a_topic_adds_its_slide_items_due_today(client: TestClient, session: Session) -> None:
    topic_id = _load_slides(session)
    before = _listed_topic(client, topic_id)
    assert before["started"] is False
    assert before["slide_item_count"] == 2

    started = client.post(f"/api/topics/{topic_id}/start")

    assert started.status_code == 200
    assert started.json() == {"added": 2}
    assert _listed_topic(client, topic_id)["started"] is True
    items = client.get("/api/items").json()
    assert {item["question"] for item in items} == {"Slide question 1?", "Slide question 2?"}
    assert all(item["is_own"] is False and item["topic_id"] == str(topic_id) for item in items)
    due = client.get("/api/reviews/due").json()
    assert len(due) == 2 and all(item["is_new"] for item in due)


def test_starting_again_adds_nothing_and_removed_items_stay_removed(
    client: TestClient, session: Session
) -> None:
    topic_id = _load_slides(session)
    client.post(f"/api/topics/{topic_id}/start")
    removed = client.get("/api/items").json()[0]["id"]
    assert client.delete(f"/api/items/{removed}").status_code == 204

    again = client.post(f"/api/topics/{topic_id}/start")

    assert again.json() == {"added": 0}
    assert removed not in {item["id"] for item in client.get("/api/items").json()}
    # A slide item removed from one set stays in the course for everyone else.
    assert _listed_topic(client, topic_id)["slide_item_count"] == 2


def test_starting_keeps_personal_items_and_other_learners_apart(
    client: TestClient, session: Session
) -> None:
    topic_id = _load_slides(session)
    join_all(client)
    mine = client.post(
        "/api/items", json={"question": "My own?", "answer": "Yes", "topic_id": str(topic_id)}
    ).json()
    other = session.scalar(
        text("INSERT INTO users (firebase_uid) VALUES ('someone-else') RETURNING id")
    )
    join_all_as(session, other)

    assert client.post(f"/api/topics/{topic_id}/start").json() == {"added": 2}

    assert mine["id"] in {item["id"] for item in client.get("/api/items").json()}
    assert courses.list_set_items(session, other) == []
    assert next(
        t for c in courses.list_courses(session, other) for t in c.topics if t.id == topic_id
    ).started is False


def test_general_review_has_no_slide_items(client: TestClient, session: Session) -> None:
    general = _topic(session, courses.GENERAL_REVIEW)

    assert _listed_topic(client, general)["slide_item_count"] == 0
    assert client.post(f"/api/topics/{general}/start").json() == {"added": 0}


def test_unknown_topic_is_not_found(client: TestClient) -> None:
    assert client.post(f"/api/topics/{uuid.uuid4()}/start").status_code == 404


def test_study_shows_slide_questions_with_answers_before_the_topic_is_started(
    client: TestClient, session: Session
) -> None:
    topic_id = _load_slides(session, count=3)

    study = client.get(f"/api/topics/{topic_id}/study")

    assert study.status_code == 200
    body = study.json()
    assert body["topic_name"] == TOPIC
    assert body["course_code"] == "CS301"
    assert [item["question"] for item in body["items"]] == [
        "Slide question 1?",
        "Slide question 2?",
        "Slide question 3?",
    ]
    first = body["items"][0]
    assert first["answer"] == "Answer 1"
    assert first["source_document"] == "Lecture 3 slides"
    assert first["source_slide"] == 1
    assert first["source_quote"] == "Quote 1"
    assert first["is_own"] is False
    # Studying is read-only: nothing joins the set and nothing becomes due.
    assert _listed_topic(client, topic_id)["started"] is False
    assert client.get("/api/items").json() == []
    assert client.get("/api/reviews/due").json() == []


def test_study_adds_my_own_questions_after_the_slides_and_never_someone_elses(
    client: TestClient, session: Session
) -> None:
    topic_id = _load_slides(session, count=1)
    join_all(client)
    mine = client.post(
        "/api/items",
        json={
            "topic_id": str(topic_id),
            "format": "vocabulary",
            "question": "My question?",
            "answer": "My answer",
        },
    )
    assert mine.status_code == 201
    other = session.scalar(
        text("INSERT INTO users (firebase_uid) VALUES ('someone-else') RETURNING id")
    )
    join_all_as(session, other)
    courses.add_personal_item(
        session, other, topic_id=topic_id, format="vocabulary",
        question="Their question?", answer="Their answer",
    )

    items = client.get(f"/api/topics/{topic_id}/study").json()["items"]

    assert [(item["question"], item["is_own"]) for item in items] == [
        ("Slide question 1?", False),
        ("My question?", True),
    ]
    # No review state in a study item (D4).
    assert set(items[0]) == {
        "id", "format", "question", "answer", "answer_note",
        "source_document", "source_slide", "source_quote", "is_own", "example", "meaning",
    }


def test_studying_an_unknown_topic_is_not_found(client: TestClient) -> None:
    assert client.get(f"/api/topics/{uuid.uuid4()}/study").status_code == 404


def test_study_puts_a_lectures_slides_before_its_review_material(
    client: TestClient, session: Session
) -> None:
    topic_id = _topic(session)
    courses.add_slide_items(
        session,
        topic_id,
        [
            courses.SlideItem(
                format="exam_concept", question=f"{document}?", answer="A",
                source_document=document, source_lecture=3, source_slide=1, source_quote="Q",
            )
            for document in ("Lecture 3 quiz answer key", "Lecture 3 slides")
        ],
    )

    items = client.get(f"/api/topics/{topic_id}/study").json()["items"]

    assert [item["source_document"] for item in items] == [
        "Lecture 3 slides",
        "Lecture 3 quiz answer key",
    ]
