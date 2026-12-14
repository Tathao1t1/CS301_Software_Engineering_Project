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

# Principles of Economics I (D75). Days 14-15 (the midterm) have no files; Day 22-23 (Chapter 6)
# was taught last. Chapter 10 has a quiz but no slides, so it is left out until they arrive. A
# topic's lecture number is its textbook chapter.
ECON101 = CourseManifest(
    university_code="FUV",
    course_code="ECON101",
    name="Principles of Economics I",
    folder="ECON101",
    gemini_approval="D75",
    topics=(
        TopicSource(
            "The Capitalist Revolution",
            1,
            (
                _slides("Day 01 - Intro to Microeconomics.pdf", "Day 1 slides"),
                _slides("Day 02 - Prosperity, inequality, and planetary limits 1.pdf", "Day 2 slides"),
                _slides("Day 03 - Prosperity, inequality, and planetary limits 2.pdf", "Day 3 slides"),
                _slides("Day 03 - Capitalism - Causes and Consequences.pdf", "Day 3 capitalism handout"),
                _review("Chapter 1 Quiz - Full Answers.pdf", "Chapter 1 quiz answers"),
            ),
        ),
        TopicSource(
            "Technology and Incentives",
            2,
            (
                _slides("Day 04 - Technology and incentives 1.pdf", "Day 4 slides"),
                _slides("Day 05 - Technology and incentives 2.pdf", "Day 5 slides"),
                _review("Chapter 2 Quiz - Full Answers.pdf", "Chapter 2 quiz answers"),
            ),
        ),
        TopicSource(
            "Scarcity, Wellbeing and Working Hours",
            3,
            (
                _slides(
                    "Day 06 - Doing the best you can - Scarcity, wellbeing, and working hours 1.pdf",
                    "Day 6 slides",
                ),
                _slides(
                    "Day 07 - Doing the best you can - Scarcity, wellbeing, and working hours 2.pdf",
                    "Day 7 slides",
                ),
                _review("Chapter 3 Quiz - Full Answers.pdf", "Chapter 3 quiz answers"),
            ),
        ),
        TopicSource(
            "Strategic Interactions and Social Dilemmas",
            4,
            (
                _slides("Day 09 - Strategic interactions and social dilemmas 1.pdf", "Day 9 slides"),
                _slides("Day 10 - Strategic interactions and social dilemmas 2.pdf", "Day 10 slides"),
                _slides("Day 10 - The Climate Change Game.pdf", "Day 10 climate change game"),
                _review("Chapter 4 Quiz - Full Answers.pdf", "Chapter 4 quiz answers"),
            ),
        ),
        TopicSource(
            "The Rules of the Game: Who Gets What and Why",
            5,
            (
                _slides("Day 11 - The Rules of The Game - Who Gets What and Why 1.pdf", "Day 11 slides"),
                _slides("Day 12 - The Rules of The Game - Who Gets What and Why 2.pdf", "Day 12 slides"),
                _slides("Day 13 - The Rules of The Game - Who Gets What and Why 3.pdf", "Day 13 slides"),
                _review("Chapter 5 Quiz - Full Answers.pdf", "Chapter 5 quiz answers"),
            ),
        ),
        TopicSource(
            "Midterm review",
            None,
            (
                _review("Day 08 - Review (Chapters 1, 2, & 3).pdf", "Day 8 review, Chapters 1–3"),
                _review("Experiment 2 - Full Answers.pdf", "Experiment 2 answers"),
            ),
        ),
        TopicSource(
            "The Firm and Its Customers",
            7,
            (
                _slides("Day 16 - The Firm and its Customers 1.pdf", "Day 16 slides"),
                _slides("Day 17 - The Firm and its Customers 2.pdf", "Day 17 slides"),
                _slides("Day 18 - The Firm and its Customers 3.pdf", "Day 18 slides"),
                _review("Day 18 - In-class Exercises.pdf", "Day 18 in-class exercises"),
                _review("Chapter 7 Quiz - Full Answers.pdf", "Chapter 7 quiz answers"),
            ),
        ),
        TopicSource(
            "Supply and Demand",
            8,
            (
                _slides("Day 19 - Supply and Demand 1.pdf", "Day 19 slides"),
                _slides("Day 20 - Supply and Demand 2.pdf", "Day 20 slides"),
                _review("Day 20 - In-class Exercises.pdf", "Day 20 in-class exercises"),
                _review("Day 21 - Review (Chapters 7 & 8).pdf", "Day 21 review, Chapters 7–8"),
                _review("Chapter 8 Quiz - Full Answers.pdf", "Chapter 8 quiz answers"),
            ),
        ),
        TopicSource(
            "The Firm: Owners, Managers and Employees",
            6,
            (
                _slides("Day 22 - The Firm_Owners Managers and Employees 1.pdf", "Day 22 slides"),
                _slides("Day 23 - The Firm_Owners Managers and Employees 2.pdf", "Day 23 slides"),
                _review("Chapter 6 Quiz - Full Answers.pdf", "Chapter 6 quiz answers"),
            ),
        ),
    ),
)

