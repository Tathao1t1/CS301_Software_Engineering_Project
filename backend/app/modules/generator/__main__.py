"""Question Generator command line. Run inside the backend container:

    python -m app.modules.generator extract CS203            # read PDFs (OCR where needed); no Gemini
    python -m app.modules.generator generate CS203 --topic 5 # Gemini -> slides/CS203/generated/*.json
    python -m app.modules.generator recheck CS203            # re-run the checks on stored output; no Gemini
    python -m app.modules.generator load CS203               # accepted items -> database

Generate writes files only; read them, delete any item you do not want, then load.
"""

import argparse
import sys
from pathlib import Path

from app.config import settings
from app.modules.generator.jobs import (
    NotApprovedForGemini,
    generate_topic,
    load_topic,
    recheck_topic,
    select_topics,
)
from app.modules.generator.manifests import MANIFESTS
from app.modules.generator.pipeline import GeneratorUnavailable, build_request


def _extract(manifest, topics, slides_dir: Path) -> None:
    for position, topic in topics:
        request = build_request(manifest, topic, slides_dir)
        pages = sum(len(doc.pages) for doc in request.documents)
        ocr = sum(1 for doc in request.documents for page in doc.pages if page.image)
        chars = sum(len(page.text) for doc in request.documents for page in doc.pages)
        print(f"{position:2d}. {topic.name}: {pages} pages ({ocr} by OCR), {chars} characters")


def _generate(manifest, topics, slides_dir: Path) -> int:
    if not settings.gemini_api_key:
        print("GEMINI_API_KEY is not set: add it to .env and restart the backend.")
        return 1
    from app.modules.generator.gemini import GeminiGenerator

    generator = GeminiGenerator(settings.gemini_api_key, settings.gemini_generation_model)
    failed = 0
    for position, topic in topics:
        print(f"{position:2d}. {topic.name} ...", flush=True)
        try:
            output = generate_topic(manifest, position, topic, generator, slides_dir)
        except GeneratorUnavailable as error:
            failed += 1
            print(f"    failed, nothing written: {error}")
            continue
        result = output.result
        print(f"    {len(result.accepted)} accepted, {len(result.rejected)} rejected -> {output.path}")
    return 1 if failed else 0


def _recheck(manifest, topics, slides_dir: Path) -> None:
    for position, topic in topics:
        result = recheck_topic(manifest, position, topic, slides_dir).result
        print(f"{position:2d}. {topic.name}: {len(result.accepted)} accepted, {len(result.rejected)} rejected")


def _load(manifest, topics, slides_dir: Path) -> None:
    from app.infra.db import SessionLocal

    with SessionLocal() as session:
        for position, topic in topics:
            added = load_topic(session, manifest, position, topic, slides_dir)
            print(f"{position:2d}. {topic.name}: {added} new items")
        session.commit()


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="python -m app.modules.generator")
    parser.add_argument("command", choices=["extract", "generate", "recheck", "load"])
    parser.add_argument("course", choices=sorted(MANIFESTS))
    parser.add_argument(
        "--topic", type=int, action="append", help="topic number (from 1); repeat for several"
    )
    args = parser.parse_args(argv)

    manifest = MANIFESTS[args.course]
    topics = select_topics(manifest, args.topic)
    slides_dir = Path(settings.slides_dir)
    try:
        if args.command == "extract":
            _extract(manifest, topics, slides_dir)
        elif args.command == "generate":
            return _generate(manifest, topics, slides_dir)
        elif args.command == "recheck":
            _recheck(manifest, topics, slides_dir)
        else:
            _load(manifest, topics, slides_dir)
    except NotApprovedForGemini:
        print(f"{manifest.course_code} has no recorded approval to send its slides to Gemini.")
        return 1
    except FileNotFoundError as error:
        print(error)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
