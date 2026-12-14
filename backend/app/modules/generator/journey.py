"""Learning journeys (D64): a short guided walk through one topic, generated from its slides.

A journey is a map of the lecture's big questions ("stops"), each answered by a few small
cards, followed by key takeaways and, when the lecture has formulas, a cheat sheet.

    JourneyWriter -> ask a model for a journey (Gemini below, fakes in tests)
    from_model    -> turn the model's output into the stored format (documents named by file)
    check         -> flag every card that breaks a rule; flagged cards are never loaded

Grounded cards (concept, formula, compare, think, steps), takeaways and cheat-sheet formulas
must quote their page like items do (D9). Analogy, example, table and diagram cards may go
beyond the slides; they are labelled as such in the app and checked by a person during review.
Diagrams are Mermaid source that the app draws; the model never returns HTML (D66).

Journeys may also be written outside this module (by hand or by another model) straight in the
stored format; `check` and `journey-load` treat them the same way.
"""

import re
import time
from typing import Any, Literal, Protocol

from google import genai
from google.genai import errors, types
from pydantic import BaseModel, ValidationError

from app.modules.generator.gemini import RETRY_WAITS_SECONDS, TIMEOUT_MS, build_contents
from app.modules.generator.pipeline import (
    GeneratorUnavailable,
    TopicRequest,
    cited_page,
    quote_problem,
)

CardKind = Literal[
    "concept", "formula", "example", "think", "compare", "analogy", "steps", "table", "diagram"
]
GROUNDED_KINDS = {"concept", "formula", "compare", "think", "steps"}

# The fields each kind shows, and which of them must be filled in.
CARD_FIELDS: dict[str, tuple[str, ...]] = {
    "concept": ("heading", "text", "points"),
    "formula": ("heading", "latex", "read_as", "terms"),
    "example": ("heading", "steps", "result"),
    "think": ("prompt", "answer"),
    "compare": ("left_title", "left_points", "right_title", "right_points"),
    "analogy": ("heading", "text"),
    "steps": ("heading", "steps"),
    "table": ("heading", "columns", "rows", "caption"),
    "diagram": ("heading", "mermaid", "caption"),
}
REQUIRED_FIELDS: dict[str, tuple[str, ...]] = {
    "concept": ("heading", "text"),
    "formula": ("latex", "read_as"),
    "example": ("heading", "steps"),
    "think": ("prompt", "answer"),
    "compare": ("left_title", "left_points", "right_title", "right_points"),
    "analogy": ("text",),
    "steps": ("heading", "steps"),
    "table": ("columns", "rows"),
    "diagram": ("mermaid", "caption"),
}
# Journeys are meant to be read quickly: no card text runs on.
MAX_TEXT_CHARS = 400
MAX_POINTS = 5
MAX_TABLE_COLUMNS = 5
MAX_TABLE_ROWS = 8
MAX_MERMAID_CHARS = 1500
# A pacing note only (D73): a stop reads a few cards, then asks its questions.
MAX_STOP_CARDS = 4
# Diagram types the app draws. Interactivity (click) and init directives are refused.
MERMAID_TYPES = ("flowchart", "graph", "stateDiagram-v2", "stateDiagram", "sequenceDiagram")
MERMAID_REFUSED = re.compile(r"^\s*(click\s|%%\{)|<\s*script", re.IGNORECASE | re.MULTILINE)

