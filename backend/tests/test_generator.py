"""Question Generator: reading documents, the quote check (D9), and loading items.

Uses small PDFs made in the test and a fake model; Gemini is never called.
"""

import json
from dataclasses import replace
from pathlib import Path

import pymupdf
import pytest
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.modules.courses.models import RevisionItem
from app.modules.courses.seed import seed_courses
from app.modules.generator.jobs import (
    NotApprovedForGemini,
    generate_topic,
    load_topic,
    recheck_topic,
    select_topics,
)
from app.modules.generator.manifests import CourseManifest, Document, TopicSource
from app.modules.generator.pipeline import (
    Candidate,
    SourceDocument,
    SourcePage,
    TopicRequest,
    build_request,
    check,
)

FSM_PAGE = "A finite state machine has a finite number of states and changes state on inputs."
MOORE_PAGE = "In a Moore machine the outputs depend only on the current state, not the inputs."
KEY_PAGE = "Answer 1: the state register holds the current state between clock edges."


def _pdf(path: Path, pages: list[str]) -> None:
    document = pymupdf.open()
    for text in pages:
        document.new_page().insert_textbox(pymupdf.Rect(40, 40, 560, 800), text, fontsize=11)
    document.save(path)


TOPIC = TopicSource(
    "Finite State Machines",
    5,
    (
        Document("lecture.pdf", "Lecture 5 slides", "slides"),
        Document("full.pdf", "Lecture 5 slides, full", "slides"),
        Document("key.pdf", "FSM quiz answer key", "review"),
    ),
)
MANIFEST = CourseManifest("FUV", "CS203", "Computer Organization", "CS203", "D28", (TOPIC,))


@pytest.fixture
def slides_dir(tmp_path: Path) -> Path:
    folder = tmp_path / "CS203"
    folder.mkdir()
    # Page 2 is a title slide with almost no text; the full deck repeats page 1.
    _pdf(folder / "lecture.pdf", [FSM_PAGE, "Thank you", MOORE_PAGE])
    _pdf(folder / "full.pdf", [FSM_PAGE])
    _pdf(folder / "key.pdf", [KEY_PAGE])
    return tmp_path


def _candidate(**overrides) -> Candidate:
    fields = {
        "document": 1,
        "page": 3,
        "quote": "the outputs depend only on the current state",
        "question": "In a Moore machine, what do the outputs depend on?",
        "answer": "Only the current state",
        "format": "exam_concept",
    }
    return Candidate(**{**fields, **overrides})


class FakeGenerator:
    model_name = "fake-model"

    def __init__(self, candidates: list[Candidate]) -> None:
        self.candidates = candidates
        self.requests: list[TopicRequest] = []

    def generate(self, request: TopicRequest) -> list[Candidate]:
        self.requests.append(request)
        return self.candidates


def test_request_drops_near_empty_and_repeated_pages(slides_dir: Path) -> None:
    request = build_request(MANIFEST, TOPIC, slides_dir)

    # The full deck holds only a repeated page, so it is left out and the key becomes doc 2.
    assert [(doc.title, [p.number for p in doc.pages]) for doc in request.documents] == [
        ("Lecture 5 slides", [1, 3]),
        ("FSM quiz answer key", [1]),
    ]
    assert request.documents[1].number == 2
    assert all(page.image is None for doc in request.documents for page in doc.pages)


def test_quote_must_be_on_the_cited_page(slides_dir: Path) -> None:
    request = build_request(MANIFEST, TOPIC, slides_dir)
    good = _candidate()
    # Case, spacing and curly quotes do not matter; words do.
    reformatted = _candidate(quote="THE OUTPUTS   depend only on the current state", question="Q2?")
    wrong_page = _candidate(page=1, question="Q3?")
    invented = _candidate(quote="the outputs depend on the inputs and the state", question="Q4?")
    missing_page = _candidate(page=9, question="Q5?")

    result = check([good, reformatted, wrong_page, invented, missing_page], request)

    assert [item["question"] for item in result.accepted] == [good.question, "Q2?"]
    assert [item["reason"] for item in result.rejected] == [
        "quote is not on the cited page (D9)",
        "quote is not on the cited page (D9)",
        "cites document 1, page 9, which was not given",
    ]
    assert result.accepted[0]["document_title"] == "Lecture 5 slides"


def test_ocr_quote_may_be_split_by_the_other_column(slides_dir: Path) -> None:
    """OCR interleaves two-column slides; the words must still be on the page, in order."""
    page_text = (
        "Mealy Machines\nOutputs depend on the current state and\n"
        "Illustrative EW request acknowledgment:\ncurrent inputs."
    )
    request = TopicRequest(
        "Computer Organization",
        "CS203",
        "Finite State Machines",
        (
            SourceDocument(
                1, "lecture.pdf", "Lecture 5 slides", "slides",
                (SourcePage(20, page_text, image=b"png"),),
            ),
        ),
    )
    split = _candidate(page=20, quote="Outputs depend on the current state and current inputs.")
    reordered = _candidate(
        page=20, quote="current inputs. Outputs depend on the current state", question="Q2?"
    )
    invented = _candidate(
        page=20, quote="Outputs depend on the current state and future inputs.", question="Q3?"
    )

    result = check([split, reordered, invented], request)

    assert [item["question"] for item in result.accepted] == [split.question]
    assert len(result.rejected) == 2

    # The same split text on a page with a real text layer must match exactly.
    text_layer = replace(
        request,
        documents=(
            replace(request.documents[0], pages=(SourcePage(20, page_text, image=None),)),
        ),
    )
    assert check([split], text_layer).accepted == []


