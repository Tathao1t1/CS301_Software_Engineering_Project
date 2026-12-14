"""Public word lists, HSK 3.0 and IELTS academic words, as courses split into parts (D68)."""

import bz2
import csv
import json
from pathlib import Path

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.modules import courses, vocabulary
from app.modules.courses.models import RevisionItem
from app.modules.courses.seed import seed_courses
from app.modules.vocabulary.examples import merge, pick_hsk, pick_ielts, tone_marks
from app.modules.vocabulary.wordlists import (
    UNIVERSITY_CODE,
    build_hsk,
    build_nawl,
    hsk_card,
    hsk_glosses,
    nawl_card,
    part_name,
)
from tests.joining import join, join_public


def _form(traditional: str, numeric: str, pinyin: str, meanings: list[str]) -> dict:
    return {
        "traditional": traditional,
        "transcriptions": {"numeric": numeric, "pinyin": pinyin},
        "meanings": meanings,
    }


def _hsk_files(tmp_path: Path) -> tuple[Path, Path]:
    syllabus = tmp_path / "hsk30-expanded.csv"
    rows = [
        # One reading of a word with two: the syllabus's own.
        ("便宜", "piányi", "2", "便宜|便宜[pian2 yi5]"),
        # One row per traditional spelling, the same reading: meanings merge.
        ("表", "biǎo", "2", "表|表[biao3]"),
        ("表", "biǎo", "2", "錶|表[biao3]"),
        # The exact entry is only a cross-reference; another spelling has the meaning.
        ("里", "lǐ", "1", "裏|里[li3]"),
        ("朋友们", "péngyoumen", "1", ""),
        ("学习", "xuéxí", "7-9", "學習|学习[xue2 xi2]"),
    ]
    with syllabus.open("w", encoding="utf-8", newline="") as f:
        writer = csv.writer(f)
        writer.writerow(["Simplified", "Pinyin", "Level", "CEDICT"])
        writer.writerows(rows)
    dictionary = tmp_path / "complete.json"
    entries = [
        {
            "simplified": "便宜",
            "frequency": 900,
            "forms": [
                _form("便宜", "bian4 yi2", "biàn yí", ["convenient"]),
                _form("便宜", "pian2 yi5", "pián yi", ["cheap", "inexpensive"]),
            ],
        },
        {
            "simplified": "表",
            "frequency": 100,
            "forms": [
                _form("表", "biao3", "biǎo", ["exterior surface", "to show"]),
                _form("錶", "biao3", "biǎo", ["watch (timepiece)", "meter; gauge"]),
            ],
        },
        {
            "simplified": "里",
            "frequency": 50,
            "forms": [
                _form("裏", "li3", "lǐ", ["variant of 里"]),
                _form("裡", "li3", "lǐ", ["lining", "interior; inside"]),
                _form("里", "Li3", "Lǐ", ["surname Li"]),
            ],
        },
        {
            "simplified": "学习",
            "frequency": 10,
            "forms": [_form("學習", "xue2 xi2", "xué xí", ["to learn; to study"])],
        },
    ]
    dictionary.write_text(json.dumps(entries, ensure_ascii=False), encoding="utf-8")
    return syllabus, dictionary


def _cards(lists: list[vocabulary.WordList], code: str) -> list[vocabulary.Card]:
    return next(wl for wl in lists if wl.course_code == code).cards


def test_hsk_glosses_drop_cross_references_and_dictionary_markup() -> None:
    meanings = [
        "variant of 才",
        "surname Bai",
        "classifier for shoes 鞋[xie2]; see 了解[liao3 jie3]",
        "white; pure",
        "CL:個|个[ge4]",
    ]
    assert hsk_glosses(meanings) == ["classifier for shoes 鞋", "white", "pure"]


