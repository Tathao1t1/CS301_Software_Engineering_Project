"""Give-to-get sharing, the consolidated pool and copying (D1–D7, D79).

Callers flush through these functions and commit. Author IDs and review state never leave
this module: a pool entry says how many classmates revise a question only when at least
MIN_COHORT do (D3, D79), and never who.
"""

import uuid
from dataclasses import dataclass

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.modules import courses, review
from app.modules.pool.clustering import cluster
from app.modules.pool.models import PoolCopy, PoolShare

# The fewest classmates behind a number before the number is shown (D79).
MIN_COHORT = 3
# The other wordings shown under an entry.
MAX_OTHER_WORDINGS = 3


class NotSharing(Exception):
    """The learner does not share this course, so its pool stays locked (D1)."""


class NotInPool(Exception):
    """No classmate's shared question in this course has this ID."""


class AlreadyCopied(Exception):
    """The learner already has a copy of this question in their set."""


def _sharers(session: Session, course_id: uuid.UUID) -> set[uuid.UUID]:
    return set(session.scalars(select(PoolShare.user_id).where(PoolShare.course_id == course_id)))


def _is_sharing(session: Session, user_id: uuid.UUID, course_id: uuid.UUID) -> bool:
    return session.get(PoolShare, (user_id, course_id)) is not None


def shared_course_ids(session: Session, user_id: uuid.UUID) -> list[uuid.UUID]:
    """The courses whose questions this learner shares."""
    return list(session.scalars(select(PoolShare.course_id).where(PoolShare.user_id == user_id)))


def share_course(session: Session, user_id: uuid.UUID, course_id: uuid.UUID) -> None:
    """Share all the learner's questions in a joined course, now and later (D1, D2). Sharing
    again changes nothing. Raises courses.CourseNotJoined."""
    if not courses.has_joined(session, user_id, course_id):
        raise courses.CourseNotJoined
    if not _is_sharing(session, user_id, course_id):
        session.add(PoolShare(user_id=user_id, course_id=course_id))
        session.flush()


def stop_sharing(session: Session, user_id: uuid.UUID, course_id: uuid.UUID) -> None:
    """Withdraw the learner's questions from the course pool and lock it for them again.
    Copies classmates made stay theirs (D79)."""
    session.execute(
        delete(PoolShare).where(PoolShare.user_id == user_id, PoolShare.course_id == course_id)
    )
    session.flush()


@dataclass(frozen=True)
class PoolEntry:
    """A group of near-duplicate questions, shown as one (D7)."""

    # The question shown: in the Popular ranking the slide question if the group has one,
    # otherwise (and always in the classmates' list) the group's oldest from a classmate.
    item_id: uuid.UUID
    format: str
    question: str
    answer: str
    topic_id: uuid.UUID
    topic_name: str
    # Other classmates' wordings of the same question, if any.
    other_wordings: list[str]
    # How many classmates have the question in their set; None below MIN_COHORT (D3, D79).
    revising_count: int | None
    # How many classmates have learnt it (reviewed it at least once); None below MIN_COHORT (D83).
    learnt_count: int | None
    # Whether the learner has the question (or one like it) in their own set already.
    in_my_set: bool
    # Whether the learner copied it from the pool.
    copied: bool
    # Whether the question shown is a slide question, which cannot be copied (start its topic).
    from_slides: bool


@dataclass(frozen=True)
class PoolView:
    course_id: uuid.UUID
    # Classmates sharing this course; None below MIN_COHORT.
    sharing_count: int | None
    # Entries the learner does not have yet ("What am I missing?").
    missing_count: int
    # Classmates' questions: missing first, then by how many classmates revise them, then in
    # course order.
    entries: list[PoolEntry]
    # Questions, slide and classmates', learnt by at least MIN_COHORT classmates, most learnt
    # first (D83). Ranks questions, never learners.
    popular: list[PoolEntry]


# The longest Popular ranking.
MAX_POPULAR = 20


def _shown_count(count: int) -> int | None:
    return count if count >= MIN_COHORT else None


