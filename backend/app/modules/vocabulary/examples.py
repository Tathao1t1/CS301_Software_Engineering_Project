"""Example sentences for word cards: one per word, shown with the answer, never in the question.

`pick` chooses a sentence for each word from the Tatoeba exports in `slides/vocabulary/tatoeba/`
(CC BY 2.0 FR) and adds it to `data/examples.json`, which is committed and edited by hand like
`hsk_vi.json`: words already there are left alone, so picking again never undoes an edit. Words
Tatoeba has no good sentence for are listed, to be written by hand. `build` copies each word's
example onto its card.

An example is {"text", "reading" (pinyin, HSK only), "en", "vi", "source"}: `en` and `vi` are
translations (an IELTS sentence is English, so it has only `vi`); `source` is "Tatoeba #<id>" or
"written", and `written` lists any fields written by hand for a Tatoeba sentence. Tatoeba's
Vietnamese translations are not used (few, and often loose), so `vi` is always written by hand:
HSK 1-3 and IELTS have one for every word, and a Vietnamese reader of HSK 4-9 sees the English.
"""

import bz2
import json
import re
from collections import defaultdict
from pathlib import Path

from app.modules.vocabulary.wordlists import DATA_DIR, WordList

EXAMPLES_FILE = DATA_DIR / "examples.json"
# HSK sentences of 5-18 characters, IELTS sentences of 4-14 words: long enough to give context,
# short enough to read at a glance.
_HSK_LENGTH = (5, 18)
_IELTS_WORDS = (4, 14)

_TONE_MARKS = {
    "a": "āáǎà", "e": "ēéěè", "i": "īíǐì", "o": "ōóǒò", "u": "ūúǔù", "ü": "ǖǘǚǜ",
}
_SYLLABLE = re.compile(r"([a-zü:]+?)([1-5])", re.IGNORECASE)


def _mark(syllable: str, tone: int) -> str:
    syllable = syllable.replace("u:", "ü").replace("v", "ü")
    if tone == 5:
        return syllable
    lower = syllable.lower()
    # a or e takes the mark; in "ou" the o does; otherwise the last vowel.
    for vowel in ("a", "e"):
        if vowel in lower:
            index = lower.index(vowel)
            break
    else:
        index = lower.index("o") if "ou" in lower else max(lower.rfind(v) for v in "iouü")
    if index < 0:
        return syllable
    marked = _TONE_MARKS[lower[index]][tone - 1]
    if syllable[index].isupper():
        marked = marked.upper()
    return syllable[:index] + marked + syllable[index + 1 :]


def tone_marks(numeric: str) -> str:
    """Tatoeba's numbered pinyin ("mei2you3ren2 zhi1dao4 .") with tone marks ("méiyǒurén zhīdào.")."""
    text = _SYLLABLE.sub(lambda m: _mark(m.group(1), int(m.group(2))), numeric)
    return re.sub(r"\s+([.,!?;:。，！？])", r"\1", text).strip()


def _sentences(path: Path) -> dict[str, str]:
    out = {}
    with bz2.open(path, "rt", encoding="utf-8") as f:
        for line in f:
            sentence_id, _, text = line.rstrip("\n").split("\t", 2)
            out[sentence_id] = text
    return out


def _links(path: Path) -> dict[str, list[str]]:
    out: dict[str, list[str]] = defaultdict(list)
    with bz2.open(path, "rt", encoding="utf-8") as f:
        for line in f:
            a, b = line.split()[:2]
            out[a].append(b)
    return out


def _shortest(ids: list[str], sentences: dict[str, str]) -> str | None:
    texts = [sentences[i] for i in ids if i in sentences]
    return min(texts, key=len) if texts else None


