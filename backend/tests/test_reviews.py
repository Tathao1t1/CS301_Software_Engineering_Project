from collections.abc import Iterator
from datetime import date, timedelta

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func, select, text
from sqlalchemy.orm import Session

from app.api.routes.reviews import get_grader
from app.main import app
from app.modules import courses, review
from app.modules.courses.seed import seed_courses
from app.modules.review.models import ReviewLog, ReviewState
from tests.joining import join, join_all_as

ITEM = {"question": "What does CPU stand for?", "answer": "Central processing unit"}


@pytest.fixture(autouse=True)
def _seeded(session: Session) -> None:
    seed_courses(session)


def _general_review(session: Session):
    return courses.find_topic(
        session, university_code="FUV", course_code="CS201", topic_name=courses.GENERAL_REVIEW
    )


class FakeGrader:
    """Returns a fixed verdict and remembers what it was asked."""

    def __init__(self, correct: bool) -> None:
        self.correct = correct
        self.calls: list[dict] = []

    def grade(self, **kwargs) -> review.GraderVerdict:
        self.calls.append(kwargs)
        return review.GraderVerdict(
            correct=self.correct, reason="Because the fake said so.", model="fake-model"
        )


@pytest.fixture
def use_grader(client: TestClient) -> Iterator:
    def install(grader: review.Grader) -> None:
        app.dependency_overrides[get_grader] = lambda: grader

    yield install
    app.dependency_overrides.pop(get_grader, None)


def _add(client: TestClient, **overrides) -> str:
    topic_id = join(client, "CS201")["topics"][-1]["id"]
    item = {**ITEM, "topic_id": topic_id, **overrides}
    return client.post("/api/items", json=item).json()["id"]


def _answer(client: TestClient, item_id: str, answer: str) -> dict:
    response = client.post("/api/reviews", json={"item_id": item_id, "answer": answer})
    assert response.status_code == 201, response.text
    return response.json()


def _outcome(client: TestClient, review_id: str, result: str, **extra):
    return client.post(f"/api/reviews/{review_id}/outcome", json={"result": result, **extra})


def _make_due(session: Session) -> None:
    session.execute(text("UPDATE review_states SET due_on = due_on - 365"))


def _state(session: Session) -> ReviewState:
    session.expire_all()
    return session.scalars(select(ReviewState)).one()


def _log(session: Session) -> list[ReviewLog]:
    session.expire_all()
    return list(session.scalars(select(ReviewLog)))


def test_new_item_is_due_immediately_and_hides_the_answer(client: TestClient) -> None:
    item_id = _add(client)

    due = client.get("/api/reviews/due").json()

    assert [entry["item_id"] for entry in due] == [item_id]
    assert due[0]["is_new"] is True
    assert due[0]["question"] == ITEM["question"]
    assert "answer" not in due[0]


def test_exact_match_is_correct_without_the_grader(client: TestClient, use_grader) -> None:
    grader = FakeGrader(correct=False)
    use_grader(grader)

    attempt = _answer(client, _add(client), "  central PROCESSING unit. ")

    assert attempt["verdict"] == "correct"
    assert attempt["verdict_source"] == "exact_match"
    assert attempt["target_answer"] == ITEM["answer"]
    assert grader.calls == []


def test_verdict_alone_does_not_change_the_schedule(client: TestClient, session: Session) -> None:
    item_id = _add(client)

    _answer(client, item_id, ITEM["answer"])

    # Abandoned before pressing a button (D32): still due, no state, log row incomplete.
    assert [entry["item_id"] for entry in client.get("/api/reviews/due").json()] == [item_id]
    assert session.scalar(select(func.count()).select_from(ReviewState)) == 0
    assert _log(session)[0].completed_at is None


