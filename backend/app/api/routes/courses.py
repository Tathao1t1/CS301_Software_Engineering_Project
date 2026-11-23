import uuid

from fastapi import APIRouter, HTTPException, status
from pydantic import BaseModel, ConfigDict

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
