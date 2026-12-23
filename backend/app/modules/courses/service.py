"""Personal items and a learner's set. Callers flush through these functions and commit."""

import uuid
from dataclasses import dataclass, field
from datetime import datetime
from typing import Any, Literal

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.modules.courses.models import (
    Course,
    CourseMember,
    LearnerItem,
    LearnerTopic,
    RevisionItem,
    Topic,
    TopicJourney,
)

ItemFormat = Literal["vocabulary", "exam_concept"]
CourseKind = Literal["course", "word_list"]
# The language a learner reads a course's questions in (D77). Answers never change.
Language = Literal["en", "vi"]
LANGUAGES: tuple[str, ...] = ("en", "vi")

# The topic every course has for questions that fit no single lecture topic (D56).
GENERAL_REVIEW = "General Review"


class ItemNotInSet(Exception):
    """The item does not exist or is not in this learner's set."""


class NotItemAuthor(Exception):
    """The learner has the item in their set but did not write it."""


class CourseNotJoined(Exception):
    """The learner has not joined this course (D74)."""


class LanguageNotAvailable(Exception):
    """The course has no questions in this language (D77)."""


def shown_question(item: RevisionItem, language: str) -> str:
    """The question in the learner's language for the course, else the original (D77)."""
    if language == "vi" and item.question_vi:
        return item.question_vi
    return item.question


@dataclass(frozen=True)
class Example:
    """An example sentence for a word card, with a translation in the learner's language."""

    text: str
    # Pinyin for an HSK sentence.
    reading: str | None
    # In the course's language; Vietnamese readers get English where no Vietnamese exists.
    translation: str | None


def shown_example(item: RevisionItem, language: str) -> Example | None:
    """The card's example sentence with the translation for the learner's language."""
    example = item.example
    if not example or not example.get("text"):
        return None
    # An IELTS sentence is English, so it has no "en": English readers get no translation.
    translation = (example.get("vi") or example.get("en")) if language == "vi" else example.get("en")
    return Example(text=example["text"], reading=example.get("reading"), translation=translation)


@dataclass(frozen=True)
class Meaning:
    """A word card's meaning, shown with the answer: in the learner's language, with the other
    language's meaning beside it when the card has both."""

    text: str
    part_of_speech: str | None
    other_language: str | None
    other_text: str | None


def shown_meaning(item: RevisionItem, language: str) -> Meaning | None:
    """The card's meaning in the learner's language (English where it has no Vietnamese)."""
    meaning = item.meaning
    if not meaning or not meaning.get("en"):
        return None
    if language == "vi" and meaning.get("vi"):
        return Meaning(
            text=meaning["vi"],
            part_of_speech=meaning.get("pos_vi") or meaning.get("pos"),
            other_language="en",
            other_text=meaning["en"],
        )
    return Meaning(
        text=meaning["en"],
        part_of_speech=meaning.get("pos"),
        other_language="vi" if meaning.get("vi") else None,
        other_text=meaning.get("vi"),
    )


def active_member(session: Session, user_id: uuid.UUID, course_id: uuid.UUID) -> CourseMember | None:
    """The learner's membership of the course, or None if they never joined or left it (D90)."""
    member = session.get(CourseMember, (user_id, course_id))
    return member if member is not None and member.left_at is None else None


def course_language(session: Session, user_id: uuid.UUID, course_id: uuid.UUID) -> str:
    member = active_member(session, user_id, course_id)
    return member.language if member is not None else "en"


def languages_by_course(session: Session) -> dict[uuid.UUID, list[str]]:
    """The languages each course's questions can be read in; courses not listed are English only."""
    with_vi = session.scalars(
        select(Topic.course_id)
        .join(RevisionItem, RevisionItem.topic_id == Topic.id)
        .where(RevisionItem.question_vi.is_not(None))
        .distinct()
    )
    return {course_id: ["en", "vi"] for course_id in with_vi}


