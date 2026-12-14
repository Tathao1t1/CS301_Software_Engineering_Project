"""Create the pilot courses and their topics (D36, D45). Safe to run more than once.

    docker compose exec backend python -m app.modules.courses.seed
"""

from sqlalchemy.orm import Session

from app.modules.courses.service import ensure_course

# Topics follow the lectures in the course materials (D53, D57, D75, D86). Topic names must match the Question Generator's manifests, which look topics up by
# name.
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
        "course_code": "ECON101",
        "name": "Principles of Economics I",
        "topics": [
            "The Capitalist Revolution",
            "Technology and Incentives",
            "Scarcity, Wellbeing and Working Hours",
            "Strategic Interactions and Social Dilemmas",
            "The Rules of the Game: Who Gets What and Why",
            "Midterm review",
            "The Firm and Its Customers",
            "Supply and Demand",
            "The Firm: Owners, Managers and Employees",
        ],
    },
    {
        "university_code": "FUV",
        "course_code": "CS201",
        "name": "Data Structures & Algorithms",
        "topics": [
            "Introduction",
            "Object-Oriented Programming in Java",
            "Arrays, Sorting and Searching",
            "Algorithm Analysis",
            "Backtracking",
            "Stacks, Queues, Sets and Maps",
            "Linked Lists and Iterators",
            "Trees",
            "Hash Tables",
            "Graphs",
        ],
    },
]


def seed_courses(session: Session, courses: list[dict] = COURSES) -> None:
    """Insert missing courses and topics; update names and topic order of existing ones."""
    for spec in courses:
        ensure_course(
            session,
            university_code=spec["university_code"],
            course_code=spec["course_code"],
            name=spec["name"],
            topics=spec["topics"],
        )


if __name__ == "__main__":
    from app.infra.db import SessionLocal

    with SessionLocal() as db_session:
        seed_courses(db_session)
        db_session.commit()
    print(f"Seeded {len(COURSES)} courses.")