def test_hsk_cards_use_the_syllabus_reading_and_merge_spellings(tmp_path: Path) -> None:
    lists, skipped = build_hsk(*_hsk_files(tmp_path))

    level_2 = _cards(lists, "HSK2")
    # Most frequent first: 表 (100) before 便宜 (900).
    assert [card.answer for card in level_2] == ["表", "便宜"]
    assert [card.answer_note for card in level_2] == ["biǎo", "piányi"]
    assert level_2[0].question == (
        "exterior surface; to show; watch (timepiece); meter; gauge (1 Chinese character)"
    )
    # The meaning of the syllabus reading, not biànyí "convenient".
    assert level_2[1].question == "cheap; inexpensive (2 Chinese characters)"

    assert _cards(lists, "HSK1")[0].question == "lining; interior; inside (1 Chinese character)"
    assert _cards(lists, "HSK7-9")[0].answer_note == "xuéxí"
    assert skipped == ["HSK 1 朋友们"]


def test_hsk_cards_whose_meanings_read_the_same_show_the_pinyin(tmp_path: Path) -> None:
    syllabus = tmp_path / "hsk30-expanded.csv"
    syllabus.write_text(
        "Simplified,Pinyin,Level,CEDICT\n"
        "这里,zhèlǐ,1,這裡|这里[zhe4 li3]\n"
        "这儿,zhèr,1,這兒|这儿[zhe4 r5]\n"
        "双,shuāng,1,雙|双[shuang1]\n",
        encoding="utf-8",
    )
    dictionary = tmp_path / "complete.json"
    entries = [
        {"simplified": "这里", "forms": [_form("這裡", "zhe4 li3", "zhè lǐ", ["here"])]},
        {"simplified": "这儿", "forms": [_form("這兒", "zhe4 r5", "zhèr", ["here"])]},
        {"simplified": "双", "forms": [_form("雙", "shuang1", "shuāng", ["classifier for 双 shoes"])]},
    ]
    dictionary.write_text(json.dumps(entries, ensure_ascii=False), encoding="utf-8")
    lists, _ = build_hsk(syllabus, dictionary)
    assert [card.question for card in _cards(lists, "HSK1")] == [
        "here (2 Chinese characters, zhèlǐ)",
        "here (2 Chinese characters, zhèr)",
        "classifier for ___ shoes (1 Chinese character)",  # the word itself is masked
    ]


def _cvdict(tmp_path: Path, lines: list[str]) -> Path:
    path = tmp_path / "CVDICT.u8"
    path.write_text("# CVDICT test\n" + "\n".join(lines) + "\n", encoding="utf-8")
    return path


def test_hsk_cards_get_vietnamese_meanings_from_cvdict(tmp_path: Path) -> None:
    cvdict = _cvdict(
        tmp_path,
        [
            "便宜 便宜 [bian4 yi2] /thuận tiện/",
            "便宜 便宜 [pian2 yi5] /rẻ; không đắt/",
            "表 表 [biao3] /bề mặt bên ngoài/",
            "錶 表 [biao3] /đồng hồ/",
            "裏 里 [li3] /biến thể của 裡|里[li3]/",
            "裡 里 [li3] /lớp lót; bên trong/",
            "里 里 [Li3] /họ [Li3]/",
        ],
    )

    lists, _ = build_hsk(*_hsk_files(tmp_path), cvdict)

    level_2 = _cards(lists, "HSK2")
    assert [card.question_vi for card in level_2] == ["bề mặt bên ngoài; đồng hồ (1 chữ Hán)", "rẻ; không đắt (2 chữ Hán)"]
    # Cross-references and surnames are dropped, as in English.
    assert _cards(lists, "HSK1")[0].question_vi == "lớp lót; bên trong (1 chữ Hán)"
    # A word CVDICT lacks keeps only its English question.
    assert _cards(lists, "HSK7-9")[0].question_vi is None