def set_course_language(
    session: Session, user_id: uuid.UUID, course_id: uuid.UUID, language: str
) -> None:
    """Read a joined course's questions in another language (D77). Schedules are untouched,
    because the cards and their answers stay the same. Raises CourseNotJoined or
    LanguageNotAvailable."""
    member = active_member(session, user_id, course_id)
    if member is None:
        raise CourseNotJoined
    if language not in languages_by_course(session).get(course_id, ["en"]):
        raise LanguageNotAvailable(language)
    member.language = language
    session.flush()


class TopicNotFound(Exception):
    """No such topic (or no topic with this name in this course); run the course seed first."""


@dataclass(frozen=True)
class CourseTopic:
    id: uuid.UUID
    name: str
    position: int
    is_general_review: bool
    # Slide-derived items in the topic (zero for General Review).
    slide_item_count: int
    # Whether this learner has started the topic (D47).
    started: bool
    # Whether a learning journey is loaded for the topic (D64).
    has_journey: bool


@dataclass(frozen=True)
class CourseSummary:
    id: uuid.UUID
    university_code: str
    course_code: str
    name: str
    kind: str
    # In course order; General Review is last.
    topics: list[CourseTopic]
    # The language this learner reads the questions in, and the ones on offer (D77).
    language: str = "en"
    languages: list[str] = field(default_factory=lambda: ["en"])


def list_courses(session: Session, user_id: uuid.UUID) -> list[CourseSummary]:
    """The courses the learner has joined (D74), with their topics: where they start topics
    and add their own items."""
    slide_counts = dict(
        session.execute(
            select(RevisionItem.topic_id, func.count())
            .where(RevisionItem.author_id.is_(None))
            .group_by(RevisionItem.topic_id)
        ).all()
    )
    started = set(
        session.scalars(select(LearnerTopic.topic_id).where(LearnerTopic.user_id == user_id))
    )
    with_journey = set(session.scalars(select(TopicJourney.topic_id)))
    languages = languages_by_course(session)
    rows = session.execute(
        select(Course, Topic, CourseMember.language)
        .join(Topic, Topic.course_id == Course.id)
        .join(CourseMember, CourseMember.course_id == Course.id)
        .where(CourseMember.user_id == user_id, CourseMember.left_at.is_(None))
        .order_by(Course.course_code, Topic.position)
    ).all()
    summaries: dict[uuid.UUID, CourseSummary] = {}
    for course, topic, language in rows:
        summary = summaries.setdefault(
            course.id,
            CourseSummary(
                course.id,
                course.university_code,
                course.course_code,
                course.name,
                course.kind,
                [],
                language,
                languages.get(course.id, ["en"]),
            ),
        )
        summary.topics.append(
            CourseTopic(
                topic.id,
                topic.name,
                topic.position,
                topic.name == GENERAL_REVIEW,
                slide_counts.get(topic.id, 0),
                topic.id in started,
                topic.id in with_journey,
            )
        )
    return list(summaries.values())


def start_topic(session: Session, user_id: uuid.UUID, topic_id: uuid.UUID) -> int:
    """Start a topic: add its slide-derived items to the learner's set, due today (D47).

    Returns how many items were added. Starting happens once; pressing Start again adds
    nothing, so items the learner removed (D46) stay removed. Raises TopicNotFound.
    """
    if session.get(Topic, topic_id) is None:
        raise TopicNotFound
    already = session.scalar(
        select(LearnerTopic.id).where(
            LearnerTopic.user_id == user_id, LearnerTopic.topic_id == topic_id
        )
    )
    if already is not None:
        return 0
    session.add(LearnerTopic(user_id=user_id, topic_id=topic_id))
    in_set = select(LearnerItem.item_id).where(LearnerItem.user_id == user_id)
    item_ids = session.scalars(
        select(RevisionItem.id).where(
            RevisionItem.topic_id == topic_id,
            RevisionItem.author_id.is_(None),
            RevisionItem.id.not_in(in_set),
        )
    ).all()
    session.add_all(LearnerItem(user_id=user_id, item_id=item_id) for item_id in item_ids)
    session.flush()
    return len(item_ids)


