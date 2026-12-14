"""Learn sessions (D70): a topic's items grouped into short stops, with what each step needs.

A course topic with a journey is learned stop by stop: each question goes under the journey
stop named in its aids (D73), or else the stop that cites its slide (or the nearest slide of
the same document). Questions no stop covers, and the learner's own questions, form the last
stops, a few questions each. Topics without a journey and word
list parts are split into stops of a few items. Which items are new comes from the caller
(the Review Engine knows); this module only groups and describes them.
"""

import random
import uuid
from dataclasses import dataclass, field
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.modules.courses.models import (
    Course,
    LearnerItem,
    RevisionItem,
    Topic,
    TopicJourney,
)
from app.modules.courses.service import (
    Example,
    Meaning,
    TopicNotFound,
    course_language,
    shown_example,
    shown_meaning,
    shown_question,
)

# Items per stop when there is no journey to group them by.
WORDS_PER_STOP = 10
QUESTIONS_PER_STOP = 5
# A word card's tap step offers the word and this many other words of the part.
WORD_CHOICES = 4
LEFTOVER_STOP = "More questions"


@dataclass(frozen=True)
class LearnItem:
    id: uuid.UUID
    format: str
    question: str
    answer: str
    answer_note: str | None
    source_document: str | None
    source_slide: int | None
    source_quote: str | None
    # {"text", "answer", "wrong"} for the Fill the gap step; None skips the step for this item.
    gap: dict[str, Any] | None
    key_terms: list[str]
    # Word cards: the word and other words of the part, shuffled, for the Pick step.
    choices: list[str]
    # {"image": path under SLIDES_DIR, "boxes": [...]} when the slide was rendered (D71).
    slide: dict[str, Any] | None
    is_own: bool
    # Word cards: an example sentence, shown on the Meet step and with the answer.
    example: Example | None = None
    meaning: Meaning | None = None


@dataclass
class LearnStop:
    title: str
    question: str | None
    hook: str | None
    # Journey cards to read first; empty when the stop has no journey (the app shows the items).
    cards: list[dict[str, Any]]
    # This learner's items in the stop, and those still new, in slide order.
    item_count: int = 0
    items: list[LearnItem] = field(default_factory=list)


@dataclass(frozen=True)
class LearnPlan:
    topic_id: uuid.UUID
    topic_name: str
    course_code: str
    course_kind: str
    stops: list[LearnStop]


def _slide_order(item: RevisionItem) -> tuple:
    return (
        item.author_id is not None,
        item.source_lecture or 0,
        item.source_document or "",
        item.source_slide or 0,
        item.created_at,
    )


def _word_choices(item: RevisionItem, words: list[str], rng: random.Random) -> list[str]:
    """The word and the closest-length other words of the part, so length gives nothing away."""
    others = sorted(
        {w for w in words if w != item.answer},
        key=lambda w: (abs(len(w) - len(item.answer)), rng.random()),
    )
    choices = [item.answer, *rng.sample(others[:8], min(WORD_CHOICES - 1, len(others[:8])))]
    rng.shuffle(choices)
    return choices


def _stop_for(
    item: RevisionItem, titles: list[str], stops: list[set[tuple[str, int]]]
) -> int | None:
    """The stop the item names, else the stop citing its slide, else the one citing the nearest
    slide of its document."""
    if item.author_id is not None:
        return None
    named = (item.learn_aids or {}).get("stop")
    if named in titles:
        return titles.index(named)
    if item.source_document is None or item.source_slide is None:
        return None
    key = (item.source_document, item.source_slide)
    for index, cited in enumerate(stops):
        if key in cited:
            return index
    best: tuple[int, int] | None = None
    for index, cited in enumerate(stops):
        for document, page in cited:
            if document == item.source_document:
                distance = abs(page - item.source_slide)
                if best is None or distance < best[0]:
                    best = (distance, index)
    return best[1] if best else None


def _chunks(prefix: str, items: list[RevisionItem], size: int) -> list[tuple[LearnStop, list]]:
    if len(items) <= size and prefix == LEFTOVER_STOP:
        return [(LearnStop(LEFTOVER_STOP, None, None, []), items)] if items else []
    return [
        (
            LearnStop(
                title=f"{prefix} {start + 1}–{min(start + size, len(items))}",
                question=None,
                hook=None,
                cards=[],
            ),
            items[start : start + size],
        )
        for start in range(0, len(items), size)
    ]


def learn_plan(
    session: Session, user_id: uuid.UUID, topic_id: uuid.UUID, new_item_ids: set[uuid.UUID]
) -> LearnPlan:
    """The topic's stops with this learner's items, the new ones in full (D70). Stops without
    any of the learner's items are left out. Raises TopicNotFound."""
    row = session.execute(
        select(Topic, Course).join(Course, Course.id == Topic.course_id).where(Topic.id == topic_id)
    ).first()
    if row is None:
        raise TopicNotFound
    topic, course = row
    language = course_language(session, user_id, course.id)
    items = sorted(
        session.scalars(
            select(RevisionItem)
            .join(LearnerItem, LearnerItem.item_id == RevisionItem.id)
            .where(LearnerItem.user_id == user_id, RevisionItem.topic_id == topic_id)
        ),
        key=_slide_order,
    )
    journey = session.get(TopicJourney, topic_id)

    grouped: list[tuple[LearnStop, list[RevisionItem]]]
    if course.kind == "word_list":
        grouped = _chunks("Words", items, WORDS_PER_STOP)
    elif journey is None:
        grouped = _chunks("Questions", items, QUESTIONS_PER_STOP)
    else:
        stops = journey.content["stops"]
        cited = [
            {
                (card["cite"]["document_title"], card["cite"]["page"])
                for card in stop["cards"]
                if card.get("cite")
            }
            for stop in stops
        ]
        grouped = [
            (LearnStop(stop["title"], stop.get("question"), stop.get("hook"), stop["cards"]), [])
            for stop in stops
        ]
        titles = [stop["title"] for stop in stops]
        leftover: list[RevisionItem] = []
        for item in items:
            index = _stop_for(item, titles, cited)
            (leftover if index is None else grouped[index][1]).append(item)
        grouped += _chunks(LEFTOVER_STOP, leftover, QUESTIONS_PER_STOP)

    rng = random.Random()
    words = [item.answer for item in items] if course.kind == "word_list" else []
    plan_stops = []
    for stop, stop_items in grouped:
        if not stop_items:
            continue
        stop.item_count = len(stop_items)
        stop.items = [
            LearnItem(
                id=item.id,
                format=item.format,
                question=shown_question(item, language),
                answer=item.answer,
                answer_note=item.answer_note,
                source_document=item.source_document,
                source_slide=item.source_slide,
                source_quote=item.source_quote,
                gap=(item.learn_aids or {}).get("gap"),
                key_terms=(item.learn_aids or {}).get("key_terms", []),
                choices=_word_choices(item, words, rng) if words else [],
                slide=(item.learn_aids or {}).get("slide"),
                is_own=item.author_id is not None,
                example=shown_example(item, language),
                meaning=shown_meaning(item, language),
            )
            for item in stop_items
            if item.id in new_item_ids
        ]
        plan_stops.append(stop)
    return LearnPlan(
        topic_id=topic.id,
        topic_name=topic.name,
        course_code=course.course_code,
        course_kind=course.kind,
        stops=plan_stops,
    )
