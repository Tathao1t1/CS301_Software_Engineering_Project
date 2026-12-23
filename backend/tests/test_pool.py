"""Community pool (D1–D7, D79): give-to-get per course, grouping, counts only from MIN_COHORT,
copying, and withdrawing on stop."""

import uuid

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.api.users import get_or_create_user
from app.modules import courses, pool, review
from app.modules.courses.seed import seed_courses
from app.modules.pool.clustering import cluster, content_words, similar
from tests.joining import join

FSM = "Finite State Machines"


@pytest.fixture
def cs203(client: TestClient, session: Session) -> dict:
    """CS203 joined by the stub user (the client's learner)."""
    seed_courses(session)
    return join(client, "CS203")


def _topic(course: dict, name: str) -> str:
    return next(t["id"] for t in course["topics"] if t["name"] == name)


def _classmate(session: Session, name: str, course_id: str, *, share: bool = True) -> uuid.UUID:
    user = get_or_create_user(session, f"uid-{name}", None)
    courses.join_course(
        session, user.id, university_code="FUV", course_code="CS203", student_id="2400009"
    )
    if share:
        pool.share_course(session, user.id, uuid.UUID(course_id))
    return user.id


def _write(session: Session, user_id: uuid.UUID, topic_id: str, question: str, answer: str = "x"):
    return courses.add_personal_item(
        session, user_id, topic_id=uuid.UUID(topic_id), question=question, answer=answer, format="exam_concept"
    )


def _share(client: TestClient, course_id: str, sharing: bool = True) -> None:
    response = client.put(f"/api/pool/{course_id}/sharing", json={"sharing": sharing})
    assert response.status_code == 204, response.text


# --- grouping ------------------------------------------------------------------------------


def test_same_question_in_other_words_is_grouped() -> None:
    assert similar("What is a Moore machine?", "what is a moore machine")
    assert similar(
        "What is the difference between a latch and a flip-flop?",
        "Latch vs flip-flop: what is the difference?",
    )
    assert similar("What do Moore machine outputs depend on?", "What does a Moore machine's output depend on?")
    assert similar("What is the two's complement of 5?", "How do you find the two's complement of 5?")
    assert not similar("What is a Moore machine?", "What is a Mealy machine?")
    assert not similar(
        "What does the output of a Moore machine depend on?",
        "What does the output of a Mealy machine depend on?",
    )


@pytest.mark.parametrize(
    ("a", "b", "grouped"),
    [
        # 3 of 4 content words shared: exactly the 75% limit (D79).
        ("latch stores bit", "latch stores bit asynchronously", True),
        # 5 of 7 shared: 71%, just below it.
        ("clocked latch stores input bit today", "clocked latch stores input bit forever", False),
    ],
)
def test_questions_are_similar_from_75_percent_shared_words(a: str, b: str, grouped: bool) -> None:
    assert similar(a, b) is grouped


@pytest.mark.parametrize(
    ("a", "b", "grouped"),
    [
        ("What is a latch?", "Define latch", False),  # one content word each: too short to judge
        ("What is a clocked latch?", "Define clocked latch", True),  # two each: enough
    ],
)
def test_similarity_needs_two_content_words(a: str, b: str, grouped: bool) -> None:
    assert similar(a, b) is grouped


@pytest.mark.parametrize(("word", "stem"), [("bus", "bus"), ("bits", "bit"), ("class", "class")])
def test_plural_s_is_dropped_only_from_words_over_three_letters(word: str, stem: str) -> None:
    assert content_words(word) == {stem}


def test_grouping_is_transitive_and_similar_only_within_a_topic() -> None:
    items = [
        ("t1", "Moore machine outputs depend on state only"),
        ("t1", "Moore machine outputs depend on the state only, why"),
        ("t2", "Why do Moore machine outputs depend on the state only"),
        ("t2", "What is a Moore machine?"),
        ("t1", "what is a moore machine"),
    ]
    groups = cluster(items, lambda i: i[1], lambda i: i[0])
    assert [len(g) for g in groups] == [2, 1, 2]


# --- give-to-get ---------------------------------------------------------------------------


def test_the_pool_is_locked_until_the_learner_shares(client: TestClient, cs203: dict) -> None:
    assert client.get(f"/api/pool/{cs203['id']}").status_code == 403
    _share(client, cs203["id"])
    assert client.get("/api/pool/sharing").json()["course_ids"] == [cs203["id"]]
    assert client.get(f"/api/pool/{cs203['id']}").status_code == 200