@dataclass(frozen=True)
class StudyItem:
    """A question and its answer, shown for study before review (D63)."""

    id: uuid.UUID
    format: str
    question: str
    answer: str
    answer_note: str | None
    # Citation for slide-derived items (D9, D54); empty for the learner's own items.
    source_document: str | None
    source_slide: int | None
    source_quote: str | None
    is_own: bool
    example: Example | None = None
    meaning: Meaning | None = None


@dataclass(frozen=True)
class StudyTopic:
    topic_id: uuid.UUID
    topic_name: str
    course_code: str
    course_name: str
    # Slide-derived items in slide order, then the learner's own items, oldest first.
    items: list[StudyItem]


def study_topic(session: Session, user_id: uuid.UUID, topic_id: uuid.UUID) -> StudyTopic:
    """A topic's questions with their answers, for studying before review (D63).

    The topic's slide-derived items, whether or not the learner has started the topic or
    removed some from their set, followed by the learner's own items in the topic. Nobody
    else's items and no review state (D4). Raises TopicNotFound.
    """
    row = session.execute(
        select(Topic, Course).join(Course, Course.id == Topic.course_id).where(Topic.id == topic_id)
    ).first()
    if row is None:
        raise TopicNotFound
    topic, course = row
    language = course_language(session, user_id, course.id)
    items = session.scalars(
        select(RevisionItem)
        .where(
            RevisionItem.topic_id == topic_id,
            (RevisionItem.author_id.is_(None)) | (RevisionItem.author_id == user_id),
        )
        .order_by(
            RevisionItem.author_id.is_not(None),
            RevisionItem.source_lecture,
            # Within a lecture, the slides before its review material (answer keys, quizzes):
            # the generator's document titles always name lecture slides "slides" (D54).
            RevisionItem.source_document.not_ilike("%slides%"),
            RevisionItem.source_document,
            RevisionItem.source_slide,
            RevisionItem.created_at,
            RevisionItem.question,
        )
    ).all()
    return StudyTopic(
        topic_id=topic.id,
        topic_name=topic.name,
        course_code=course.course_code,
        course_name=course.name,
        items=[
            StudyItem(
                id=item.id,
                format=item.format,
                question=shown_question(item, language),
                answer=item.answer,
                answer_note=item.answer_note,
                source_document=item.source_document,
                source_slide=item.source_slide,
                source_quote=item.source_quote,
                is_own=item.author_id is not None,
                example=shown_example(item, language),
                meaning=shown_meaning(item, language),
            )
            for item in items
        ],
    )


@dataclass(frozen=True)
class SetItem:
    """An item as seen by the learner who has it in their set."""

    id: uuid.UUID
    # The learner's set entry. The Review Engine keys its review state on this.
    learner_item_id: uuid.UUID
    format: str
    question: str
    answer: str
    answer_note: str | None
    topic_id: uuid.UUID
    source_quote: str | None
    is_own: bool
    added_at: datetime
    example: Example | None = None
    meaning: Meaning | None = None


def _to_set_item(item: RevisionItem, link: LearnerItem, language: str | None = "en") -> SetItem:
    return SetItem(
        id=item.id,
        learner_item_id=link.id,
        format=item.format,
        question=shown_question(item, language or "en"),
        answer=item.answer,
        answer_note=item.answer_note,
        topic_id=item.topic_id,
        source_quote=item.source_quote,
        is_own=item.author_id == link.user_id,
        added_at=link.added_at,
        example=shown_example(item, language or "en"),
        meaning=shown_meaning(item, language or "en"),
    )


def _set_rows(user_id: uuid.UUID):
    """The learner's set entries with each item's course language (D77), leaving out courses
    they left (D90). Items in a course never joined are still listed: starting a topic does not
    need membership (D74)."""
    return (
        select(RevisionItem, LearnerItem, CourseMember.language)
        .join(LearnerItem, LearnerItem.item_id == RevisionItem.id)
        .join(Topic, Topic.id == RevisionItem.topic_id)
        .outerjoin(
            CourseMember,
            (CourseMember.course_id == Topic.course_id) & (CourseMember.user_id == user_id),
        )
        .where(LearnerItem.user_id == user_id, CourseMember.left_at.is_(None))
    )


