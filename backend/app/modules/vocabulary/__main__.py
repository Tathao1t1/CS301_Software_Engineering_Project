"""Word list command line (D68). Run inside the backend container:

    python -m app.modules.vocabulary build hsk     # slides/vocabulary/{hsk30-expanded.csv,complete.json,CVDICT.u8} + data/hsk_vi.json -> data/hsk.json
    python -m app.modules.vocabulary build ielts   # slides/vocabulary/NAWL_12_*.csv + data/ielts_vi.json -> data/ielts.json
    python -m app.modules.vocabulary examples      # slides/vocabulary/tatoeba/ -> new entries in data/examples.json
    python -m app.modules.vocabulary load          # every list in data/ -> courses, parts and cards
    python -m app.modules.vocabulary load hsk      # one list

Build reads the downloads (git-ignored, see data/README.md) and writes the cleaned cards that are
committed; review a diff of data/*.json before loading. Load is safe to repeat.
"""

import argparse
import sys
from dataclasses import replace
from pathlib import Path

from app.config import settings
from app.modules.vocabulary.examples import read_examples
from app.modules.vocabulary.wordlists import (
    DATA_DIR,
    build_hsk,
    build_nawl,
    load,
    read,
    save,
)

LISTS = ("hsk", "ielts")


def _build(name: str, source_dir: Path) -> None:
    if name == "hsk":
        cvdict = source_dir / "CVDICT.u8"
        if not cvdict.exists():
            print(f"No {cvdict.name}: building without Vietnamese questions (D77)")
        lists, skipped = build_hsk(
            source_dir / "hsk30-expanded.csv",
            source_dir / "complete.json",
            cvdict if cvdict.exists() else None,
            DATA_DIR / "hsk_vi.json",
        )
        if skipped:
            print(f"Left out, no meaning found ({len(skipped)}): {', '.join(skipped)}")
        missing = [f"{wl.course_code} {c.answer}" for wl in lists for c in wl.cards if not c.question_vi]
        if cvdict.exists() and missing:
            print(f"No Vietnamese meaning, English only ({len(missing)}): {', '.join(missing)}")
    else:
        lists = [
            build_nawl(
                source_dir / "NAWL_12_with_en_definitions.csv",
                source_dir / "NAWL_12_stats.csv",
                DATA_DIR / "ielts_vi.json",
            )
        ]
    stored = read_examples().get("hsk" if name == "hsk" else "ielts", {})
    lists = [
        replace(wl, cards=[replace(c, example=stored.get(c.answer)) for c in wl.cards]) for wl in lists
    ]
    print(f"Examples: {sum(c.example is not None for wl in lists for c in wl.cards)} cards")
    path = DATA_DIR / f"{name}.json"
    save(lists, path)
    for wl in lists:
        print(f"{wl.course_code}: {len(wl.cards)} words")
    print(f"Wrote {path}")


def _examples(source_dir: Path) -> None:
    from app.modules.vocabulary import examples

    tatoeba = source_dir / "tatoeba"
    stored = examples.read_examples()
    hsk = read(DATA_DIR / "hsk.json")
    ielts = read(DATA_DIR / "ielts.json")[0]
    for key, picked, cards in (
        ("hsk", examples.pick_hsk(tatoeba, source_dir / "complete.json", hsk), [c for wl in hsk for c in wl.cards]),
        ("ielts", examples.pick_ielts(tatoeba, ielts), ielts.cards),
    ):
        stored[key], added = examples.merge(stored.get(key, {}), picked)
        missing = sorted({c.answer for c in cards} - set(stored[key]))
        print(f"{key}: {added} new examples, {len(stored[key])} in all, {len(missing)} words without one")
    examples.save_examples(stored)
    print(f"Wrote {examples.EXAMPLES_FILE}; run build hsk and build ielts to put them on the cards")


def _load(names: list[str]) -> None:
    from app.infra.db import SessionLocal

    with SessionLocal() as session:
        for name in names:
            for wl in read(DATA_DIR / f"{name}.json"):
                parts, added = load(session, wl)
                print(f"{wl.course_code}: {parts} parts, {added} new of {len(wl.cards)} words")
        session.commit()


def main() -> int:
    parser = argparse.ArgumentParser(prog="python -m app.modules.vocabulary")
    sub = parser.add_subparsers(dest="command", required=True)
    build = sub.add_parser("build", help="clean a downloaded list into data/<list>.json")
    build.add_argument("list", choices=LISTS)
    sub.add_parser("examples", help="pick Tatoeba example sentences into data/examples.json")
    loader = sub.add_parser("load", help="store lists from data/ in the database")
    loader.add_argument("list", nargs="?", choices=LISTS)
    args = parser.parse_args()

    if args.command == "build":
        _build(args.list, Path(settings.slides_dir) / "vocabulary")
    elif args.command == "examples":
        _examples(Path(settings.slides_dir) / "vocabulary")
    else:
        _load([args.list] if args.list else list(LISTS))
    return 0


if __name__ == "__main__":
    sys.exit(main())
