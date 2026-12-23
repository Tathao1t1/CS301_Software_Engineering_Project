"""Joining courses (UC2, D20, D24, D74).

A university course is joined with its university code, the learner's student ID and the
course code; a public word list is joined with one tap and no codes. Course codes are the
public catalogue codes (D21), so joining is honour-based: it decides which courses a learner
sees, not who may read a topic. The student ID is kept only to count pilot participants and
never leaves this module (D43).
"""

import re
import uuid
from dataclasses import dataclass
from datetime import UTC, datetime

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.modules.courses.models import Course, CourseMember, RevisionItem, Topic
from app.modules.courses.service import (
    GENERAL_REVIEW,
    CourseNotJoined,
    LanguageNotAvailable,
    active_member,
    languages_by_course,
)

# The university code of public content such as word lists (D20, D68).
PUBLIC_UNIVERSITY = "OPEN"
MAX_STUDENT_ID_CHARS = 40


class UnknownUniversity(Exception):
    """No university has this code (UC2 5a)."""


class UnknownCourse(Exception):
    """The university has no course with this code (UC2 5a)."""


class CourseNotFound(Exception):
    """No such public course."""


class InvalidStudentId(Exception):
    """The student ID is empty or too long."""


@dataclass(frozen=True)
class JoinedCourse:
    course_id: uuid.UUID
    # True when the learner had joined the course before (UC2 5b).
    already_joined: bool


@dataclass(frozen=True)
class PublicCourse:
    id: uuid.UUID
    course_code: str
    name: str
    part_count: int
    word_count: int
    joined: bool
    # The languages its questions can be read in (D77).
    languages: list[str]


def _code(value: str) -> str:
    """Codes compare without case or spaces: "cs 203" is CS203."""
    return re.sub(r"\s+", "", value).upper()


def _join(
    session: Session,
    user_id: uuid.UUID,
    course_id: uuid.UUID,
    student_id: str | None,
    language: str = "en",
) -> bool:
    member = session.get(CourseMember, (user_id, course_id))
    if member is not None and member.left_at is not None:
        # Joining a course again after leaving it (D90): the set and schedules were kept.
        member.left_at = None
        member.student_id = student_id
        member.language = language
        session.flush()
        return False
    if member is not None:
        if member.student_id is None and student_id:
            member.student_id = student_id
            session.flush()
        return True
    session.add(
        CourseMember(user_id=user_id, course_id=course_id, student_id=student_id, language=language)
    )
    session.flush()
    return False


def join_course(
    session: Session,
    user_id: uuid.UUID,
    *,
    university_code: str,
    course_code: str,
    student_id: str,
) -> JoinedCourse:
    """Join a university course by its codes. Joining again changes nothing (UC2 5b).
    Raises InvalidStudentId, UnknownUniversity or UnknownCourse."""
    student_id = student_id.strip()
    if not student_id or len(student_id) > MAX_STUDENT_ID_CHARS:
        raise InvalidStudentId
    university, code = _code(university_code), _code(course_code)
    universities = select(Course.id).where(func.upper(Course.university_code) == university)
    if university == PUBLIC_UNIVERSITY or session.scalar(universities.limit(1)) is None:
        raise UnknownUniversity(university)
    course_id = session.scalar(
        select(Course.id).where(
            func.upper(Course.university_code) == university,
            func.upper(Course.course_code) == code,
        )
    )
    if course_id is None:
        raise UnknownCourse(code)
    return JoinedCourse(course_id, _join(session, user_id, course_id, student_id))


def join_public_course(
    session: Session, user_id: uuid.UUID, course_id: uuid.UUID, *, language: str = "en"
) -> JoinedCourse:
    """Join a public word list (D20): no student ID, questions in English or Vietnamese (D77).
    Joining again keeps the language chosen before. Raises CourseNotFound or
    LanguageNotAvailable."""
    course = session.get(Course, course_id)
    if course is None or course.university_code != PUBLIC_UNIVERSITY:
        raise CourseNotFound
    if language not in languages_by_course(session).get(course_id, ["en"]):
        raise LanguageNotAvailable(language)
    return JoinedCourse(course_id, _join(session, user_id, course_id, None, language))


def leave_course(session: Session, user_id: uuid.UUID, course_id: uuid.UUID) -> None:
    """Leave a joined course (D90). The membership is marked left and its student ID cleared; the learner's
    set, schedules, started topics and written items stay, hidden while the course is not
    joined, and come back if they join again. Raises CourseNotJoined."""
    member = active_member(session, user_id, course_id)
    if member is None:
        raise CourseNotJoined
    member.left_at = datetime.now(UTC)
    member.student_id = None
    session.flush()


def public_courses(session: Session, user_id: uuid.UUID) -> list[PublicCourse]:
    """The public word lists anyone can join, with their size and whether this learner has."""
    joined = set(
        session.scalars(
            select(CourseMember.course_id).where(CourseMember.user_id == user_id, CourseMember.left_at.is_(None))
        )
    )
    parts = dict(
        session.execute(
            select(Topic.course_id, func.count())
            .where(Topic.name != GENERAL_REVIEW)
            .group_by(Topic.course_id)
        ).all()
    )
    words = dict(
        session.execute(
            select(Topic.course_id, func.count())
            .join(RevisionItem, RevisionItem.topic_id == Topic.id)
            .where(RevisionItem.author_id.is_(None))
            .group_by(Topic.course_id)
        ).all()
    )
    courses = session.scalars(
        select(Course).where(Course.university_code == PUBLIC_UNIVERSITY).order_by(Course.course_code)
    )
    languages = languages_by_course(session)
    return [
        PublicCourse(
            c.id,
            c.course_code,
            c.name,
            parts.get(c.id, 0),
            words.get(c.id, 0),
            c.id in joined,
            languages.get(c.id, ["en"]),
        )
        for c in courses
    ]


@dataclass(frozen=True)
class Library:
    """What anyone can study, before signing in: catalogue counts only, no learner data (D4)."""

    university_courses: int
    course_questions: int
    word_lists: int
    words: int


def library_summary(session: Session) -> Library:
    """Count university courses and their built-in questions, and the public word lists and their words."""
    public = Course.university_code == PUBLIC_UNIVERSITY
    built_in = (
        select(func.count())
        .select_from(RevisionItem)
        .join(Topic, Topic.id == RevisionItem.topic_id)
        .join(Course, Course.id == Topic.course_id)
        .where(RevisionItem.author_id.is_(None))
    )
    courses_of = select(func.count()).select_from(Course)
    return Library(
        university_courses=session.scalar(courses_of.where(~public)) or 0,
        course_questions=session.scalar(built_in.where(~public)) or 0,
        word_lists=session.scalar(courses_of.where(public)) or 0,
        words=session.scalar(built_in.where(public)) or 0,
    )
