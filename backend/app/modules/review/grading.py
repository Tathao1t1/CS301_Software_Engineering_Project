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


# A list item longer than this many words is a phrase, not a term, so lists of them go to the grader.
MAX_LIST_ITEM_WORDS = 4
# Questions whose answer is a sequence: the order is part of the answer.
_ORDERED = re.compile(r"\b(order|sequence|steps?|stages?|first|then|rank|ranking)\b")
_LIST_SPLIT = re.compile(r"\s*(?:[,;/\n]|\band\b|&)\s*")


def _list_items(text: str) -> list[str]:
    return [part for part in _LIST_SPLIT.split(normalise(text)) if part]


def is_same_list(typed: str, target: str, question: str) -> bool:
    """True when the target is a list of short terms and the typed answer names the same terms
    in any order ("brightness, contrast, hue and saturation"), so it is Correct without asking
    the grader (D85). Not for questions that ask for an order, and False only means "ask"."""
    if _ORDERED.search(normalise(question)):
        return False
    wanted = _list_items(target)
    if len(wanted) < 2 or any(len(term.split()) > MAX_LIST_ITEM_WORDS for term in wanted):
        return False
    given = _list_items(typed)
    return len(given) == len(wanted) and set(given) == set(wanted)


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
