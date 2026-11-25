"""Topic learning journeys and each learner's progress through them (D64).

The generator stores reviewed journeys here (`save_journey`); the API reads them with the
learner's progress (`get_journey`) and records progress as stops are finished.
"""

import uuid
from dataclasses import dataclass
from datetime import datetime
from typing import Any

from sqlalchemy import func
from sqlalchemy.orm import Session

from app.modules.courses.models import JourneyProgress, Topic, TopicJourney
from app.modules.courses.service import TopicNotFound


class JourneyNotFound(Exception):
    """The topic has no journey loaded."""


class InvalidProgress(Exception):
    """Progress names a stop the journey does not have."""


@dataclass(frozen=True)
class Journey:
    topic_id: uuid.UUID
    title: str
    overview: str
    stops: list[dict[str, Any]]
    takeaways: list[dict[str, Any]]
    cheat_sheet: list[dict[str, Any]]
    # This learner's progress: finished stops (indexes from 0) and where they are.
    completed_stops: list[int]
    current_stop: int


def save_journey(
    session: Session,
    topic_id: uuid.UUID,
    content: dict[str, Any],
    *,
    model: str,
    generated_at: datetime,
) -> None:
    """Store a topic's reviewed journey, replacing any earlier one. Learners keep their
    progress; stops past the end of a shorter journey are ignored when read. Raises
    TopicNotFound."""
    if session.get(Topic, topic_id) is None:
        raise TopicNotFound
    journey = session.get(TopicJourney, topic_id)
    if journey is None:
        session.add(
            TopicJourney(topic_id=topic_id, content=content, model=model, generated_at=generated_at)
        )
    else:
        journey.content = content
        journey.model = model
        journey.generated_at = generated_at
        journey.loaded_at = func.now()
    session.flush()


def get_journey(session: Session, user_id: uuid.UUID, topic_id: uuid.UUID) -> Journey:
    """A topic's journey with this learner's progress. Raises JourneyNotFound."""
    journey = session.get(TopicJourney, topic_id)
    if journey is None:
        raise JourneyNotFound
    content = journey.content
    stop_count = len(content["stops"])
    progress = session.get(JourneyProgress, (user_id, topic_id))
    completed = sorted(s for s in (progress.completed_stops if progress else []) if s < stop_count)
    current = progress.current_stop if progress else 0
    return Journey(
        topic_id=topic_id,
        title=content["title"],
        overview=content["overview"],
        stops=content["stops"],
        takeaways=content["takeaways"],
        cheat_sheet=content["cheat_sheet"],
        completed_stops=completed,
        current_stop=min(current, stop_count),
    )


def save_progress(
    session: Session,
    user_id: uuid.UUID,
    topic_id: uuid.UUID,
    *,
    completed_stops: list[int],
    current_stop: int,
) -> None:
    """Record which stops the learner has finished and where they are. `current_stop` may
    equal the number of stops, meaning the finish. Raises JourneyNotFound, InvalidProgress."""
    journey = session.get(TopicJourney, topic_id)
    if journey is None:
        raise JourneyNotFound
    stop_count = len(journey.content["stops"])
    if not 0 <= current_stop <= stop_count or any(
        not 0 <= stop < stop_count for stop in completed_stops
    ):
        raise InvalidProgress
    progress = session.get(JourneyProgress, (user_id, topic_id))
    if progress is None:
        progress = JourneyProgress(user_id=user_id, topic_id=topic_id)
        session.add(progress)
    progress.completed_stops = sorted(set(completed_stops))
    progress.current_stop = current_stop
    progress.updated_at = func.now()
    session.flush()
