"""Show or delete generated items for review. Standard library only; run on the host.

    python3 .claude/skills/review-generated-items/scripts/items.py show slides/CS203/generated/05-finite-state-machines.json
    python3 .claude/skills/review-generated-items/scripts/items.py show FILE --rejected
    python3 .claude/skills/review-generated-items/scripts/items.py drop FILE 3 7 12

`show` prints each item numbered from 1, with the cited page's text from the OCR/text cache
(slides/<course>/.text/<file>.json, page N = entry N in that list). `drop` removes accepted
items by those numbers and rewrites the file; run `recheck` afterwards.
"""

import argparse
import json
import sys
import textwrap
from pathlib import Path


def page_text(output: Path, document_file: str | None, page: int) -> str | None:
    if not document_file:
        return None
    cache = output.parent.parent / ".text" / f"{document_file}.json"
    if not cache.exists():
        return None
    pages = json.loads(cache.read_text())
    return pages[page - 1]["text"] if 0 < page <= len(pages) else None


def show(path: Path, rejected: bool, width: int) -> None:
    data = json.loads(path.read_text())
    key = "rejected" if rejected else "accepted"
    items = data[key]
    print(f"{data['course_code']} · {data['topic']} · {data['model']} · {len(data['accepted'])} accepted, "
          f"{len(data['rejected'])} rejected · showing {key}\n")
    for n, item in enumerate(items, start=1):
        print(f"[{n}] ({item['format']}) {item.get('document_title')} p.{item['page']}")
        print(f"  Q: {item['question']}")
        print(f"  A: {item['answer']}")
        print(f"  quote: {item['quote']}")
        if "reason" in item:
            print(f"  REJECTED: {item['reason']}")
        text = page_text(path, item.get("document_file"), item["page"])
        if text is not None:
            excerpt = " ".join(text.split())
            print(textwrap.indent(textwrap.fill(f"page: {excerpt[:width]}", 100), "  "))
        print()


def drop(path: Path, numbers: list[int]) -> None:
    data = json.loads(path.read_text())
    count = len(data["accepted"])
    bad = [n for n in numbers if not 1 <= n <= count]
    if bad:
        sys.exit(f"No accepted item numbered {bad}; there are {count}.")
    remove = set(numbers)
    data["accepted"] = [item for n, item in enumerate(data["accepted"], start=1) if n not in remove]
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2))
    print(f"Dropped {len(remove)} of {count} accepted items; {len(data['accepted'])} left in {path}.")


def main() -> None:
    parser = argparse.ArgumentParser()
    sub = parser.add_subparsers(dest="command", required=True)
    s = sub.add_parser("show")
    s.add_argument("file", type=Path)
    s.add_argument("--rejected", action="store_true")
    s.add_argument("--page-chars", type=int, default=600, help="how much page text to print")
    d = sub.add_parser("drop")
    d.add_argument("file", type=Path)
    d.add_argument("numbers", type=int, nargs="+")
    args = parser.parse_args()
    if args.command == "show":
        show(args.file, args.rejected, args.page_chars)
    else:
        drop(args.file, args.numbers)


if __name__ == "__main__":
    main()