INSTRUCTIONS = """\
You turn one lecture into a short learning journey for university students revising for an
exam. You are given the text of one topic's course documents: lecture slides and, for some
topics, review material (worksheets, quizzes, answer keys). Pages whose text came from OCR
also come with an image of the page; OCR text can contain recognition errors, so read the
image to understand such a page.

The journey walks the student through the lecture once more, briefly and actively, in about
10 to 15 minutes. It is not a copy of the slides: pick what matters most for understanding
and for the exam, and leave out logistics, agendas, title slides and asides.

Structure:
- "title": the topic in a few words. "overview": one sentence saying what the student will
  be able to do after the journey.
- "stops": 4 to 7 stops in the lecture's order. Each stop answers one big question of the
  lecture ("question", e.g. "What number is the agent trying to maximize?") and has a short
  "title" (e.g. "The goal: return and discount"). Together the questions should read like
  the whole lecture in a handful of questions.
- Each stop has a "hook": one or two sentences saying why the question matters, as a problem,
  a contrast with something the student already knows, or a puzzle. Never a definition.
- Each stop has 3 to 6 "cards", building the idea one step at a time. Vary the kinds: a stop
  that is all concept and formula cards reads like the slides again. Across the journey use
  2 to 4 "example" cards (work through the numbers, preferably an example from the
  documents), 1 or 2 "analogy" cards, a "compare" card wherever two ideas are easily
  confused, a "steps" card for each algorithm or procedure, and 1 to 3 "diagram" cards where
  a picture of a loop, a flow or a structure helps. End most stops with a "think" card.
  Never put three concept cards in a row.
- "takeaways": 4 to 8 one-sentence key takeaways of the whole lecture.
- "cheat_sheet": the lecture's important formulas, each with a short "name". Leave it empty
  when the lecture has no formulas.

Card kinds and their fields (leave the other fields empty):
- "concept": "heading", "text" (at most two short sentences), optional "points" (at most 4,
  each at most about 15 words).
- "formula": optional "heading", "latex" (a formula that appears in the documents, written
  in LaTeX without $ signs), "read_as" (what the formula means, in one plain sentence a
  student could say out loud, e.g. "the return now is the reward now plus gamma times the
  return from the next step"; never spell out the symbols), "terms" (each symbol with its
  meaning in a few words).
- "example": "heading", "steps" (a short worked example, one line per step), "result".
  Prefer an example from the documents; if you write your own, every number must be right.
- "think": "prompt" (a question the student can answer from what this stop just showed) and
  "answer" (one or two sentences, or the worked result). Use worksheet and quiz questions
  from the review material when they fit.
- "compare": two related ideas side by side: "left_title", "left_points", "right_title",
  "right_points".
- "steps": a procedure or algorithm from the documents: "heading", "steps" (one short line
  per step, in order).
- "table": a small grid such as a Q-table or a truth table: "heading", "columns" (2 to 5
  headers), "rows" (at most 8, each with one cell per column), optional "caption".
- "diagram": a Mermaid diagram the app draws: "mermaid" (a "flowchart LR", "flowchart TD",
  "stateDiagram-v2" or "sequenceDiagram", at most about 12 nodes, short labels in double
  quotes, no styling, no click handlers) and "caption" (one sentence saying what to notice).
- "analogy": an everyday comparison that makes a hard idea click ("heading", "text"), e.g.
  "a state value is how good a restaurant is overall; an action value is how good one dish
  there is".

Grounding:
1. Every concept, formula, compare and think card, every takeaway and every cheat-sheet
   formula rests on one page. Copy into "quote" a passage from that page's TEXT exactly as
   it appears there, character for character, including any OCR errors (at least a few
   words, at most about two sentences), and cite the page with "document" and "page", using
   the numbers in the "--- Document d, page p ---" headers. Cards whose quote is not on the
   cited page are discarded automatically.
2. Facts, definitions and formulas come only from these documents. Analogy and example cards
   may go beyond them; cite a page for them too when one supports them, otherwise use
   document 0, page 0 and an empty quote.
3. Never refer to "the slide", "the figure" or "this lecture"; the student does not have
   the slides open.
4. Be concise and talk to the student: short plain sentences, no filler, no repetition
   between cards. Write "points" as short full statements, not noun phrases.

Style (what makes a journey easy to follow):
- Headings state the idea ("Later rewards count less"), not a label ("Discounted Return").
- Explain every term in plain words the first time it appears, before it is used in a
  formula. Write for a student who missed the lecture.
- Pick one or two running examples from the documents and come back to them in later stops.
- Follow every formula with numbers plugged into it (an "example" card).
- At most about 20 words per sentence; talk to "you"; avoid stacked nouns and jargon such as
  "optimizes agent decisions through environmental interaction".
- A "think" card asks about understanding (why, what if, what changes), not trivia.
"""


class _Term(BaseModel):
    symbol: str
    meaning: str


class _Card(BaseModel):
    kind: CardKind
    heading: str = ""
    text: str = ""
    points: list[str] = []
    latex: str = ""
    read_as: str = ""
    terms: list[_Term] = []
    steps: list[str] = []
    result: str = ""
    prompt: str = ""
    answer: str = ""
    left_title: str = ""
    left_points: list[str] = []
    right_title: str = ""
    right_points: list[str] = []
    columns: list[str] = []
    rows: list[list[str]] = []
    mermaid: str = ""
    caption: str = ""
    document: int = 0
    page: int = 0
    quote: str = ""


class _Stop(BaseModel):
    question: str
    title: str
    hook: str = ""
    cards: list[_Card]


class _Takeaway(BaseModel):
    text: str
    document: int
    page: int
    quote: str


class _Formula(BaseModel):
    name: str
    latex: str
    document: int
    page: int
    quote: str


class _Journey(BaseModel):
    title: str
    overview: str
    stops: list[_Stop]
    takeaways: list[_Takeaway]
    cheat_sheet: list[_Formula]


class JourneyWriter(Protocol):
    """Proposes a journey for one topic, in the model's format (documents by number)."""

    model_name: str

    def write(self, request: TopicRequest) -> dict[str, Any]: ...