def test_hand_written_vietnamese_meanings_replace_cvdict(tmp_path: Path) -> None:
    cvdict = _cvdict(tmp_path, ["便宜 便宜 [pian2 yi5] /rẻ; không đắt/", "裡 里 [li3] /lớp lót; bên trong/"])
    written = tmp_path / "hsk_vi.json"
    # Keyed by word and syllabus pinyin; 里 is not written, so it keeps CVDICT's meaning.
    written.write_text(json.dumps({"便宜|piányi": "rẻ", "学习|xuéxí": "học, học tập"}), encoding="utf-8")

    lists, _ = build_hsk(*_hsk_files(tmp_path), cvdict, written)

    assert [card.question_vi for card in _cards(lists, "HSK2")][1] == "rẻ (2 chữ Hán)"
    assert _cards(lists, "HSK1")[0].question_vi == "lớp lót; bên trong (1 chữ Hán)"
    # Without CVDICT, written meanings still give a Vietnamese question.
    assert _cards(lists, "HSK7-9")[0].question_vi == "học, học tập (2 chữ Hán)"
    assert _cards(build_hsk(*_hsk_files(tmp_path), None, written)[0], "HSK7-9")[0].question_vi == (
        "học, học tập (2 chữ Hán)"
    )


def test_vietnamese_hsk_questions_that_read_the_same_show_the_pinyin(tmp_path: Path) -> None:
    syllabus = tmp_path / "hsk30-expanded.csv"
    syllabus.write_text(
        "Simplified,Pinyin,Level,CEDICT\n这里,zhèlǐ,1,這裡|这里[zhe4 li3]\n这儿,zhèr,1,這兒|这儿[zhe4 r5]\n",
        encoding="utf-8",
    )
    dictionary = tmp_path / "complete.json"
    entries = [
        {"simplified": "这里", "forms": [_form("這裡", "zhe4 li3", "zhè lǐ", ["over here"])]},
        {"simplified": "这儿", "forms": [_form("這兒", "zhe4 r5", "zhèr", ["here"])]},
    ]
    dictionary.write_text(json.dumps(entries, ensure_ascii=False), encoding="utf-8")
    cvdict = _cvdict(tmp_path, ["這裡 这里 [zhe4 li3] /ở đây/", "這兒 这儿 [zhe4 r5] /ở đây/"])

    cards = _cards(build_hsk(syllabus, dictionary, cvdict)[0], "HSK1")

    # English differs, so only the Vietnamese questions need the pinyin.
    assert [card.question for card in cards] == [
        "over here (2 Chinese characters)",
        "here (2 Chinese characters)",
    ]
    assert [card.question_vi for card in cards] == ["ở đây (2 chữ Hán, zhèlǐ)", "ở đây (2 chữ Hán, zhèr)"]


def test_nawl_card_in_vietnamese_gives_only_the_part_of_speech() -> None:
    card = nawl_card("obtain", "to get", "verb", meaning_vi="đạt được")
    assert card.question_vi == "đạt được (động từ)"
    assert nawl_card("obtain", "to get", "verb", meaning_vi="đạt được", letters_vi=2).question_vi == (
        "đạt được (động từ, bắt đầu bằng “ob”)"
    )


def test_nawl_card_asks_for_the_word_with_hints_and_masks_it() -> None:
    card = nawl_card("crude", "(adj) basic or made without skill, such as a crude drawing;", "adj")
    assert card.question == (
        "basic or made without skill, such as a ___ drawing "
        "(adjective, starts with “c”, 5 letters)"
    )
    assert card.answer == "crude"
    assert card.answer_note is None


def test_nawl_is_ordered_by_rank_and_skips_broken_definitions(tmp_path: Path) -> None:
    definitions = tmp_path / "defs.csv"
    definitions.write_text(
        "﻿Meanings,English Definition,POS,J Translation\n"
        "obtain,to get,verb,x\n"
        "distribution,#NAME?,n,x\n"
        "aspect,a feature,n,x\n"
        "DESCENDENT,,undefined,x\n"
        "unranked,not in the stats,adj,x\n",
        encoding="utf-8",
    )
    stats = tmp_path / "stats.csv"
    stats.write_text(
        "﻿Word,Rank,Band,SFI,U\nobtain,20,1,1,1\naspect,5,1,1,1\ndistribution,1,1,1,1\n",
        encoding="utf-8",
    )
    word_list = build_nawl(definitions, stats)
    assert [card.answer for card in word_list.cards] == ["aspect", "obtain", "unranked"]


