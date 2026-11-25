import uuid
from typing import Any

from fastapi import APIRouter, HTTPException, status
from pydantic import BaseModel, ConfigDict, Field

from app.api.deps import CurrentUser, DbSession
from app.modules import courses

router = APIRouter(tags=["courses"])


class CourseTopic(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    name: str
    position: int
    is_general_review: bool
    slide_item_count: int
    started: bool
    has_journey: bool


class Course(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    university_code: str
    course_code: str
    name: str
    topics: list[CourseTopic]


@router.get("/courses")
def list_courses(session: DbSession, user: CurrentUser) -> list[Course]:
    """Courses and their topics, for choosing where a new item goes (D56).

    Every seeded course for now; only the learner's own courses once join course exists.
    """
    return [Course.model_validate(course) for course in courses.list_courses(session, user.id)]


class TopicStarted(BaseModel):
    added: int


@router.post("/topics/{topic_id}/start")
def start_topic(topic_id: uuid.UUID, session: DbSession, user: CurrentUser) -> TopicStarted:
    """Start a topic: its slide-derived items join the learner's set, due today (D47)."""
    try:
        added = courses.start_topic(session, user.id, topic_id)
    except courses.TopicNotFound:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Topic not found.") from None
    session.commit()
    return TopicStarted(added=added)


class StudyItem(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    format: courses.ItemFormat
    question: str
    answer: str
    source_document: str | None
    source_slide: int | None
    source_quote: str | None
    is_own: bool


class TopicStudy(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    topic_id: uuid.UUID
    topic_name: str
    course_code: str
    course_name: str
    items: list[StudyItem]


@router.get("/topics/{topic_id}/study")
def study_topic(topic_id: uuid.UUID, session: DbSession, user: CurrentUser) -> TopicStudy:
    """A topic's questions with their answers, to study before review (D63).

    Slide-derived items and the learner's own items in the topic; no review state (D4).
    """
    try:
        topic = courses.study_topic(session, user.id, topic_id)
    except courses.TopicNotFound:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Topic not found.") from None
    return TopicStudy.model_validate(topic)


# --- Learning journeys (D64) ---------------------------------------------------------------
# Cards are shown whole by the frontend; their fields depend on the kind, so they are typed
# loosely here and described in `app/modules/generator/journey.py`.


class JourneyStop(BaseModel):
    question: str
    title: str
    cards: list[dict[str, Any]]


class Journey(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    topic_id: uuid.UUID
    title: str
    overview: str
    stops: list[JourneyStop]
    takeaways: list[dict[str, Any]]
    cheat_sheet: list[dict[str, Any]]
    completed_stops: list[int]
    current_stop: int


class JourneyProgress(BaseModel):
    completed_stops: list[int] = Field(max_length=50)
    # Equal to the number of stops at the finish.
    current_stop: int


@router.get("/topics/{topic_id}/journey")
def get_journey(topic_id: uuid.UUID, session: DbSession, user: CurrentUser) -> Journey:
    """A topic's learning journey with the learner's progress through it."""
    try:
        journey = courses.get_journey(session, user.id, topic_id)
    except courses.JourneyNotFound:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No journey for this topic yet.") from None
    return Journey.model_validate(journey)


@router.put("/topics/{topic_id}/journey/progress", status_code=status.HTTP_204_NO_CONTENT)
def save_journey_progress(
    topic_id: uuid.UUID, body: JourneyProgress, session: DbSession, user: CurrentUser
) -> None:
    """Record the stops the learner has finished and where they are in the journey."""
    try:
        courses.save_progress(
            session,
            user.id,
            topic_id,
            completed_stops=body.completed_stops,
            current_stop=body.current_stop,
        )
    except courses.JourneyNotFound:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No journey for this topic yet.") from None
    except courses.InvalidProgress:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT, "That stop is not in this journey."
        ) from None
    session.commit()
