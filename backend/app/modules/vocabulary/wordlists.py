"""Public word lists (D68): HSK 3.0 and the New Academic Word List for IELTS.

`build_*` turn a downloaded source file into cleaned cards, in the order a learner should meet
them (most frequent first); the result is committed under `data/` so loading never needs the
download. `load` stores a list through the Courses & Content interface: one course per list
(one per HSK level), split into parts of about 50 words so starting a part makes a day's worth
of new words due, not hundreds (D47 unchanged). This module owns no tables.
"""

import csv
import json
import math
import re
from dataclasses import dataclass
from pathlib import Path

from sqlalchemy.orm import Session

from app.modules import courses

DATA_DIR = Path(__file__).parent / "data"
# Word lists are public: no FUV code is needed to join them (D20).
UNIVERSITY_CODE = courses.PUBLIC_UNIVERSITY
PART_SIZE = 50

HSK_SOURCE = (
    "HSK 3.0 syllabus (ivankra/hsk30, MIT); meanings from CC-CEDICT (CC BY-SA 4.0)"
    " and CVDICT (Phong Phan, CC BY-SA 4.0)"
    "; word recordings by Yue Tan and Chen Wang (audio-cmn, CC BY-SA 3.0)"
)
NAWL_SOURCE = "New Academic Word List 1.2 (Browne, Culligan & Phillips, CC BY-SA 4.0)"

# HSK 3.0 levels as the source labels them; levels 7-9 share one list.
HSK_LEVELS = {
    "1": ("HSK1", "HSK 3.0 Level 1"),
    "2": ("HSK2", "HSK 3.0 Level 2"),
    "3": ("HSK3", "HSK 3.0 Level 3"),
    "4": ("HSK4", "HSK 3.0 Level 4"),
    "5": ("HSK5", "HSK 3.0 Level 5"),
    "6": ("HSK6", "HSK 3.0 Level 6"),
    "7": ("HSK7-9", "HSK 3.0 Levels 7–9"),
}
IELTS = ("IELTS", "IELTS Academic Vocabulary")

_MAX_GLOSSES = 5


@dataclass(frozen=True)
class Card:
    question: str
    answer: str
    answer_note: str | None = None
    # The same question in Vietnamese (D77); None leaves Vietnamese readers the English one.
    question_vi: str | None = None
    # An example sentence from data/examples.json, shown with the answer.
    example: dict | None = None
    # The meanings without the question's hints, shown with the answer: {"en", "vi", "pos",
    # "pos_vi"}, each optional but "en".
    meaning: dict | None = None


@dataclass(frozen=True)
class WordList:
    course_code: str
    name: str
    source: str
    # In study order.
    cards: list[Card]


# --- HSK ------------------------------------------------------------------------------------

# Glosses that point elsewhere or describe pronunciation instead of giving a meaning.
_SKIP_GLOSS = re.compile(
    r"^(surname |see |see also |abbr\. for|also pr\.|also written|CL:|\(Tw\)|old name for|used in )|"
    r"variant of|Taiwan pr\.|\bpr\. |Note:",
    re.IGNORECASE,
)
# "個|个[ge4]" -> "个"; "[ge4]" -> "".
_TRAD_SIMP = re.compile(r"[^\s\[\]|,;()]+\|([^\s\[\]|,;()]+)")
_PINYIN_REF = re.compile(r"\[[^\]]*\]")
# The syllabus entry's CC-CEDICT key, traditional|simplified[pinyin]: "錶|表[biao3]".
_CEDICT_KEY = re.compile(r"([^|\s]+)\|([^\[]+)\[([^\]]+)\]")


# The same cross-references in CVDICT's Vietnamese (D77): surnames ("họ [Bai2]"), "see",
# "variant of", "abbreviation of", "also read/written", measure words ("LT:"), Taiwan readings.
_SKIP_GLOSS_VI = re.compile(
    r"^(họ \[|họ [\u3400-\u9fff]|xem (thêm )?[\u3400-\u9fff]|viết tắt của|cũng đọc là|cũng viết là|"
    r"LT:|lượng từ:|tên cũ của|còn gọi là [\u3400-\u9fff])|"
    r"biến thể|phiên âm Đài Loan|cách phát âm|Lưu ý:",
    re.IGNORECASE,
)
# A CC-CEDICT line: traditional simplified [pinyin] /meaning/meaning/
_CEDICT_LINE = re.compile(r"^(\S+) (\S+) \[([^\]]+)\] /(.*)/\s*$")