def _find_in_set(
    session: Session, user_id: uuid.UUID, item_id: uuid.UUID
) -> tuple[RevisionItem, LearnerItem, str | None]:
    row = session.execute(_set_rows(user_id).where(RevisionItem.id == item_id)).first()
    if row is None:
        raise ItemNotInSet
    return row.RevisionItem, row.LearnerItem, row.language


def add_personal_item(
    session: Session,
    user_id: uuid.UUID,
    *,
    topic_id: uuid.UUID,
    question: str,
    answer: str,
    format: ItemFormat,
) -> SetItem:
    """Create an item under a course topic or General Review and put it in its author's set
    (UC4, D56). The item stays private to its author. Raises TopicNotFound, also when the
    topic's course is not one the learner has joined (D74)."""
    topic = session.get(Topic, topic_id)
    if topic is None or active_member(session, user_id, topic.course_id) is None:
        raise TopicNotFound
    item = RevisionItem(
        format=format, question=question, answer=answer, author_id=user_id, topic_id=topic_id
    )
    session.add(item)
    session.flush()
    link = LearnerItem(user_id=user_id, item_id=item.id)
    session.add(link)
    session.flush()
    session.refresh(link)
    return _to_set_item(item, link)


def list_set_items(session: Session, user_id: uuid.UUID) -> list[SetItem]:
    """Every item in the learner's set, newest first."""
    rows = session.execute(
        _set_rows(user_id).order_by(LearnerItem.added_at.desc(), LearnerItem.id)
    ).all()
    return [_to_set_item(row.RevisionItem, row.LearnerItem, row.language) for row in rows]


def get_set_item(session: Session, user_id: uuid.UUID, item_id: uuid.UUID) -> SetItem:
    """One item from the learner's set; raises ItemNotInSet if it is not there."""
    return _to_set_item(*_find_in_set(session, user_id, item_id))


def update_own_item(
    session: Session, user_id: uuid.UUID, item_id: uuid.UUID, *, question: str, answer: str
) -> SetItem:
    """Edit the question and answer of an item the learner wrote. The schedule is kept (D46)."""
    item, link, language = _find_in_set(session, user_id, item_id)
    if item.author_id != user_id:
        raise NotItemAuthor
    item.question = question
    item.answer = answer
    item.updated_at = func.now()
    session.flush()
    session.refresh(item)
    return _to_set_item(item, link, language)


def remove_from_set(session: Session, user_id: uuid.UUID, item_id: uuid.UUID) -> None:
    """Take an item out of the learner's set (D46).

    A personal item that nobody else has in their set is deleted with it; a course item,
    or one another learner still uses, stays.
    """
    item, link, _ = _find_in_set(session, user_id, item_id)
    session.delete(link)
    session.flush()
    still_used = session.scalar(
        select(func.count()).select_from(LearnerItem).where(LearnerItem.item_id == item.id)
    )
    if item.author_id == user_id and not still_used:
        session.delete(item)
        session.flush()


@dataclass(frozen=True)
class SlideItem:
    """A slide-derived item to store under a topic (D8, D9, D54). It has no author."""

    format: ItemFormat
    question: str
    answer: str
    source_document: str
    source_lecture: int | None
    source_slide: int
    source_quote: str
    # Gap, key terms and slide image for learn sessions (D70, D71); refreshed on every load.
    learn_aids: dict[str, Any] | None = None


def find_topic(
    session: Session, *, university_code: str, course_code: str, topic_name: str
) -> uuid.UUID:
    """The ID of a seeded topic; raises TopicNotFound if the course or topic is missing."""
    topic_id = session.scalar(
        select(Topic.id)
        .join(Course, Course.id == Topic.course_id)
        .where(
            Course.university_code == university_code,
            Course.course_code == course_code,
            Topic.name == topic_name,
        )
    )
    if topic_id is None:
        raise TopicNotFound(f"{university_code} {course_code}: {topic_name}")
    return topic_id


