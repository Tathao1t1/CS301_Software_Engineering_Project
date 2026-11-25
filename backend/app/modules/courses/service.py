"""Personal items and a learner's set. Callers flush through these functions and commit."""

import uuid
from dataclasses import dataclass
from datetime import datetime
from typing import Literal

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.modules.courses.models import (
    Course,
    LearnerItem,
    LearnerTopic,
    RevisionItem,
    Topic,
    TopicJourney,
)

ItemFormat = Literal["vocabulary", "exam_concept"]

# The topic every course has for questions that fit no single lecture topic (D56).
GENERAL_REVIEW = "General Review"


class ItemNotInSet(Exception):
    """The item does not exist or is not in this learner's set."""


class NotItemAuthor(Exception):
    """The learner has the item in their set but did not write it."""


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
    # In course order; General Review is last.
    topics: list[CourseTopic]


def list_courses(session: Session, user_id: uuid.UUID) -> list[CourseSummary]:
    """The courses a learner can add items to and start topics in, with their topics.

    Every seeded course until join course is built (D56); then only the learner's courses.
    """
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
    rows = session.execute(
        select(Course, Topic)
        .join(Topic, Topic.course_id == Course.id)
        .order_by(Course.course_code, Topic.position)
    ).all()
    summaries: dict[uuid.UUID, CourseSummary] = {}
    for course, topic in rows:
        summary = summaries.setdefault(
            course.id,
            CourseSummary(course.id, course.university_code, course.course_code, course.name, []),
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
    # Citation for slide-derived items (D9, D54); empty for the learner's own items.
    source_document: str | None
    source_slide: int | None
    source_quote: str | None
    is_own: bool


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
                question=item.question,
                answer=item.answer,
                source_document=item.source_document,
                source_slide=item.source_slide,
                source_quote=item.source_quote,
                is_own=item.author_id is not None,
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
    topic_id: uuid.UUID
    source_quote: str | None
    is_own: bool
    added_at: datetime


def _to_set_item(item: RevisionItem, link: LearnerItem) -> SetItem:
    return SetItem(
        id=item.id,
        learner_item_id=link.id,
        format=item.format,
        question=item.question,
        answer=item.answer,
        topic_id=item.topic_id,
        source_quote=item.source_quote,
        is_own=item.author_id == link.user_id,
        added_at=link.added_at,
    )


def _find_in_set(
    session: Session, user_id: uuid.UUID, item_id: uuid.UUID
) -> tuple[RevisionItem, LearnerItem]:
    row = session.execute(
        select(RevisionItem, LearnerItem)
        .join(LearnerItem, LearnerItem.item_id == RevisionItem.id)
        .where(LearnerItem.user_id == user_id, RevisionItem.id == item_id)
    ).first()
    if row is None:
        raise ItemNotInSet
    return row.RevisionItem, row.LearnerItem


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
    (UC4, D56). The item stays private to its author. Raises TopicNotFound."""
    if session.get(Topic, topic_id) is None:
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
        select(RevisionItem, LearnerItem)
        .join(LearnerItem, LearnerItem.item_id == RevisionItem.id)
        .where(LearnerItem.user_id == user_id)
        .order_by(LearnerItem.added_at.desc(), LearnerItem.id)
    ).all()
    return [_to_set_item(row.RevisionItem, row.LearnerItem) for row in rows]


def get_set_item(session: Session, user_id: uuid.UUID, item_id: uuid.UUID) -> SetItem:
    """One item from the learner's set; raises ItemNotInSet if it is not there."""
    item, link = _find_in_set(session, user_id, item_id)
    return _to_set_item(item, link)


def update_own_item(
    session: Session, user_id: uuid.UUID, item_id: uuid.UUID, *, question: str, answer: str
) -> SetItem:
    """Edit the question and answer of an item the learner wrote. The schedule is kept (D46)."""
    item, link = _find_in_set(session, user_id, item_id)
    if item.author_id != user_id:
        raise NotItemAuthor
    item.question = question
    item.answer = answer
    item.updated_at = func.now()
    session.flush()
    session.refresh(item)
    return _to_set_item(item, link)


def remove_from_set(session: Session, user_id: uuid.UUID, item_id: uuid.UUID) -> None:
    """Take an item out of the learner's set (D46).

    A personal item that nobody else has in their set is deleted with it; a course item,
    or one another learner still uses, stays.
    """
    item, link = _find_in_set(session, user_id, item_id)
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


def _question_key(question: str) -> str:
    return " ".join(question.lower().split())


def add_slide_items(session: Session, topic_id: uuid.UUID, items: list[SlideItem]) -> int:
    """Store slide-derived items under a topic and return how many were new.

    Safe to run again: an item whose question the topic already has is skipped, so
    existing items and the review state hanging off them are never replaced.
    """
    existing = {
        _question_key(question)
        for question in session.scalars(
            select(RevisionItem.question).where(
                RevisionItem.topic_id == topic_id, RevisionItem.author_id.is_(None)
            )
        )
    }
    added = 0
    for spec in items:
        key = _question_key(spec.question)
        if key in existing:
            continue
        existing.add(key)
        session.add(
            RevisionItem(
                format=spec.format,
                question=spec.question,
                answer=spec.answer,
                author_id=None,
                topic_id=topic_id,
                source_document=spec.source_document,
                source_lecture=spec.source_lecture,
                source_slide=spec.source_slide,
                source_quote=spec.source_quote,
            )
        )
        added += 1
    session.flush()
    return added
