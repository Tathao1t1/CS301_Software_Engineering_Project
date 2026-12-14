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


# Memory levels (D76): a display label for how well an item is held, like Mastered (D44);
# never used for scheduling. Level 1 = the last review was Not quite; then by interval:
# 2 = 1–2 days, 3 = 3–6, 4 = 7–20, 5 = 21–59 (Mastered, D44), 6 = 60 days or more.
MEMORY_LEVEL_MIN_INTERVALS = ((6, 60), (5, 21), (4, 7), (3, 3))


def memory_level(schedule: Schedule) -> int:
    """The memory level (1–6) of an item that has had at least one outcome."""
    if schedule.repetitions == 0:
        return 1
    for level, min_interval in MEMORY_LEVEL_MIN_INTERVALS:
        if schedule.interval_days >= min_interval:
            return level
    return 2