@pytest.mark.parametrize(
    ("result", "quality", "ease_factor"), [("hard", 3, 2.36), ("good", 4, 2.5), ("easy", 5, 2.6)]
)
def test_rating_after_correct_schedules_the_item_for_tomorrow(
    client: TestClient, session: Session, result: str, quality: int, ease_factor: float
) -> None:
    attempt = _answer(client, _add(client), ITEM["answer"])

    outcome = _outcome(client, attempt["review_id"], result)

    today = review.service.vietnam_today()
    assert outcome.status_code == 200
    assert outcome.json() == {"due_on": str(today + timedelta(days=1)), "interval_days": 1}
    assert client.get("/api/reviews/due").json() == []
    state = _state(session)
    assert (state.interval_days, state.repetitions) == (1, 1)
    assert state.ease_factor == pytest.approx(ease_factor)
    entry = _log(session)[0]
    assert (entry.verdict, entry.rating, entry.quality) == ("correct", result, quality)
    assert (entry.ease_factor_before, entry.interval_days_before) == (2.5, 0)
    assert entry.ease_factor_after == pytest.approx(ease_factor)
    assert entry.interval_days_after == 1
    assert entry.completed_at is not None


def test_intervals_grow_1_then_6_then_15_days(client: TestClient, session: Session) -> None:
    item_id = _add(client)

    intervals = []
    for _ in range(3):
        attempt = _answer(client, item_id, ITEM["answer"])
        intervals.append(_outcome(client, attempt["review_id"], "good").json()["interval_days"])
        _make_due(session)

    assert intervals == [1, 6, 15]


def test_grader_unavailable_means_the_learner_marks_their_own_answer(
    client: TestClient, session: Session
) -> None:
    # Tests self-mark by default (conftest installs NoGrader).
    right = _answer(client, _add(client), "the processor")
    wrong = _answer(client, _add(client, question="Second?"), "no idea")

    assert right["verdict"] is None
    assert right["verdict_source"] == "self_marked"
    assert right["target_answer"] == ITEM["answer"]

    assert _outcome(client, right["review_id"], "good").status_code == 200
    assert _outcome(client, wrong["review_id"], "not_quite").status_code == 200

    by_answer = {entry.typed_answer: entry for entry in _log(session)}
    assert by_answer["the processor"].verdict == "correct"
    assert by_answer["the processor"].quality == 4
    assert by_answer["no idea"].verdict == "not_quite"
    assert by_answer["no idea"].quality == 2
    assert {entry.verdict_source for entry in by_answer.values()} == {"self_marked"}
    assert not any(entry.overridden for entry in by_answer.values())


def test_why_the_grader_failed_is_logged_but_not_returned(
    client: TestClient, session: Session, use_grader
) -> None:
    class Busy:
        def grade(self, **kwargs) -> review.GraderVerdict:
            raise review.GraderUnavailable("ClientError: 429 RESOURCE_EXHAUSTED")

    use_grader(Busy())
    attempt = _answer(client, _add(client), "the processor")

    assert attempt["verdict_source"] == "self_marked"
    assert "429" not in str(attempt)
    assert _log(session)[0].grader_error == "ClientError: 429 RESOURCE_EXHAUSTED"


def test_a_list_in_another_order_is_correct_without_the_grader(
    client: TestClient, session: Session, use_grader
) -> None:
    grader = FakeGrader(correct=False)
    use_grader(grader)
    item_id = _add(client, question="Which properties?", answer="Brightness, contrast, saturation, and hue.")

    attempt = _answer(client, item_id, "hue, saturation, contrast and brightness")

    assert attempt["verdict"] == "correct"
    assert attempt["verdict_source"] == "exact_match"
    assert grader.calls == []


def test_grader_sees_question_target_answer_and_quote(
    client: TestClient, session: Session, use_grader
) -> None:
    grader = FakeGrader(correct=True)
    use_grader(grader)

    attempt = _answer(client, _add(client), "the main processor")
    assert _log(session)[0].grader_model == "fake-model"

    assert attempt["verdict"] == "correct"
    assert attempt["verdict_source"] == "grader"
    assert attempt["reason"] == "Because the fake said so."
    assert grader.calls == [
        {
            "question": ITEM["question"],
            "target": ITEM["answer"],
            "answer": "the main processor",
            "quote": None,
        }
    ]


