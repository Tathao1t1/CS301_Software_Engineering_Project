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
from app.modules.generator.manifests import CourseManifest, TopicSource
from app.modules.generator.pipeline import (
    Candidate,
    ItemGenerator,
    TopicResult,
    build_request,
    check,
)

OUTPUT_DIR_NAME = "generated"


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


def output_path(manifest: CourseManifest, slides_dir: Path, position: int, topic: TopicSource) -> Path:
    slug = re.sub(r"[^a-z0-9]+", "-", topic.name.lower()).strip("-")
    return slides_dir / manifest.folder / OUTPUT_DIR_NAME / f"{position:02d}-{slug}.json"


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