def read_cvdict(path: Path) -> dict[tuple[str, str, str], list[str]]:
    """CVDICT, CC-CEDICT translated into Vietnamese, keyed like the English meanings:
    (traditional, simplified, numbered pinyin), plus ("", simplified, pinyin) for any spelling.
    Pinyin is normalised as for the English meanings, so names merge in and are dropped by
    `_SKIP_GLOSS_VI`."""
    meanings: dict[tuple[str, str, str], list[str]] = {}
    for line in path.read_text(encoding="utf-8").splitlines():
        match = _CEDICT_LINE.match(line)
        if match is None:
            continue
        traditional, simplified, pinyin, senses = match.groups()
        pinyin = _numeric_pinyin(pinyin)
        for key in ((traditional, simplified, pinyin), ("", simplified, pinyin)):
            meanings.setdefault(key, []).extend(senses.split("/"))
    return meanings


def _numeric_pinyin(text: str) -> str:
    return " ".join(text.lower().replace("u:", "v").replace("ü", "v").split())


def _clean_gloss(gloss: str) -> str:
    gloss = _PINYIN_REF.sub("", _TRAD_SIMP.sub(r"\1", gloss))
    return " ".join(gloss.split()).strip(" ;,")


def hsk_glosses(meanings: list[str], skip: re.Pattern[str] = _SKIP_GLOSS) -> list[str]:
    """Up to five short meanings from CC-CEDICT (or CVDICT) senses, cross-references dropped."""
    glosses: list[str] = []
    for meaning in meanings:
        for part in meaning.split(";"):
            part = part.strip()
            if not part or skip.search(part):
                continue
            gloss = _clean_gloss(part)
            if gloss and gloss not in glosses:
                glosses.append(gloss)
    return glosses[:_MAX_GLOSSES]


def _meanings(readings: list[tuple[str, list[str]]]) -> str:
    return " / ".join("; ".join(glosses) for _, glosses in readings)


def hsk_question(
    word: str, readings: list[tuple[str, list[str]]], *, vietnamese: bool = False, with_pinyin: bool = False
) -> str:
    """The meanings, then the number of characters and, if asked, the pinyin."""
    meanings = _meanings(readings).replace(word, "___")
    if vietnamese:
        hints = [f"{len(word)} chữ Hán"]
    else:
        hints = [f"{len(word)} Chinese character{'s' if len(word) > 1 else ''}"]
    if with_pinyin:
        hints.append(" / ".join(dict.fromkeys(py for py, _ in readings)))
    return f"{meanings} ({', '.join(hints)})"


def hsk_card(
    word: str,
    readings: list[tuple[str, list[str]]],
    readings_vi: list[tuple[str, list[str]]] | None = None,
    *,
    with_pinyin: bool = False,
    with_pinyin_vi: bool = False,
) -> Card:
    """One HSK card: the meanings ask for the word in Chinese characters.

    `readings` are (pinyin, meanings) for each reading the syllabus lists at this level, in
    English; `readings_vi` the same in Vietnamese (D77), or None when CVDICT has none. The hint
    gives the number of characters; `with_pinyin` adds the pinyin, for the few words whose
    meanings read the same as another word's (这里 and 这儿 are both "here"). The pinyin is
    always the answer note, shown with the answer and not graded.
    """
    pinyin = " / ".join(dict.fromkeys(py for py, _ in readings))
    meaning = {"en": _meanings(readings)}
    if readings_vi:
        meaning["vi"] = _meanings(readings_vi)
    return Card(
        question=hsk_question(word, readings, with_pinyin=with_pinyin),
        answer=word,
        answer_note=pinyin,
        question_vi=(
            hsk_question(word, readings_vi, vietnamese=True, with_pinyin=with_pinyin_vi)
            if readings_vi
            else None
        ),
        meaning=meaning,
    )


