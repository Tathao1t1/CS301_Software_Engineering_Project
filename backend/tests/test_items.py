import uuid

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func, select, text
from sqlalchemy.orm import Session

from app.modules import courses
from app.modules.courses.models import Course, LearnerItem, RevisionItem, Topic
from app.modules.courses.seed import COURSES, seed_courses
from tests.joining import join, join_all, join_all_as

NEW_ITEM = {"question": "What does CPU stand for?", "answer": "Central processing unit"}


@pytest.fixture(autouse=True)
def _seeded(session: Session) -> None:
    seed_courses(session)


def _general_review(session: Session) -> uuid.UUID:
    return courses.find_topic(
        session, university_code="FUV", course_code="CS203", topic_name=courses.GENERAL_REVIEW
    )


def _item(client: TestClient, **overrides) -> dict:
    """NEW_ITEM under CS203's General Review, picked the way the app does: from /api/courses."""
    cs203 = join(client, "CS203")
    general = next(t for t in cs203["topics"] if t["is_general_review"])
    return {**NEW_ITEM, "topic_id": general["id"], **overrides}


def _other_user(session: Session) -> uuid.UUID:
    other = session.scalar(
        text("INSERT INTO users (firebase_uid) VALUES ('someone-else') RETURNING id")
    )
    join_all_as(session, other)
    return other


def _count(session: Session, model: type) -> int:
    return session.scalar(select(func.count()).select_from(model))


def test_added_item_appears_in_my_items(client: TestClient) -> None:
    created = client.post("/api/items", json=_item(client))

    assert created.status_code == 201
    body = created.json()
    assert body["question"] == NEW_ITEM["question"]
    assert body["answer"] == NEW_ITEM["answer"]
    assert body["format"] == "exam_concept"
    assert body["topic_id"] == _item(client)["topic_id"]
    assert body["is_own"] is True
    assert client.get("/api/items").json() == [body]


def test_items_are_listed_newest_first(client: TestClient, session: Session) -> None:
    first = client.post("/api/items", json=_item(client)).json()
    second = client.post("/api/items", json=_item(client, format="vocabulary")).json()
    # Both rows share one transaction timestamp in tests, so set the order explicitly.
    session.execute(
        text("UPDATE learner_items SET added_at = now() - interval '1 day' WHERE item_id = :id"),
        {"id": first["id"]},
    )

    listed = client.get("/api/items").json()

    assert [item["id"] for item in listed] == [second["id"], first["id"]]
    assert listed[0]["format"] == "vocabulary"


def test_question_and_answer_are_trimmed_and_required(client: TestClient) -> None:
    trimmed = client.post("/api/items", json=_item(client, question="  Q?  ", answer=" A "))
    assert trimmed.json()["question"] == "Q?"
    assert trimmed.json()["answer"] == "A"

    assert client.post("/api/items", json=_item(client, question="   ", answer="A")).status_code == 422
    assert client.post("/api/items", json={"question": "Q?", "topic_id": _item(client)["topic_id"]}).status_code == 422
    assert (
        client.post("/api/items", json=_item(client, format="multiple_choice")).status_code
        == 422
    )


def test_editing_changes_the_text_and_keeps_the_set_entry(client: TestClient) -> None:
    created = client.post("/api/items", json=_item(client)).json()

    edited = client.patch(
        f"/api/items/{created['id']}", json={"question": "CPU?", "answer": "Processor"}
    )

    assert edited.status_code == 200
    assert edited.json() == {**created, "question": "CPU?", "answer": "Processor"}
    assert client.get("/api/items").json() == [edited.json()]


def test_removing_a_personal_item_deletes_it(client: TestClient, session: Session) -> None:
    created = client.post("/api/items", json=_item(client)).json()

    assert client.delete(f"/api/items/{created['id']}").status_code == 204

    assert client.get("/api/items").json() == []
    assert _count(session, RevisionItem) == 0
    assert _count(session, LearnerItem) == 0
    assert client.delete(f"/api/items/{created['id']}").status_code == 404


def test_another_learners_items_are_invisible(client: TestClient, session: Session) -> None:
    theirs = courses.add_personal_item(
        session,
        _other_user(session),
        topic_id=_general_review(session),
        question="Theirs?",
        answer="Yes",
        format="vocabulary",
    )

    assert client.get("/api/items").json() == []
    edit = client.patch(f"/api/items/{theirs.id}", json={"question": "Mine", "answer": "Now"})
    assert edit.status_code == 404
    assert client.delete(f"/api/items/{theirs.id}").status_code == 404
    assert _count(session, RevisionItem) == 1


def test_item_written_by_someone_else_cannot_be_edited_but_can_be_removed(
    client: TestClient, session: Session
) -> None:
    author = _other_user(session)
    theirs = courses.add_personal_item(
        session,
        author,
        topic_id=_general_review(session),
        question="Shared?",
        answer="Yes",
        format="exam_concept",
    )
    client.get("/api/items")  # creates the stub user
    me = session.scalar(text("SELECT id FROM users WHERE firebase_uid = 'test-user'"))
    session.add(LearnerItem(user_id=me, item_id=theirs.id))
    session.flush()

    assert client.get("/api/items").json()[0]["is_own"] is False
    edit = client.patch(f"/api/items/{theirs.id}", json={"question": "Mine", "answer": "Now"})
    assert edit.status_code == 403

    assert client.delete(f"/api/items/{theirs.id}").status_code == 204
    # The author still has it, so the item itself stays.
    assert [item.id for item in courses.list_set_items(session, author)] == [theirs.id]


def test_seed_creates_courses_and_topics_once(session: Session) -> None:
    seed_courses(session)
    seed_courses(session)

    assert _count(session, Course) == len(COURSES)
    # Each course's own topics plus its General Review (D56).
    assert _count(session, Topic) == sum(len(course["topics"]) + 1 for course in COURSES)
    positions = session.scalars(
        select(Topic.position)
        .join(Course, Course.id == Topic.course_id)
        .where(Course.name == "Computer Organization")
        .order_by(Topic.position)
    ).all()
    assert positions == list(range(1, len(COURSES[0]["topics"]) + 2))


def test_courses_list_their_topics_with_general_review_last(client: TestClient) -> None:
    join_all(client)
    listed = client.get("/api/courses").json()

    assert [c["course_code"] for c in listed] == sorted(c["course_code"] for c in COURSES)
    for course in listed:
        spec = next(c for c in COURSES if c["course_code"] == course["course_code"])
        assert [t["name"] for t in course["topics"]] == [*spec["topics"], courses.GENERAL_REVIEW]
        assert [t["is_general_review"] for t in course["topics"]] == [
            *([False] * len(spec["topics"])),
            True,
        ]


def test_item_can_go_under_a_lecture_topic(client: TestClient) -> None:
    cs311 = join(client, "CS311")
    attention = next(t for t in cs311["topics"] if t["name"] == "Attention and Transformers")

    created = client.post("/api/items", json={**NEW_ITEM, "topic_id": attention["id"]})

    assert created.status_code == 201
    assert created.json()["topic_id"] == attention["id"]


def test_item_needs_an_existing_topic(client: TestClient, session: Session) -> None:
    assert client.post("/api/items", json=NEW_ITEM).status_code == 422
    unknown = client.post("/api/items", json={**NEW_ITEM, "topic_id": str(uuid.uuid4())})
    assert unknown.status_code == 422
    assert _count(session, RevisionItem) == 0
