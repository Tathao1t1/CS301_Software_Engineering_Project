import uuid

from fastapi import APIRouter, HTTPException, Response, status
from pydantic import BaseModel, ConfigDict

from app.api.deps import CurrentUser, DbSession
from app.api.routes.items import Item
from app.modules import courses, pool

router = APIRouter(tags=["pool"])


class Sharing(BaseModel):
    sharing: bool


class SharedCourses(BaseModel):
    course_ids: list[uuid.UUID]
    # The fewest classmates behind any number the pool shows (D79).
    min_cohort: int


class PoolEntry(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    item_id: uuid.UUID
    format: courses.ItemFormat
    question: str
    answer: str
    topic_id: uuid.UUID
    topic_name: str
    other_wordings: list[str]
    revising_count: int | None
    learnt_count: int | None
    in_my_set: bool
    copied: bool
    from_slides: bool


class PoolView(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    course_id: uuid.UUID
    sharing_count: int | None
    missing_count: int
    entries: list[PoolEntry]
    # The questions most learnt by sharing classmates, slide and classmates' (D83).
    popular: list[PoolEntry]


_NOT_SHARING = HTTPException(
    status.HTTP_403_FORBIDDEN, "Share your questions in this course to see the pool."
)


@router.get("/pool/sharing")
def shared_courses(session: DbSession, user: CurrentUser) -> SharedCourses:
    """The courses whose questions the learner shares (D1, D2)."""
    return SharedCourses(
        course_ids=pool.shared_course_ids(session, user.id), min_cohort=pool.MIN_COHORT
    )


@router.put("/pool/{course_id}/sharing", status_code=status.HTTP_204_NO_CONTENT)
def set_sharing(
    course_id: uuid.UUID, body: Sharing, session: DbSession, user: CurrentUser
) -> Response:
    """Share all the learner's questions in a joined course, or stop (D1, D2, D79)."""
    if body.sharing:
        try:
            pool.share_course(session, user.id, course_id)
        except courses.CourseNotJoined:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Join this course first.") from None
    else:
        pool.stop_sharing(session, user.id, course_id)
    session.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/pool/{course_id}")
def course_pool(course_id: uuid.UUID, session: DbSession, user: CurrentUser) -> PoolView:
    """Classmates' shared questions, grouped and ranked by what the learner is missing (D7), and
    the questions sharing classmates have learnt most (D83)."""
    try:
        view = pool.pool_view(session, user.id, course_id)
    except pool.NotSharing:
        raise _NOT_SHARING from None
    return PoolView.model_validate(view)


@router.post("/pool/{course_id}/items/{item_id}/copy", status_code=status.HTTP_201_CREATED)
def copy_item(
    course_id: uuid.UUID, item_id: uuid.UUID, session: DbSession, user: CurrentUser
) -> Item:
    """Copy a classmate's question into the learner's set as their own item (D79)."""
    try:
        item = pool.copy_from_pool(session, user.id, course_id, item_id)
    except pool.NotSharing:
        raise _NOT_SHARING from None
    except pool.NotInPool:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "That question is not in the pool.") from None
    except pool.AlreadyCopied:
        raise HTTPException(status.HTTP_409_CONFLICT, "You already copied this question.") from None
    session.commit()
    return Item.model_validate(item)