def test_nawl_cards_that_read_the_same_get_more_starting_letters(tmp_path: Path) -> None:
    definitions = tmp_path / "defs.csv"
    definitions.write_text(
        "Meanings,English Definition,POS,J Translation\n"
        "scholarship,money given to a student,n,x\n"
        "sponsorship,money given to a student,n,x\n",
        encoding="utf-8",
    )
    stats = tmp_path / "stats.csv"
    stats.write_text("Word,Rank,Band,SFI,U\n", encoding="utf-8")
    questions = [card.question for card in build_nawl(definitions, stats).cards]
    assert questions == [
        "money given to a student (noun, starts with “sc”, 11 letters)",
        "money given to a student (noun, starts with “sp”, 11 letters)",
    ]


def test_vietnamese_nawl_cards_that_read_the_same_get_starting_letters(tmp_path: Path) -> None:
    definitions = tmp_path / "defs.csv"
    definitions.write_text(
        "Meanings,English Definition,POS,J Translation\n"
        "scholarship,money for study,n,x\n"
        "sponsorship,money from a sponsor,n,x\n"
        "aspect,a feature,n,x\n",
        encoding="utf-8",
    )
    stats = tmp_path / "stats.csv"
    stats.write_text("Word,Rank,Band,SFI,U\n", encoding="utf-8")
    vietnamese = tmp_path / "vi.json"
    vietnamese.write_text(
        json.dumps({"scholarship": "học bổng", "sponsorship": "học bổng", "aspect": "khía cạnh"}), encoding="utf-8"
    )
    cards = build_nawl(definitions, stats, vietnamese).cards
    assert sorted(card.question_vi for card in cards) == [
        "học bổng (danh từ, bắt đầu bằng “sc”)",
        "học bổng (danh từ, bắt đầu bằng “sp”)",
        "khía cạnh (danh từ)",
    ]
    # The English questions differ, so they keep one starting letter.
    assert next(c.question for c in cards if c.answer == "scholarship") == "money for study (noun, starts with “s”, 11 letters)"


def test_seeded_university_courses_keep_the_course_kind(client: TestClient, session: Session) -> None:
    seed_courses(session)
    assert join(client, "CS301")["kind"] == "course"


def test_parts_are_about_fifty_words_and_even() -> None:
    assert vocabulary.split_into_parts(0) == []
    assert vocabulary.split_into_parts(50) == [(0, 50)]
    parts = vocabulary.split_into_parts(506)
    assert len(parts) == 11
    assert {end - start for start, end in parts} == {46}
    assert parts[-1][1] == 506
    assert {end - start for start, end in vocabulary.split_into_parts(101)} == {33, 34}


def _word_list(count: int) -> vocabulary.WordList:
    return vocabulary.WordList(
        "HSKT",
        "HSK test level",
        "test source",
        [
            vocabulary.Card(f"meaning {n} (1 Chinese character)", f"word {n}", f"zì{n}")
            for n in range(count)
        ],
    )


def test_loading_a_list_creates_a_word_list_course_with_parts(
    client: TestClient, session: Session
) -> None:
    assert vocabulary.load(session, _word_list(120)) == (3, 120)
    assert vocabulary.load(session, _word_list(120)) == (3, 0)  # safe to repeat

    course = join_public(client, "HSKT")
    assert course["kind"] == "word_list"
    assert course["university_code"] == UNIVERSITY_CODE
    assert [(t["name"], t["slide_item_count"]) for t in course["topics"]] == [
        ("Part 1", 40),
        ("Part 2", 40),
        ("Part 3", 40),
        (courses.GENERAL_REVIEW, 0),
    ]


