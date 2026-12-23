"""Learning journeys (D64): the checks, generate -> recheck -> load, and the API.

Uses the small PDFs from test_generator and a fake writer; Gemini is never called.
"""

import json
import uuid
from datetime import UTC, datetime
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.config import settings
from app.modules import courses
from app.modules.courses.seed import seed_courses
from app.modules.generator import journey
from app.modules.generator.jobs import (
    NotApprovedForGemini,
    generate_journey,
    journey_path,
    load_journey,
    recheck_journey,
)
from app.modules.generator.pipeline import build_request
from tests.joining import join
from tests.test_generator import MANIFEST, TOPIC, slides_dir  # noqa: F401 (fixture)

MOORE_QUOTE = "the outputs depend only on the current state"
FSM_QUOTE = "has a finite number of states"


def _card(kind: str = "concept", **fields) -> dict:
    defaults = {
        "concept": {"heading": "Moore machines", "text": "Outputs follow the state."},
        "think": {"prompt": "What do Moore outputs depend on?", "answer": "The current state."},
        "analogy": {"text": "Like a traffic light that shows a colour for each phase."},
        "example": {"heading": "Two states", "steps": ["Start in A", "Input 1 moves to B"]},
        "steps": {"heading": "Run the machine", "steps": ["Read the input", "Move to the next state"]},
        "table": {"heading": "Next state", "columns": ["State", "Input 0", "Input 1"], "rows": [["A", "A", "B"], ["B", "A", "B"]]},
        "diagram": {"mermaid": 'stateDiagram-v2\n  A --> B: "1"\n  B --> A: "0"', "caption": "Each input moves the machine along an arrow."},
    }[kind]
    return {"kind": kind, "document": 1, "page": 3, "quote": MOORE_QUOTE, **defaults, **fields}


def _raw(cards: list[dict] | None = None, **overrides) -> dict:
    raw = {
        "title": "Finite state machines",
        "overview": "Explain how an FSM chooses its outputs.",
        "stops": [
            {
                "question": "What decides a Moore machine's outputs?",
                "title": "Moore outputs",
                "cards": cards if cards is not None else [_card(), _card("think")],
            }
        ],
        "takeaways": [{"text": "Moore outputs depend on the state.", "document": 1, "page": 3, "quote": MOORE_QUOTE}],
        "cheat_sheet": [],
    }
    return {**raw, **overrides}


class FakeWriter:
    model_name = "fake-model"

    def __init__(self, raw: dict) -> None:
        self.raw = raw

    def write(self, request) -> dict:
        return self.raw


def _checked(slides_dir: Path, raw: dict) -> tuple[dict, int]:  # noqa: F811
    request = build_request(MANIFEST, TOPIC, slides_dir)
    content = journey.from_model(raw, request)
    return content, journey.check(content, request)


# --- The checks ------------------------------------------------------------------------------


def test_grounded_cards_need_their_quote_on_the_cited_page(slides_dir: Path) -> None:  # noqa: F811
    content, flagged = _checked(
        slides_dir,
        _raw([
            _card(),
            _card(quote="the outputs depend on the inputs"),
            _card("think", quote=""),
        ]),
    )

    cards = content["stops"][0]["cards"]
    assert flagged == 2
    assert "problem" not in cards[0]
    assert cards[0]["cite"] == {
        "document_file": "lecture.pdf",
        "document_title": "Lecture 5 slides",
        "page": 3,
        "quote": MOORE_QUOTE,
    }
    assert cards[1]["problem"] == "quote is not on the cited page (D9)"
    assert cards[2]["problem"] == "needs a quote from its page (D9)"


def test_analogies_and_examples_may_go_beyond_the_slides(slides_dir: Path) -> None:  # noqa: F811
    content, flagged = _checked(
        slides_dir,
        _raw([
            _card("analogy", document=0, page=0, quote=""),
            _card("example", quote="words that appear on no page at all"),
        ]),
    )

    analogy, example = content["stops"][0]["cards"]
    assert flagged == 0
    assert analogy["cite"] is None
    # A citation that does not hold is dropped from an extra, not flagged.
    assert example["cite"] is None


