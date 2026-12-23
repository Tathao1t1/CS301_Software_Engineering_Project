"""Learn sessions (D70, D71): learning aids, loading them, the learn plan and slide images."""

import json
from datetime import UTC, datetime
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import settings
from app.modules import courses
from app.modules.courses.models import LearnerItem, RevisionItem
from app.modules.courses.seed import seed_courses
from app.modules.generator.jobs import (
    MAX_QUESTIONS_PER_STOP,
    generate_topic,
    journey_path,
    load_topic,
    recheck_topic,
)
from app.modules.generator.pipeline import aid_problem
from tests.test_generator import (  # noqa: F401 (fixture)
    MANIFEST,
    TOPIC,
    FakeGenerator,
    _candidate,
    slides_dir,
)

GAP = {"text": "Moore outputs depend only on the current ___.", "answer": "state", "wrong": ["input", "clock"]}


# --- Checks on the aids ----------------------------------------------------------------------


def test_a_good_gap_and_key_terms_pass() -> None:
    assert aid_problem(_candidate(gap=GAP, key_terms=("current state",))) is None
    assert aid_problem(_candidate()) is None  # both are optional


@pytest.mark.parametrize(
    ("gap", "key_terms", "problem"),
    [
        ({**GAP, "text": "No blank here."}, (), "exactly one ___"),
        ({**GAP, "text": "Two ___ blanks ___."}, (), "exactly one ___"),
        ({**GAP, "answer": "flip-flop"}, (), "from the item's answer or quote"),
        ({**GAP, "wrong": ["input"]}, (), "two different wrong options"),
        ({**GAP, "wrong": ["state", "clock"]}, (), "two different wrong options"),
        ({**GAP, "answer": "only the current state now"}, (), "1 to 4 words"),
        (None, ("register",), "is not in the answer"),
    ],
)
def test_bad_aids_are_rejected(gap, key_terms, problem) -> None:
    assert problem in aid_problem(_candidate(gap=gap, key_terms=key_terms))


def test_recheck_keeps_aids_and_the_writing_model(slides_dir: Path) -> None:  # noqa: F811
    written = _candidate(gap=GAP, key_terms=("current state",), model="claude-opus-5-5")
    generate_topic(MANIFEST, 1, TOPIC, FakeGenerator([written]), slides_dir)

    output = recheck_topic(MANIFEST, 1, TOPIC, slides_dir)

    [item] = output.result.accepted
    assert (item["gap"], item["key_terms"], item["model"]) == (GAP, ["current state"], "claude-opus-5-5")


def _write_journey(slides_dir: Path, titles: list[str]) -> None:  # noqa: F811
    path = journey_path(MANIFEST, slides_dir, 1, TOPIC)
    path.parent.mkdir(exist_ok=True)
    stops = [{"title": t, "question": None, "hook": None, "cards": []} for t in titles]
    path.write_text(json.dumps({"journey": {"stops": stops}}))


def test_with_a_journey_each_item_names_its_stop_and_a_stop_takes_five(slides_dir: Path) -> None:  # noqa: F811
    _write_journey(slides_dir, ["Moore machines", "Mealy machines"])
    placed = [
        _candidate(question=f"Moore question {n}?", gap=GAP, stop="Moore machines")
        for n in range(MAX_QUESTIONS_PER_STOP + 1)
    ]
    others = [
        _candidate(question="No stop?", gap=GAP),
        _candidate(question="Unknown stop?", gap=GAP, stop="Registers"),
        _candidate(question="No gap?", stop="Mealy machines"),
    ]
    generate_topic(MANIFEST, 1, TOPIC, FakeGenerator(placed + others), slides_dir)

    output = recheck_topic(MANIFEST, 1, TOPIC, slides_dir)

    assert [i["question"] for i in output.result.accepted] == [c.question for c in placed[:-1]]
    reasons = {i["question"]: i["reason"] for i in output.result.rejected}
    assert "already has 5 questions" in reasons[placed[-1].question]
    assert "not a stop of the topic's journey" in reasons["No stop?"]
    assert "not a stop of the topic's journey" in reasons["Unknown stop?"]
    assert "needs a gap" in reasons["No gap?"]


