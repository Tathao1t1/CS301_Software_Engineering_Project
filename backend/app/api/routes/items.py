import uuid
from datetime import datetime
from typing import Annotated

from fastapi import APIRouter, HTTPException, Response, status
from pydantic import BaseModel, ConfigDict, StringConstraints

from app.api.deps import CurrentUser, DbSession
from app.api.examples import Example, Meaning
from app.modules import courses

router = APIRouter(tags=["items"])

ItemText = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=2000)]


class ItemCreate(BaseModel):
    # A topic of one of the learner's courses, or that course's General Review (D56).
    topic_id: uuid.UUID
    question: ItemText
    answer: ItemText
    format: courses.ItemFormat = "exam_concept"


class ItemUpdate(BaseModel):
    question: ItemText
    answer: ItemText


class Item(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    format: courses.ItemFormat
    question: str
    answer: str
    answer_note: str | None
    topic_id: uuid.UUID
    is_own: bool
    added_at: datetime
    example: Example | None = None
    meaning: Meaning | None = None


_NOT_IN_SET = HTTPException(status.HTTP_404_NOT_FOUND, "Item not found in your set.")


@router.get("/items")
def list_items(session: DbSession, user: CurrentUser) -> list[Item]:
    """The items in the learner's own set, newest first."""
    return [Item.model_validate(item) for item in courses.list_set_items(session, user.id)]


@router.post("/items", status_code=status.HTTP_201_CREATED)
def add_item(body: ItemCreate, session: DbSession, user: CurrentUser) -> Item:
    """Add a personal item under a course topic and put it in the learner's set (UC4, D56)."""
    try:
        item = courses.add_personal_item(
            session,
            user.id,
            topic_id=body.topic_id,
            question=body.question,
            answer=body.answer,
            format=body.format,
        )
    except courses.TopicNotFound:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT, "Choose a topic of one of your courses."
        ) from None
    session.commit()
    return Item.model_validate(item)


@router.patch("/items/{item_id}")
def edit_item(item_id: uuid.UUID, body: ItemUpdate, session: DbSession, user: CurrentUser) -> Item:
    """Edit an item the learner wrote (D46)."""
    try:
        item = courses.update_own_item(
            session, user.id, item_id, question=body.question, answer=body.answer
        )
    except courses.ItemNotInSet:
        raise _NOT_IN_SET from None
    except courses.NotItemAuthor:
        raise HTTPException(
            status.HTTP_403_FORBIDDEN, "Only the author can edit this item."
        ) from None
    session.commit()
    return Item.model_validate(item)


@router.delete("/items/{item_id}", status_code=status.HTTP_204_NO_CONTENT)
def remove_item(item_id: uuid.UUID, session: DbSession, user: CurrentUser) -> Response:
    """Remove an item from the learner's set (D46)."""
    try:
        courses.remove_from_set(session, user.id, item_id)
    except courses.ItemNotInSet:
        raise _NOT_IN_SET from None
    session.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