class GeminiJourneyWriter:
    def __init__(self, api_key: str, model_name: str) -> None:
        self.model_name = model_name
        self._client = genai.Client(
            api_key=api_key, http_options=types.HttpOptions(timeout=TIMEOUT_MS)
        )

    def _call(self, request: TopicRequest) -> types.GenerateContentResponse:
        return self._client.models.generate_content(
            model=self.model_name,
            contents=build_contents(request),
            config=types.GenerateContentConfig(
                system_instruction=INSTRUCTIONS,
                response_mime_type="application/json",
                response_schema=_Journey,
                temperature=0.4,
            ),
        )

    def write(self, request: TopicRequest) -> dict[str, Any]:
        for wait in (*RETRY_WAITS_SECONDS, None):
            try:
                response = self._call(request)
                break
            except errors.ServerError as error:
                if wait is None:
                    raise GeneratorUnavailable(str(error)) from error
                print(f"    {error.code} from Gemini; retrying in {wait} s", flush=True)
                time.sleep(wait)
            except Exception as error:  # network, quota, safety block
                raise GeneratorUnavailable(str(error)) from error
        parsed = response.parsed
        try:
            journey = parsed if isinstance(parsed, _Journey) else _Journey.model_validate(parsed)
        except ValidationError as error:
            raise GeneratorUnavailable(f"Unusable journey: {(response.text or '')[:200]}") from error
        return journey.model_dump()


# --- The stored format -------------------------------------------------------------------
# Citations name the document by file and title (like generated items), so a journey file
# can be re-checked and loaded without knowing the request's document numbering.


def _cite(request: TopicRequest, document: int, page: int, quote: str) -> dict | None:
    if not quote.strip():
        return None
    doc = request.document(document)
    return {
        "document_file": doc.file if doc else None,
        "document_title": doc.title if doc else None,
        "page": page,
        "quote": quote.strip(),
    }


def _clean(value: Any) -> Any:
    if isinstance(value, str):
        return value.strip()
    if isinstance(value, list):
        return [_clean(v) for v in value if not (isinstance(v, str) and not v.strip())]
    if isinstance(value, dict):
        return {k: _clean(v) for k, v in value.items()}
    return value


def from_model(raw: dict[str, Any], request: TopicRequest) -> dict[str, Any]:
    """The model's journey in the stored format: only each card's own fields, and citations
    by document file. Not checked yet."""
    journey = _Journey.model_validate(raw)
    stops = []
    for stop in journey.stops:
        cards = []
        for card in stop.cards:
            data = card.model_dump()
            stored = {"kind": card.kind}
            stored.update({field: _clean(data[field]) for field in CARD_FIELDS[card.kind]})
            stored["cite"] = _cite(request, card.document, card.page, card.quote)
            cards.append(stored)
        stops.append(
            {
                "question": stop.question.strip(),
                "title": stop.title.strip(),
                "hook": stop.hook.strip(),
                "cards": cards,
            }
        )
    return {
        "title": journey.title.strip(),
        "overview": journey.overview.strip(),
        "stops": stops,
        "takeaways": [
            {"text": t.text.strip(), "cite": _cite(request, t.document, t.page, t.quote)}
            for t in journey.takeaways
        ],
        "cheat_sheet": [
            {
                "name": f.name.strip(),
                "latex": f.latex.strip(),
                "cite": _cite(request, f.document, f.page, f.quote),
            }
            for f in journey.cheat_sheet
        ],
    }


def _number(request: TopicRequest, document_file: str | None) -> int:
    return next((doc.number for doc in request.documents if doc.file == document_file), 0)


def _check_cite(entry: dict, request: TopicRequest, *, required: bool) -> str | None:
    """Check (and correct the page of) an entry's citation. An optional citation that fails
    is dropped rather than flagged: the entry stands without it."""
    cite = entry.get("cite")
    if cite is None:
        return "needs a quote from its page (D9)" if required else None
    number = _number(request, cite.get("document_file"))
    cite["page"] = cited_page(request, number, cite["page"], cite["quote"])
    problem = quote_problem(request, number, cite["page"], cite["quote"])
    if problem is None:
        return None
    if required:
        return problem
    entry["cite"] = None
    return None


def _too_long(values: list[Any]) -> bool:
    for value in values:
        if isinstance(value, str) and len(value) > MAX_TEXT_CHARS:
            return True
        if isinstance(value, list):
            if any(isinstance(v, str) and len(v) > MAX_TEXT_CHARS for v in value):
                return True
            if any(isinstance(v, (dict, list)) and _too_long(_values(v)) for v in value):
                return True
    return False


def _values(value: dict | list) -> list[Any]:
    return list(value.values()) if isinstance(value, dict) else value