def test_cards_missing_a_required_field_are_flagged(slides_dir: Path) -> None:  # noqa: F811
    content, flagged = _checked(slides_dir, _raw([_card("think", answer="")]))

    assert flagged == 1
    assert content["stops"][0]["cards"][0]["problem"] == "missing answer"


def test_cards_keep_only_their_own_fields(slides_dir: Path) -> None:  # noqa: F811
    content, _ = _checked(slides_dir, _raw([_card(prompt="stray", latex="x")]))

    assert set(content["stops"][0]["cards"][0]) == {"kind", "heading", "text", "points", "cite"}


def test_steps_cards_are_grounded_while_tables_and_diagrams_may_go_beyond(slides_dir: Path) -> None:  # noqa: F811
    content, flagged = _checked(
        slides_dir,
        _raw([
            _card("steps", quote=""),
            _card("table", document=0, page=0, quote=""),
            _card("diagram", document=0, page=0, quote=""),
        ]),
    )

    steps, table, diagram = content["stops"][0]["cards"]
    assert flagged == 1
    assert steps["problem"] == "needs a quote from its page (D9)"
    assert "problem" not in table and "problem" not in diagram
    assert set(diagram) == {"kind", "heading", "mermaid", "caption", "cite"}


@pytest.mark.parametrize(
    ("fields", "problem"),
    [
        ({"columns": ["Only one"], "rows": [["x"]]}, "a table needs 2 to 5 columns"),
        ({"rows": [["A", "B"]]}, "every table row needs one cell per column"),
        ({"rows": [["A", "A", "B"]] * 9}, "a table has at most 8 rows"),
    ],
)
def test_badly_shaped_tables_are_flagged(slides_dir: Path, fields: dict, problem: str) -> None:  # noqa: F811
    content, _ = _checked(slides_dir, _raw([_card("table", **fields)]))

    assert content["stops"][0]["cards"][0]["problem"] == problem


@pytest.mark.parametrize(
    ("source", "problem"),
    [
        ("pie title Pets", "diagram must start with one of"),
        ('flowchart LR\n  A --> B\n  click A "https://example.com"', "diagram uses click handlers"),
        ("%%{init: {'theme': 'dark'}}%%\nflowchart LR\n  A --> B", "diagram must start with one of"),
        ("flowchart LR\n  A[\"<script>x</script>\"] --> B", "diagram uses click handlers"),
    ],
)
def test_unsafe_or_unknown_diagrams_are_flagged(slides_dir: Path, source: str, problem: str) -> None:  # noqa: F811
    content, _ = _checked(slides_dir, _raw([_card("diagram", mermaid=source)]))

    assert content["stops"][0]["cards"][0]["problem"].startswith(problem)


def test_stops_keep_their_hook(slides_dir: Path) -> None:  # noqa: F811
    raw = _raw()
    raw["stops"][0]["hook"] = "  Why does a vending machine need to remember anything?  "

    content, _ = _checked(slides_dir, raw)

    assert content["stops"][0]["hook"] == "Why does a vending machine need to remember anything?"


def test_pacing_notes_point_out_hard_to_follow_stops(slides_dir: Path) -> None:  # noqa: F811
    content, _ = _checked(slides_dir, _raw([_card(), _card(), _card()]))

    assert journey.pacing_notes(content) == [
        "stop 1: no hook saying why the question matters",
        "stop 1: three concept cards in a row",
        "stop 1: no think card",
    ]


# --- Generate, recheck, load -----------------------------------------------------------------


