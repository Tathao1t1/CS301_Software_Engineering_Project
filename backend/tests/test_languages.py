"""Reading a word list's questions in Vietnamese (D77)."""

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.modules import vocabulary
from app.modules.courses.models import RevisionItem
from app.modules.review.models import ReviewState

CARDS = [
    vocabulary.Card("I; me (1 Chinese character)", "我", "wǒ", "tôi; mình (1 chữ Hán)"),
    vocabulary.Card("you (1 Chinese character)", "你", "nǐ", "bạn (1 chữ Hán)"),
]


def _list(cards: list[vocabulary.Card], code: str = "HSKV") -> vocabulary.WordList:
    return vocabulary.WordList(code, f"{code} list", "test source", cards)


@pytest.fixture(autouse=True)
def _lists(session: Session) -> None:
    vocabulary.load(session, _list(CARDS))
    vocabulary.load(session, _list([vocabulary.Card("meaning", "word")], "ENONLY"))


def _public(client: TestClient) -> dict[str, dict]:
    return {c["course_code"]: c for c in client.get("/api/courses/public").json()}


def _join(client: TestClient, code: str, language: str | None = None):
    body = {"language": language} if language else None
    return client.post(f"/api/courses/{_public(client)[code]['id']}/join", json=body)


def test_word_lists_say_which_languages_they_offer(client: TestClient) -> None:
    public = _public(client)
    assert public["HSKV"]["languages"] == ["en", "vi"]
    assert public["ENONLY"]["languages"] == ["en"]


def test_a_list_joined_in_vietnamese_asks_in_vietnamese(client: TestClient) -> None:
    course = _join(client, "HSKV", "vi").json()["course"]
    assert (course["language"], course["languages"]) == ("vi", ["en", "vi"])
    part = course["topics"][0]["id"]
    client.post(f"/api/topics/{part}/start")

    due = client.get("/api/reviews/due").json()
    items = client.get("/api/items").json()
    study = client.get(f"/api/topics/{part}/study").json()["items"]
    learn = client.get(f"/api/topics/{part}/learn").json()["stops"][0]["items"]

    expected = {"tôi; mình (1 chữ Hán)", "bạn (1 chữ Hán)"}
    for listed in (due, items, study, learn):
        assert {entry["question"] for entry in listed} == expected
    assert {item["answer"] for item in items} == {"我", "你"}


def test_english_is_the_default(client: TestClient) -> None:
    course = _join(client, "HSKV").json()["course"]
    assert course["language"] == "en"
    client.post(f"/api/topics/{course['topics'][0]['id']}/start")
    assert "you (1 Chinese character)" in {d["question"] for d in client.get("/api/reviews/due").json()}


def test_switching_language_keeps_the_schedule(client: TestClient, session: Session) -> None:
    course = _join(client, "HSKV").json()["course"]
    client.post(f"/api/topics/{course['topics'][0]['id']}/start")
    item = next(i for i in client.get("/api/items").json() if i["answer"] == "我")
    attempt = client.post("/api/reviews", json={"item_id": item["id"], "answer": "我"}).json()
    client.post(f"/api/reviews/{attempt['review_id']}/outcome", json={"result": "good"})
    before = session.scalars(select(ReviewState.due_on)).one()

    response = client.put(f"/api/courses/{course['id']}/language", json={"language": "vi"})

    assert response.status_code == 200 and response.json()["language"] == "vi"
    session.expire_all()
    assert session.scalars(select(ReviewState.due_on)).one() == before
    shown = {i["answer"]: i["question"] for i in client.get("/api/items").json()}
    assert shown["我"] == "tôi; mình (1 chữ Hán)"


def test_vietnamese_is_refused_where_there_is_none(client: TestClient) -> None:
    assert _join(client, "ENONLY", "vi").status_code == 422
    course = _join(client, "ENONLY").json()["course"]
    assert client.put(f"/api/courses/{course['id']}/language", json={"language": "vi"}).status_code == 422


def test_a_course_not_joined_has_no_language_to_set(client: TestClient) -> None:
    course_id = _public(client)["HSKV"]["id"]
    assert client.put(f"/api/courses/{course_id}/language", json={"language": "vi"}).status_code == 404


def test_loading_again_brings_new_translations_to_existing_cards(session: Session) -> None:
    updated = [vocabulary.Card(c.question, c.answer, c.answer_note, c.question_vi + "!") for c in CARDS]

    _, added = vocabulary.load(session, vocabulary.WordList("HSKV", "HSKV list", "new source", updated))

    assert added == 0
    stored = session.scalars(select(RevisionItem).where(RevisionItem.answer == "我")).one()
    assert (stored.question_vi, stored.source_document) == ("tôi; mình (1 chữ Hán)!", "new source")
