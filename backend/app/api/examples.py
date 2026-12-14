from pydantic import BaseModel, ConfigDict


class Example(BaseModel):
    """A word card's example sentence, shown with the answer (never in the question)."""

    model_config = ConfigDict(from_attributes=True)

    text: str
    # Pinyin for an HSK sentence.
    reading: str | None
    # In the course's language; null when the sentence is already in it (IELTS read in English).
    translation: str | None


class Meaning(BaseModel):
    """A word card's meaning, shown with the answer: in the course's language, with the other
    language's meaning when the card has both (D80)."""

    model_config = ConfigDict(from_attributes=True)

    text: str
    part_of_speech: str | None
    other_language: str | None
    other_text: str | None