def test_sharing_needs_a_joined_course(client: TestClient, session: Session) -> None:
    seed_courses(session)
    unjoined = session.scalar(text("SELECT id FROM courses WHERE course_code = 'CS311'"))
    response = client.put(f"/api/pool/{unjoined}/sharing", json={"sharing": True})
    assert response.status_code == 404


def test_only_sharing_classmates_appear(client: TestClient, session: Session, cs203: dict) -> None:
    topic = _topic(cs203, FSM)
    sharer = _classmate(session, "lan", cs203["id"])
    hider = _classmate(session, "minh", cs203["id"], share=False)
    _write(session, sharer, topic, "What does a Moore machine's output depend on?")
    _write(session, hider, topic, "What is a state transition table?")
    _share(client, cs203["id"])

    entries = client.get(f"/api/pool/{cs203['id']}").json()["entries"]
    assert [e["question"] for e in entries] == ["What does a Moore machine's output depend on?"]


def test_own_questions_are_not_entries_but_mark_similar_ones_as_in_my_set(
    client: TestClient, session: Session, cs203: dict
) -> None:
    topic = _topic(cs203, FSM)
    lan = _classmate(session, "lan", cs203["id"])
    _write(session, lan, topic, "What is a Mealy machine?")
    _write(session, lan, topic, "What is one-hot state encoding?")
    client.post("/api/items", json={"topic_id": topic, "question": "what is a mealy machine", "answer": "y"})
    _share(client, cs203["id"])

    view = client.get(f"/api/pool/{cs203['id']}").json()
    assert [(e["question"], e["in_my_set"]) for e in view["entries"]] == [
        ("What is one-hot state encoding?", False),
        ("What is a Mealy machine?", True),
    ]
    assert view["missing_count"] == 1


# --- counts (D3, D79) ----------------------------------------------------------------------


def test_counts_appear_only_from_three_classmates_and_rank_missing_questions(
    client: TestClient, session: Session, cs203: dict
) -> None:
    topic = _topic(cs203, FSM)
    names = ["lan", "minh", "an"]
    ids = [_classmate(session, n, cs203["id"]) for n in names]
    for user_id in ids:
        _write(session, user_id, topic, "What is a Moore machine?")
    _write(session, ids[0], topic, "Why use Gray code for state encoding?")
    _share(client, cs203["id"])

    view = client.get(f"/api/pool/{cs203['id']}").json()
    assert view["sharing_count"] == 3
    popular, rare = view["entries"]
    assert (popular["question"], popular["revising_count"]) == ("What is a Moore machine?", 3)
    assert rare["revising_count"] is None


def test_small_cohorts_hide_the_sharing_count(client: TestClient, session: Session, cs203: dict) -> None:
    _classmate(session, "lan", cs203["id"])
    _share(client, cs203["id"])
    assert client.get(f"/api/pool/{cs203['id']}").json()["sharing_count"] is None


def test_the_pool_never_names_authors(client: TestClient, session: Session, cs203: dict) -> None:
    lan = _classmate(session, "lan", cs203["id"])
    _write(session, lan, _topic(cs203, FSM), "What is a Moore machine?")
    _share(client, cs203["id"])
    body = client.get(f"/api/pool/{cs203['id']}").text
    assert str(lan) not in body and "uid-lan" not in body


# --- copying -------------------------------------------------------------------------------


def test_copying_adds_an_own_item_once(client: TestClient, session: Session, cs203: dict) -> None:
    topic = _topic(cs203, FSM)
    lan = _classmate(session, "lan", cs203["id"])
    source = _write(session, lan, topic, "What is a Moore machine?", "Outputs depend on state only")
    _share(client, cs203["id"])

    url = f"/api/pool/{cs203['id']}/items/{source.id}/copy"
    response = client.post(url)
    assert response.status_code == 201, response.text
    copy = response.json()
    assert copy["is_own"] and copy["topic_id"] == topic and copy["id"] != str(source.id)
    assert copy["answer"] == "Outputs depend on state only"
    assert client.post(url).status_code == 409

    (entry,) = client.get(f"/api/pool/{cs203['id']}").json()["entries"]
    assert entry["copied"] and entry["in_my_set"]


def test_own_and_unshared_questions_cannot_be_copied(
    client: TestClient, session: Session, cs203: dict
) -> None:
    topic = _topic(cs203, FSM)
    hider = _classmate(session, "minh", cs203["id"], share=False)
    hidden = _write(session, hider, topic, "What is a latch?")
    _share(client, cs203["id"])
    mine = client.post("/api/items", json={"topic_id": topic, "question": "Q", "answer": "A"}).json()

    assert client.post(f"/api/pool/{cs203['id']}/items/{hidden.id}/copy").status_code == 404
    assert client.post(f"/api/pool/{cs203['id']}/items/{mine['id']}/copy").status_code == 404


