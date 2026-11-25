"""The generator's batch jobs: generate items to files, then load reviewed files.

Generating and loading are separate so the output can be read (and edited or trimmed)
before any learner sees it, and so loading again never pays for another model call.
Output goes to `<SLIDES_DIR>/<folder>/generated/`, outside git like the slides (D28).
"""

import json
import re
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path

from sqlalchemy.orm import Session

from app.modules import courses
from app.modules.generator import journey
from app.modules.generator.manifests import CourseManifest, TopicSource
from app.modules.generator.pipeline import (
    Candidate,
    ItemGenerator,
    TopicResult,
    build_request,
    check,
)

OUTPUT_DIR_NAME = "generated"
JOURNEY_DIR_NAME = "journeys"


class NotApprovedForGemini(Exception):
    """The course has no recorded approval to send its materials to Gemini (D28, D53)."""


@dataclass(frozen=True)
class TopicOutput:
    topic: TopicSource
    path: Path
    result: TopicResult


def select_topics(manifest: CourseManifest, positions: list[int] | None) -> list[tuple[int, TopicSource]]:
    """Topics numbered from 1 in course order, optionally only the given positions."""
    numbered = list(enumerate(manifest.topics, start=1))
    if not positions:
        return numbered
    unknown = set(positions) - {n for n, _ in numbered}
    if unknown:
        raise ValueError(f"{manifest.course_code} has no topic number {sorted(unknown)}")
    return [(n, t) for n, t in numbered if n in positions]


def output_path(
    manifest: CourseManifest,
    slides_dir: Path,
    position: int,
    topic: TopicSource,
    folder: str = OUTPUT_DIR_NAME,
) -> Path:
    slug = re.sub(r"[^a-z0-9]+", "-", topic.name.lower()).strip("-")
    return slides_dir / manifest.folder / folder / f"{position:02d}-{slug}.json"


def generate_topic(
    manifest: CourseManifest,
    position: int,
    topic: TopicSource,
    generator: ItemGenerator,
    slides_dir: Path,
) -> TopicOutput:
    """Generate and check one topic's items and write them to its output file."""
    if manifest.gemini_approval is None:
        raise NotApprovedForGemini(manifest.course_code)
    request = build_request(manifest, topic, slides_dir)
    result = check(generator.generate(request), request)
    path = output_path(manifest, slides_dir, position, topic)
    path.parent.mkdir(exist_ok=True)
    path.write_text(
        json.dumps(
            {
                "course_code": manifest.course_code,
                "topic": topic.name,
                "model": generator.model_name,
                "generated_at": datetime.now(UTC).isoformat(timespec="seconds"),
                "accepted": result.accepted,
                "rejected": result.rejected,
            },
            ensure_ascii=False,
            indent=2,
        )
    )
    return TopicOutput(topic, path, result)


def recheck_topic(
    manifest: CourseManifest, position: int, topic: TopicSource, slides_dir: Path
) -> TopicOutput:
    """Run the checks again on a topic's stored output, without calling the model.

    For use after the checks change. Items deleted from the file by hand stay deleted.
    """
    path = output_path(manifest, slides_dir, position, topic)
    if not path.exists():
        raise FileNotFoundError(f"Nothing generated yet for topic {position}: {path}")
    data = json.loads(path.read_text())
    request = build_request(manifest, topic, slides_dir)
    numbers = {doc.file: doc.number for doc in request.documents}
    candidates = [
        Candidate(
            document=numbers.get(item["document_file"], 0),
            page=item["page"],
            quote=item["quote"],
            question=item["question"],
            answer=item["answer"],
            format=item["format"],
        )
        for item in data["accepted"] + data["rejected"]
    ]
    result = check(candidates, request)
    data["accepted"], data["rejected"] = result.accepted, result.rejected
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2))
    return TopicOutput(topic, path, result)


