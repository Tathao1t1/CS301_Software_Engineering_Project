"""Quote and key-term boxes on a rendered slide (D71, D85)."""

from pathlib import Path

import pymupdf

from app.modules.generator import slides


def _deck(tmp_path: Path) -> Path:
    folder = tmp_path / "CS311"
    folder.mkdir()
    document = pymupdf.open()
    page = document.new_page(width=720, height=540)
    page.insert_text((40, 60), "Hue appears in the title too", fontsize=20)
    page.insert_text((40, 200), "Colour changes adjust brightness and hue.", fontsize=20)
    document.save(folder / "deck.pdf")
    return tmp_path


def test_key_terms_are_marked_only_inside_the_quote(tmp_path: Path) -> None:
    slides_dir = _deck(tmp_path)

    aid = slides.slide_aid(
        slides_dir, "CS311", "deck.pdf", 1, "Colour changes adjust brightness and hue.", ["hue", "brightness"]
    )

    assert len(aid["boxes"]) == 1
    quote_top, quote_bottom = aid["boxes"][0][1], aid["boxes"][0][3]
    assert len(aid["terms"]) == 2  # "Hue" in the title is not the quote's
    for x0, y0, x1, y1 in aid["terms"]:
        assert quote_top <= (y0 + y1) / 2 <= quote_bottom
        assert x1 - x0 < aid["boxes"][0][2] - aid["boxes"][0][0]
    assert (slides_dir / aid["image"]).exists()


def test_no_terms_key_when_none_are_found(tmp_path: Path) -> None:
    aid = slides.slide_aid(_deck(tmp_path), "CS311", "deck.pdf", 1, "Colour changes adjust brightness and hue.")
    assert "terms" not in aid