def ensure_course(
    session: Session,
    *,
    university_code: str,
    course_code: str,
    name: str,
    topics: list[str],
    kind: CourseKind = "course",
) -> uuid.UUID:
    """Create a course and its topics, or update the name, kind and topic order of an existing
    one, and return its ID. General Review is added last (D56). Topics are never deleted, so
    items and progress under a topic that left the list are kept.
    """
    course = session.scalar(
        select(Course).where(
            Course.university_code == university_code, Course.course_code == course_code
        )
    )
    if course is None:
        course = Course(university_code=university_code, course_code=course_code, name=name)
        session.add(course)
        session.flush()
    course.name = name
    course.kind = kind

    existing = {
        topic.name: topic
        for topic in session.scalars(select(Topic).where(Topic.course_id == course.id))
    }
    for position, topic_name in enumerate([*topics, GENERAL_REVIEW], start=1):
        topic = existing.get(topic_name)
        if topic is None:
            session.add(Topic(course_id=course.id, name=topic_name, position=position))
        else:
            topic.position = position
    session.flush()
    return course.id


def _question_key(question: str) -> str:
    return " ".join(question.lower().split())


def _add_built_in_items(session: Session, topic_id: uuid.UUID, items: list[RevisionItem]) -> int:
    """Store items without an author under a topic and return how many were new.

    Safe to run again: an item whose question the topic already has is skipped, so
    existing items and the review state hanging off them are never replaced. A new item
    also joins the set of every learner who has started the topic, as a new card to learn
    (D47, D70); items those learners removed before are not touched.
    """
    existing = {
        _question_key(question)
        for question in session.scalars(
            select(RevisionItem.question).where(
                RevisionItem.topic_id == topic_id, RevisionItem.author_id.is_(None)
            )
        )
    }
    added: list[RevisionItem] = []
    for item in items:
        key = _question_key(item.question)
        if key in existing:
            continue
        existing.add(key)
        item.topic_id = topic_id
        item.author_id = None
        session.add(item)
        added.append(item)
    session.flush()
    learners = session.scalars(
        select(LearnerTopic.user_id).where(LearnerTopic.topic_id == topic_id)
    ).all()
    session.add_all(
        LearnerItem(user_id=user_id, item_id=item.id) for user_id in learners for item in added
    )
    session.flush()
    return len(added)


def add_slide_items(session: Session, topic_id: uuid.UUID, items: list[SlideItem]) -> int:
    """Store slide-derived items under a topic and return how many were new (skips repeats).

    An item the topic already has keeps its text and review state, but takes the new learning
    aids, so aids written after an item was loaded reach learners (D70)."""
    aids = {_question_key(spec.question): spec.learn_aids for spec in items}
    for existing in session.scalars(
        select(RevisionItem).where(
            RevisionItem.topic_id == topic_id, RevisionItem.author_id.is_(None)
        )
    ):
        key = _question_key(existing.question)
        if key in aids and existing.learn_aids != aids[key]:
            existing.learn_aids = aids[key]
    return _add_built_in_items(
        session,
        topic_id,
        [
            RevisionItem(
                format=spec.format,
                question=spec.question,
                answer=spec.answer,
                source_document=spec.source_document,
                source_lecture=spec.source_lecture,
                source_slide=spec.source_slide,
                source_quote=spec.source_quote,
                learn_aids=spec.learn_aids,
            )
            for spec in items
        ],
    )


@dataclass(frozen=True)
class WordItem:
    """A word from a public word list, stored under a part of that list (D68). No author."""

    question: str
    answer: str
    # Shown with the answer, never graded (e.g. pinyin).
    answer_note: str | None
    # The list it came from, shown as the citation.
    source_document: str
    # The question in Vietnamese (D77); refreshed on every load.
    question_vi: str | None = None
    # Example sentence shown with the answer; refreshed on every load.
    example: dict[str, Any] | None = None
    # Meanings and part of speech without the question's hints; refreshed on every load.
    meaning: dict[str, Any] | None = None


