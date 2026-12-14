"""The review loop: due list, grading an answer, scheduling the next review.

Item text comes from Courses & Content through its interface; this module never reads
the items tables. Callers commit.
"""

import logging
import uuid
from collections.abc import Collection
from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta, timezone
from typing import Literal

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.modules import courses
from app.modules.review import sm2
from app.modules.review.grading import (
    Grader,
    GraderUnavailable,
    is_exact_match,
    is_same_list,
)
from app.modules.review.models import ReviewLog, ReviewState

logger = logging.getLogger(__name__)

Verdict = Literal["correct", "not_quite"]
VerdictSource = Literal["exact_match", "grader", "self_marked", "peeked", "skipped"]
# The button the learner presses after the verdict.
Button = Literal["hard", "good", "easy", "not_quite"]

_QUALITY_FOR_BUTTON: dict[str, int] = {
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
class MemoryLevelCount:
    """How many reviewed items in one topic sit at one memory level (D76)."""

    topic_id: uuid.UUID | None
    level: int
    count: int


@dataclass(frozen=True)
class UpcomingReviews:
    """How many reviewed items in one topic fall due on one future day."""

    due_on: date
    topic_id: uuid.UUID | None
    count: int


@dataclass(frozen=True)
class GradedAttempt:
    review_id: uuid.UUID
    # Empty when the grader is unavailable and the learner must mark their own answer (D31).
    verdict: Verdict | None
    verdict_source: VerdictSource
    reason: str | None
    target_answer: str
    # Shown with the target, never graded (e.g. pinyin, D68).
    answer_note: str | None
    # Word cards: an example sentence, shown with the target.
    example: courses.Example | None = None
    meaning: courses.Meaning | None = None


@dataclass(frozen=True)
class NextReview:
    due_on: date
    interval_days: int


def _due_on(item: courses.SetItem, review_state: ReviewState | None) -> date:
    if review_state is not None:
        return review_state.due_on
    return item.added_at.astimezone(_VIETNAM).date()


def due_items(session: Session, user_id: uuid.UUID, *, today: date | None = None) -> list[DueItem]:
    """The learner's due items, oldest due date first (D25, D49)."""
    today = today or vietnam_today()
    set_items = courses.list_set_items(session, user_id)
    review_states = {
        review_state.learner_item_id: review_state
        for review_state in session.scalars(
            select(ReviewState).where(ReviewState.user_id == user_id)
        )
    }
    due_with_sort_keys = []
    for item in set_items:
        review_state = review_states.get(item.learner_item_id)
        due_on = _due_on(item, review_state)
        if due_on <= today:
            due_with_sort_keys.append(
                (
                    (due_on, item.added_at),
                    DueItem(
                        item_id=item.id,
                        format=item.format,
                        question=item.question,
                        topic_id=item.topic_id,
                        due_on=due_on,
                        is_new=review_state is None,
                    ),
                )
            )
    return [due_item for _, due_item in sorted(due_with_sort_keys, key=lambda pair: pair[0])]


def upcoming_reviews(
    session: Session, user_id: uuid.UUID, *, today: date | None = None
) -> list[UpcomingReviews]:
    """The learner's next review days after today, counted per topic, soonest first.

    Only items with an outcome have a schedule; new items wait to be learned (D69).
    """
    today = today or vietnam_today()
    topic_of = {
        item.learner_item_id: item.topic_id for item in courses.list_set_items(session, user_id)
    }
    counts: dict[tuple[date, uuid.UUID | None], int] = {}
    for review_state in session.scalars(
        select(ReviewState).where(ReviewState.user_id == user_id, ReviewState.due_on > today)
    ):
        if review_state.learner_item_id not in topic_of:
            continue
        key = (review_state.due_on, topic_of[review_state.learner_item_id])
        counts[key] = counts.get(key, 0) + 1
    return [
        UpcomingReviews(due_on=due_on, topic_id=topic_id, count=count)
        for (due_on, topic_id), count in sorted(counts.items(), key=lambda pair: (pair[0][0], str(pair[0][1])))
    ]


def memory_levels(session: Session, user_id: uuid.UUID) -> list[MemoryLevelCount]:
    """The learner's reviewed items counted per topic and memory level (D76).

    Only the learner's own schedule is read (D4); new items have no level until learned (D69).
    """
    topic_of = {
        item.learner_item_id: item.topic_id for item in courses.list_set_items(session, user_id)
    }
    counts: dict[tuple[uuid.UUID | None, int], int] = {}
    for review_state in session.scalars(select(ReviewState).where(ReviewState.user_id == user_id)):
        if review_state.learner_item_id not in topic_of:
            continue
        level = sm2.memory_level(
            sm2.Schedule(
                ease_factor=review_state.ease_factor,
                interval_days=review_state.interval_days,
                repetitions=review_state.repetitions,
            )
        )
        key = (topic_of[review_state.learner_item_id], level)
        counts[key] = counts.get(key, 0) + 1
    return [
        MemoryLevelCount(topic_id=topic_id, level=level, count=count)
        for (topic_id, level), count in sorted(counts.items(), key=lambda pair: (str(pair[0][0]), pair[0][1]))
    ]


def new_item_ids(session: Session, user_id: uuid.UUID) -> set[uuid.UUID]:
    """Items in the learner's set never given an outcome: learned, not reviewed (D47, D69)."""
    reviewed = set(
        session.scalars(select(ReviewState.learner_item_id).where(ReviewState.user_id == user_id))
    )
    return {
        item.id
        for item in courses.list_set_items(session, user_id)
        if item.learner_item_id not in reviewed
    }


def grade_answer(
    session: Session,
    user_id: uuid.UUID,
    item_id: uuid.UUID,
    typed_answer: str,
    grader: Grader,
    *,
    peeked: bool = False,
    today: date | None = None,
) -> GradedAttempt:
    """Grade a typed answer and log the attempt, waiting for the learner's button.

    `peeked` means the learner looked at the answer first (D58). The answer is graded as
    usual so the learner sees whether it was right (D67), but on an item reviewed before the
    source becomes `peeked` and only Not quite can be recorded, so it comes back tomorrow.
    A blank answer means "I don't know" (D59): Not quite, without asking the grader.

    The schedule is not changed here; that happens in `schedule_next_review` (D50).
    Raises courses.ItemNotInSet or ItemNotDue.
    """
    today = today or vietnam_today()
    item = courses.get_set_item(session, user_id, item_id)
    review_state = session.get(ReviewState, item.learner_item_id)
    if _due_on(item, review_state) > today:
        raise ItemNotDue

    verdict: Verdict | None
    verdict_source: VerdictSource
    grader_reason: str | None = None
    grader_model: str | None = None
    grader_error: str | None = None
    if not typed_answer.strip():
        verdict, verdict_source = "not_quite", "skipped"
    elif is_exact_match(typed_answer, item.answer) or is_same_list(
        typed_answer, item.answer, item.question
    ):
        verdict, verdict_source = "correct", "exact_match"
    else:
        try:
            grader_verdict = grader.grade(
                question=item.question,
                target=item.answer,
                answer=typed_answer,
                quote=item.source_quote,
            )
        except GraderUnavailable as error:
            verdict, verdict_source = None, "self_marked"
            grader_error = (str(error) or type(error).__name__)[:500]
            logger.warning("Grader unavailable, learner self-marks: %s", grader_error)
        else:
            verdict = "correct" if grader_verdict.correct else "not_quite"
            verdict_source = "grader"
            grader_reason = grader_verdict.reason
            grader_model = grader_verdict.model
    if peeked and review_state is not None:  # shown as graded, scheduled as Not quite (D58, D67)
        verdict_source = "peeked"

    log_row = ReviewLog(
        learner_item_id=item.learner_item_id,
        user_id=user_id,
        typed_answer=typed_answer,
        verdict=verdict,
        verdict_source=verdict_source,
        grader_reason=grader_reason,
        grader_model=grader_model,
        grader_error=grader_error,
        peeked=peeked,
        ease_factor_before=(
            review_state.ease_factor if review_state else sm2.NEW_ITEM.ease_factor
        ),
        interval_days_before=(
            review_state.interval_days if review_state else sm2.NEW_ITEM.interval_days
        ),
    )
    session.add(log_row)
    session.flush()
    return GradedAttempt(
        review_id=log_row.id,
        verdict=verdict,
        verdict_source=verdict_source,
        reason=grader_reason,
        target_answer=item.answer,
        answer_note=item.answer_note,
        example=item.example,
        meaning=item.meaning,
    )


def schedule_next_review(
    session: Session,
    user_id: uuid.UUID,
    review_id: uuid.UUID,
    *,
    button: Button,
    i_was_right: bool = False,
    today: date | None = None,
) -> NextReview:
    """Complete an attempt with the button pressed and reschedule the item with SM-2 (D23, D50).

    `button` is Hard / Good / Easy, or Not quite ("Continue", or "I was wrong" when
    self-marking). `i_was_right` overrides a grader's Not quite and must come with a rating.
    """
    today = today or vietnam_today()
    log_row = session.scalar(
        select(ReviewLog).where(ReviewLog.id == review_id, ReviewLog.user_id == user_id)
    )
    if log_row is None:
        raise ReviewNotFound
    review_state = session.get(ReviewState, log_row.learner_item_id)
    # A state due in the future means another attempt on this item was recorded meanwhile.
    if log_row.completed_at is not None or (
        review_state is not None and review_state.due_on > today
    ):
        raise OutcomeAlreadyRecorded

    gave_rating = button != "not_quite"
    if log_row.verdict_source in ("peeked", "skipped"):
        # Looking at a reviewed item's answer first (D58, D67), whatever the verdict shown, or
        # answering "I don't know" (D59) is Not quite, with no override.
        if gave_rating or i_was_right:
            raise InvalidOutcome
    elif log_row.verdict is None:
        # Self-marked (D31): a rating means "I was right", Not quite means "I was wrong".
        if i_was_right:
            raise InvalidOutcome
        log_row.verdict = "correct" if gave_rating else "not_quite"
    elif log_row.verdict == "correct":
        if not gave_rating or i_was_right:
            raise InvalidOutcome
    else:  # the grader said Not quite
        if gave_rating != i_was_right:
            raise InvalidOutcome
        log_row.overridden = i_was_right

    quality = _QUALITY_FOR_BUTTON[button]
    old_schedule = (
        sm2.Schedule(review_state.ease_factor, review_state.interval_days, review_state.repetitions)
        if review_state
        else sm2.NEW_ITEM
    )
    new_schedule = sm2.next_schedule(old_schedule, quality)
    next_due_on = today + timedelta(days=new_schedule.interval_days)

    if review_state is None:
        review_state = ReviewState(learner_item_id=log_row.learner_item_id, user_id=user_id)
        session.add(review_state)
    review_state.ease_factor = new_schedule.ease_factor
    review_state.interval_days = new_schedule.interval_days
    review_state.repetitions = new_schedule.repetitions
    review_state.due_on = next_due_on
    review_state.updated_at = func.now()

    log_row.rating = button if gave_rating else None
    log_row.quality = quality
    log_row.ease_factor_after = new_schedule.ease_factor
    log_row.interval_days_after = new_schedule.interval_days
    log_row.completed_at = datetime.now(UTC)
    session.flush()
    return NextReview(due_on=next_due_on, interval_days=new_schedule.interval_days)


def reviewed_learner_items(
    session: Session, learner_item_ids: Collection[uuid.UUID]
) -> set[uuid.UUID]:
    """Which of these set entries have been learnt: reviewed at least once, so they have a
    review state. Says nothing about how well (D3, D4); the pool turns it into counts of at
    least MIN_COHORT learners for its Popular ranking (D83)."""
    if not learner_item_ids:
        return set()
    return set(
        session.scalars(
            select(ReviewState.learner_item_id).where(
                ReviewState.learner_item_id.in_(list(learner_item_ids))
            )
        )
    )
