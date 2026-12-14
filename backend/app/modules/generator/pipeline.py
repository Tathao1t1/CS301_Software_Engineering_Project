"""Turning one topic's documents into checked items.

    build_request  -> read the topic's PDFs into numbered documents and pages
    ItemGenerator  -> ask a model for candidate items (Gemini in `gemini.py`, fakes in tests)
    check          -> keep only candidates whose quote is really on the cited page (D9)

Nothing here touches the database; `load` hands accepted items to Courses & Content.
"""

import unicodedata
from dataclasses import dataclass, field, replace
from pathlib import Path
from typing import Protocol

from app.modules.generator.extract import MIN_TEXT_CHARS, page_images, page_texts
from app.modules.generator.manifests import CourseManifest, DocumentKind, TopicSource

FORMATS = ("vocabulary", "exam_concept")
MIN_QUOTE_CHARS = 12
MAX_QUOTE_CHARS = 500
MAX_QUESTION_CHARS = 500
MAX_ANSWER_CHARS = 300


@dataclass(frozen=True)
class SourcePage:
    number: int
    text: str
    # A picture of the page when its text came from OCR, so the model can read it properly.
    image: bytes | None = None


@dataclass(frozen=True)
class SourceDocument:
    # Numbered from 1 within the request; candidates cite documents by this number.
    number: int
    file: str
    title: str
    kind: DocumentKind
    pages: tuple[SourcePage, ...]


@dataclass(frozen=True)
class TopicRequest:
    course_name: str
    course_code: str
    topic_name: str
    documents: tuple[SourceDocument, ...]

    def page(self, document: int, page: int) -> SourcePage | None:
        for doc in self.documents:
            if doc.number == document:
                return next((p for p in doc.pages if p.number == page), None)
        return None

    def document(self, number: int) -> SourceDocument | None:
        return next((doc for doc in self.documents if doc.number == number), None)


@dataclass(frozen=True)
class Candidate:
    """An item as the model proposed it, before checking."""

    document: int
    page: int
    quote: str
    question: str
    answer: str
    format: str
    # Learning aids (D70), written with the item or added later; checked by `aid_problem`.
    gap: dict | None = None
    key_terms: tuple[str, ...] = ()
    # The model that wrote this item when it is not the file's model (e.g. Claude, D72).
    model: str | None = None
    # The title of the journey stop that teaches this item (D73); checked against the journey
    # by `jobs.recheck_topic`.
    stop: str | None = None


class ItemGenerator(Protocol):
    """Proposes items for one topic. Model names are configuration (D39)."""

    model_name: str

    def generate(self, request: TopicRequest) -> list[Candidate]: ...


class GeneratorUnavailable(Exception):
    """The model could not be reached or returned something unusable."""


def build_request(manifest: CourseManifest, topic: TopicSource, slides_dir: Path) -> TopicRequest:
    """Read a topic's documents. Near-empty pages and pages already seen in the topic are
    dropped: the first is mostly bare diagrams and title slides (D10), the second comes from
    a course posting a lecture both in parts and as a full deck."""
    folder = slides_dir / manifest.folder
    seen: set[str] = set()
    documents = []
    for doc in topic.documents:
        pdf = folder / doc.file
        if not pdf.exists():
            raise FileNotFoundError(f"Missing course file: {pdf}")
        kept: list[tuple[int, str, bool]] = []
        for number, page in enumerate(page_texts(pdf), start=1):
            key = normalise(page.text)
            if len(key) < MIN_TEXT_CHARS or key in seen:
                continue
            seen.add(key)
            kept.append((number, page.text, page.ocr))
        images = page_images(pdf, [number for number, _, ocr in kept if ocr])
        pages = tuple(SourcePage(number, text, images.get(number)) for number, text, _ in kept)
        if pages:
            documents.append(
                SourceDocument(len(documents) + 1, doc.file, doc.title, doc.kind, pages)
            )
    return TopicRequest(manifest.name, manifest.course_code, topic.name, tuple(documents))


_PUNCTUATION = str.maketrans(
    {"‘": "'", "’": "'", "“": '"', "”": '"', "–": "-", "—": "-"}
)


def normalise(text: str) -> str:
    """Case, whitespace, curly quotes and dashes ignored; every other character must match."""
    text = unicodedata.normalize("NFKC", text).translate(_PUNCTUATION)
    return " ".join(text.lower().split())


QUOTE_NOT_ON_PAGE = "quote is not on the cited page (D9)"


def rejection_reason(candidate: Candidate, request: TopicRequest) -> str | None:
    """Why a candidate cannot be kept, or None if it passes."""
    if candidate.format not in FORMATS:
        return f"unknown format {candidate.format!r}"
    if not candidate.question.strip() or not candidate.answer.strip():
        return "empty question or answer"
    if len(candidate.question) > MAX_QUESTION_CHARS or len(candidate.answer) > MAX_ANSWER_CHARS:
        return "question or answer too long for a short-answer item (D15)"
    return quote_problem(request, candidate.document, candidate.page, candidate.quote) or aid_problem(
        candidate
    )


MAX_GAP_CHARS = 200
MAX_GAP_ANSWER_WORDS = 4
GAP_MARK = "___"