def _entry(
    shown: courses.AuthoredItem | courses.SlideEntry,
    peers: list[courses.AuthoredItem],
    holders: int,
    learners: int,
    in_my_set: bool,
    copied: set[uuid.UUID],
) -> PoolEntry:
    wordings: list[str] = []
    for item in peers:
        if item.question != shown.question and item.question not in wordings:
            wordings.append(item.question)
    return PoolEntry(
        item_id=shown.id,
        format=shown.format,
        question=shown.question,
        answer=shown.answer,
        topic_id=shown.topic_id,
        topic_name=shown.topic_name,
        other_wordings=wordings[:MAX_OTHER_WORDINGS],
        revising_count=_shown_count(holders),
        learnt_count=_shown_count(learners),
        in_my_set=in_my_set,
        copied=any(i.id in copied for i in peers),
        from_slides=isinstance(shown, courses.SlideEntry),
    )


def pool_view(session: Session, user_id: uuid.UUID, course_id: uuid.UUID) -> PoolView:
    """The course pool as this learner sees it: every sharing classmate's questions, grouped
    and ranked by what the learner is missing (D6, D7, D79), and the questions sharing
    classmates have learnt most (D83). Only sharing learners count (D5). Raises NotSharing."""
    if not _is_sharing(session, user_id, course_id):
        raise NotSharing
    sharers = _sharers(session, course_id)
    items, links = courses.course_set_links(session, course_id, sharers)
    others_links = [link for link in links if link.user_id != user_id]
    learnt = review.reviewed_learner_items(session, [link.learner_item_id for link in others_links])
    links_by_item: dict[uuid.UUID, list[courses.SetLink]] = {}
    for link in links:
        links_by_item.setdefault(link.item_id, []).append(link)
    copied = set(session.scalars(select(PoolCopy.source_item_id).where(PoolCopy.user_id == user_id)))

    ranked: list[tuple[tuple, PoolEntry]] = []
    popular: list[tuple[tuple, PoolEntry]] = []
    for group in cluster(items, lambda i: i.question, lambda i: i.topic_id):
        group_links = [link for item in group for link in links_by_item.get(item.id, [])]
        holders = {link.user_id for link in group_links if link.user_id != user_id}
        learners = {
            link.user_id
            for link in group_links
            if link.user_id != user_id and link.learner_item_id in learnt
        }
        in_my_set = any(link.user_id == user_id for link in group_links)
        peers = [
            i for i in group if isinstance(i, courses.AuthoredItem) and i.author_id != user_id
        ]
        slide = next((i for i in group if isinstance(i, courses.SlideEntry)), None)

        counts = (len(holders), len(learners), in_my_set, copied)
        if peers:
            shown = peers[0]
            ranked.append(
                ((in_my_set, -len(holders), shown.topic_position, shown.created_at), _entry(shown, peers, *counts))
            )
        if len(learners) >= MIN_COHORT and (slide or peers):
            shown = slide or peers[0]
            popular.append(
                ((-len(learners), shown.topic_position, shown.created_at), _entry(shown, peers, *counts))
            )
    ranked.sort(key=lambda pair: pair[0])
    popular.sort(key=lambda pair: pair[0])
    entries = [e for _, e in ranked]
    return PoolView(
        course_id=course_id,
        sharing_count=_shown_count(len(sharers - {user_id})),
        missing_count=sum(not e.in_my_set for e in entries),
        entries=entries,
        popular=[e for _, e in popular[:MAX_POPULAR]],
    )


def copy_from_pool(
    session: Session, user_id: uuid.UUID, course_id: uuid.UUID, item_id: uuid.UUID
) -> courses.SetItem:
    """Copy a classmate's shared question into the learner's set as their own item, under the
    same topic (D79). Raises NotSharing, NotInPool or AlreadyCopied."""
    if not _is_sharing(session, user_id, course_id):
        raise NotSharing
    others = _sharers(session, course_id) - {user_id}
    items, _ = courses.course_set_links(session, course_id, others)
    source = next(
        (i for i in items if isinstance(i, courses.AuthoredItem) and i.id == item_id), None
    )
    if source is None:
        raise NotInPool
    already = session.scalar(
        select(PoolCopy.id).where(PoolCopy.user_id == user_id, PoolCopy.source_item_id == item_id)
    )
    if already is not None:
        raise AlreadyCopied
    copy = courses.add_personal_item(
        session,
        user_id,
        topic_id=source.topic_id,
        question=source.question,
        answer=source.answer,
        format=source.format,
    )
    session.add(PoolCopy(user_id=user_id, source_item_id=item_id, copy_item_id=copy.id))
    session.flush()
    return copy
