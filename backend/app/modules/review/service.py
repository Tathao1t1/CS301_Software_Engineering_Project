"""The review loop: due list, submitting an answer, recording the outcome.

Item text comes from Courses & Content through its interface; this module never reads
the items tables. Callers commit.
"""

import uuid
from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta, timezone
from typing import Literal

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.modules import courses
from app.modules.review import sm2
from app.modules.review.grading import Grader, GraderUnavailable, is_exact_match
from app.modules.review.models import ReviewLog, ReviewState

Verdict = Literal["correct", "not_quite"]
VerdictSource = Literal["exact_match", "grader", "self_marked", "peeked", "skipped"]
Result = Literal["hard", "good", "easy", "not_quite"]

_QUALITY: dict[str, int] = {
    "not_quite": sm2.QUALITY_NOT_QUITE,
    "hard": sm2.QUALITY_HARD,
    "good": sm2.QUALITY_GOOD,
    "easy": sm2.QUALITY_EASY,
}

# Vietnam has no daylight saving time, so a fixed offset is exact (D48).
_VIETNAM = timezone(timedelta(hours=7))


def vietnam_today() -> date:
    return datetime.now(_VIETNAM).date()


class ItemNotDue(Exception):
    """Only due items can be reviewed (D49)."""


class ReviewNotFound(Exception):
    """No such attempt for this learner."""


class OutcomeAlreadyRecorded(Exception):
    """The attempt was completed before, or the item was rescheduled since it was made."""


class InvalidOutcome(Exception):
    """The button pressed does not fit the verdict, e.g. a rating on Not quite without override."""


@dataclass(frozen=True)
class DueItem:
    item_id: uuid.UUID
    format: str
    question: str
    topic_id: uuid.UUID | None
    due_on: date
    # Never reviewed: due from the day it entered the set (D47).
    is_new: bool


@dataclass(frozen=True)
class Attempt:
    review_id: uuid.UUID
    # Empty when the grader is unavailable and the learner must mark their own answer (D31).
    verdict: Verdict | None
    verdict_source: VerdictSource
    reason: str | None
    target_answer: str


@dataclass(frozen=True)
class Outcome:
    due_on: date
    interval_days: int


def _due_on(item: courses.SetItem, state: ReviewState | None) -> date:
    if state is not None:
        return state.due_on
    return item.added_at.astimezone(_VIETNAM).date()


def due_items(session: Session, user_id: uuid.UUID, *, today: date | None = None) -> list[DueItem]:
    """The learner's due items, oldest due date first (D25, D49)."""
    today = today or vietnam_today()
    items = courses.list_set_items(session, user_id)
    states = {
        state.learner_item_id: state
        for state in session.scalars(select(ReviewState).where(ReviewState.user_id == user_id))
    }
    due = []
    for item in items:
        state = states.get(item.learner_item_id)
        due_on = _due_on(item, state)
        if due_on <= today:
            due.append(
                (
                    (due_on, item.added_at),
                    DueItem(
                        item_id=item.id,
                        format=item.format,
                        question=item.question,
                        topic_id=item.topic_id,
                        due_on=due_on,
                        is_new=state is None,
                    ),
                )
            )
    return [entry for _, entry in sorted(due, key=lambda pair: pair[0])]