def load_topic(
    session: Session, manifest: CourseManifest, position: int, topic: TopicSource, slides_dir: Path
) -> int:
    """Store a topic's accepted items; returns how many were new. Safe to run again."""
    path = output_path(manifest, slides_dir, position, topic)
    if not path.exists():
        raise FileNotFoundError(f"Nothing generated yet for topic {position}: {path}")
    accepted = json.loads(path.read_text())["accepted"]
    topic_id = courses.find_topic(
        session,
        university_code=manifest.university_code,
        course_code=manifest.course_code,
        topic_name=topic.name,
    )
    items = [
        courses.SlideItem(
            format=item["format"],
            question=item["question"],
            answer=item["answer"],
            source_document=item["document_title"],
            source_lecture=topic.lecture,
            source_slide=item["page"],
            source_quote=item["quote"],
        )
        for item in accepted
    ]
    return courses.add_slide_items(session, topic_id, items)


# --- Learning journeys (D64) ---------------------------------------------------------------
# Same flow as items: generate to a file, review it by hand, recheck, then load. A card that
# breaks a rule is kept in the file with a "problem" so the reviewer can fix its quote or
# delete it; loading leaves flagged entries out.


@dataclass(frozen=True)
class JourneyOutput:
    topic: TopicSource
    path: Path
    stops: int
    cards: int
    flagged: int


def journey_path(manifest: CourseManifest, slides_dir: Path, position: int, topic: TopicSource) -> Path:
    return output_path(manifest, slides_dir, position, topic, JOURNEY_DIR_NAME)


def _journey_output(topic: TopicSource, path: Path, content: dict, flagged: int) -> JourneyOutput:
    stops = content["stops"]
    return JourneyOutput(topic, path, len(stops), sum(len(s["cards"]) for s in stops), flagged)


def generate_journey(
    manifest: CourseManifest,
    position: int,
    topic: TopicSource,
    writer: journey.JourneyWriter,
    slides_dir: Path,
) -> JourneyOutput:
    """Write and check one topic's journey and save it to its journey file."""
    if manifest.gemini_approval is None:
        raise NotApprovedForGemini(manifest.course_code)
    request = build_request(manifest, topic, slides_dir)
    content = journey.from_model(writer.write(request), request)
    flagged = journey.check(content, request)
    path = journey_path(manifest, slides_dir, position, topic)
    path.parent.mkdir(exist_ok=True)
    path.write_text(
        json.dumps(
            {
                "course_code": manifest.course_code,
                "topic": topic.name,
                "model": writer.model_name,
                "generated_at": datetime.now(UTC).isoformat(timespec="seconds"),
                "journey": content,
            },
            ensure_ascii=False,
            indent=2,
        )
    )
    return _journey_output(topic, path, content, flagged)


def recheck_journey(
    manifest: CourseManifest, position: int, topic: TopicSource, slides_dir: Path
) -> JourneyOutput:
    """Run the checks again on a reviewed journey file, without calling the model."""
    path = journey_path(manifest, slides_dir, position, topic)
    if not path.exists():
        raise FileNotFoundError(f"No journey generated yet for topic {position}: {path}")
    data = json.loads(path.read_text())
    flagged = journey.check(data["journey"], build_request(manifest, topic, slides_dir))
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2))
    return _journey_output(topic, path, data["journey"], flagged)


def load_journey(
    session: Session, manifest: CourseManifest, position: int, topic: TopicSource, slides_dir: Path
) -> JourneyOutput:
    """Store a topic's journey without its flagged entries, replacing any loaded before.

    The checks run again first, so a hand edit that broke a quote is caught here too.
    """
    output = recheck_journey(manifest, position, topic, slides_dir)
    data = json.loads(output.path.read_text())
    content = journey.without_flagged(data["journey"])
    if not content["stops"]:
        raise ValueError(f"Topic {position} has no card left to show; nothing loaded.")
    topic_id = courses.find_topic(
        session,
        university_code=manifest.university_code,
        course_code=manifest.course_code,
        topic_name=topic.name,
    )
    courses.save_journey(
        session,
        topic_id,
        content,
        model=data["model"],
        generated_at=datetime.fromisoformat(data["generated_at"]),
    )
    return _journey_output(topic, output.path, content, output.flagged)
