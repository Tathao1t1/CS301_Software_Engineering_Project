"""Deciding whether a typed answer is correct: the exact-match shortcut and the grader interface."""

import re
import unicodedata
from dataclasses import dataclass
from typing import Protocol

_QUOTES = str.maketrans({"‘": "'", "’": "'", "‚": "'", "“": '"', "”": '"', "„": '"', "`": "'"})
_DASHES = str.maketrans(dict.fromkeys("‐‑‒–—―−", "-"))
_TRAILING_PUNCTUATION = ".,;:!?…"


def normalise(text: str) -> str:
    """The form in which answers are compared for the exact-match shortcut (D30).

    Unicode NFC, case-folding, trimmed and collapsed whitespace, one form of quotes and
    dashes, no trailing punctuation. Diacritics and internal punctuation are kept.
    """
    text = unicodedata.normalize("NFC", text).casefold()
    text = text.translate(_QUOTES).translate(_DASHES)
    text = re.sub(r"\s+", " ", text).strip()
    return text.rstrip(_TRAILING_PUNCTUATION).rstrip()


def is_exact_match(typed: str, target: str) -> bool:
    """True means Correct without asking the grader. False only means "ask the grader"."""
    return normalise(typed) == normalise(target)


@dataclass(frozen=True)
class GraderVerdict:
    correct: bool
    # One sentence shown to the learner (D38).
    reason: str
    # The model that decided, stored in the review log so models can be compared (D39, D61).
    model: str | None = None


class GraderUnavailable(Exception):
    """The grader timed out or cannot be reached; the learner marks their own answer (D31)."""


class Grader(Protocol):
    def grade(
        self, *, question: str, target: str, answer: str, quote: str | None
    ) -> GraderVerdict:
        """Judge `answer` against `target` (D38). Raises GraderUnavailable on failure."""
        ...


class NoGrader:
    """Used when no Gemini key is configured: every answer falls back to self-marking."""

    def grade(
        self, *, question: str, target: str, answer: str, quote: str | None
    ) -> GraderVerdict:
        raise GraderUnavailable
