"""Tables owned by Courses & Content. No other module queries them (D52).

User IDs are plain columns here: the users table belongs to the API layer, and the
foreign keys exist in the database (migration 0002), not in these models.
"""

import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import ForeignKey, Integer, Text, text
from sqlalchemy.dialects.postgresql import ARRAY, JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.infra.db import Base

_new_id = text("gen_random_uuid()")
_now = text("now()")


class Course(Base):
    __tablename__ = "courses"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, server_default=_new_id)
    university_code: Mapped[str] = mapped_column(Text)
    course_code: Mapped[str] = mapped_column(Text)
    name: Mapped[str] = mapped_column(Text)
    # "course" for a university course, "word_list" for a public vocabulary list (D68).
    kind: Mapped[str] = mapped_column(Text, server_default=text("'course'"))


class Topic(Base):
    __tablename__ = "topics"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, server_default=_new_id)
    course_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("courses.id", ondelete="CASCADE"))
    name: Mapped[str] = mapped_column(Text)
    position: Mapped[int]


class RevisionItem(Base):
    """One model for vocabulary cards and exam questions; `format` is only a label (D45)."""

    __tablename__ = "revision_items"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, server_default=_new_id)
    format: Mapped[str] = mapped_column(Text)
    question: Mapped[str] = mapped_column(Text)
    # The question in Vietnamese, for learners who read the course in Vietnamese (D77); word
    # lists only. Null falls back to `question`.
    question_vi: Mapped[str | None] = mapped_column(Text)
    answer: Mapped[str] = mapped_column(Text)
    # Shown with the answer but never graded, e.g. pinyin on an HSK word (D68).
    answer_note: Mapped[str | None] = mapped_column(Text)
    author_id: Mapped[uuid.UUID | None]
    # Every item has a topic: a personal item goes under a course topic or the course's
    # General Review (D56).
    topic_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("topics.id", ondelete="CASCADE"))
    # Citation for slide-derived items (D9, D54): document title, lecture number, page.
    source_document: Mapped[str | None] = mapped_column(Text)
    source_lecture: Mapped[int | None]
    source_slide: Mapped[int | None]
    source_quote: Mapped[str | None] = mapped_column(Text)
    # What a learn session needs beyond question and answer (D70, D71): {"gap": {text, answer,
    # wrong}, "key_terms": [...], "slide": {"image": path under SLIDES_DIR, "boxes": [...]}}.
    learn_aids: Mapped[dict[str, Any] | None] = mapped_column(JSONB)
    # Word cards: an example sentence {"text", "reading", "en", "vi", "source"}, shown with the
    # answer and never in the question.
    example: Mapped[dict[str, Any] | None] = mapped_column(JSONB)
    # Word cards: the meanings without the question's hints {"en", "vi", "pos", "pos_vi"},
    # shown with the answer.
    meaning: Mapped[dict[str, Any] | None] = mapped_column(JSONB)
    created_at: Mapped[datetime] = mapped_column(server_default=_now)
    updated_at: Mapped[datetime] = mapped_column(server_default=_now)


class LearnerItem(Base):
    """An item in a learner's personal set (D29). Review state hangs off this row."""

    __tablename__ = "learner_items"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, server_default=_new_id)
    user_id: Mapped[uuid.UUID]
    item_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("revision_items.id", ondelete="CASCADE")
    )
    added_at: Mapped[datetime] = mapped_column(server_default=_now)


class CourseMember(Base):
    """A course the learner has joined (D24, D74), or left when `left_at` is set (D90): its topics appear on their Courses screen
    and in the item picker. The student ID is stored only to count pilot participants and is
    never returned by the API (D43); public word lists are joined without one."""

    __tablename__ = "course_members"

    user_id: Mapped[uuid.UUID] = mapped_column(primary_key=True)
    course_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("courses.id", ondelete="CASCADE"), primary_key=True
    )
    student_id: Mapped[str | None] = mapped_column(Text)
    # The language this learner reads the course's questions in: "en" or "vi" (D77).
    language: Mapped[str] = mapped_column(Text, server_default=text("'en'"))
    joined_at: Mapped[datetime] = mapped_column(server_default=_now)
    # Set when the learner leaves (D90): the course is hidden and its student ID cleared, but
    # their set and schedules stay; joining again clears it.
    left_at: Mapped[datetime | None] = mapped_column()


class LearnerTopic(Base):
    """A topic the learner has started; its slide-derived items were added to their set (D47)."""

    __tablename__ = "learner_topics"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, server_default=_new_id)
    user_id: Mapped[uuid.UUID]
    topic_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("topics.id", ondelete="CASCADE"))
    started_at: Mapped[datetime] = mapped_column(server_default=_now)


class TopicJourney(Base):
    """A topic's learning journey (D64), loaded from a reviewed generator file."""

    __tablename__ = "topic_journeys"

    topic_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("topics.id", ondelete="CASCADE"), primary_key=True
    )
    content: Mapped[dict[str, Any]] = mapped_column(JSONB)
    model: Mapped[str] = mapped_column(Text)
    generated_at: Mapped[datetime]
    loaded_at: Mapped[datetime] = mapped_column(server_default=_now)


class JourneyProgress(Base):
    """How far a learner has got through a topic's journey (D64). Not review state."""

    __tablename__ = "journey_progress"

    user_id: Mapped[uuid.UUID] = mapped_column(primary_key=True)
    topic_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("topics.id", ondelete="CASCADE"), primary_key=True
    )
    completed_stops: Mapped[list[int]] = mapped_column(
        ARRAY(Integer), server_default=text("'{}'")
    )
    current_stop: Mapped[int] = mapped_column(server_default=text("0"))
    updated_at: Mapped[datetime] = mapped_column(server_default=_now)