def test_not_quite_resets_the_interval_and_keeps_the_ease_factor(
    client: TestClient, session: Session, use_grader
) -> None:
    item_id = _add(client)
    for _ in range(2):
        attempt = _answer(client, item_id, ITEM["answer"])
        _outcome(client, attempt["review_id"], "easy")
        _make_due(session)
    ease_factor = _state(session).ease_factor
    use_grader(FakeGrader(correct=False))

    attempt = _answer(client, item_id, "a kind of memory")
    outcome = _outcome(client, attempt["review_id"], "not_quite")

    assert attempt["verdict"] == "not_quite"
    assert outcome.json()["interval_days"] == 1
    state = _state(session)
    assert (state.interval_days, state.repetitions) == (1, 0)
    assert state.ease_factor == ease_factor
    # Rows in one test share a transaction timestamp, so find the attempt by its answer.
    entry = next(row for row in _log(session) if row.typed_answer == "a kind of memory")
    assert (entry.verdict, entry.rating, entry.quality, entry.overridden) == (
        "not_quite",
        None,
        2,
        False,
    )


def test_i_was_right_overrides_not_quite_and_needs_a_rating(
    client: TestClient, session: Session, use_grader
) -> None:
    use_grader(FakeGrader(correct=False))
    attempt = _answer(client, _add(client), "the main processor")

    assert _outcome(client, attempt["review_id"], "not_quite", i_was_right=True).status_code == 422
    assert _outcome(client, attempt["review_id"], "good").status_code == 422
    overridden = _outcome(client, attempt["review_id"], "good", i_was_right=True)

    assert overridden.status_code == 200
    entry = _log(session)[0]
    assert (entry.verdict, entry.overridden, entry.rating, entry.quality) == (
        "not_quite",
        True,
        "good",
        4,
    )
    assert _state(session).repetitions == 1


def test_correct_verdict_cannot_be_recorded_as_not_quite(client: TestClient) -> None:
    attempt = _answer(client, _add(client), ITEM["answer"])

    assert _outcome(client, attempt["review_id"], "not_quite").status_code == 422
    assert _outcome(client, attempt["review_id"], "good", i_was_right=True).status_code == 422


def test_outcome_is_recorded_only_once(client: TestClient, session: Session) -> None:
    item_id = _add(client)
    first = _answer(client, item_id, ITEM["answer"])
    stale = _answer(client, item_id, ITEM["answer"])

    assert _outcome(client, first["review_id"], "good").status_code == 200
    assert _outcome(client, first["review_id"], "easy").status_code == 409
    # A second attempt left open from before the item was rescheduled is ignored too.
    assert _outcome(client, stale["review_id"], "easy").status_code == 409
    assert _state(session).repetitions == 1


def test_item_that_is_not_due_cannot_be_reviewed(client: TestClient) -> None:
    item_id = _add(client)
    attempt = _answer(client, item_id, ITEM["answer"])
    _outcome(client, attempt["review_id"], "good")

    again = client.post("/api/reviews", json={"item_id": item_id, "answer": ITEM["answer"]})

    assert again.status_code == 409


def test_due_items_come_oldest_due_first(client: TestClient, session: Session) -> None:
    overdue = _add(client, question="Overdue?")
    attempt = _answer(client, overdue, ITEM["answer"])
    _outcome(client, attempt["review_id"], "good")
    _make_due(session)
    new = _add(client, question="New?")

    due = client.get("/api/reviews/due").json()

    assert [entry["item_id"] for entry in due] == [overdue, new]
    assert [entry["is_new"] for entry in due] == [False, True]


