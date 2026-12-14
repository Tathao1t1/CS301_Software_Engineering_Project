"""The Gemini grader with a fake client: no network calls."""

from types import SimpleNamespace

import pytest
from google.genai import errors, types

from app.modules.review import GeminiGrader, GraderUnavailable
from app.modules.review.gemini_grader import build_prompt

ARGS = {
    "question": "What does the Program Counter hold?",
    "target": "The address of the next instruction.",
    "answer": "next instruction address",
    "quote": None,
}


class FakeModels:
    def __init__(self, response=None, error: Exception | None = None) -> None:
        self.response = response
        self.error = error
        self.calls: list[dict] = []

    def generate_content(self, **kwargs):
        self.calls.append(kwargs)
        if self.error:
            raise self.error
        return self.response


def _grader(response=None, error: Exception | None = None) -> tuple[GeminiGrader, FakeModels]:
    models = FakeModels(response, error)
    return GeminiGrader("unused", "test-model", client=SimpleNamespace(models=models)), models


def _response(parsed, text: str = "") -> SimpleNamespace:
    return SimpleNamespace(parsed=parsed, text=text)


def test_verdict_reason_and_model_come_back() -> None:
    grader, models = _grader(_response({"correct": True, "reason": " Names the address. "}))

    verdict = grader.grade(**ARGS)

    assert verdict.correct is True
    assert verdict.reason == "Names the address."
    assert verdict.model == "test-model"
    assert models.calls[0]["model"] == "test-model"
    config = models.calls[0]["config"]
    assert config.temperature == 0
    assert config.thinking_config.thinking_level == types.ThinkingLevel.MINIMAL


def test_not_quite_comes_back() -> None:
    grader, _ = _grader(_response({"correct": False, "reason": "Missing: address."}))
    assert grader.grade(**ARGS).correct is False


@pytest.mark.parametrize(
    "response",
    [
        _response(None, text=""),  # blocked or empty
        _response({"correct": "maybe"}),  # malformed
        _response({"correct": True, "reason": "   "}),  # no reason to show
    ],
)
def test_unusable_response_means_self_marking(response) -> None:
    grader, _ = _grader(response)
    with pytest.raises(GraderUnavailable):
        grader.grade(**ARGS)


def test_timeout_or_network_error_means_self_marking() -> None:
    grader, _ = _grader(error=TimeoutError("8 s"))
    with pytest.raises(GraderUnavailable):
        grader.grade(**ARGS)


def test_prompt_fences_the_answer_and_includes_the_quote_only_when_present() -> None:
    without = build_prompt(**ARGS)
    with_quote = build_prompt(**{**ARGS, "quote": "PC holds the address of the next instruction"})

    assert "<answer>\nnext instruction address\n</answer>" in without
    assert "Course passage" not in without
    assert "Course passage: PC holds the address" in with_quote


class SequenceModels:
    """Answers each call with the next outcome: an exception to raise or a response."""

    def __init__(self, *outcomes) -> None:
        self.outcomes = list(outcomes)
        self.calls: list[dict] = []

    def generate_content(self, **kwargs):
        self.calls.append(kwargs)
        outcome = self.outcomes.pop(0)
        if isinstance(outcome, Exception):
            raise outcome
        return outcome


class FakeClock:
    def __init__(self) -> None:
        self.now = 0.0
        self.pauses: list[float] = []

    def __call__(self) -> float:
        return self.now

    def sleep(self, seconds: float) -> None:
        self.pauses.append(seconds)
        self.now += seconds


def _sequence_grader(*outcomes) -> tuple[GeminiGrader, SequenceModels, FakeClock]:
    models, clock = SequenceModels(*outcomes), FakeClock()
    grader = GeminiGrader(
        "unused", "test-model", client=SimpleNamespace(models=models), clock=clock, sleep=clock.sleep
    )
    return grader, models, clock


def _busy(code: int = 429) -> errors.APIError:
    return errors.ClientError(code, {"error": {"message": "busy", "status": "RESOURCE_EXHAUSTED"}})


def test_a_busy_answer_is_retried_once_within_the_8_seconds() -> None:
    ok = _response({"correct": True, "reason": "Names the address."})
    grader, models, clock = _sequence_grader(_busy(), ok)

    assert grader.grade(**ARGS).correct is True
    assert len(models.calls) == 2
    assert clock.pauses == [1.0]
    # The retry gets only what is left of the 8 s.
    assert models.calls[1]["config"].http_options.timeout == 7_000


def test_a_second_busy_answer_means_self_marking_with_the_cause() -> None:
    grader, models, _ = _sequence_grader(_busy(), _busy(503))
    with pytest.raises(GraderUnavailable, match="503"):
        grader.grade(**ARGS)
    assert len(models.calls) == 2


def test_no_retry_when_too_little_time_is_left() -> None:
    grader, models, _ = _sequence_grader(_busy())
    times = iter([0.0, 5.0])  # the first call took 5 s: 8 - 5 - 1 s pause is under 3 s
    grader._clock = lambda: next(times)
    with pytest.raises(GraderUnavailable):
        grader.grade(**ARGS)
    assert len(models.calls) == 1


def test_a_bad_request_is_not_retried() -> None:
    grader, models, _ = _sequence_grader(errors.ClientError(400, {"error": {"message": "bad"}}))
    with pytest.raises(GraderUnavailable, match="400"):
        grader.grade(**ARGS)
    assert len(models.calls) == 1