def build_hsk(
    syllabus: Path, dictionary: Path, vietnamese: Path | None = None, written: Path | None = None
) -> tuple[list[WordList], list[str]]:
    """HSK 3.0 levels (the 2021 standard) and the words left out for lack of a meaning.

    `syllabus` is ivankra/hsk30's `hsk30-expanded.csv`: each word with its level, official
    pinyin and CC-CEDICT key, so a word with several readings gets only the syllabus's reading
    (便宜 is piányi "cheap", not biànyí "convenient"). `dictionary` is complete-hsk-vocabulary's
    `complete.json`, used for the meanings (matched on characters and numbered pinyin) and for
    word frequency, most frequent first. `vietnamese` is CVDICT (`CVDICT.u8`), for the
    Vietnamese questions (D77), matched on the same keys; a word it lacks gets none.
    `written` is `data/hsk_vi.json`, Vietnamese meanings written by hand for HSK 1-3 and keyed
    "word|pinyin"; a word with all its readings there uses them instead of CVDICT's machine
    translation.
    """
    meanings_vi = read_cvdict(vietnamese) if vietnamese else {}
    written_vi: dict[str, str] = json.loads(written.read_text(encoding="utf-8")) if written else {}
    entries = json.loads(dictionary.read_text(encoding="utf-8"))
    # Keyed with the traditional form too: 表 "surface" and 錶|表 "watch" are both biǎo.
    meanings_by_key: dict[tuple[str, str, str], list[str]] = {}
    meanings_by_word: dict[str, list[str]] = {}
    frequency: dict[str, int] = {}
    for entry in entries:
        frequency[entry["simplified"]] = entry.get("frequency") or 10**9
        for form in entry["forms"]:
            pinyin = _numeric_pinyin(form["transcriptions"]["numeric"])
            for traditional in (form["traditional"], ""):  # "" matches any spelling
                key = (traditional, entry["simplified"], pinyin)
                meanings_by_key.setdefault(key, []).extend(form["meanings"])
            # A capitalised reading is a name (Bái, a surname); prefer the ordinary word.
            if not form["transcriptions"]["pinyin"][:1].isupper():
                meanings_by_word.setdefault(entry["simplified"], []).extend(form["meanings"])

    with syllabus.open(encoding="utf-8", newline="") as f:
        rows = list(csv.DictReader(f))
    # level -> word -> official pinyin -> CC-CEDICT keys. The syllabus gives one row per
    # traditional spelling (表 and 錶 are both biǎo), so rows with the same reading merge.
    keys: dict[str, dict[str, dict[str, list[tuple[str, str, str]]]]] = {
        level: {} for level in HSK_LEVELS
    }
    order: dict[str, int] = {}
    for index, row in enumerate(rows):
        word = row["Simplified"]
        order.setdefault(word, index)
        readings = keys[row["Level"].split("-")[0]].setdefault(word, {})
        readings.setdefault(row["Pinyin"], []).extend(
            (traditional, simplified, _numeric_pinyin(pinyin))
            for traditional, simplified, pinyin in _CEDICT_KEY.findall(row["CEDICT"])
        )

    def reading_glosses(
        cedict_keys: list[tuple[str, str, str]],
        by_key: dict[tuple[str, str, str], list[str]] = meanings_by_key,
        skip: re.Pattern[str] = _SKIP_GLOSS,
    ) -> list[str]:
        # Each spelling's own meanings first (up to three each, so 錶 "watch" is not crowded
        # out by 表 "surface"), else any spelling with these characters and this pinyin.
        glosses: list[str] = []
        for key in cedict_keys:
            for gloss in hsk_glosses(by_key.get(key, []), skip)[:3]:
                if gloss not in glosses:
                    glosses.append(gloss)
        if glosses:
            return glosses[:6]
        return hsk_glosses(
            [m for _, simp, py in cedict_keys for m in by_key.get(("", simp, py), [])], skip
        )

    def vietnamese_readings(level: str, word: str, found: list) -> list[tuple[str, list[str]]] | None:
        # The readings that have English meanings, in Vietnamese; all of them or none, so a
        # Vietnamese question never asks for less of the word than the English one.
        if all(f"{word}|{py}" in written_vi for py, _ in found):
            return [(py, written_vi[f"{word}|{py}"].split("; ")) for py, _ in found]
        readings = keys[level][word]
        vi = [(py, reading_glosses(readings.get(py, []), meanings_vi, _SKIP_GLOSS_VI)) for py, _ in found]
        return vi if all(glosses for _, glosses in vi) else None

    by_level: dict[str, dict[str, list[tuple[str, list[str]]]]] = {}
    by_level_vi: dict[str, dict[str, list[tuple[str, list[str]]] | None]] = {}
    skipped: list[str] = []
    for level, words in keys.items():
        by_level[level] = {}
        by_level_vi[level] = {}
        for word, readings in words.items():
            found = [(py, g) for py, ks in readings.items() if (g := reading_glosses(ks))]
            if not found and (fallback := hsk_glosses(meanings_by_word.get(word, []))):
                found = [(next(iter(readings)), fallback)]
            if found:
                by_level[level][word] = found
                by_level_vi[level][word] = (
                    vietnamese_readings(level, word, found) if meanings_vi or written_vi else None
                )
            else:
                skipped.append(f"HSK {level} {word}")

    lists = []
    for level, (code, name) in HSK_LEVELS.items():
        words = sorted(by_level[level], key=lambda w: (frequency.get(w, 10**9), order[w]))
        cards = [hsk_card(w, by_level[level][w], by_level_vi[level][w]) for w in words]
        # Pinyin joins a question only where two questions of the level read the same; the
        # English and Vietnamese questions are checked apart, as meanings merge differently.
        clash, clash_vi = _same_questions(c.question for c in cards), _same_questions(c.question_vi for c in cards)
        for index in clash | clash_vi:
            word = words[index]
            cards[index] = hsk_card(
                word,
                by_level[level][word],
                by_level_vi[level][word],
                with_pinyin=index in clash,
                with_pinyin_vi=index in clash_vi,
            )
        lists.append(WordList(code, name, HSK_SOURCE, cards))
    return lists, skipped


