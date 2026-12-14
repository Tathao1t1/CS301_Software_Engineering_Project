import uuid
from datetime import date
from functools import cache
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, ConfigDict, Field

from app.api.deps import CurrentUser, DbSession
from app.api.examples import Example, Meaning
from app.config import settings
from app.modules import courses, review

router = APIRouter(tags=["reviews"])


@cache
def get_grader() -> review.Grader:
    """The answer grader: Gemini when a key is configured, otherwise self-marking (D31).

    Cached so every request shares one Gemini client.
    """
    if settings.gemini_api_key:
        return review.GeminiGrader(settings.gemini_api_key, settings.gemini_grading_model)
    return review.NoGrader()


GraderDep = Annotated[review.Grader, Depends(get_grader)]


class DueItem(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    item_id: uuid.UUID
    format: courses.ItemFormat
    question: str
    topic_id: uuid.UUID | None
    due_on: date
    is_new: bool


class UpcomingReviews(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    due_on: date
    topic_id: uuid.UUID | None
    count: int


class MemoryLevelCount(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    topic_id: uuid.UUID | None
    level: int = Field(ge=1, le=6)
    count: int


class AnswerSubmission(BaseModel):
    item_id: uuid.UUID
    # Blank means "I don't know": Not quite without asking the grader (D59).
    answer: str = Field(max_length=2000)
    # The learner looked at the answer first (D58): Not quite on an item reviewed before.
    peeked: bool = False


class GradedAttempt(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    review_id: uuid.UUID
    # Null means the grader was unavailable: show the target and let the learner self-mark.
    verdict: review.Verdict | None
    verdict_source: review.VerdictSource
    reason: str | None
    target_answer: str
    answer_note: str | None
    example: Example | None = None
    meaning: Meaning | None = None


class OutcomeSubmission(BaseModel):
    # Kept as "result" in the API so existing clients keep working.
    result: review.Button
    i_was_right: bool = False


class NextReview(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    due_on: date
    interval_days: int


@router.get("/reviews/due")
def list_due(session: DbSession, user: CurrentUser) -> list[DueItem]:
    """The learner's due items, oldest due date first. Answers are not included."""
    return [DueItem.model_validate(item) for item in review.due_items(session, user.id)]


@router.get("/reviews/upcoming")
def list_upcoming(session: DbSession, user: CurrentUser) -> list[UpcomingReviews]:
    """The learner's next review days after today, counted per topic, soonest first."""
    return [
        UpcomingReviews.model_validate(entry)
        for entry in review.upcoming_reviews(session, user.id)
    ]


@router.get("/reviews/levels")
def list_memory_levels(session: DbSession, user: CurrentUser) -> list[MemoryLevelCount]:
    """The learner's own reviewed items counted per topic and memory level 1–6 (D76)."""
    return [
        MemoryLevelCount.model_validate(entry)
        for entry in review.memory_levels(session, user.id)
    ]


@router.post("/reviews", status_code=status.HTTP_201_CREATED)
def grade_answer(
    body: AnswerSubmission, session: DbSession, user: CurrentUser, grader: GraderDep
) -> GradedAttempt:
    """Grade a typed answer. The schedule changes only when the learner presses a button."""
    try:
        attempt = review.grade_answer(
            session, user.id, body.item_id, body.answer, grader, peeked=body.peeked
        )
    except courses.ItemNotInSet:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Item not found in your set.") from None
    except review.ItemNotDue:
        raise HTTPException(status.HTTP_409_CONFLICT, "This item is not due yet.") from None
    session.commit()
    return GradedAttempt.model_validate(attempt)


@router.post("/reviews/{review_id}/outcome")
def schedule_next_review(
    review_id: uuid.UUID, body: OutcomeSubmission, session: DbSession, user: CurrentUser
) -> NextReview:
    """Record the button the learner pressed and reschedule the item."""
    try:
        next_review = review.schedule_next_review(
            session, user.id, review_id, button=body.result, i_was_right=body.i_was_right
        )
    except review.ReviewNotFound:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Review not found.") from None
    except review.OutcomeAlreadyRecorded:
        raise HTTPException(
            status.HTTP_409_CONFLICT, "This review was already recorded."
        ) from None
    except review.InvalidOutcome:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT, "That choice does not fit the verdict."
        ) from None
    session.commit()
    return NextReview.model_validate(next_review)
