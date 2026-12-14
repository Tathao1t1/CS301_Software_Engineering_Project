"""Tables owned by the Review Engine. No other module reads them (D4, D52).

`learner_item_id` and `user_id` are plain columns: the tables they point to belong to
Courses & Content and the API layer, and the foreign keys exist in the database
(migration 0003), not in these models.
"""

import uuid
from datetime import date, datetime

from sqlalchemy import Text, text
from sqlalchemy.orm import Mapped, mapped_column

from app.infra.db import Base


class ReviewState(Base):
    """The SM-2 schedule of one item in one learner's set. No row means a new item."""

    __tablename__ = "review_states"

    learner_item_id: Mapped[uuid.UUID] = mapped_column(primary_key=True)
    user_id: Mapped[uuid.UUID]
    ease_factor: Mapped[float]
    interval_days: Mapped[int]
    repetitions: Mapped[int]
    due_on: Mapped[date]
    updated_at: Mapped[datetime] = mapped_column(server_default=text("now()"))


class ReviewLog(Base):
    """One review attempt (D50). `completed_at` stays empty until the learner presses a button."""

    __tablename__ = "review_log"

    id: Mapped[uuid.UUID] = mapped_column(
        primary_key=True, server_default=text("gen_random_uuid()")
    )
    learner_item_id: Mapped[uuid.UUID]
    user_id: Mapped[uuid.UUID]
    typed_answer: Mapped[str] = mapped_column(Text)
    # 'correct' / 'not_quite'; empty while a self-marked attempt waits for the learner.
    verdict: Mapped[str | None] = mapped_column(Text)
    # 'exact_match' / 'grader' / 'self_marked' / 'peeked' (D58) / 'skipped' (D59)
    verdict_source: Mapped[str] = mapped_column(Text)
    grader_reason: Mapped[str | None] = mapped_column(Text)
    # The model that gave the verdict when Gemini decided: source 'grader', or 'peeked' (D61, D67).
    grader_model: Mapped[str | None] = mapped_column(Text)
    # Why the grader could not be reached on a self-marked attempt (quota, timeout, server
    # error), for the developer; never shown to learners.
    grader_error: Mapped[str | None] = mapped_column(Text)
    # The learner pressed "I was right" on a Not quite verdict.
    overridden: Mapped[bool] = mapped_column(server_default=text("false"))
    # The learner looked at the answer before recalling it (D58).
    peeked: Mapped[bool] = mapped_column(server_default=text("false"))
    # 'hard' / 'good' / 'easy'; empty for Not quite.
    rating: Mapped[str | None] = mapped_column(Text)
    quality: Mapped[int | None]
    ease_factor_before: Mapped[float]
    interval_days_before: Mapped[int]
    ease_factor_after: Mapped[float | None]
    interval_days_after: Mapped[int | None]
    created_at: Mapped[datetime] = mapped_column(server_default=text("now()"))
    completed_at: Mapped[datetime | None]
