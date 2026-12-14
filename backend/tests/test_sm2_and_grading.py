import pytest

from app.modules.review import sm2
from app.modules.review.grading import is_exact_match, is_same_list, normalise


def _review(schedule: sm2.Schedule, *qualities: int) -> sm2.Schedule:
    for quality in qualities:
        schedule = sm2.next_schedule(schedule, quality)
    return schedule


def test_first_two_correct_reviews_give_1_then_6_days() -> None:
    first = sm2.next_schedule(sm2.NEW_ITEM, sm2.QUALITY_GOOD)
    second = sm2.next_schedule(first, sm2.QUALITY_GOOD)

    assert (first.interval_days, first.repetitions) == (1, 1)
    assert (second.interval_days, second.repetitions) == (6, 2)


def test_third_review_multiplies_the_interval_by_the_new_ease_factor() -> None:
    third = _review(sm2.NEW_ITEM, 4, 4, 4)

    # Good leaves EF at 2.5; 6 × 2.5 = 15.
    assert third == sm2.Schedule(ease_factor=2.5, interval_days=15, repetitions=3)


@pytest.mark.parametrize(
    ("quality", "ease_factor"),
    [(sm2.QUALITY_HARD, 2.36), (sm2.QUALITY_GOOD, 2.5), (sm2.QUALITY_EASY, 2.6)],
)
def test_ease_factor_follows_the_formula(quality: int, ease_factor: float) -> None:
    assert sm2.next_schedule(sm2.NEW_ITEM, quality).ease_factor == pytest.approx(ease_factor)


def test_ease_factor_never_drops_below_the_floor() -> None:
    schedule = _review(sm2.NEW_ITEM, *[sm2.QUALITY_HARD] * 20)

    assert schedule.ease_factor == sm2.MIN_EASE_FACTOR


def test_fractional_intervals_round_to_the_nearest_day() -> None:
    # Hard three times: EF 2.36, 2.22, 2.08; third interval 6 × 2.08 = 12.48 → 12.
    assert _review(sm2.NEW_ITEM, 3, 3, 3).interval_days == 12
    # Easy three times: EF reaches 2.8; 6 × 2.8 = 16.8 → 17.
    assert _review(sm2.NEW_ITEM, 5, 5, 5).interval_days == 17


def test_not_quite_resets_the_interval_and_keeps_the_ease_factor() -> None:
    learned = _review(sm2.NEW_ITEM, 5, 5, 5)

    failed = sm2.next_schedule(learned, sm2.QUALITY_NOT_QUITE)

    assert failed == sm2.Schedule(
        ease_factor=learned.ease_factor, interval_days=1, repetitions=0
    )
    # The sequence starts again: 1 day, then 6.
    assert _review(failed, 4, 4).interval_days == 6


@pytest.mark.parametrize(
    ("repetitions", "interval_days", "level"),
    [(0, 1, 1), (1, 1, 2), (2, 2, 2), (2, 3, 3), (2, 6, 3), (3, 7, 4), (3, 20, 4), (4, 21, 5), (5, 59, 5), (6, 60, 6)],
)
def test_memory_level_comes_from_the_last_result_then_the_interval(
    repetitions: int, interval_days: int, level: int
) -> None:
    schedule = sm2.Schedule(ease_factor=2.5, interval_days=interval_days, repetitions=repetitions)
    assert sm2.memory_level(schedule) == level


def test_quality_outside_2_to_5_is_rejected() -> None:
    with pytest.raises(ValueError):
        sm2.next_schedule(sm2.NEW_ITEM, 1)
    with pytest.raises(ValueError):
        sm2.next_schedule(sm2.NEW_ITEM, 6)


@pytest.mark.parametrize(
    ("typed", "target"),
    [
        ("central processing unit", "Central Processing Unit"),
        ("  Central   processing\tunit  ", "Central processing unit"),
        ("Central processing unit.", "Central processing unit"),
        ("it’s a “stack”", "It's a \"stack\""),
        ("first-in – first-out", "first-in - first-out"),
        ("Straße", "STRASSE"),
        ("café", "café"),
    ],
)
def test_exact_match_ignores_case_spacing_quotes_dashes_and_trailing_punctuation(
    typed: str, target: str
) -> None:
    assert is_exact_match(typed, target)


@pytest.mark.parametrize(
    ("typed", "target"),
    [
        ("cafe", "café"),  # diacritics are kept
        ("O(n log n)", "O(n) log n"),  # internal punctuation is kept
        ("processing unit", "central processing unit"),
        ("", "stack"),
    ],
)
def test_exact_match_keeps_diacritics_and_internal_punctuation(typed: str, target: str) -> None:
    assert not is_exact_match(typed, target)


def test_normalise_strips_only_trailing_punctuation() -> None:
    assert normalise("  What?  Yes!! ") == "what? yes"


@pytest.mark.parametrize(
    "typed",
    [
        "Brightness, contrast, hue and saturation.",
        "hue, saturation, contrast, brightness",
        "contrast; brightness; saturation & hue",
    ],
)
def test_same_list_in_any_order_is_correct_without_the_grader(typed: str) -> None:
    target = "Brightness, contrast, saturation, and hue."
    question = "Which image properties are adjusted during image color manipulation?"
    assert is_same_list(typed, target, question)


@pytest.mark.parametrize(
    ("typed", "target", "question"),
    [
        # a term missing or added
        ("brightness, contrast, hue", "Brightness, contrast, saturation, and hue.", "Which properties?"),
        ("brightness, contrast, hue, saturation, blur", "Brightness, contrast, saturation, and hue.", "Which?"),
        # one term only: not a list
        ("demand", "Demand", "Which curve?"),
        # the order is the answer
        ("execute, decode, fetch", "Fetch, decode, execute", "In what order does the CPU run the steps?"),
        # long items are phrases for the grader to judge
        (
            "it helps generalisation, it reduces overfitting a lot",
            "It reduces overfitting a lot, it helps generalisation",
            "Why augment?",
        ),
    ],
)
def test_lists_that_differ_or_need_judging_go_to_the_grader(typed: str, target: str, question: str) -> None:
    assert not is_same_list(typed, target, question)