def test_journey_recheck_notes_stops_without_questions(slides_dir: Path) -> None:  # noqa: F811
    from app.modules.generator.jobs import recheck_journey

    generate_topic(MANIFEST, 1, TOPIC, FakeGenerator([_candidate(gap=GAP, stop="Moore machines")]), slides_dir)
    _write_journey(slides_dir, ["Moore machines", "Mealy machines"])
    path = journey_path(MANIFEST, slides_dir, 1, TOPIC)
    data = json.loads(path.read_text())
    data["journey"].update(title="FSM", overview="", takeaways=[], cheat_sheet=[])
    path.write_text(json.dumps(data))

    notes = recheck_journey(MANIFEST, 1, TOPIC, slides_dir).notes

    assert "stop 2: no questions" in notes and "stop 1: no questions" not in notes


# --- Loading ---------------------------------------------------------------------------------


def test_load_stores_aids_with_the_rendered_slide(session: Session, slides_dir: Path) -> None:  # noqa: F811
    seed_courses(session)
    generate_topic(MANIFEST, 1, TOPIC, FakeGenerator([_candidate(gap=GAP)]), slides_dir)

    load_topic(session, MANIFEST, 1, TOPIC, slides_dir)

    item = session.scalars(select(RevisionItem).where(RevisionItem.author_id.is_(None))).one()
    assert item.learn_aids["gap"] == GAP
    assert "stop" not in item.learn_aids
    slide = item.learn_aids["slide"]
    assert slide["image"] == "CS203/.pages/lecture/3.jpg"
    assert (slides_dir / slide["image"]).stat().st_size > 0
    [box] = slide["boxes"]  # one line of text on the test page
    assert all(0 <= v <= 1 for v in box)


def test_loading_again_refreshes_aids_but_keeps_the_item(session: Session, slides_dir: Path) -> None:  # noqa: F811
    seed_courses(session)
    generate_topic(MANIFEST, 1, TOPIC, FakeGenerator([_candidate()]), slides_dir)
    load_topic(session, MANIFEST, 1, TOPIC, slides_dir)
    before = session.scalars(select(RevisionItem).where(RevisionItem.author_id.is_(None))).one()
    assert "gap" not in before.learn_aids

    generate_topic(MANIFEST, 1, TOPIC, FakeGenerator([_candidate(gap=GAP)]), slides_dir)
    assert load_topic(session, MANIFEST, 1, TOPIC, slides_dir) == 0

    after = session.scalars(select(RevisionItem).where(RevisionItem.author_id.is_(None))).one()
    assert after.id == before.id
    assert after.learn_aids["gap"] == GAP


def test_items_loaded_after_start_join_the_learners_set(
    client: TestClient,
    session: Session,
    slides_dir: Path,  # noqa: F811
) -> None:
    seed_courses(session)
    topic_id = _fsm_topic(session)
    generate_topic(MANIFEST, 1, TOPIC, FakeGenerator([_candidate()]), slides_dir)
    load_topic(session, MANIFEST, 1, TOPIC, slides_dir)
    assert client.post(f"/api/topics/{topic_id}/start").json() == {"added": 1}

    later = _candidate(question="What does a Moore machine's output ignore?", answer="The inputs")
    generate_topic(MANIFEST, 1, TOPIC, FakeGenerator([_candidate(), later]), slides_dir)
    assert load_topic(session, MANIFEST, 1, TOPIC, slides_dir) == 1

    questions = {item["question"] for item in client.get("/api/items").json()}
    assert later.question in questions


# --- The learn plan --------------------------------------------------------------------------


def _fsm_topic(session: Session):
    return courses.find_topic(
        session, university_code="FUV", course_code="CS203", topic_name="Finite State Machines"
    )


def _slide_item(
    question: str, page: int, document: str = "Lecture 5 slides", stop: str | None = None
) -> courses.SlideItem:
    return courses.SlideItem(
        format="exam_concept",
        question=question,
        answer="An answer",
        source_document=document,
        source_lecture=5,
        source_slide=page,
        source_quote="a quote on the page",
        learn_aids={
            "gap": GAP,
            "key_terms": ["answer"],
            "slide": {"image": "CS203/.pages/lecture/3.jpg", "boxes": []},
            **({"stop": stop} if stop else {}),
        },
    )


