import uuid
from pathlib import Path
from typing import Any
from urllib.parse import quote

from fastapi import APIRouter, HTTPException, status
from fastapi.responses import FileResponse
from pydantic import BaseModel, ConfigDict, Field

from app.api.deps import CurrentUser, DbSession
from app.api.examples import Example, Meaning
from app.config import settings
from app.modules import courses, pool, review

# Rendered pages live in this folder of each course's slides (D71); nothing else is served.
PAGES_DIR_NAME = ".pages"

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
    kind: courses.CourseKind
    topics: list[CourseTopic]
    # The language this learner reads the questions in, and the languages on offer (D77).
    language: courses.Language
    languages: list[courses.Language]


@router.get("/courses")
def list_courses(session: DbSession, user: CurrentUser) -> list[Course]:
    """The courses the learner has joined, with their topics (D74): for the Courses screen and
    for choosing where a new item goes (D56)."""
    return [Course.model_validate(course) for course in courses.list_courses(session, user.id)]


class JoinRequest(BaseModel):
    university_code: str = Field(min_length=1, max_length=20)
    # Self-declared and never returned or shown (D20, D43).
    student_id: str = Field(min_length=1, max_length=courses.MAX_STUDENT_ID_CHARS)
    course_code: str = Field(min_length=1, max_length=20)


class Joined(BaseModel):
    course: Course
    already_joined: bool


def _joined(session: DbSession, user: CurrentUser, result: courses.JoinedCourse) -> Joined:
    course = next(c for c in courses.list_courses(session, user.id) if c.id == result.course_id)
    return Joined(course=Course.model_validate(course), already_joined=result.already_joined)


@router.post("/courses/join")
def join_course(body: JoinRequest, session: DbSession, user: CurrentUser) -> Joined:
    """Join a university course with its university code, the student ID and the course code
    (UC2, D24). Joining a course again returns it unchanged."""
    try:
        result = courses.join_course(
            session,
            user.id,
            university_code=body.university_code,
            course_code=body.course_code,
            student_id=body.student_id,
        )
    except courses.InvalidStudentId:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Enter your student ID.") from None
    except courses.UnknownUniversity as error:
        raise HTTPException(
            status.HTTP_404_NOT_FOUND,
            f"University code “{error}” is unknown. Check it, for example FUV.",
        ) from None
    except courses.UnknownCourse as error:
        raise HTTPException(
            status.HTTP_404_NOT_FOUND,
            f"Course code “{error}” is unknown at {body.university_code.strip().upper()}.",
        ) from None
    session.commit()
    return _joined(session, user, result)


class PublicCourse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    course_code: str
    name: str
    part_count: int
    word_count: int
    joined: bool
    languages: list[courses.Language]


class Library(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    university_courses: int
    course_questions: int
    word_lists: int
    words: int


@router.get("/library")
def library(session: DbSession) -> Library:
    """What anyone can study, for the sign-in page: catalogue counts only, so no sign-in needed (D81)."""
    return Library.model_validate(courses.library_summary(session))


@router.get("/courses/public")
def public_courses(session: DbSession, user: CurrentUser) -> list[PublicCourse]:
    """Public word lists anyone can join without codes (D20, D68)."""
    return [PublicCourse.model_validate(c) for c in courses.public_courses(session, user.id)]


class PublicJoinRequest(BaseModel):
    # The language to read the questions in (D77); joining again keeps the one chosen before.
    language: courses.Language = "en"


@router.post("/courses/{course_id}/join")
def join_public_course(
    course_id: uuid.UUID,
    session: DbSession,
    user: CurrentUser,
    body: PublicJoinRequest | None = None,
) -> Joined:
    """Join a public word list. University courses are joined with their codes instead."""
    language = body.language if body else "en"
    try:
        result = courses.join_public_course(session, user.id, course_id, language=language)
    except courses.CourseNotFound:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No public course with this ID.") from None
    except courses.LanguageNotAvailable:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT, "This course has no questions in that language."
        ) from None
    session.commit()
    return _joined(session, user, result)


class LanguageChoice(BaseModel):
    language: courses.Language


@router.put("/courses/{course_id}/language")
def set_course_language(
    course_id: uuid.UUID, body: LanguageChoice, session: DbSession, user: CurrentUser
) -> Course:
    """Read a joined course's questions in English or Vietnamese (D77). Progress is kept."""
    try:
        courses.set_course_language(session, user.id, course_id, body.language)
    except courses.CourseNotJoined:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "You have not joined this course.") from None
    except courses.LanguageNotAvailable:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT, "This course has no questions in that language."
        ) from None
    session.commit()
    course = next(c for c in courses.list_courses(session, user.id) if c.id == course_id)
    return Course.model_validate(course)