def test_generate_writes_the_journey_with_flagged_cards(slides_dir: Path) -> None:  # noqa: F811
    output = generate_journey(
        MANIFEST, 1, TOPIC, FakeWriter(_raw([_card(), _card(quote="not there")])), slides_dir
    )

    data = json.loads(output.path.read_text())
    assert output.path == slides_dir / "CS203" / "journeys" / "01-finite-state-machines.json"
    assert (output.stops, output.cards, output.flagged) == (1, 2, 1)
    assert data["model"] == "fake-model"
    assert data["journey"]["stops"][0]["cards"][1]["problem"]


def test_a_course_without_approval_gets_no_journey(slides_dir: Path) -> None:  # noqa: F811
    unapproved = type(MANIFEST)(**{**MANIFEST.__dict__, "gemini_approval": None})
    with pytest.raises(NotApprovedForGemini):
        generate_journey(unapproved, 1, TOPIC, FakeWriter(_raw()), slides_dir)


def test_recheck_clears_a_flag_once_the_quote_is_fixed(slides_dir: Path) -> None:  # noqa: F811
    generate_journey(MANIFEST, 1, TOPIC, FakeWriter(_raw([_card(quote="not there")])), slides_dir)
    path = journey_path(MANIFEST, slides_dir, 1, TOPIC)
    data = json.loads(path.read_text())
    data["journey"]["stops"][0]["cards"][0]["cite"]["quote"] = MOORE_QUOTE
    path.write_text(json.dumps(data))

    assert recheck_journey(MANIFEST, 1, TOPIC, slides_dir).flagged == 0


def test_load_stores_the_journey_without_flagged_cards_and_replaces_it(
    session: Session, slides_dir: Path  # noqa: F811
) -> None:
    seed_courses(session)
    user = session.scalar(text("INSERT INTO users (firebase_uid) VALUES ('u1') RETURNING id"))
    topic_id = courses.find_topic(
        session, university_code="FUV", course_code="CS203", topic_name=TOPIC.name
    )
    generate_journey(
        MANIFEST, 1, TOPIC, FakeWriter(_raw([_card(), _card(quote="not there")])), slides_dir
    )

    output = load_journey(session, MANIFEST, 1, TOPIC, slides_dir)

    stored = courses.get_journey(session, user, topic_id)
    assert output.cards == 1
    assert [card["kind"] for card in stored.stops[0]["cards"]] == ["concept"]
    assert all("problem" not in card for card in stored.stops[0]["cards"])

    generate_journey(MANIFEST, 1, TOPIC, FakeWriter(_raw(title="Second version")), slides_dir)
    load_journey(session, MANIFEST, 1, TOPIC, slides_dir)
    assert courses.get_journey(session, user, topic_id).title == "Second version"


def test_a_journey_with_nothing_left_is_not_loaded(session: Session, slides_dir: Path) -> None:  # noqa: F811
    seed_courses(session)
    generate_journey(MANIFEST, 1, TOPIC, FakeWriter(_raw([_card(quote="not there")])), slides_dir)
    with pytest.raises(ValueError):
        load_journey(session, MANIFEST, 1, TOPIC, slides_dir)


# --- API -------------------------------------------------------------------------------------

CONTENT = {
    "title": "Project planning",
    "overview": "Plan a project.",
    "stops": [
        {"question": "Q1?", "title": "Stop 1", "cards": [{"kind": "analogy", "text": "A", "cite": None}]},
        {"question": "Q2?", "title": "Stop 2", "cards": [{"kind": "analogy", "text": "B", "cite": None}]},
    ],
    "takeaways": [],
    "cheat_sheet": [],
}


@pytest.fixture
def planning(session: Session) -> uuid.UUID:
    seed_courses(session)
    topic_id = courses.find_topic(
        session, university_code="FUV", course_code="CS301", topic_name="Project Planning"
    )
    courses.save_journey(session, topic_id, CONTENT, model="m", generated_at=datetime.now(UTC))
    return topic_id


