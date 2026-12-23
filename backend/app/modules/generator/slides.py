"""Slide pages as images for learn sessions (D71), rendered when items or journeys are loaded.

Each cited page is saved once as a JPEG under `<SLIDES_DIR>/<folder>/.pages/`, beside the
git-ignored slides, and the quote's position on the page is found so the app can highlight
it. Pages that came from OCR have no text layer, so their quotes get no highlight.
"""

from collections.abc import Sequence
from pathlib import Path

import pymupdf

PAGES_DIR_NAME = ".pages"
IMAGE_DPI = 100
JPEG_QUALITY = 72
# Spans of the same line are merged into one box when their middles are this close (points).
LINE_TOLERANCE = 6


def page_image(slides_dir: Path, folder: str, file: str, page: int) -> str:
    """Render one page (numbered from 1) if needed; returns its path relative to slides_dir."""
    pdf = slides_dir / folder / file
    relative = Path(folder) / PAGES_DIR_NAME / Path(file).stem / f"{page}.jpg"
    target = slides_dir / relative
    if not target.exists() or target.stat().st_mtime < pdf.stat().st_mtime:
        target.parent.mkdir(parents=True, exist_ok=True)
        with pymupdf.open(pdf) as document:
            pixmap = document[page - 1].get_pixmap(dpi=IMAGE_DPI)
            target.write_bytes(pixmap.tobytes("jpeg", jpg_quality=JPEG_QUALITY))
    return relative.as_posix()


def render_document(slides_dir: Path, folder: str, file: str) -> int:
    """Render every page of one document, so the app can step through the whole lecture beside
    a card (D92), not only the cited pages; pages already rendered are kept. Returns the count."""
    pdf = slides_dir / folder / file
    pages = slides_dir / folder / PAGES_DIR_NAME / Path(file).stem
    pages.mkdir(parents=True, exist_ok=True)
    with pymupdf.open(pdf) as document:
        for number, sheet in enumerate(document, start=1):
            target = pages / f"{number}.jpg"
            if not target.exists() or target.stat().st_mtime < pdf.stat().st_mtime:
                pixmap = sheet.get_pixmap(dpi=IMAGE_DPI)
                target.write_bytes(pixmap.tobytes("jpeg", jpg_quality=JPEG_QUALITY))
        return len(document)


def _pieces(quote: str) -> list[str]:
    """The quote, then its lines and sentences, for when a slide breaks it differently."""
    pieces = [quote]
    for line in quote.replace(". ", ".\n").splitlines():
        if len(line.split()) >= 3 and line.strip() != quote:
            pieces.append(line.strip())
    return pieces


def _quote_rects(sheet: pymupdf.Page, quote: str) -> list[pymupdf.Rect]:
    rects: list[pymupdf.Rect] = []
    for piece in _pieces(quote):
        found = sheet.search_for(piece)
        if found and piece == quote:
            return found
        rects.extend(found)
    return rects


def _term_rects(
    sheet: pymupdf.Page, terms: Sequence[str], quote_rects: list[pymupdf.Rect]
) -> list[pymupdf.Rect]:
    """Each key term where it appears inside the quote (D85), so the slide marks the words the
    question asks about, not only the whole sentence. A term found elsewhere on the page is
    left out."""
    found: list[pymupdf.Rect] = []
    for term in terms:
        for rect in sheet.search_for(term):
            if any(rect.intersects(line) for line in quote_rects):
                found.append(rect)
    return found


def _fractions(rects: Sequence[Sequence[float]], width: float, height: float) -> list[list[float]]:
    return [
        [round(x0 / width, 4), round(y0 / height, 4), round(x1 / width, 4), round(y1 / height, 4)]
        for x0, y0, x1, y1 in rects
    ]


def quote_boxes(
    slides_dir: Path, folder: str, file: str, page: int, quote: str, terms: Sequence[str] = ()
) -> tuple[list[list[float]], list[list[float]]]:
    """Where the quote is on the page, one box per line, and where its key terms are, as
    fractions of the page size."""
    with pymupdf.open(slides_dir / folder / file) as document:
        sheet = document[page - 1]
        width, height = sheet.rect.width, sheet.rect.height
        rects = _quote_rects(sheet, quote)
        term_rects = _term_rects(sheet, terms, rects)
    lines: list[list[float]] = []
    for r in rects:
        middle = (r.y0 + r.y1) / 2
        for line in lines:
            if abs((line[1] + line[3]) / 2 - middle) < LINE_TOLERANCE:
                line[:] = [min(line[0], r.x0), min(line[1], r.y0), max(line[2], r.x1), max(line[3], r.y1)]
                break
        else:
            lines.append([r.x0, r.y0, r.x1, r.y1])
    return _fractions(lines, width, height), _fractions(term_rects, width, height)


def slide_aid(
    slides_dir: Path, folder: str, file: str, page: int, quote: str, terms: Sequence[str] = ()
) -> dict:
    """The image, quote boxes and key-term boxes for one citation."""
    boxes, term_boxes = quote_boxes(slides_dir, folder, file, page, quote, terms)
    aid = {"image": page_image(slides_dir, folder, file, page), "boxes": boxes}
    if term_boxes:
        aid["terms"] = term_boxes
    return aid
