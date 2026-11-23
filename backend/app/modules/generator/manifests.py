"""Which course documents feed which topic.

Written by hand from the course exports: their own index names files differently from the
files themselves, and lists duplicates. Topic names must match the course seed
(`app/modules/courses/seed.py`). Files live in `<SLIDES_DIR>/<folder>/`, outside git (D28).

Sources (D54): lecture slides plus review material (worksheets, quizzes, review guides,
answer keys). Left out: syllabi and course introductions, labs, code walkthroughs,
assignments, notebooks and the final project.
"""

from dataclasses import dataclass
from typing import Literal

DocumentKind = Literal["slides", "review"]


@dataclass(frozen=True)
class Document:
    file: str
    title: str
    kind: DocumentKind


@dataclass(frozen=True)
class TopicSource:
    name: str
    # The lecture this topic belongs to, for the "From Lecture N" citation; None if none.
    lecture: int | None
    documents: tuple[Document, ...]


@dataclass(frozen=True)
class CourseManifest:
    university_code: str
    course_code: str
    name: str
    folder: str
    # The decision that lets this course's materials be sent to Gemini (D28, D53).
    # None means the generator refuses to call Gemini for the course.
    gemini_approval: str | None
    topics: tuple[TopicSource, ...]


def _slides(file: str, title: str) -> Document:
    return Document(file=file, title=title, kind="slides")


def _review(file: str, title: str) -> Document:
    return Document(file=file, title=title, kind="review")


CS203 = CourseManifest(
    university_code="FUV",
    course_code="CS203",
    name="Computer Organization",
    folder="CS203",
    gemini_approval="D28",
    topics=(
        TopicSource(
            "Introduction to Computer Organization, FPGA and Verilog",
            1,
            (
                _slides(
                    "Lecture 1 — Introduction to Computer Organization, FPGA and Verilog.pdf",
                    "Lecture 1 slides",
                ),
            ),
        ),
        TopicSource(
            "Digital Representation and Combinational Logic",
            2,
            (
                _slides(
                    "Lecture 2_ Digital Representation & Combinational Logic.pdf",
                    "Lecture 2 slides",
                ),
                _review("CS203_Lectures_1-2_Worksheet.pdf", "Lectures 1–2 worksheet"),
                _review("CS203_Lectures_1-2_Answer_Sheet.pdf", "Lectures 1–2 answer sheet"),
            ),
        ),
        TopicSource(
            "Arithmetic Circuits and ALU",
            3,
            (_slides("Lecture 3 Arithmetic Circuits and ALU.pdf", "Lecture 3 slides"),),
        ),
        TopicSource(
            "Registers and Counters",
            4,
            (
                _slides("Lecture 4 — Registers and Counter.pdf", "Lecture 4 slides"),
                _review("Lecture 4 Student Worksheet.pdf", "Lecture 4 worksheet"),
                _review("Lecture 4 Assessment.pdf", "Lecture 4 assessment"),
                _review("Week 4 Assessment Answer Key.pdf", "Lecture 4 assessment answer key"),
            ),
        ),
        TopicSource(
            "Finite State Machines",
            5,
            (
                _slides("Lecture 5 - Finite State Machines.pdf", "Lecture 5 slides"),
                _review("Lecture 5 - Student worksheet.pdf", "Lecture 5 worksheet"),
                _review("Traffic light FSM quiz.pdf", "Traffic light FSM quiz"),
                _review(
                    "Traffic light FSM quiz answer key.pdf", "Traffic light FSM quiz answer key"
                ),
            ),
        ),
        TopicSource(
            "Midterm review",
            None,
            (
                _review("Midterm review guide.pdf", "Midterm review guide"),
                _review("Midterm sample exam.pdf", "Midterm sample exam"),
                _review("Midterm sample answer key.pdf", "Midterm sample answer key"),
            ),
        ),
        TopicSource(
            "Memory Organization",
            6,
            (
                _slides("Lecture-6-Memory-Organization.pdf", "Lecture 6 slides"),
                _review("Lecture-6-Quiz.pdf", "Lecture 6 quiz"),
                _review("Week-6-Answer-Key.pdf", "Lecture 6 quiz answer key"),
            ),
        ),
        TopicSource(
            "Processor: 16-bit Data and Instructions",
            7,
            (
                _slides(
                    "Lecture 7 - Processor_16bit_Data_and_Instructions.pdf", "Lecture 7 slides"
                ),
                _review(
                    "Processor_Organization_Review_Questions.pdf",
                    "Processor organization review questions",
                ),
                _review(
                    "Processor_Organization_Review_Answer_Key.pdf",
                    "Processor organization review answer key",
                ),
            ),
        ),
        TopicSource(
            "ISA and Instruction Decoder",
            8,
            (
                _slides("Lecture 8 - ISA-and-Instruction-Decoder.pdf", "Lecture 8 slides"),
                _review("Lecture 8 - ISA Review Questions.pdf", "ISA review questions"),
                _review("Week 8 - ISA Review Answer Key.pdf", "ISA review answer key"),
            ),
        ),
    ),
)