def test_answer_note_is_shown_when_studying_and_after_grading(
    client: TestClient, session: Session
) -> None:
    vocabulary.load(session, _word_list(3))
    topic_id = courses.find_topic(
        session, university_code=UNIVERSITY_CODE, course_code="HSKT", topic_name=part_name(0)
    )

    study = client.get(f"/api/topics/{topic_id}/study").json()
    first = next(item for item in study["items"] if item["answer"] == "word 0")
    assert first["answer_note"] == "zì0"
    assert first["format"] == "vocabulary"
    assert first["source_document"] == "test source"

    client.post(f"/api/topics/{topic_id}/start")
    attempt = client.post("/api/reviews", json={"item_id": first["id"], "answer": "word 0"})
    assert attempt.status_code == 201
    assert attempt.json()["verdict_source"] == "exact_match"
    assert attempt.json()["answer_note"] == "zì0"
    listed = next(i for i in client.get("/api/items").json() if i["id"] == first["id"])
    assert listed["answer_note"] == "zì0"


def test_tatoeba_pinyin_gets_tone_marks() -> None:
    assert tone_marks("Ta1 men5 mei2you3 qu4 .") == "Tā men méiyǒu qù."
    assert tone_marks("lu:4se4 de5 shu4 , hao3 kan4 !") == "lǜsè de shù, hǎo kàn!"
    assert tone_marks("xiu1 gou3 lu:3you2") == "xiū gǒu lǚyóu"


def _bz2(path: Path, rows: list[str]) -> None:
    with bz2.open(path, "wt", encoding="utf-8") as f:
        f.write("".join(row + "\n" for row in rows))


def test_ielts_examples_use_the_word_as_it_is_and_prefer_about_nine_words(tmp_path: Path) -> None:
    _bz2(
        tmp_path / "eng_sentences.tsv.bz2",
        [
            "1\teng\tThe impact was small.",
            "2\teng\tThe storm had a bad impact on the crops this year.",
            "3\teng\tIts impacts were felt across the whole country for years.",
            "4\teng\timpact in lower case is never chosen as a sentence start.",
        ],
    )
    cards = [vocabulary.Card("q", "impact", None), vocabulary.Card("q", "ruler", None)]
    picked = pick_ielts(tmp_path, vocabulary.WordList("IELTS", "IELTS", "s", cards))
    assert picked == {
        "impact": {"text": "The storm had a bad impact on the crops this year.", "source": "Tatoeba #2"}
    }


def test_hsk_examples_need_english_and_the_word_as_a_word(tmp_path: Path) -> None:
    _bz2(
        tmp_path / "cmn_sentences.tsv.bz2",
        [
            "1\tcmn\t男人才对的。",  # 人才 only as 男人 + 才
            "2\tcmn\t他是个人才。",
            "3\tcmn\t他是個人才啊。",  # traditional 個
            "4\tcmn\t公司需要人才。",  # no English
        ],
    )
    _bz2(tmp_path / "eng_sentences.tsv.bz2", ["11\teng\tMen are right.", "12\teng\tHe is a talent.", "13\teng\tHe's talented."])
    _bz2(tmp_path / "cmn-eng_links.tsv.bz2", ["1\t11", "2\t12", "3\t13"])
    (tmp_path / "transcriptions.csv").write_text(
        "".join(
            f"{i}\tcmn\tLatn\t\t{p}\n"
            for i, p in [("1", "nan2ren2 cai2 dui4 de5 ."), ("2", "ta1 shi4 ge4 ren2cai2 ."),
                         ("3", "ta1 shi4 ge4 ren2cai2 a5 ."), ("4", "gong1si1 xu1yao4 ren2cai2 .")]
        ),
        encoding="utf-8",
    )
    dictionary = tmp_path / "complete.json"
    dictionary.write_text(
        json.dumps([{"simplified": "个", "forms": [{"traditional": "個"}]}]), encoding="utf-8"
    )
    lists = [
        vocabulary.WordList("HSK1", "HSK 1", "s", [vocabulary.Card("q", w, "p") for w in ("男人", "他", "是", "个")]),
        vocabulary.WordList("HSK2", "HSK 2", "s", [vocabulary.Card("q", "人才", "p")]),
    ]
    picked = pick_hsk(tmp_path, dictionary, lists)
    assert picked["人才"] == {
        "text": "他是个人才。",
        "reading": "tā shì gè réncái.",
        "en": "He is a talent.",
        "source": "Tatoeba #2",
    }


