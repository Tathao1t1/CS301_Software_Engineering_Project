"""Create the pilot courses and their topics (D36, D45). Safe to run more than once.

    docker compose exec backend python -m app.modules.courses.seed
"""

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.modules.courses.models import Course, Topic
from app.modules.courses.service import GENERAL_REVIEW

# CS203, CS311 and CS301 topics follow the lectures in the course materials (D53, D57). Topic names
# must match the Question Generator's manifests, which look topics up by name.
# PLACEHOLDER: Data Structures & Algorithms still has a stand-in code and topics (D36).
COURSES: list[dict] = [
    {
        "university_code": "FUV",
        "course_code": "CS203",
        "name": "Computer Organization",
        "topics": [
            "Introduction to Computer Organization, FPGA and Verilog",
            "Digital Representation and Combinational Logic",
            "Arithmetic Circuits and ALU",
            "Registers and Counters",
            "Finite State Machines",
            "Midterm review",
            "Memory Organization",
            "Processor: 16-bit Data and Instructions",
            "ISA and Instruction Decoder",
        ],
    },
    {
        "university_code": "FUV",
        "course_code": "CS311",
        "name": "Advanced Deep Learning",
        "topics": [
            "Data Augmentation and Transfer Learning",
            "Attention and Transformers",
            "Generative Adversarial Networks",
            "Reinforcement Learning",
            "Graph Neural Networks",
        ],
    },
    {
        "university_code": "FUV",
        "course_code": "CS301",
        "name": "Software Engineering",
        "topics": [
            "Introduction to Software Engineering",
            "Projects and Process",
            "Project Planning",
            "Metrics and Measurement",
            "Software Specification",
            "Models",
            "Software Architecture",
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
        # Every course ends with General Review, for questions that fit no lecture topic (D56).
        for position, name in enumerate([*spec["topics"], GENERAL_REVIEW], start=1):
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