# The course splits some lectures into parts and also posts the full deck; parts and full
# deck overlap only partly, so all are listed and repeated pages are dropped on reading.
CS311 = CourseManifest(
    university_code="FUV",
    course_code="CS311",
    name="Advanced Deep Learning",
    folder="CS311",
    gemini_approval="D53",
    topics=(
        TopicSource(
            "Data Augmentation and Transfer Learning",
            1,
            (_slides("Lec_01_DataAugment-TransferLearning.pdf", "Lecture 1 slides"),),
        ),
        TopicSource(
            "Attention and Transformers",
            2,
            (
                _slides("Lec_02_Attention_Transformer_part1.pdf", "Lecture 2 slides, part 1"),
                _slides("Lec_02_Attention_Transformer_part2.pdf", "Lecture 2 slides, part 2"),
                _slides("Lec_02_Attention_Transformer_part3.pdf", "Lecture 2 slides, part 3"),
                _slides("Lec_02_Attention_Transformer.pdf", "Lecture 2 slides"),
            ),
        ),
        TopicSource(
            "Generative Adversarial Networks",
            3,
            (
                _slides("Lec_03_GAN_part1.pdf", "Lecture 3 slides, part 1"),
                _slides("Lec_03_GAN.pdf", "Lecture 3 slides"),
            ),
        ),
        TopicSource(
            "Reinforcement Learning",
            4,
            (
                _slides("Lec_04_RL_part1.pdf", "Lecture 4 slides, part 1"),
                _slides("Lec_04_RL.pdf", "Lecture 4 slides"),
            ),
        ),
        TopicSource(
            "Graph Neural Networks",
            5,
            (_slides("Lec_05_GNN.pdf", "Lecture 5 slides"),),
        ),
    ),
)


# No Lecture 7 file was provided; the architecture deck is numbered Lecture 8.
CS301 = CourseManifest(
    university_code="FUV",
    course_code="CS301",
    name="Software Engineering",
    folder="CS301",
    gemini_approval="D57",
    topics=(
        TopicSource(
            "Introduction to Software Engineering",
            1,
            (_slides("CS301_Lecture_1_Introduction.pdf", "Lecture 1 slides"),),
        ),
        TopicSource(
            "Projects and Process",
            2,
            (_slides("CS301_Lecture_2_Project_and_Process.pdf", "Lecture 2 slides"),),
        ),
        TopicSource(
            "Project Planning",
            3,
            (_slides("CS301_Lecture_3_Project_planning.pdf", "Lecture 3 slides"),),
        ),
        TopicSource(
            "Metrics and Measurement",
            4,
            (_slides("CS301_Lecture_4_Metrics_and_Measurement.pdf", "Lecture 4 slides"),),
        ),
        TopicSource(
            "Software Specification",
            5,
            (_slides("CS301_Lecture_5_Software_specification.pdf", "Lecture 5 slides"),),
        ),
        TopicSource(
            "Models",
            6,
            (_slides("CS301_Lecture_6_Models.pdf", "Lecture 6 slides"),),
        ),
        TopicSource(
            "Software Architecture",
            8,
            (_slides("Software Architecture (Part I).pdf", "Lecture 8 slides, part I"),),
        ),
    ),
)

MANIFESTS: dict[str, CourseManifest] = {m.course_code: m for m in (CS203, CS311, CS301)}