def _stop(title: str, pages: list[int]) -> dict:
    return {
        "title": title,
        "question": f"{title}?",
        "hook": None,
        "cards": [
            {"kind": "concept", "heading": f"Page {p}", "text": "...", "cite": {"document_title": "Lecture 5 slides", "page": p, "quote": "q"}}
            for p in pages
        ],
    }


def test_questions_go_under_the_journey_stop_citing_their_slide(client: TestClient, session: Session) -> None:
    seed_courses(session)
    topic_id = _fsm_topic(session)
    courses.add_slide_items(
        session,
        topic_id,
        [
            _slide_item("On page 3?", 3),
            _slide_item("On page 10?", 10),
            _slide_item("On page 11, nearest to 10?", 11),
            _slide_item("From the answer key?", 1, document="FSM quiz answer key"),
            _slide_item("On page 40 but named for Outputs?", 40, stop="Outputs"),
        ],
    )
    courses.save_journey(
        session,
        topic_id,
        {"title": "FSM", "overview": "", "stops": [_stop("States", [2, 3]), _stop("Outputs", [10]), _stop("Unused", [40])], "takeaways": [], "cheat_sheet": []},
        model="fake",
        generated_at=datetime.now(UTC),
    )
    client.post(f"/api/topics/{topic_id}/start")

    plan = client.get(f"/api/topics/{topic_id}/learn").json()

    stops = {stop["title"]: [i["question"] for i in stop["items"]] for stop in plan["stops"]}
    assert stops == {
        "States": ["On page 3?"],
        "Outputs": ["On page 10?", "On page 11, nearest to 10?", "On page 40 but named for Outputs?"],
        "More questions": ["From the answer key?"],
    }
    first = plan["stops"][0]
    assert first["question"] == "States?" and len(first["cards"]) == 2
    item = first["items"][0]
    assert item["gap"] == GAP and item["key_terms"] == ["answer"]


def test_only_new_items_are_listed_and_learned_stops_stay(client: TestClient, session: Session) -> None:
    seed_courses(session)
    topic_id = _fsm_topic(session)
    courses.add_slide_items(session, topic_id, [_slide_item(f"Question {n}?", n) for n in range(1, 9)])
    client.post(f"/api/topics/{topic_id}/start")
    plan = client.get(f"/api/topics/{topic_id}/learn").json()
    assert [(s["title"], s["item_count"], len(s["items"])) for s in plan["stops"]] == [
        ("Questions 1–5", 5, 5),
        ("Questions 6–8", 3, 3),
    ]

    for item in plan["stops"][1]["items"]:
        review = client.post("/api/reviews", json={"item_id": item["id"], "answer": "An answer"}).json()
        client.post(f"/api/reviews/{review['review_id']}/outcome", json={"result": "good"})

    stops = client.get(f"/api/topics/{topic_id}/learn").json()["stops"]
    assert [(s["item_count"], len(s["items"])) for s in stops] == [(5, 5), (3, 0)]


def test_word_cards_offer_the_word_among_others_of_the_part(client: TestClient, session: Session) -> None:
    courses.ensure_course(session, university_code="OPEN", course_code="HSK1", name="HSK 1", topics=["Part 1"], kind="word_list")
    topic_id = courses.find_topic(session, university_code="OPEN", course_code="HSK1", topic_name="Part 1")
    words = ["爱", "八", "爸爸", "杯子", "北京", "本"]
    courses.add_word_items(
        session,
        topic_id,
        [courses.WordItem(question=f"meaning {w} ({len(w)} Chinese character)", answer=w, answer_note=None, source_document="HSK") for w in words],
    )
    client.post(f"/api/topics/{topic_id}/start")

    [stop] = client.get(f"/api/topics/{topic_id}/learn").json()["stops"]

    assert stop["title"] == "Words 1–6"
    for item in stop["items"]:
        assert len(item["choices"]) == 4 and len(set(item["choices"])) == 4
        assert item["answer"] in item["choices"]
        assert set(item["choices"]) <= set(words)


