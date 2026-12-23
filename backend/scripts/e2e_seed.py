"""Fill the system tests' throwaway database: the pilot courses, and two stack questions in CS201.

Run by docker-compose.e2e.yml. The questions are repeated in frontend/e2e/main-path.e2e.ts.
"""

from app.config import settings
from app.infra.db import SessionLocal
from app.modules import courses
from app.modules.courses.seed import seed_courses

TOPIC = "Stacks, Queues, Sets and Maps"


def _item(slide: int, question: str, answer: str, quote: str, gap: dict) -> courses.SlideItem:
    return courses.SlideItem(
        format="exam_concept",
        question=question,
        answer=answer,
        source_document="Stacks",
        source_lecture=None,
        source_slide=slide,
        source_quote=quote,
        learn_aids={"gap": gap},
    )


ITEMS = [
    _item(
        1,
        "In which order does a stack remove its items?",
        "Last in, first out",
        "A stack is last in, first out",
        {
            "text": "A stack removes its items in ___ order.",
            "answer": "last in, first out",
            "wrong": ["first in, first out", "sorted"],
        },
    ),
    _item(
        2,
        "Which operation adds an item to a stack?",
        "Push",
        "push adds an item to the top",
        {
            "text": "The ___ operation adds an item to the top of a stack.",
            "answer": "push",
            "wrong": ["pop", "peek"],
        },
    ),
]


def main() -> None:
    if settings.app_env != "test":
        raise SystemExit("e2e_seed.py only fills the system tests' database (APP_ENV=test).")
    with SessionLocal() as session:
        seed_courses(session)
        topic_id = courses.find_topic(
            session, university_code="FUV", course_code="CS201", topic_name=TOPIC
        )
        courses.add_slide_items(session, topic_id, ITEMS)
        session.commit()


if __name__ == "__main__":
    main()