def _table_problem(card: dict) -> str | None:
    columns, rows = card.get("columns") or [], card.get("rows") or []
    if not 2 <= len(columns) <= MAX_TABLE_COLUMNS:
        return f"a table needs 2 to {MAX_TABLE_COLUMNS} columns"
    if len(rows) > MAX_TABLE_ROWS:
        return f"a table has at most {MAX_TABLE_ROWS} rows"
    if any(not isinstance(row, list) or len(row) != len(columns) for row in rows):
        return "every table row needs one cell per column"
    return None


def _diagram_problem(card: dict) -> str | None:
    source = card.get("mermaid") or ""
    first = source.strip().split(maxsplit=1)[0] if source.strip() else ""
    if first not in MERMAID_TYPES:
        return f"diagram must start with one of: {', '.join(MERMAID_TYPES)}"
    if len(source) > MAX_MERMAID_CHARS:
        return f"diagram longer than {MAX_MERMAID_CHARS} characters"
    if MERMAID_REFUSED.search(source):
        return "diagram uses click handlers, init directives or HTML"
    return None


def card_problem(card: dict, request: TopicRequest) -> str | None:
    """Why a card cannot be shown, or None if it passes."""
    kind = card.get("kind")
    if kind not in CARD_FIELDS:
        return f"unknown card kind {kind!r}"
    missing = [field for field in REQUIRED_FIELDS[kind] if not card.get(field)]
    if missing:
        return f"missing {', '.join(missing)}"
    text_fields = [field for field in CARD_FIELDS[kind] if field != "mermaid"]
    if _too_long([card.get(field) for field in text_fields]):
        return f"text longer than {MAX_TEXT_CHARS} characters"
    shape = _table_problem(card) if kind == "table" else _diagram_problem(card) if kind == "diagram" else None
    if shape:
        return shape
    for field in ("points", "left_points", "right_points", "steps"):
        if field in CARD_FIELDS[kind] and len(card.get(field) or []) > MAX_POINTS + 3:
            return f"too many {field}"
    if kind == "concept" and len(card.get("points") or []) > MAX_POINTS:
        return "too many points"
    return _check_cite(card, request, required=kind in GROUNDED_KINDS)


def check(journey: dict[str, Any], request: TopicRequest) -> int:
    """Flag every card, takeaway and formula that breaks a rule with a "problem", and clear
    the flag on those that now pass. Returns how many are flagged."""
    flagged = 0

    def mark(entry: dict, problem: str | None) -> None:
        nonlocal flagged
        entry.pop("problem", None)
        if problem:
            entry["problem"] = problem
            flagged += 1

    for stop in journey["stops"]:
        for card in stop["cards"]:
            mark(card, card_problem(card, request))
    for takeaway in journey["takeaways"]:
        problem = "empty takeaway" if not takeaway.get("text") else None
        mark(takeaway, problem or _check_cite(takeaway, request, required=True))
    for formula in journey["cheat_sheet"]:
        problem = "missing name or latex" if not (formula.get("name") and formula.get("latex")) else None
        mark(formula, problem or _check_cite(formula, request, required=True))
    return flagged


def pacing_notes(journey: dict[str, Any]) -> list[str]:
    """Advice for the reviewer about how the journey reads. Unlike `check`, nothing is
    flagged: a stop can break one of these rules for a good reason."""
    notes = []
    for number, stop in enumerate(journey["stops"], start=1):
        kinds = [card.get("kind") for card in stop["cards"] if "problem" not in card]
        if len(kinds) > MAX_STOP_CARDS:
            notes.append(f"stop {number}: {len(kinds)} cards; about 3 keeps a stop to five minutes")
        if not stop.get("hook"):
            notes.append(f"stop {number}: no hook saying why the question matters")
        if any(kinds[i : i + 3] == ["concept"] * 3 for i in range(len(kinds))):
            notes.append(f"stop {number}: three concept cards in a row")
        if "think" not in kinds:
            notes.append(f"stop {number}: no think card")
        for i, kind in enumerate(kinds):
            if kind == "formula" and "example" not in kinds[i + 1 :]:
                notes.append(f"stop {number}: a formula with no worked example after it")
                break
    return notes


def without_flagged(journey: dict[str, Any]) -> dict[str, Any]:
    """The journey as learners see it: flagged entries removed, stops left empty dropped."""
    stops = []
    for stop in journey["stops"]:
        cards = [card for card in stop["cards"] if "problem" not in card]
        if cards:
            stops.append({**stop, "cards": cards})
    return {
        "title": journey["title"],
        "overview": journey["overview"],
        "stops": stops,
        "takeaways": [t for t in journey["takeaways"] if "problem" not in t],
        "cheat_sheet": [f for f in journey["cheat_sheet"] if "problem" not in f],
    }