def test_copying_needs_sharing(client: TestClient, session: Session, cs203: dict) -> None:
    lan = _classmate(session, "lan", cs203["id"])
    source = _write(session, lan, _topic(cs203, FSM), "What is a Moore machine?")
    assert client.post(f"/api/pool/{cs203['id']}/items/{source.id}/copy").status_code == 403


# --- stopping (D79) ------------------------------------------------------------------------


def test_stopping_withdraws_questions_but_copies_stay(
    client: TestClient, session: Session, cs203: dict
) -> None:
    topic = _topic(cs203, FSM)
    lan = _classmate(session, "lan", cs203["id"])
    source = _write(session, lan, topic, "What is a Moore machine?")
    _share(client, cs203["id"])
    client.post(f"/api/pool/{cs203['id']}/items/{source.id}/copy")

    pool.stop_sharing(session, lan, uuid.UUID(cs203["id"]))
    assert client.get(f"/api/pool/{cs203['id']}").json()["entries"] == []
    assert any(i["question"] == "What is a Moore machine?" and i["is_own"] for i in client.get("/api/items").json())

    _share(client, cs203["id"], sharing=False)
    assert client.get(f"/api/pool/{cs203['id']}").status_code == 403


# --- popular (D83) -------------------------------------------------------------------------


def _slide_question(session: Session, topic_id: str, question: str, answer: str) -> None:
    courses.add_slide_items(
        session,
        uuid.UUID(topic_id),
        [courses.SlideItem("exam_concept", question, answer, "Lecture 5 slides", 5, 3, answer)],
    )


def _learn(session: Session, user_id: uuid.UUID, question: str) -> None:
    """Answer an item in the set correctly and press Good, as a learn session does."""
    item = next(i for i in courses.list_set_items(session, user_id) if i.question == question)
    attempt = review.grade_answer(session, user_id, item.id, item.answer, review.NoGrader())
    review.schedule_next_review(session, user_id, attempt.review_id, button="good")


def test_popular_ranks_questions_learnt_by_three_sharing_classmates(
    client: TestClient, session: Session, cs203: dict
) -> None:
    topic = _topic(cs203, FSM)
    moore, mealy = "What is a Moore machine?", "What is a Mealy machine?"
    _slide_question(session, topic, moore, "Outputs depend on state only")
    _slide_question(session, topic, mealy, "Outputs depend on state and inputs")
    sharers = [_classmate(session, n, cs203["id"]) for n in ("lan", "minh", "an", "binh")]
    hider = _classmate(session, "chi", cs203["id"], share=False)
    for user_id in [*sharers, hider]:
        courses.start_topic(session, user_id, uuid.UUID(topic))
    for user_id in sharers:
        _learn(session, user_id, moore)
    for user_id in [*sharers[:2], hider]:  # two sharers and a non-sharer: below three
        _learn(session, user_id, mealy)
    _share(client, cs203["id"])

    popular = client.get(f"/api/pool/{cs203['id']}").json()["popular"]
    assert [(p["question"], p["learnt_count"], p["from_slides"]) for p in popular] == [(moore, 4, True)]
    assert popular[0]["in_my_set"] is False


def test_having_a_question_without_learning_it_does_not_count(
    client: TestClient, session: Session, cs203: dict
) -> None:
    topic = _topic(cs203, FSM)
    ids = [_classmate(session, n, cs203["id"]) for n in ("lan", "minh", "an")]
    for user_id in ids:
        _write(session, user_id, topic, "Why use one-hot encoding?")
    for user_id in ids[:2]:
        _learn(session, user_id, "Why use one-hot encoding?")
    _share(client, cs203["id"])

    view = client.get(f"/api/pool/{cs203['id']}").json()
    assert view["popular"] == []
    assert view["entries"][0]["revising_count"] == 3


def test_classmates_wordings_join_the_slide_question_they_match(
    client: TestClient, session: Session, cs203: dict
) -> None:
    topic = _topic(cs203, FSM)
    _slide_question(session, topic, "What is a Moore machine?", "Outputs depend on state only")
    ids = [_classmate(session, n, cs203["id"]) for n in ("lan", "minh", "an")]
    for user_id in ids:
        courses.start_topic(session, user_id, uuid.UUID(topic))
        _write(session, user_id, topic, "what is a moore machine")
        _learn(session, user_id, "what is a moore machine")
    _share(client, cs203["id"])

    (entry,) = client.get(f"/api/pool/{cs203['id']}").json()["popular"]
    assert entry["from_slides"] and entry["question"] == "What is a Moore machine?"
    assert entry["other_wordings"] == ["what is a moore machine"]