def test_item_becomes_due_on_its_due_date_not_before(client: TestClient, session: Session) -> None:
    item_id = _add(client)
    attempt = _answer(client, item_id, ITEM["answer"])
    due_on = date.fromisoformat(_outcome(client, attempt["review_id"], "good").json()["due_on"])
    me = _state(session).user_id

    assert review.due_items(session, me, today=due_on - timedelta(days=1)) == []
    assert [entry.item_id for entry in review.due_items(session, me, today=due_on)] == [
        courses.list_set_items(session, me)[0].id
    ]


def test_upcoming_reviews_count_future_days_per_topic(client: TestClient) -> None:
    first = _add(client, question="First?")
    _outcome(client, _answer(client, first, ITEM["answer"])["review_id"], "good")
    second = _add(client, question="Second?")
    _outcome(client, _answer(client, second, ITEM["answer"])["review_id"], "easy")
    _add(client, question="Still new?")

    upcoming = client.get("/api/reviews/upcoming").json()

    tomorrow = review.service.vietnam_today() + timedelta(days=1)
    topic_id = join(client, "CS201")["topics"][-1]["id"]
    assert upcoming == [{"due_on": str(tomorrow), "topic_id": topic_id, "count": 2}]


def test_upcoming_reviews_leave_out_items_already_due(client: TestClient, session: Session) -> None:
    item_id = _add(client)
    _outcome(client, _answer(client, item_id, ITEM["answer"])["review_id"], "good")
    _make_due(session)

    assert client.get("/api/reviews/upcoming").json() == []


def test_memory_levels_count_reviewed_items_per_topic_and_level(client: TestClient) -> None:
    good = _add(client, question="Good?")
    _outcome(client, _answer(client, good, ITEM["answer"])["review_id"], "good")
    missed = _add(client, question="Missed?")
    _outcome(client, _answer(client, missed, "no idea")["review_id"], "not_quite")
    _add(client, question="Still new?")

    levels = client.get("/api/reviews/levels").json()

    topic_id = join(client, "CS201")["topics"][-1]["id"]
    assert levels == [
        {"topic_id": topic_id, "level": 1, "count": 1},
        {"topic_id": topic_id, "level": 2, "count": 1},
    ]


def test_memory_levels_leave_out_other_learners(client: TestClient, session: Session) -> None:
    other = session.scalar(
        text("INSERT INTO users (firebase_uid) VALUES ('someone-else') RETURNING id")
    )
    join_all_as(session, other)
    theirs = courses.add_personal_item(
        session, other, topic_id=_general_review(session), format="vocabulary", **ITEM
    )
    attempt = review.grade_answer(session, other, theirs.id, ITEM["answer"], review.NoGrader())
    review.schedule_next_review(session, other, attempt.review_id, button="good")

    assert client.get("/api/reviews/levels").json() == []


def test_another_learners_items_and_reviews_are_out_of_reach(
    client: TestClient, session: Session
) -> None:
    other = session.scalar(
        text("INSERT INTO users (firebase_uid) VALUES ('someone-else') RETURNING id")
    )
    join_all_as(session, other)
    theirs = courses.add_personal_item(
        session, other, topic_id=_general_review(session), format="vocabulary", **ITEM
    )
    their_attempt = review.grade_answer(
        session, other, theirs.id, ITEM["answer"], review.NoGrader()
    )

    assert client.get("/api/reviews/due").json() == []
    submit = client.post("/api/reviews", json={"item_id": str(theirs.id), "answer": "x"})
    assert submit.status_code == 404
    assert _outcome(client, str(their_attempt.review_id), "good").status_code == 404


def test_removing_an_item_deletes_its_review_state_and_log(
    client: TestClient, session: Session
) -> None:
    item_id = _add(client)
    attempt = _answer(client, item_id, ITEM["answer"])
    _outcome(client, attempt["review_id"], "good")

    assert client.delete(f"/api/items/{item_id}").status_code == 204

    session.expire_all()
    assert session.scalar(select(func.count()).select_from(ReviewState)) == 0
    assert session.scalar(select(func.count()).select_from(ReviewLog)) == 0