def test_questions_no_stop_covers_come_five_at_a_time(client: TestClient, session: Session) -> None:
    seed_courses(session)
    topic_id = _fsm_topic(session)
    courses.add_slide_items(
        session, topic_id, [_slide_item(f"Key {n}?", n, document="FSM quiz answer key") for n in range(1, 8)]
    )
    courses.save_journey(
        session,
        topic_id,
        {"title": "FSM", "overview": "", "stops": [_stop("States", [2])], "takeaways": [], "cheat_sheet": []},
        model="fake",
        generated_at=datetime.now(UTC),
    )
    client.post(f"/api/topics/{topic_id}/start")

    stops = client.get(f"/api/topics/{topic_id}/learn").json()["stops"]

    assert [(s["title"], len(s["items"])) for s in stops] == [("More questions 1–5", 5), ("More questions 6–7", 2)]


# --- Slide images ----------------------------------------------------------------------------


@pytest.fixture
def rendered(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    page = tmp_path / "CS203" / ".pages" / "lecture" / "3.jpg"
    page.parent.mkdir(parents=True)
    page.write_bytes(b"\xff\xd8 jpeg")
    (tmp_path / "CS203" / "lecture.pdf").write_bytes(b"%PDF")
    monkeypatch.setattr(settings, "slides_dir", str(tmp_path))
    monkeypatch.setattr(settings, "show_slides", True)
    return tmp_path


def test_rendered_slides_are_served(client: TestClient, rendered: Path) -> None:
    response = client.get("/api/slides/CS203/.pages/lecture/3.jpg")
    assert response.status_code == 200
    assert response.headers["content-type"] == "image/jpeg"


@pytest.mark.parametrize(
    "path", ["CS203/lecture.pdf", "CS203/.pages/../lecture.pdf", "../etc/passwd", "CS203/.pages/lecture/4.jpg"]
)
def test_nothing_but_rendered_pages_is_served(client: TestClient, rendered: Path, path: str) -> None:
    assert client.get(f"/api/slides/{path}").status_code == 404


def test_slides_are_hidden_unless_switched_on(
    client: TestClient, rendered: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(settings, "show_slides", False)
    assert client.get("/api/slides/CS203/.pages/lecture/3.jpg").status_code == 404


def test_learn_plan_leaves_slides_out_when_switched_off(
    client: TestClient, session: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    seed_courses(session)
    topic_id = _fsm_topic(session)
    courses.add_slide_items(session, topic_id, [_slide_item("On page 3?", 3)])
    client.post(f"/api/topics/{topic_id}/start")

    monkeypatch.setattr(settings, "show_slides", False)
    [item] = client.get(f"/api/topics/{topic_id}/learn").json()["stops"][0]["items"]
    assert item["slide"] is None

    monkeypatch.setattr(settings, "show_slides", True)
    [item] = client.get(f"/api/topics/{topic_id}/learn").json()["stops"][0]["items"]
    assert item["slide"] == {
        "url": "/api/slides/CS203/.pages/lecture/3.jpg",
        "boxes": [],
        "terms": [],
        "page": 3,
        "pages": None,
    }
    assert session.scalars(select(LearnerItem)).first() is not None


def test_a_fully_rendered_document_gives_its_page_count(
    client: TestClient, session: Session, rendered: Path
) -> None:
    pages = rendered / "CS203" / ".pages" / "lecture"
    for number in (1, 2, 4):
        (pages / f"{number}.jpg").write_bytes(b"\xff\xd8 jpeg")
    seed_courses(session)
    topic_id = _fsm_topic(session)
    courses.add_slide_items(session, topic_id, [_slide_item("On page 3?", 3)])
    client.post(f"/api/topics/{topic_id}/start")

    [item] = client.get(f"/api/topics/{topic_id}/learn").json()["stops"][0]["items"]
    assert (item["slide"]["page"], item["slide"]["pages"]) == (3, 4)

    (pages / "2.jpg").unlink()  # only some pages rendered: no stepping through
    [item] = client.get(f"/api/topics/{topic_id}/learn").json()["stops"][0]["items"]
    assert item["slide"]["pages"] is None


def test_render_document_renders_every_page(tmp_path: Path) -> None:
    import pymupdf

    from app.modules.generator.slides import render_document

    (tmp_path / "C").mkdir()
    with pymupdf.open() as document:
        for _ in range(3):
            document.new_page()
        document.save(tmp_path / "C" / "deck.pdf")

    assert render_document(tmp_path, "C", "deck.pdf") == 3
    assert sorted(p.name for p in (tmp_path / "C" / ".pages" / "deck").iterdir()) == ["1.jpg", "2.jpg", "3.jpg"]