def test_a_topic_without_a_journey_is_not_found(client: TestClient, session: Session) -> None:
    seed_courses(session)
    topic_id = courses.find_topic(
        session, university_code="FUV", course_code="CS301", topic_name="Models"
    )
    assert client.get(f"/api/topics/{topic_id}/journey").status_code == 404
    join(client, "CS301")
    listed = [t for c in client.get("/api/courses").json() for t in c["topics"] if t["id"] == str(topic_id)]
    assert listed[0]["has_journey"] is False


def test_journey_starts_at_the_map_and_remembers_progress(client: TestClient, planning: uuid.UUID) -> None:
    first = client.get(f"/api/topics/{planning}/journey").json()
    assert first["title"] == "Project planning"
    assert [stop["title"] for stop in first["stops"]] == ["Stop 1", "Stop 2"]
    assert (first["completed_stops"], first["current_stop"]) == ([], 0)
    join(client, "CS301")
    listed = [t for c in client.get("/api/courses").json() for t in c["topics"] if t["id"] == str(planning)]
    assert listed[0]["has_journey"] is True

    saved = client.put(
        f"/api/topics/{planning}/journey/progress", json={"completed_stops": [0], "current_stop": 1}
    )

    assert saved.status_code == 204
    again = client.get(f"/api/topics/{planning}/journey").json()
    assert (again["completed_stops"], again["current_stop"]) == ([0], 1)


def test_progress_must_name_stops_the_journey_has(client: TestClient, planning: uuid.UUID) -> None:
    url = f"/api/topics/{planning}/journey/progress"
    assert client.put(url, json={"completed_stops": [2], "current_stop": 0}).status_code == 422
    # Two stops: 2 is the finish line, 3 is past it.
    assert client.put(url, json={"completed_stops": [0, 1], "current_stop": 2}).status_code == 204
    assert client.put(url, json={"completed_stops": [], "current_stop": 3}).status_code == 422


def test_progress_is_each_learners_own(client: TestClient, session: Session, planning: uuid.UUID) -> None:
    other = session.scalar(text("INSERT INTO users (firebase_uid) VALUES ('someone-else') RETURNING id"))
    courses.save_progress(session, other, planning, completed_stops=[0, 1], current_stop=2)

    mine = client.get(f"/api/topics/{planning}/journey").json()

    assert (mine["completed_stops"], mine["current_stop"]) == ([], 0)


def test_journey_cards_carry_their_slide_while_slides_are_shown(
    client: TestClient, session: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    seed_courses(session)
    topic_id = courses.find_topic(
        session, university_code="FUV", course_code="CS301", topic_name="Project Planning"
    )
    cite = {
        "document_title": "Lecture 2",
        "page": 4,
        "quote": "Plan.",
        "image": "CS301/.pages/l2/4.jpg",
        "boxes": [[0.1, 0.2, 0.5, 0.3]],
    }
    cards = [{"kind": "concept", "text": "C", "cite": cite}, {"kind": "analogy", "text": "A", "cite": None}]
    content = {**CONTENT, "stops": [{"question": "Q?", "title": "S", "cards": cards}]}
    courses.save_journey(session, topic_id, content, model="m", generated_at=datetime.now(UTC))

    monkeypatch.setattr(settings, "show_slides", False)
    shown = client.get(f"/api/topics/{topic_id}/journey").json()["stops"][0]["cards"]
    assert shown[0]["cite"]["slide"] is None

    monkeypatch.setattr(settings, "show_slides", True)
    shown = client.get(f"/api/topics/{topic_id}/journey").json()["stops"][0]["cards"]
    assert shown[0]["cite"]["slide"] == {
        "url": "/api/slides/CS301/.pages/l2/4.jpg",
        "boxes": [[0.1, 0.2, 0.5, 0.3]],
        "terms": [],
        "page": 4,
        "pages": None,
    }
    assert shown[1]["cite"] is None