def test_picking_examples_again_keeps_hand_edits() -> None:
    edited = {"text": "我想喝水。", "vi": "Tôi muốn uống nước.", "source": "written"}
    merged, added = merge({"水": edited}, {"水": {"text": "喝水。"}, "火": {"text": "火很大。"}})
    assert merged == {"水": edited, "火": {"text": "火很大。"}}
    assert added == 1


def test_example_translation_follows_the_course_language() -> None:
    hsk = RevisionItem(example={"text": "我想喝水。", "reading": "Wǒ xiǎng hē shuǐ.", "en": "I want water.", "vi": "Tôi muốn uống nước."})
    assert courses.shown_example(hsk, "en").translation == "I want water."
    assert courses.shown_example(hsk, "vi").translation == "Tôi muốn uống nước."
    assert courses.shown_example(hsk, "vi").reading == "Wǒ xiǎng hē shuǐ."
    # HSK 4-9 have no Vietnamese: Vietnamese readers get the English.
    hsk.example = {"text": "我想喝水。", "en": "I want water."}
    assert courses.shown_example(hsk, "vi").translation == "I want water."
    # An IELTS sentence is English, so English readers get no translation.
    ielts = RevisionItem(example={"text": "The impact was small.", "vi": "Tác động nhỏ."})
    assert courses.shown_example(ielts, "en").translation is None
    assert courses.shown_example(ielts, "vi").translation == "Tác động nhỏ."
    assert courses.shown_example(RevisionItem(example=None), "en") is None


def test_cards_keep_their_meanings_apart_from_the_hints() -> None:
    card = nawl_card(
        "crude", "(adj) basic or made without skill, such as a crude drawing;", "adj", meaning_vi="thô sơ"
    )
    assert card.meaning == {
        "en": "Basic or made without skill, such as a crude drawing",
        "pos": "adjective",
        "pos_vi": "tính từ",
        "vi": "thô sơ",
    }
    hsk = hsk_card("这里", [("zhèlǐ", ["here", "over here"])], [("zhèlǐ", ["ở đây"])])
    assert hsk.meaning == {"en": "here; over here", "vi": "ở đây"}


def test_meaning_is_shown_in_the_course_language_with_the_other_beside_it() -> None:
    item = RevisionItem(meaning={"en": "basic", "pos": "adjective", "pos_vi": "tính từ", "vi": "thô sơ"})
    assert courses.shown_meaning(item, "vi") == courses.Meaning("thô sơ", "tính từ", "en", "basic")
    assert courses.shown_meaning(item, "en") == courses.Meaning("basic", "adjective", "vi", "thô sơ")
    # HSK 4-9 without Vietnamese: English only.
    assert courses.shown_meaning(RevisionItem(meaning={"en": "so"}), "vi") == courses.Meaning("so", None, None, None)
    assert courses.shown_meaning(RevisionItem(meaning=None), "vi") is None