def _same_questions(questions) -> set[int]:
    """Positions of questions that read the same as another (ignoring case); None never clashes."""
    seen: dict[str, list[int]] = {}
    for index, question in enumerate(questions):
        if question is not None:
            seen.setdefault(question.lower(), []).append(index)
    return {i for group in seen.values() if len(group) > 1 for i in group}


# --- IELTS (New Academic Word List) ---------------------------------------------------------

_POS = {
    "n": "noun",
    "n pl.": "plural noun",
    "adj": "adjective",
    "verb": "verb",
    "adv": "adverb",
    "prep": "preposition",
    "det": "determiner",
    "pron": "pronoun",
    "prefix": "prefix",
}


_POS_VI = {
    "noun": "danh từ",
    "plural noun": "danh từ số nhiều",
    "adjective": "tính từ",
    "verb": "động từ",
    "adverb": "trạng từ",
    "preposition": "giới từ",
    "determiner": "từ hạn định",
    "pronoun": "đại từ",
    "prefix": "tiền tố",
}


def _mask(word: str, text: str) -> str:
    return re.sub(rf"\b{re.escape(word)}\b", "___", text, flags=re.IGNORECASE)


def nawl_card(
    word: str,
    definition: str,
    pos: str,
    *,
    letters: int = 1,
    meaning_vi: str | None = None,
    letters_vi: int = 0,
) -> Card:
    """One IELTS card: the definition asks for the word, with its part of speech, first
    letter(s) and length so a synonym is not a fair answer. The word itself is masked if the
    definition uses it. `meaning_vi` gives the same card in Vietnamese (D77): a translation is
    closer to the word than an English definition, so it gives only the part of speech, plus
    `letters_vi` starting letters where two cards would otherwise read the same."""
    definition = re.sub(r"^\((n|v|adj|adv|prep)\)\s*", "", definition.strip()).strip(" ;")
    hints = [_POS[pos]] if pos in _POS else []
    hints += [f"starts with “{word[:letters]}”", f"{len(word)} letters"]
    meaning = {"en": definition[:1].upper() + definition[1:]}
    if pos in _POS:
        meaning |= {"pos": _POS[pos], "pos_vi": _POS_VI[_POS[pos]]}
    if meaning_vi:
        meaning["vi"] = meaning_vi
    question_vi = None
    if meaning_vi:
        hints_vi = [_POS_VI[_POS[pos]]] if pos in _POS else []
        if letters_vi:
            hints_vi.append(f"bắt đầu bằng “{word[:letters_vi]}”")
        question_vi = f"{_mask(word, meaning_vi)} ({', '.join(hints_vi)})"
    return Card(
        question=f"{_mask(word, definition)} ({', '.join(hints)})",
        answer=word,
        question_vi=question_vi,
        meaning=meaning,
    )


