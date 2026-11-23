"""SuperMemo SM-2 scheduling. Pure functions: no database, no clock."""

from dataclasses import dataclass

INITIAL_EASE_FACTOR = 2.5
MIN_EASE_FACTOR = 1.3

# SM-2 quality for each outcome (D23).
QUALITY_NOT_QUITE = 2
QUALITY_HARD = 3
QUALITY_GOOD = 4
QUALITY_EASY = 5


@dataclass(frozen=True)
class Schedule:
    ease_factor: float
    interval_days: int
    # Correct reviews in a row; decides whether the next interval is 1, 6 or interval × EF.
    repetitions: int


NEW_ITEM = Schedule(ease_factor=INITIAL_EASE_FACTOR, interval_days=0, repetitions=0)


def next_schedule(current: Schedule, quality: int) -> Schedule:
    """The schedule after one review with SM-2 quality `quality` (2–5).

    Below 3 the interval restarts at 1 day and the ease factor is left alone (D51).
    From 3 up: EF' = EF + (0.1 - (5-q)(0.08 + (5-q)·0.02)), floored at 1.3;
    I(1) = 1, I(2) = 6, I(n) = I(n-1) · EF', rounded to whole days.
    """
    if not QUALITY_NOT_QUITE <= quality <= QUALITY_EASY:
        raise ValueError(f"quality must be 2-5, got {quality}")
    if quality < QUALITY_HARD:
        return Schedule(ease_factor=current.ease_factor, interval_days=1, repetitions=0)

    miss = 5 - quality
    ease_factor = max(
        MIN_EASE_FACTOR, round(current.ease_factor + (0.1 - miss * (0.08 + miss * 0.02)), 4)
    )
    repetitions = current.repetitions + 1
    if repetitions == 1:
        interval_days = 1
    elif repetitions == 2:
        interval_days = 6
    else:
        interval_days = int(current.interval_days * ease_factor + 0.5)
    return Schedule(ease_factor=ease_factor, interval_days=interval_days, repetitions=repetitions)
