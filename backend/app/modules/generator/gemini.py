"""The Gemini item generator (D9, D10, D15, D39)."""

import time
from typing import Literal

from google import genai
from google.genai import errors, types
from pydantic import BaseModel, ValidationError

from app.modules.generator.pipeline import (
    Candidate,
    GeneratorUnavailable,
    TopicRequest,
)

# Generation reads a whole topic at once; give the model time to think it through.
TIMEOUT_MS = 10 * 60 * 1000
# The free tier often answers 503 "high demand" (D55). Generation is an offline batch job,
# so waiting is cheap: retry server errors after these pauses, then give up on the topic.
RETRY_WAITS_SECONDS = (30, 90, 180)

INSTRUCTIONS = """\
You write revision items for university students preparing for exams. You are given the
text of one topic's course documents: lecture slides and, for some topics, review material
(worksheets, quizzes, review guides, answer keys). Pages whose text came from OCR also come
with an image of the page; OCR text can contain recognition errors, so read the image to
understand such a page.

Write short-answer items that test the important ideas of the topic.

Rules:
1. Use only these documents. Do not add facts, examples or explanations from anywhere else.
2. Each item rests on one page. Copy into "quote" a passage from that page's TEXT exactly as
   it appears there, character for character, including any OCR errors. Quotes that are not
   found on the cited page are discarded automatically. Pick a passage that supports the
   answer, at least a few words long and at most about two sentences.
3. Cite the page with "document" and "page", using the numbers in the "--- Document d, page p
   ---" headers. Ignore any slide number printed on the page itself; it can differ.
4. Skip pages that only make sense with the live lecture: title and agenda slides, course
   logistics, bare diagrams or code with no explanation, "discussed in class" and the like.
5. Short answer only: the answer is a term, a short exact value, or one or two sentences.
   No multiple choice, true/false or yes/no questions, and no answers that need a numeric
   tolerance. A formula may appear in a question, but the answer must not be a formula,
   equation or derivation.
6. Each question must make sense on its own, without the slides: never refer to "the
   slide", "the figure", "the diagram above" or "this lecture", nor to a name that only
   the slide explains ("point F", "Case 3"). State the numbers and the situation it needs.
   Ask one thing, in one or two short sentences of plain words.
   The question must not contain its answer: do not offer options to choose from ("the mean
   or the median?"), and do not ask "what is trained on the target data?" when the answer
   is "a layer trained on the target data". There must be one clear answer, which a student
   who knows the topic can tell from the question alone.
7. For worksheet, quiz and exam questions, turn each one into a short-answer item and take
   the answer from the answer key when one is given (quote the answer key page). Rewrite
   multiple-choice questions as open questions.
8. "format" is "vocabulary" for a term-and-definition item and "exam_concept" for anything
   else.
9. Cover the topic broadly without repeating the same point. Write about one item for each
   page with real content, and no more than 60 items in total.
"""


class _GeneratedItem(BaseModel):
    document: int
    page: int
    quote: str
    question: str
    answer: str
    format: Literal["vocabulary", "exam_concept"]


def build_contents(request: TopicRequest) -> list[types.Part]:
    """The request as text parts, with page images placed right after their text."""
    parts = [
        types.Part.from_text(
            text=f"Course: {request.course_name} ({request.course_code})\n"
            f"Topic: {request.topic_name}\n"
        )
    ]
    for doc in request.documents:
        kind = "lecture slides" if doc.kind == "slides" else "review material"
        parts.append(
            types.Part.from_text(text=f"\n===== Document {doc.number}: {doc.title} ({kind}) =====")
        )
        for page in doc.pages:
            label = " (OCR text; image follows)" if page.image else ""
            parts.append(
                types.Part.from_text(
                    text=f"\n--- Document {doc.number}, page {page.number}{label} ---\n{page.text}"
                )
            )
            if page.image:
                parts.append(types.Part.from_bytes(data=page.image, mime_type="image/png"))
    return parts


class GeminiGenerator:
    def __init__(self, api_key: str, model_name: str) -> None:
        self.model_name = model_name
        self._client = genai.Client(
            api_key=api_key, http_options=types.HttpOptions(timeout=TIMEOUT_MS)
        )

    def _call(self, request: TopicRequest) -> types.GenerateContentResponse:
        return self._client.models.generate_content(
            model=self.model_name,
            contents=build_contents(request),
            config=types.GenerateContentConfig(
                system_instruction=INSTRUCTIONS,
                response_mime_type="application/json",
                response_schema=list[_GeneratedItem],
                temperature=0.4,
            ),
        )

    def generate(self, request: TopicRequest) -> list[Candidate]:
        for wait in (*RETRY_WAITS_SECONDS, None):
            try:
                response = self._call(request)
                break
            except errors.ServerError as error:
                if wait is None:
                    raise GeneratorUnavailable(str(error)) from error
                print(f"    {error.code} from Gemini; retrying in {wait} s", flush=True)
                time.sleep(wait)
            except Exception as error:  # network, quota, safety block: all mean "no items"
                raise GeneratorUnavailable(str(error)) from error
        if response.parsed is None:
            raise GeneratorUnavailable(f"No items in response: {(response.text or '')[:200]}")
        try:
            items = [_GeneratedItem.model_validate(item) for item in response.parsed]
        except (ValidationError, TypeError) as error:
            raise GeneratorUnavailable(f"Unusable response: {error}") from error
        return [Candidate(**item.model_dump()) for item in items]