def build_nawl(definitions: Path, stats: Path, vietnamese: Path | None = None) -> WordList:
    """The NAWL from its 'with definitions' CSV, ordered by the frequency rank in its stats CSV
    (words without a rank last). Rows without a usable definition are skipped. `vietnamese` is
    `data/ielts_vi.json`, word -> Vietnamese meaning, for the Vietnamese questions (D77)."""
    meanings_vi: dict[str, str] = json.loads(vietnamese.read_text(encoding="utf-8")) if vietnamese else {}
    with stats.open(encoding="utf-8-sig", newline="") as f:
        rank = {row["Word"].lower(): int(row["Rank"]) for row in csv.DictReader(f)}
    with definitions.open(encoding="utf-8-sig", newline="") as f:
        # "#NAME?" is a spreadsheet error in the source file.
        rows = [
            row
            for row in csv.DictReader(f)
            if row["English Definition"].strip()
            and not row["English Definition"].startswith(("#", "="))
        ]
    rows.sort(key=lambda r: (rank.get(r["Meanings"].lower(), 10**9), r["Meanings"].lower()))
    # Words whose cards would read the same in either language (scholarship and sponsorship
    # share a definition) get more starting letters until each card is distinct.
    letters, letters_vi = [1] * len(rows), [0] * len(rows)
    while True:
        cards = [
            nawl_card(
                r["Meanings"],
                r["English Definition"],
                r["POS"].strip(),
                letters=n,
                meaning_vi=meanings_vi.get(r["Meanings"]),
                letters_vi=n_vi,
            )
            for r, n, n_vi in zip(rows, letters, letters_vi, strict=True)
        ]
        clashes = _same_questions(c.question for c in cards)
        clashes_vi = _same_questions(c.question_vi for c in cards)
        if not clashes and not clashes_vi:
            return WordList(IELTS[0], IELTS[1], NAWL_SOURCE, cards)
        for index in clashes:
            letters[index] += 1
        for index in clashes_vi:
            letters_vi[index] += 1


# --- Stored data and loading ----------------------------------------------------------------


def split_into_parts(count: int, size: int = PART_SIZE) -> list[tuple[int, int]]:
    """(start, end) slices of about `size` words each, as even as possible."""
    if count == 0:
        return []
    parts = math.ceil(count / size)
    base, extra = divmod(count, parts)
    slices, start = [], 0
    for index in range(parts):
        end = start + base + (1 if index < extra else 0)
        slices.append((start, end))
        start = end
    return slices


def part_name(index: int) -> str:
    return f"Part {index + 1}"


def save(lists: list[WordList], path: Path) -> None:
    payload = [
        {
            "course_code": wl.course_code,
            "name": wl.name,
            "source": wl.source,
            "cards": [
                {k: v for k, v in vars(card).items() if v is not None} for card in wl.cards
            ],
        }
        for wl in lists
    ]
    path.write_text(json.dumps(payload, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")


def read(path: Path) -> list[WordList]:
    return [
        WordList(
            entry["course_code"],
            entry["name"],
            entry["source"],
            [Card(**card) for card in entry["cards"]],
        )
        for entry in json.loads(path.read_text(encoding="utf-8"))
    ]


def load(session: Session, word_list: WordList) -> tuple[int, int]:
    """Create the list's course and parts, store its cards, and return (parts, new cards).

    Safe to run again: cards a part already has are skipped, so review state is kept, but they
    take the Vietnamese question and example from the list (D77).
    """
    slices = split_into_parts(len(word_list.cards))
    courses.ensure_course(
        session,
        university_code=UNIVERSITY_CODE,
        course_code=word_list.course_code,
        name=word_list.name,
        topics=[part_name(i) for i in range(len(slices))],
        kind="word_list",
    )
    added = 0
    for index, (start, end) in enumerate(slices):
        topic_id = courses.find_topic(
            session,
            university_code=UNIVERSITY_CODE,
            course_code=word_list.course_code,
            topic_name=part_name(index),
        )
        added += courses.add_word_items(
            session,
            topic_id,
            [
                courses.WordItem(
                    card.question,
                    card.answer,
                    card.answer_note,
                    word_list.source,
                    card.question_vi,
                    card.example,
                    card.meaning,
                )
                for card in word_list.cards[start:end]
            ],
        )
    return len(slices), added