def test_example_is_shown_with_the_answer_in_the_course_language(
    client: TestClient, session: Session
) -> None:
    word_list = _word_list(3)
    word_list.cards[0] = vocabulary.Card(
        "meaning 0 (1 Chinese character)", "word 0", "zì0", "nghĩa 0",
        {"text": "a word 0 here", "reading": "pīnyīn", "en": "in English", "vi": "bằng tiếng Việt"},
        {"en": "meaning 0", "vi": "nghĩa 0"},
    )
    vocabulary.load(session, word_list)
    course = join_public(client, "HSKT")
    topic_id = courses.find_topic(
        session, university_code=UNIVERSITY_CODE, course_code="HSKT", topic_name=part_name(0)
    )

    def example() -> dict:
        study = client.get(f"/api/topics/{topic_id}/study").json()
        return next(item for item in study["items"] if item["answer"] == "word 0")["example"]

    assert example() == {"text": "a word 0 here", "reading": "pīnyīn", "translation": "in English"}
    assert client.put(f"/api/courses/{course['id']}/language", json={"language": "vi"}).status_code == 200
    assert example()["translation"] == "bằng tiếng Việt"

    client.post(f"/api/topics/{topic_id}/start")
    stop = client.get(f"/api/topics/{topic_id}/learn").json()["stops"][0]
    learned = next(item for item in stop["items"] if item["answer"] == "word 0")
    assert learned["example"]["translation"] == "bằng tiếng Việt"
    assert learned["meaning"] == {
        "text": "nghĩa 0", "part_of_speech": None, "other_language": "en", "other_text": "meaning 0"
    }
    attempt = client.post("/api/reviews", json={"item_id": learned["id"], "answer": "word 0"}).json()
    assert attempt["example"]["text"] == "a word 0 here"
    assert attempt["meaning"]["text"] == "nghĩa 0"
    listed = next(i for i in client.get("/api/items").json() if i["id"] == learned["id"])
    assert listed["example"]["translation"] == "bằng tiếng Việt"
    assert listed["meaning"]["other_text"] == "meaning 0"
    # Cards without one have none.
    assert next(i for i in stop["items"] if i["answer"] == "word 1")["example"] is None


def test_committed_examples_cover_hsk_1_to_3_and_ielts_in_vietnamese() -> None:
    """Every HSK 1-3 and IELTS card has an example using its word, translated into Vietnamese."""
    lists = [wl for name in ("hsk", "ielts") for wl in vocabulary.read(vocabulary.DATA_DIR / f"{name}.json")]
    for wl in lists:
        with_example = [c for c in wl.cards if c.example]
        if wl.course_code in ("HSK1", "HSK2", "HSK3", "IELTS"):
            assert len(with_example) == len(wl.cards), wl.course_code
            assert all(c.example.get("vi") for c in wl.cards), wl.course_code
        else:
            assert len(with_example) > 0.4 * len(wl.cards), wl.course_code
        for card in with_example:
            assert card.answer.lower() in card.example["text"].lower(), card.answer
            if wl.course_code.startswith("HSK"):
                assert card.example["reading"] and card.example["en"], card.answer
            assert card.example["source"] == "written" or card.example["source"].startswith("Tatoeba #")


def test_committed_word_lists_load_without_losing_cards() -> None:
    """Every card in data/ has a question unique within its list, so load skips none."""
    expected = {"HSK1", "HSK2", "HSK3", "HSK4", "HSK5", "HSK6", "HSK7-9", "IELTS"}
    lists = [wl for name in ("hsk", "ielts") for wl in vocabulary.read(vocabulary.DATA_DIR / f"{name}.json")]
    assert {wl.course_code for wl in lists} == expected
    for wl in lists:
        assert len(wl.cards) > 400, wl.course_code
        questions = [" ".join(card.question.lower().split()) for card in wl.cards]
        assert len(set(questions)) == len(questions), wl.course_code
        assert all(card.answer.strip() for card in wl.cards), wl.course_code
        if wl.course_code.startswith("HSK"):
            assert all(card.answer_note for card in wl.cards), wl.course_code
        # Vietnamese questions (D77) are unique too, and never give the answer away.
        vietnamese = [" ".join(c.question_vi.lower().split()) for c in wl.cards if c.question_vi]
        assert len(set(vietnamese)) == len(vietnamese), wl.course_code
        assert len(vietnamese) > 0.98 * len(wl.cards), wl.course_code
        assert not [c.answer for c in wl.cards if c.question_vi and c.answer.lower() in c.question_vi.lower()]