def add_word_items(session: Session, topic_id: uuid.UUID, items: list[WordItem]) -> int:
    """Store word-list cards under a topic and return how many were new (skips repeats).

    A card the topic already has keeps its question and review state but takes the new
    Vietnamese question, example, meaning and citation, so translations added after a list was loaded reach
    learners with their source credited (D77)."""
    specs = {_question_key(spec.question): spec for spec in items}
    for existing in session.scalars(
        select(RevisionItem).where(
            RevisionItem.topic_id == topic_id, RevisionItem.author_id.is_(None)
        )
    ):
        spec = specs.get(_question_key(existing.question))
        if spec is not None:
            existing.question_vi = spec.question_vi
            existing.source_document = spec.source_document
            existing.example = spec.example
            existing.meaning = spec.meaning
    return _add_built_in_items(
        session,
        topic_id,
        [
            RevisionItem(
                format="vocabulary",
                question=spec.question,
                question_vi=spec.question_vi,
                answer=spec.answer,
                answer_note=spec.answer_note,
                source_document=spec.source_document,
                example=spec.example,
                meaning=spec.meaning,
            )
            for spec in items
        ],
    )


def has_joined(session: Session, user_id: uuid.UUID, course_id: uuid.UUID) -> bool:
    """Whether the learner has joined the course (D74)."""
    return active_member(session, user_id, course_id) is not None


@dataclass(frozen=True)
class AuthoredItem:
    """A learner-written item, for the community pool (D1, D6, D83). The author ID is for the
    pool's own checks and counts; the pool never passes it on (D3)."""

    id: uuid.UUID
    author_id: uuid.UUID
    format: str
    question: str
    answer: str
    topic_id: uuid.UUID
    topic_name: str
    topic_position: int
    created_at: datetime


@dataclass(frozen=True)
class SlideEntry:
    """A slide-derived item as the pool's Popular ranking shows it (D83)."""

    id: uuid.UUID
    format: str
    question: str
    answer: str
    topic_id: uuid.UUID
    topic_name: str
    topic_position: int
    created_at: datetime

@dataclass(frozen=True)
class SetLink:
    """One item in one learner's set, for the pool's Popular ranking (D83). The learner ID stays
    inside the pool, which only ever shows counts."""

    learner_item_id: uuid.UUID
    user_id: uuid.UUID
    item_id: uuid.UUID


def course_set_links(
    session: Session, course_id: uuid.UUID, user_ids: set[uuid.UUID]
) -> tuple[list[AuthoredItem | SlideEntry], list[SetLink]]:
    """The set entries these learners have in the course, and the items behind them: slide
    items (no author) and items the learners wrote themselves. Nothing about review state."""
    if not user_ids:
        return [], []
    rows = session.execute(
        select(RevisionItem, Topic, LearnerItem)
        .join(Topic, Topic.id == RevisionItem.topic_id)
        .join(LearnerItem, LearnerItem.item_id == RevisionItem.id)
        .where(
            Topic.course_id == course_id,
            LearnerItem.user_id.in_(user_ids),
            RevisionItem.author_id.is_(None) | RevisionItem.author_id.in_(user_ids),
        )
        .order_by(RevisionItem.created_at, RevisionItem.id)
    ).all()
    items: dict[uuid.UUID, AuthoredItem | SlideEntry] = {}
    links: list[SetLink] = []
    for item, topic, link in rows:
        links.append(SetLink(link.id, link.user_id, item.id))
        if item.id in items:
            continue
        common = {
            "id": item.id,
            "format": item.format,
            "question": item.question,
            "answer": item.answer,
            "topic_id": topic.id,
            "topic_name": topic.name,
            "topic_position": topic.position,
            "created_at": item.created_at,
        }
        items[item.id] = (
            SlideEntry(**common) if item.author_id is None else AuthoredItem(author_id=item.author_id, **common)
        )
    return list(items.values()), links