def test_quote_one_page_off_is_cited_on_its_real_page() -> None:
    pages = (SourcePage(68, FSM_PAGE), SourcePage(69, "Title slide for BERT"), SourcePage(70, MOORE_PAGE))
    request = TopicRequest(
        "Computer Organization",
        "CS203",
        "Finite State Machines",
        (SourceDocument(1, "lecture.pdf", "Lecture 5 slides", "slides", pages),),
    )
    one_off = _candidate(page=69)  # the Moore quote is on page 70
    two_off = _candidate(page=68, question="Q2?")

    result = check([one_off, two_off], request)

    assert [(item["question"], item["page"]) for item in result.accepted] == [
        (one_off.question, 70)
    ]
    assert result.rejected[0]["reason"] == "quote is not on the cited page (D9)"


def test_short_answer_and_format_rules(slides_dir: Path) -> None:
    request = build_request(MANIFEST, TOPIC, slides_dir)
    candidates = [
        _candidate(format="multiple_choice"),
        _candidate(answer="x" * 400, question="Long?"),
        _candidate(quote="state", question="Tiny quote?"),
        _candidate(),
        _candidate(question="  in a moore machine, WHAT do the outputs depend on? "),
    ]

    result = check(candidates, request)

    assert len(result.accepted) == 1
    assert [item["reason"] for item in result.rejected] == [
        "unknown format 'multiple_choice'",
        "question or answer too long for a short-answer item (D15)",
        "quote too short or too long",
        "repeats an earlier question",
    ]


def test_generate_writes_accepted_and_rejected_items(slides_dir: Path) -> None:
    generator = FakeGenerator([_candidate(), _candidate(page=1, question="Bad?")])

    output = generate_topic(MANIFEST, 1, TOPIC, generator, slides_dir)

    written = json.loads(output.path.read_text())
    assert output.path == slides_dir / "CS203" / "generated" / "01-finite-state-machines.json"
    assert written["model"] == "fake-model"
    assert len(written["accepted"]) == 1
    assert written["rejected"][0]["question"] == "Bad?"
    assert generator.requests[0].topic_name == "Finite State Machines"


def test_recheck_applies_the_current_checks_without_the_model(slides_dir: Path) -> None:
    output = generate_topic(MANIFEST, 1, TOPIC, FakeGenerator([_candidate()]), slides_dir)
    data = json.loads(output.path.read_text())
    # Simulate output from an older, stricter check: the good item sits in "rejected".
    data["rejected"], data["accepted"] = [{**data["accepted"][0], "reason": "old"}], []
    output.path.write_text(json.dumps(data))

    result = recheck_topic(MANIFEST, 1, TOPIC, slides_dir).result

    assert len(result.accepted) == 1 and result.rejected == []
    assert json.loads(output.path.read_text())["model"] == "fake-model"


def test_course_without_approval_is_never_sent(slides_dir: Path) -> None:
    generator = FakeGenerator([_candidate()])

    with pytest.raises(NotApprovedForGemini):
        generate_topic(replace(MANIFEST, gemini_approval=None), 1, TOPIC, generator, slides_dir)
    assert generator.requests == []


def test_load_stores_items_once_with_their_citation(session: Session, slides_dir: Path) -> None:
    seed_courses(session)
    generate_topic(MANIFEST, 1, TOPIC, FakeGenerator([_candidate()]), slides_dir)

    assert load_topic(session, MANIFEST, 1, TOPIC, slides_dir) == 1
    assert load_topic(session, MANIFEST, 1, TOPIC, slides_dir) == 0

    item = session.scalars(select(RevisionItem).where(RevisionItem.author_id.is_(None))).one()
    assert item.question == "In a Moore machine, what do the outputs depend on?"
    assert (item.source_document, item.source_lecture, item.source_slide) == (
        "Lecture 5 slides",
        5,
        3,
    )
    assert item.source_quote == "the outputs depend only on the current state"
    assert item.topic_id is not None


def test_real_manifests_match_the_seeded_topics(session: Session) -> None:
    """Every manifest topic must exist in the seed, or loading would fail."""
    from app.modules import courses
    from app.modules.generator.manifests import MANIFESTS

    seed_courses(session)
    for manifest in MANIFESTS.values():
        for _, topic in select_topics(manifest, None):
            courses.find_topic(
                session,
                university_code=manifest.university_code,
                course_code=manifest.course_code,
                topic_name=topic.name,
            )