def aid_problem(candidate: Candidate) -> str | None:
    """Why an item's learning aids (D70) cannot be used, or None. Both are optional.

    The gap sentence has one blank; its answer is a few words taken from the item's answer or
    quote, so a correct gap never teaches something the slide does not say. The two wrong
    options differ from it and from each other. Key terms are phrases of the answer.
    """
    gap = candidate.gap
    if gap is not None:
        text, answer, wrong = gap.get("text", ""), gap.get("answer", ""), gap.get("wrong", [])
        if text.count(GAP_MARK) != 1 or len(text) > MAX_GAP_CHARS:
            return f"gap: the sentence needs exactly one {GAP_MARK} and at most {MAX_GAP_CHARS} characters"
        if not answer.strip() or len(answer.split()) > MAX_GAP_ANSWER_WORDS:
            return f"gap: the answer must be 1 to {MAX_GAP_ANSWER_WORDS} words"
        source = normalise(candidate.answer) + " " + normalise(candidate.quote)
        if normalise(answer) not in source:
            return "gap: the answer must come from the item's answer or quote"
        options = [normalise(answer), *(normalise(w) for w in wrong)]
        if len(wrong) != 2 or not all(options) or len(set(options)) != 3:
            return "gap: needs two different wrong options, neither equal to the answer"
    for term in candidate.key_terms:
        if not term.strip() or normalise(term) not in normalise(candidate.answer):
            return f"key term {term!r} is not in the answer"
    if len(candidate.key_terms) > 4:
        return "at most 4 key terms"
    return None


def quote_problem(request: TopicRequest, document: int, page_number: int, quote: str) -> str | None:
    """Why a quote does not support a citation, or None if it is on the cited page (D9)."""
    page = request.page(document, page_number)
    if page is None:
        return f"cites document {document}, page {page_number}, which was not given"
    wanted = normalise(quote)
    if not MIN_QUOTE_CHARS <= len(wanted) <= MAX_QUOTE_CHARS:
        return "quote too short or too long"
    text = normalise(page.text)
    if wanted in text:
        return None
    if page.image is not None and _words_in_order(wanted.split(), text.split()):
        return None
    return QUOTE_NOT_ON_PAGE


def cited_page(request: TopicRequest, document: int, page_number: int, quote: str) -> int:
    """The page a quote is really on: the cited one, or the page just before or after when the
    model cited the slide number printed on the slide instead of the PDF page."""
    if quote_problem(request, document, page_number, quote) != QUOTE_NOT_ON_PAGE:
        return page_number
    for page in (page_number - 1, page_number + 1):
        if quote_problem(request, document, page, quote) is None:
            return page
    return page_number


# OCR reads two-column slides line by line across both columns, so one sentence can come
# out split around lines of the other column. On OCR pages a quote passes if its words
# appear on the page in order within a short stretch: every word must still be there.
MAX_EXTRA_WORDS_FACTOR = 2


def _words_in_order(quote: list[str], page: list[str]) -> bool:
    """True if `quote` is a subsequence of `page` spanning at most about 3x its length."""
    limit = len(quote) * (1 + MAX_EXTRA_WORDS_FACTOR)
    for start, word in enumerate(page):
        if word != quote[0]:
            continue
        matched, end = 1, start
        for position in range(start + 1, min(len(page), start + limit)):
            if matched == len(quote):
                break
            if page[position] == quote[matched]:
                matched, end = matched + 1, position
        if matched == len(quote) and end - start < limit:
            return True
    return False


@dataclass
class TopicResult:
    accepted: list[dict] = field(default_factory=list)
    rejected: list[dict] = field(default_factory=list)


def _fix_page(candidate: Candidate, request: TopicRequest) -> Candidate:
    """Models sometimes cite the slide number printed on a slide, which can be one off from
    the PDF page. If the quote is not on the cited page but is on the page just before or
    after, cite the page it is really on. The quote is still checked, on the corrected page."""
    if rejection_reason(candidate, request) != QUOTE_NOT_ON_PAGE:
        return candidate
    page = cited_page(request, candidate.document, candidate.page, candidate.quote)
    return replace(candidate, page=page)


def check(candidates: list[Candidate], request: TopicRequest) -> TopicResult:
    """Split candidates into accepted and rejected; a repeated question counts as rejected."""
    result = TopicResult()
    questions: set[str] = set()
    for candidate in (_fix_page(c, request) for c in candidates):
        doc = request.document(candidate.document)
        record = {
            "question": candidate.question.strip(),
            "answer": candidate.answer.strip(),
            "format": candidate.format,
            "document_file": doc.file if doc else None,
            "document_title": doc.title if doc else None,
            "page": candidate.page,
            "quote": candidate.quote.strip(),
        }
        if candidate.gap is not None:
            record["gap"] = candidate.gap
        if candidate.key_terms:
            record["key_terms"] = list(candidate.key_terms)
        if candidate.model:
            record["model"] = candidate.model
        if candidate.stop:
            record["stop"] = candidate.stop
        reason = rejection_reason(candidate, request)
        if reason is None and normalise(candidate.question) in questions:
            reason = "repeats an earlier question"
        if reason is None:
            questions.add(normalise(candidate.question))
            result.accepted.append(record)
        else:
            result.rejected.append({**record, "reason": reason})
    return result
