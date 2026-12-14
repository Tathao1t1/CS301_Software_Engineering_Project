"""Grouping near-duplicate questions by their text (D7 as amended by D79).

Pure functions. No embeddings: nothing leaves the app (D65). Two questions are grouped when
their normalised text is equal, or when they are in the same topic and share most of their
content words. Grouping is transitive (union-find), so A~B and B~C put A, B, C together.
"""

import re
import unicodedata
from collections.abc import Callable, Sequence

# Content words two questions in one topic must share, as a fraction of all their content
# words (Jaccard), to be grouped; short questions need at least this many content words.
SIMILARITY = 0.75
MIN_CONTENT_WORDS = 2

_STOPWORDS = frozenset(
    [
        *("a", "an", "and", "are", "as", "at", "be", "between", "by", "can", "do", "does"),
        *("for", "from", "how", "in", "is", "it", "its", "of", "on", "or", "that", "the"),
        *("their", "this", "to", "vs", "what", "when", "where", "which", "who", "why", "with"),
        *("you", "your"),
        # Instruction words: "Define X" asks what "What is X?" asks.
        *("define", "describe", "explain", "give", "name"),
    ]
)


def normalise(question: str) -> str:
    """Case, spacing and punctuation ignored: "What is a FSM?" equals "what is a fsm"."""
    text = unicodedata.normalize("NFKC", question).casefold()
    return " ".join(re.findall(r"\w+", text))


def _stem(word: str) -> str:
    """A plural's singular, roughly: "outputs" is "output", "class" stays."""
    return word[:-1] if len(word) > 3 and word.endswith("s") and not word.endswith("ss") else word


def content_words(question: str) -> frozenset[str]:
    return frozenset(_stem(w) for w in normalise(question).split() if w not in _STOPWORDS)


def similar(a: str, b: str) -> bool:
    """Whether two questions of the same topic ask the same thing, by their words alone."""
    if normalise(a) == normalise(b):
        return True
    wa, wb = content_words(a), content_words(b)
    if len(wa) < MIN_CONTENT_WORDS or len(wb) < MIN_CONTENT_WORDS:
        return False
    return len(wa & wb) / len(wa | wb) >= SIMILARITY


def cluster[T](
    items: Sequence[T], question: Callable[[T], str], topic: Callable[[T], object]
) -> list[list[T]]:
    """Group items whose questions are the same (anywhere in the course) or similar (same
    topic). Groups keep the input order, and are ordered by their first item."""
    parent = list(range(len(items)))

    def root(i: int) -> int:
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i

    def join(i: int, j: int) -> None:
        ri, rj = root(i), root(j)
        if ri != rj:
            parent[max(ri, rj)] = min(ri, rj)

    by_text: dict[str, int] = {}
    for i, item in enumerate(items):
        key = normalise(question(item))
        if key in by_text:
            join(by_text[key], i)
        else:
            by_text[key] = i
    for i in range(len(items)):
        for j in range(i + 1, len(items)):
            if topic(items[i]) == topic(items[j]) and similar(question(items[i]), question(items[j])):
                join(i, j)

    groups: dict[int, list[T]] = {}
    for i, item in enumerate(items):
        groups.setdefault(root(i), []).append(item)
    return list(groups.values())
