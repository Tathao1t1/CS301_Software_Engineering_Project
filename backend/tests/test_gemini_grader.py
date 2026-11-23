"""The Gemini grader with a fake client: no network calls."""

from types import SimpleNamespace

import pytest
from google.genai import types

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