def test_editing_an_item_keeps_its_schedule(client: TestClient, session: Session) -> None:
    item_id = _add(client)
    attempt = _answer(client, item_id, ITEM["answer"])
    _outcome(client, attempt["review_id"], "good")
    before = _state(session).due_on

    client.patch(f"/api/items/{item_id}", json={"question": "CPU?", "answer": "Processor"})

    assert _state(session).due_on == before


def test_peeking_at_a_new_item_is_studying_and_grades_as_usual(
    client: TestClient, session: Session, use_grader
) -> None:
    grader = FakeGrader(correct=True)
    use_grader(grader)
    item_id = _add(client)

    response = client.post(
        "/api/reviews", json={"item_id": item_id, "answer": "the CPU", "peeked": True}
    )

    attempt = response.json()
    assert attempt["verdict"] == "correct"
    assert attempt["verdict_source"] == "grader"
    assert len(grader.calls) == 1
    assert session.scalars(select(ReviewLog)).one().peeked is True
    assert _outcome(client, attempt["review_id"], "good").status_code == 200


def test_peeking_at_a_reviewed_item_shows_correct_but_counts_as_not_quite(
    client: TestClient, session: Session, use_grader
) -> None:
    grader = FakeGrader(correct=True)
    use_grader(grader)
    item_id = _add(client)
    first = _answer(client, item_id, ITEM["answer"])
    _outcome(client, first["review_id"], "good")
    _make_due(session)

    response = client.post(
        "/api/reviews", json={"item_id": item_id, "answer": ITEM["answer"], "peeked": True}
    )

    attempt = response.json()
    assert attempt["verdict"] == "correct"
    assert attempt["verdict_source"] == "peeked"
    assert grader.calls == []  # exact match, so the grader is not asked
    assert _outcome(client, attempt["review_id"], "good", i_was_right=True).status_code == 422
    assert _outcome(client, attempt["review_id"], "good").status_code == 422
    outcome = _outcome(client, attempt["review_id"], "not_quite")
    assert outcome.status_code == 200
    assert outcome.json()["interval_days"] == 1
    session.expire_all()
    entry = session.scalars(select(ReviewLog).where(ReviewLog.peeked)).one()
    assert (entry.verdict, entry.quality, entry.rating) == ("correct", 2, None)


def test_peeking_at_a_reviewed_item_asks_the_grader_when_not_an_exact_match(
    client: TestClient, session: Session, use_grader
) -> None:
    item_id = _add(client)
    first = _answer(client, item_id, ITEM["answer"])
    _outcome(client, first["review_id"], "good")
    _make_due(session)
    grader = FakeGrader(correct=False)
    use_grader(grader)

    response = client.post(
        "/api/reviews", json={"item_id": item_id, "answer": "the GPU", "peeked": True}
    )

    attempt = response.json()
    assert attempt["verdict"] == "not_quite"
    assert attempt["verdict_source"] == "peeked"
    assert attempt["reason"] == "Because the fake said so."
    assert len(grader.calls) == 1
    assert _outcome(client, attempt["review_id"], "good", i_was_right=True).status_code == 422
    assert _outcome(client, attempt["review_id"], "not_quite").status_code == 200


@pytest.mark.parametrize("blank", ["", "   "])
def test_a_blank_answer_is_i_dont_know(
    client: TestClient, session: Session, use_grader, blank: str
) -> None:
    grader = FakeGrader(correct=True)
    use_grader(grader)
    item_id = _add(client)

    attempt = _answer(client, item_id, blank)

    assert attempt["verdict"] == "not_quite"
    assert attempt["verdict_source"] == "skipped"
    assert attempt["target_answer"] == ITEM["answer"]
    assert grader.calls == []
    assert _outcome(client, attempt["review_id"], "good", i_was_right=True).status_code == 422
    outcome = _outcome(client, attempt["review_id"], "not_quite")
    assert outcome.json()["interval_days"] == 1