def pick_hsk(tatoeba: Path, dictionary: Path, lists: list[WordList]) -> dict[str, dict]:
    """A Tatoeba sentence for each HSK word, keyed by the word.

    Only sentences with an English translation count. Sentences in traditional characters are
    skipped (they contain a character the HSK dictionary lists only as traditional), and so is a
    sentence where the word is not one of the words a forward maximum match on the HSK list
    splits it into (天 in 天气, 人才 in 男人才对). Among the rest the choice prefers the fewest
    characters above the word's level, then about ten characters.
    """
    cmn = _sentences(tatoeba / "cmn_sentences.tsv.bz2")
    eng = _sentences(tatoeba / "eng_sentences.tsv.bz2")
    to_eng = _links(tatoeba / "cmn-eng_links.tsv.bz2")
    pinyin: dict[str, str] = {}
    with (tatoeba / "transcriptions.csv").open(encoding="utf-8") as f:
        for line in f:
            parts = line.rstrip("\n").split("\t")
            if len(parts) >= 5 and parts[1] == "cmn" and parts[2] == "Latn":
                pinyin[parts[0]] = parts[4]

    traditional: set[str] = set()
    for entry in json.loads(dictionary.read_text(encoding="utf-8")):
        for form in entry["forms"]:
            traditional |= {t for t, s in zip(form["traditional"], entry["simplified"]) if t != s}

    level_of = {wl.course_code: index + 1 for index, wl in enumerate(lists)}
    words = {card.answer: level_of[wl.course_code] for wl in reversed(lists) for card in wl.cards}
    char_level: dict[str, int] = {}
    for word, level in words.items():
        for ch in word:
            char_level[ch] = min(char_level.get(ch, 99), level)
    longest = max(len(w) for w in words)

    def segments(text: str) -> list[str]:
        # Forward maximum matching on the HSK words: a rough word split, enough to tell 人才
        # "talent" from 男人 + 才 in 男人才对.
        out, i = [], 0
        while i < len(text):
            for n in range(min(longest, len(text) - i), 0, -1):
                if n == 1 or text[i : i + n] in words:
                    out.append(text[i : i + n])
                    i += n
                    break
        return out

    usable = {
        i: t
        for i, t in cmn.items()
        if i in pinyin and _HSK_LENGTH[0] <= len(t) <= _HSK_LENGTH[1] and not set(t) & traditional
    }
    by_char: dict[str, set[str]] = defaultdict(set)
    for i, t in usable.items():
        for ch in set(t):
            by_char[ch].add(i)

    picked: dict[str, dict] = {}
    for word, level in words.items():
        if any(ch not in by_char for ch in word):
            continue
        candidates = [
            i for i in set.intersection(*(by_char[ch] for ch in set(word)))
            if word in usable[i]
            and any(e in eng for e in to_eng.get(i, ()))
            and word in segments(usable[i])
        ]
        if not candidates:
            continue

        def score(i: str, level: int = level) -> tuple:
            text = usable[i]
            harder = sum(max(0, char_level.get(ch, 7) - max(level, 2)) for ch in text if ch.strip())
            return (
                harder,
                abs(len(text) - 10),
                int(i),
            )

        best = min(candidates, key=score)
        example = {"text": usable[best], "reading": tone_marks(pinyin[best])}
        if en := _shortest(to_eng.get(best, []), eng):
            example["en"] = en
        example["source"] = f"Tatoeba #{best}"
        picked[word] = example
    return picked


def pick_ielts(tatoeba: Path, word_list: WordList) -> dict[str, dict]:
    """A Tatoeba sentence using each IELTS word in exactly that form, keyed by the word.

    Prefers about nine words, then sentences without digits.
    """
    eng = _sentences(tatoeba / "eng_sentences.tsv.bz2")
    by_word: dict[str, list[str]] = defaultdict(list)
    for i, t in eng.items():
        n = len(t.split())
        if _IELTS_WORDS[0] <= n <= _IELTS_WORDS[1] and t[:1].isupper():
            for w in set(re.findall(r"[a-z]+", t.lower())):
                by_word[w].append(i)
    picked: dict[str, dict] = {}
    for card in word_list.cards:
        candidates = by_word.get(card.answer.lower())
        if not candidates:
            continue
        best = min(
            candidates,
            key=lambda i: (
                abs(len(eng[i].split()) - 9),
                bool(re.search(r"\d", eng[i])),
                int(i),
            ),
        )
        example = {"text": eng[best], "source": f"Tatoeba #{best}"}
        picked[card.answer] = example
    return picked


def read_examples(path: Path = EXAMPLES_FILE) -> dict[str, dict[str, dict]]:
    """{"hsk": {word: example}, "ielts": {word: example}}; empty if the file is missing."""
    if not path.exists():
        return {"hsk": {}, "ielts": {}}
    return json.loads(path.read_text(encoding="utf-8"))


def merge(existing: dict[str, dict], picked: dict[str, dict]) -> tuple[dict[str, dict], int]:
    """Add picked examples for words not yet in `existing`; edited entries are kept as they are."""
    merged = dict(existing)
    added = 0
    for word, example in picked.items():
        if word not in merged:
            merged[word] = example
            added += 1
    return merged, added


def save_examples(examples: dict[str, dict[str, dict]], path: Path = EXAMPLES_FILE) -> None:
    path.write_text(json.dumps(examples, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
