"""Personal items and a learner's set. Callers flush through these functions and commit."""

import uuid
from dataclasses import dataclass
from datetime import datetime
from typing import Literal

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.modules.courses.models import LearnerItem, RevisionItem

ItemFormat = Literal["vocabulary", "exam_concept"]


class ItemNotInSet(Exception):
    """The item does not exist or is not in this learner's set."""


class NotItemAuthor(Exception):
    """The learner has the item in their set but did not write it."""


@dataclass(frozen=True)
class SetItem:
    """An item as seen by the learner who has it in their set."""

    id: uuid.UUID
    format: str
    question: str
    answer: str
    topic_id: uuid.UUID | None
    is_own: bool
    added_at: datetime


def _to_set_item(item: RevisionItem, link: LearnerItem) -> SetItem:
    return SetItem(
        id=item.id,
        format=item.format,
        question=item.question,
        answer=item.answer,
        topic_id=item.topic_id,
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
    session: Session, user_id: uuid.UUID, *, question: str, answer: str, format: ItemFormat
) -> SetItem:
    """Create an item outside any course and put it in its author's set (UC4)."""
    item = RevisionItem(format=format, question=question, answer=answer, author_id=user_id)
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
    if item.author_id == user_id and item.topic_id is None and not still_used:
        session.delete(item)
        session.flush()