def submit_answer(
    session: Session,
    user_id: uuid.UUID,
    item_id: uuid.UUID,
    typed_answer: str,
    grader: Grader,
    *,
    peeked: bool = False,
    today: date | None = None,
) -> Attempt:
    """Decide the verdict for a typed answer and log a pending attempt.

    `peeked` means the learner looked at the answer first (D58). On a new item that is
    studying and grading goes on as usual; on an item reviewed before it is Not quite, so
    the item comes back tomorrow, and the grader is not asked. A blank answer means
    "I don't know" (D59): Not quite, without asking the grader.

    The schedule is not changed here; that happens in `record_outcome` (D50).
    Raises courses.ItemNotInSet or ItemNotDue.
    """
    today = today or vietnam_today()
    item = courses.get_set_item(session, user_id, item_id)
    state = session.get(ReviewState, item.learner_item_id)
    if _due_on(item, state) > today:
        raise ItemNotDue

    verdict: Verdict | None
    source: VerdictSource
    reason: str | None = None
    model: str | None = None
    if peeked and state is not None:
        verdict, source = "not_quite", "peeked"
    elif not typed_answer.strip():
        verdict, source = "not_quite", "skipped"
    elif is_exact_match(typed_answer, item.answer):
        verdict, source = "correct", "exact_match"
    else:
        try:
            graded = grader.grade(
                question=item.question,
                target=item.answer,
                answer=typed_answer,
                quote=item.source_quote,
            )
        except GraderUnavailable:
            verdict, source = None, "self_marked"
        else:
            verdict, source = ("correct" if graded.correct else "not_quite"), "grader"
            reason = graded.reason
            model = graded.model

    entry = ReviewLog(
        learner_item_id=item.learner_item_id,
        user_id=user_id,
        typed_answer=typed_answer,
        verdict=verdict,
        verdict_source=source,
        grader_reason=reason,
        grader_model=model,
        peeked=peeked,
        ease_factor_before=state.ease_factor if state else sm2.NEW_ITEM.ease_factor,
        interval_days_before=state.interval_days if state else sm2.NEW_ITEM.interval_days,
    )
    session.add(entry)
    session.flush()
    return Attempt(
        review_id=entry.id,
        verdict=verdict,
        verdict_source=source,
        reason=reason,
        target_answer=item.answer,
    )


def record_outcome(
    session: Session,
    user_id: uuid.UUID,
    review_id: uuid.UUID,
    *,
    result: Result,
    i_was_right: bool = False,
    today: date | None = None,
) -> Outcome:
    """Complete an attempt and reschedule the item with SM-2 (D23, D50).

    `result` is the button pressed: Hard / Good / Easy, or Not quite ("Continue", or
    "I was wrong" when self-marking). `i_was_right` overrides a grader's Not quite and
    must come with a rating.
    """
    today = today or vietnam_today()
    entry = session.scalar(
        select(ReviewLog).where(ReviewLog.id == review_id, ReviewLog.user_id == user_id)
    )
    if entry is None:
        raise ReviewNotFound
    state = session.get(ReviewState, entry.learner_item_id)
    # A state due in the future means another attempt on this item was recorded meanwhile.
    if entry.completed_at is not None or (state is not None and state.due_on > today):
        raise OutcomeAlreadyRecorded

    rated = result != "not_quite"
    if entry.verdict_source in ("peeked", "skipped"):
        # Looking at a reviewed item's answer first (D58) or answering "I don't know" (D59)
        # is Not quite, with no override.
        if rated or i_was_right:
            raise InvalidOutcome
    elif entry.verdict is None:
        # Self-marked (D31): a rating means "I was right", Not quite means "I was wrong".
        if i_was_right:
            raise InvalidOutcome
        entry.verdict = "correct" if rated else "not_quite"
    elif entry.verdict == "correct":
        if not rated or i_was_right:
            raise InvalidOutcome
    else:  # the grader said Not quite
        if rated != i_was_right:
            raise InvalidOutcome
        entry.overridden = i_was_right

    quality = _QUALITY[result]
    before = (
        sm2.Schedule(state.ease_factor, state.interval_days, state.repetitions)
        if state
        else sm2.NEW_ITEM
    )
    after = sm2.next_schedule(before, quality)
    due_on = today + timedelta(days=after.interval_days)

    if state is None:
        state = ReviewState(learner_item_id=entry.learner_item_id, user_id=user_id)
        session.add(state)
    state.ease_factor = after.ease_factor
    state.interval_days = after.interval_days
    state.repetitions = after.repetitions
    state.due_on = due_on
    state.updated_at = func.now()

    entry.rating = result if rated else None
    entry.quality = quality
    entry.ease_factor_after = after.ease_factor
    entry.interval_days_after = after.interval_days
    entry.completed_at = datetime.now(UTC)
    session.flush()
    return Outcome(due_on=due_on, interval_days=after.interval_days)