@router.post("/courses/{course_id}/leave", status_code=status.HTTP_204_NO_CONTENT)
def leave_course(course_id: uuid.UUID, session: DbSession, user: CurrentUser) -> None:
    """Leave a joined course (D90): it disappears from Courses, Home, Review and My questions,
    and the learner stops sharing its questions in the pool. Progress is kept for rejoining."""
    try:
        courses.leave_course(session, user.id, course_id)
    except courses.CourseNotJoined:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "You have not joined this course.") from None
    pool.stop_sharing(session, user.id, course_id)
    session.commit()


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
    answer_note: str | None
    source_document: str | None
    source_slide: int | None
    source_quote: str | None
    is_own: bool
    example: Example | None = None
    meaning: Meaning | None = None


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
    # Why the question matters (D66); empty in journeys loaded before it existed.
    hook: str = ""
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
    result = Journey.model_validate(journey)
    # The Study page shows each card's slide beside it (D91), as learn sessions do (D71).
    for stop in result.stops:
        stop.cards = _cards_with_slides(stop.cards)
    return result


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


class LearnItem(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    format: courses.ItemFormat
    question: str
    answer: str
    answer_note: str | None
    source_document: str | None
    source_slide: int | None
    source_quote: str | None
    gap: dict[str, Any] | None
    key_terms: list[str]
    choices: list[str]
    # {"url", "boxes", "terms"} when slides are shown (D71, D85); boxes are fractions of the page.
    slide: dict[str, Any] | None
    is_own: bool
    example: Example | None = None
    meaning: Meaning | None = None


class LearnStop(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    title: str
    question: str | None
    hook: str | None
    cards: list[dict[str, Any]]
    item_count: int
    # Only the learner's new items: the ones still to learn (D70).
    items: list[LearnItem]


class LearnPlan(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    topic_id: uuid.UUID
    topic_name: str
    course_code: str
    course_kind: courses.CourseKind
    stops: list[LearnStop]


SLIDE_URL = "/api/slides/"


def _page_count(folder: Path) -> int | None:
    """How many pages a rendered document has, when all of them are rendered (pages 1..n, by
    the generator's `pages` command); None when only the cited pages are, so the app offers no
    stepping through it."""
    numbers = {int(p.stem) for p in folder.glob("*.jpg") if p.stem.isdigit()}
    return len(numbers) if numbers and numbers == set(range(1, len(numbers) + 1)) else None


def _shown_slide(slide: dict[str, Any] | None) -> dict[str, Any] | None:
    """A rendered slide as the app fetches it, or nothing when slides are not shown (D71)."""
    if not slide or not settings.show_slides:
        return None
    image = Path(slide["image"])
    return {
        "url": SLIDE_URL + quote(slide["image"]),
        "boxes": slide.get("boxes", []),
        # The key terms inside the quote (D85), marked more strongly than the sentence.
        "terms": slide.get("terms", []),
        # The page and the document's page count, so the learner can step to the pages around
        # it (D92); pages is None until every page of the document is rendered.
        "page": int(image.stem) if image.stem.isdigit() else None,
        "pages": _page_count(Path(settings.slides_dir) / image.parent),
    }


def _cards_with_slides(cards: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Journey cards whose cite also carries the slide as the app fetches it (D71, D91)."""
    return [
        {**card, "cite": {**card["cite"], "slide": _shown_slide(card["cite"])}}
        if card.get("cite") and card["cite"].get("image")
        else card
        for card in cards
    ]


@router.get("/topics/{topic_id}/learn")
def learn_topic(topic_id: uuid.UUID, session: DbSession, user: CurrentUser) -> LearnPlan:
    """The topic's learn stops with the learner's new items and what each step needs (D70)."""
    try:
        plan = courses.learn_plan(session, user.id, topic_id, review.new_item_ids(session, user.id))
    except courses.TopicNotFound:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Topic not found.") from None
    result = LearnPlan.model_validate(plan)
    for stop in result.stops:
        for item in stop.items:
            item.slide = _shown_slide(item.slide)
        stop.cards = _cards_with_slides(stop.cards)
    return result


@router.get("/slides/{path:path}", response_class=FileResponse)
def slide_image(path: str, user: CurrentUser) -> FileResponse:
    """A rendered slide page (D71), for signed-in learners while slides are shown."""
    root = Path(settings.slides_dir).resolve()
    target = (root / path).resolve()
    if (
        not settings.show_slides
        or not target.is_relative_to(root)
        or PAGES_DIR_NAME not in target.relative_to(root).parts
        or target.suffix != ".jpg"
        or not target.is_file()
    ):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Slide not found.")
    return FileResponse(target, media_type="image/jpeg", headers={"Cache-Control": "private, max-age=86400"})