# Data Structures & Algorithms: approved for Gemini (D28) and for Anthropic (D86).
CS201 = CourseManifest(
    university_code="FUV",
    course_code="CS201",
    name="Data Structures & Algorithms",
    folder="CS201",
    gemini_approval="D28",
    topics=(
        TopicSource(
            "Introduction",
            1,
            (
                _slides(
                    "CS201_Lecture_1_Introduction.pdf",
                    "Lecture 1 slides",
                ),
            ),
        ),
        TopicSource(
            "Object-Oriented Programming in Java",
            2,
            (
                _slides(
                    "CS201_Lecture_2_Object_oriented_programming_in_Java_part_I.pdf",
                    "Lecture 2 slides, part I",
                ),
                _slides(
                    "CS201_Lecture_2_Object_oriented_programming_in_Java_part_II.pdf",
                    "Lecture 2 slides, part II",
                ),
            ),
        ),
        TopicSource(
            "Arrays, Sorting and Searching",
            3,
            (
                _slides(
                    "CS201_Lecture_3_Array_sorting_searching.pdf",
                    "Lecture 3 slides",
                ),
            ),
        ),
        TopicSource(
            "Algorithm Analysis",
            4,
            (
                _slides(
                    "CS201_Lecture_4_Algorithm_analyses.pdf",
                    "Lecture 4 slides",
                ),
            ),
        ),
        TopicSource(
            "Backtracking",
            5,
            (
                _slides(
                    "CS201_Lecture_5_Backtracking.pdf",
                    "Lecture 5 slides",
                ),
            ),
        ),
        TopicSource(
            "Stacks, Queues, Sets and Maps",
            6,
            (
                _slides(
                    "CS201_Lecture_6_Stack_Queue_Set_Map.pdf",
                    "Lecture 6 slides",
                ),
            ),
        ),
        TopicSource(
            "Linked Lists and Iterators",
            7,
            (
                _slides(
                    "CS201_Lecture_7_Linked_list_and_iterators.pdf",
                    "Lecture 7 slides",
                ),
            ),
        ),
        TopicSource(
            "Trees",
            8,
            (
                _slides(
                    "CS201_Lecture_8_Trees_part_I.pdf",
                    "Lecture 8 slides, part I",
                ),
                _slides(
                    "CS201_Lecture_8_Trees_part_II.pdf",
                    "Lecture 8 slides, part II",
                ),
            ),
        ),
        TopicSource(
            "Hash Tables",
            9,
            (
                _slides(
                    "CS201_Lecture_9_Hash_tables.pdf",
                    "Lecture 9 slides",
                ),
            ),
        ),
        TopicSource(
            "Graphs",
            10,
            (
                _slides(
                    "CS201_Lecture_10_Graphs.pdf",
                    "Lecture 10 slides",
                ),
            ),
        ),
    ),
)

MANIFESTS: dict[str, CourseManifest] = {
    m.course_code: m for m in (CS203, CS311, CS301, ECON101, CS201)
}
