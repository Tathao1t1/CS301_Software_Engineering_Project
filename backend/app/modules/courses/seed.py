"""Create the pilot courses and their topics (D36, D45). Safe to run more than once.

    docker compose exec backend python -m app.modules.courses.seed
"""

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.modules.courses.models import Course, Topic

# PLACEHOLDER: the course codes and topic names below are stand-ins, not the real FUV
# catalogue codes or syllabi. Replace them before generating slide-derived items.
COURSES: list[dict] = [
    {
        "university_code": "FUV",
        "course_code": "CS202",
        "name": "Computer Organization",
        "topics": [
            "PLACEHOLDER Data representation",
            "PLACEHOLDER Assembly language",
            "PLACEHOLDER Processor design",
            "PLACEHOLDER Memory hierarchy",
        ],
    },
    {
        "university_code": "FUV",
        "course_code": "CS201",
        "name": "Data Structures & Algorithms",
        "topics": [
            "PLACEHOLDER Complexity analysis",
            "PLACEHOLDER Linear structures",
            "PLACEHOLDER Trees and heaps",
            "PLACEHOLDER Graphs",
        ],
    },
]


def seed_courses(session: Session, courses: list[dict] = COURSES) -> None:
    """Insert missing courses and topics; update names and topic order of existing ones."""
    for spec in courses:
        course = session.scalar(
            select(Course).where(
                Course.university_code == spec["university_code"],
                Course.course_code == spec["course_code"],
            )
        )
        if course is None:
            course = Course(
                university_code=spec["university_code"],
                course_code=spec["course_code"],
                name=spec["name"],
            )
            session.add(course)
            session.flush()
        course.name = spec["name"]

        existing = {
            topic.name: topic
            for topic in session.scalars(select(Topic).where(Topic.course_id == course.id))
        }
        for position, name in enumerate(spec["topics"], start=1):
            topic = existing.get(name)
            if topic is None:
                session.add(Topic(course_id=course.id, name=name, position=position))
            else:
                topic.position = position
    session.flush()


if __name__ == "__main__":
    from app.infra.db import SessionLocal

    with SessionLocal() as db_session:
        seed_courses(db_session)
        db_session.commit()
    print(f"Seeded {len(COURSES)} courses.")
