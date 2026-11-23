"""Page text from course PDFs, with OCR for pages that are only an image.

The text read here is both what Gemini sees and what each item's quote is checked against
(D9), so an OCR slip cannot cause a valid quote to be rejected. OCR text can still be
garbled, so OCR pages are also sent to Gemini as an image (`page_image`). Text is cached as
JSON next to the PDFs because OCR takes a few seconds per page.
"""

import json
from dataclasses import asdict, dataclass
from pathlib import Path

import pymupdf

# A page with less text than this has no usable text layer and is read by OCR.
MIN_TEXT_CHARS = 40
OCR_DPI = 300
# Enough for Gemini to read a slide; small enough to keep the request cheap.
IMAGE_DPI = 80
CACHE_DIR_NAME = ".text"


@dataclass(frozen=True)
class PageText:
    text: str
    ocr: bool


def _clean(text: str) -> str:
    lines = (" ".join(line.split()) for line in text.splitlines())
    return "\n".join(line for line in lines if line)


def _read_page(page: pymupdf.Page) -> PageText:
    text = page.get_text()
    if len(text.strip()) >= MIN_TEXT_CHARS:
        return PageText(_clean(text), ocr=False)
    ocr = page.get_textpage_ocr(language="eng", dpi=OCR_DPI, full=True)
    return PageText(_clean(page.get_text(textpage=ocr)), ocr=True)


def page_texts(pdf: Path) -> list[PageText]:
    """The text of every page, in order (page 1 first). Cached until the PDF changes."""
    cache = pdf.parent / CACHE_DIR_NAME / f"{pdf.name}.json"
    if cache.exists() and cache.stat().st_mtime >= pdf.stat().st_mtime:
        return [PageText(**page) for page in json.loads(cache.read_text())]
    with pymupdf.open(pdf) as document:
        pages = [_read_page(page) for page in document]
    cache.parent.mkdir(exist_ok=True)
    cache.write_text(json.dumps([asdict(p) for p in pages], ensure_ascii=False, indent=1))
    return pages


def page_images(pdf: Path, page_numbers: list[int]) -> dict[int, bytes]:
    """PNGs of the given pages (numbered from 1), keyed by page number."""
    with pymupdf.open(pdf) as document:
        return {
            number: document[number - 1].get_pixmap(dpi=IMAGE_DPI).tobytes("png")
            for number in page_numbers
        }
