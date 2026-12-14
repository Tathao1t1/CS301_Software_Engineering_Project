"""Create virtual classmates who share questions, to try the community pool (D79). Dev only.

    docker compose exec -e PYTHONPATH=/app backend python scripts/demo_learners.py [--remove]

Eight learners (Firebase UIDs `demo-learner-1` … `demo-learner-8`, no email) join CS203 and
ECON101, write their own questions in them, start a few topics and learn some cards (see
STARTED). Learners 1–6 share both courses; 7 and 8 do not,
so their questions must never show in the pool. Some questions are written by several learners
in different words, so the pool groups them, and only questions revised by at least three
sharing classmates show a count (MIN_COHORT). Safe to re-run: a question a learner already wrote
is skipped. They cannot sign in; to see the pool, sign in as yourself, join CS203 or ECON101
and share it. --remove deletes them and the questions they wrote (your copies stay).

Refuses to run with APP_ENV=production. Run the course seed first.
"""

import argparse
import sys
import uuid

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.api.users import User, get_or_create_user
from app.config import settings
from app.infra.db import SessionLocal
from app.modules import courses, pool, review

UID_PREFIX = "demo-learner-"
LEARNERS = range(1, 9)
SHARING = {1, 2, 3, 4, 5, 6}

# course code -> [(topic, which learners write it, [(question, answer), ...] wordings)].
# Learner k writes wording (k mod number of wordings), so groups get several wordings.
QUESTIONS: dict[str, list[tuple[str, str, list[tuple[str, str]]]]] = {
    "CS203": [
        ("Finite State Machines", "12345678", [
            ("What does the output of a Moore machine depend on?", "Only the current state"),
            ("Moore machine outputs depend on what?", "The present state alone, not the inputs"),
            ("In a Moore machine, what do the outputs depend on?", "The current state only"),
        ]),
        ("Finite State Machines", "1246", [
            ("What does the output of a Mealy machine depend on?", "The current state and the current inputs"),
            ("Mealy machine outputs depend on what?", "Both the present state and the inputs"),
        ]),
        ("Finite State Machines", "135", [
            ("How many flip-flops does one-hot encoding need for N states?", "N flip-flops, one per state"),
        ]),
        ("Finite State Machines", "26", [
            ("Why does binary state encoding need fewer flip-flops than one-hot?",
             "It needs only ceil(log2 N) flip-flops for N states"),
        ]),
        ("Finite State Machines", "7", [
            ("What is a state transition table?", "A table giving the next state for each current state and input"),
        ]),
        ("Registers and Counters", "1234567", [
            ("What is the difference between a latch and a flip-flop?",
             "A latch is level-sensitive; a flip-flop is edge-triggered"),
            ("Latch vs flip-flop: what is the difference?",
             "Latches are level-sensitive, flip-flops change only on a clock edge"),
        ]),
        ("Registers and Counters", "34", [
            ("What does a shift register do on each clock edge?",
             "Moves every stored bit one position to the next flip-flop"),
        ]),
        ("Registers and Counters", "1256", [
            ("How many flip-flops does a mod-16 counter need?", "Four"),
        ]),
        ("Memory Organization", "12345", [
            ("What is the difference between SRAM and DRAM?",
             "SRAM keeps bits in latches and needs no refresh; DRAM keeps charge in capacitors and must be refreshed"),
            ("SRAM vs DRAM: what is the difference?",
             "DRAM must be refreshed because its capacitors leak; SRAM does not"),
        ]),
        ("Memory Organization", "2", [
            ("How many address lines does a 1K x 8 memory need?", "10"),
        ]),
        ("Arithmetic Circuits and ALU", "1356", [
            ("What is the two's complement of a binary number?", "Invert every bit and add 1"),
            ("How do you find the two's complement of a binary number?", "Flip all the bits, then add one"),
        ]),
        ("Arithmetic Circuits and ALU", "45", [
            ("What does a carry-lookahead adder speed up?",
             "Carry computation: carries are worked out in parallel instead of rippling"),
        ]),
        ("Digital Representation and Combinational Logic", "78", [
            ("What is a Karnaugh map used for?", "Simplifying Boolean expressions"),
        ]),
    ],
    "ECON101": [
        ("Supply and Demand", "1234568", [
            ("What is an equilibrium price?", "The price at which quantity supplied equals quantity demanded"),
            ("What is the equilibrium price?", "Where the supply and demand curves cross"),
        ]),
        ("Supply and Demand", "135", [
            ("What happens to the equilibrium price when demand increases and supply stays the same?",
             "It rises, and the quantity traded rises too"),
        ]),
        ("Supply and Demand", "246", [
            ("What is a price-taker?", "A buyer or seller too small to affect the market price, so it takes the price as given"),
        ]),
        ("The Firm and Its Customers", "1234", [
            ("What is the price elasticity of demand?",
             "The percentage change in quantity demanded caused by a 1% change in price"),
            ("Define price elasticity of demand.", "% change in quantity demanded divided by % change in price"),
        ]),
        ("The Firm and Its Customers", "56", [
            ("Why does a firm with market power set its price above marginal cost?",
             "It faces a downward-sloping demand curve, so it trades lower sales for a higher markup"),
        ]),
        ("The Firm and Its Customers", "125", [
            ("What is a markup?", "The difference between price and marginal cost, as a share of the price"),
        ]),
        ("Strategic Interactions and Social Dilemmas", "123456", [
            ("What is a Nash equilibrium?",
             "A set of strategies in which each player's strategy is a best response to the others'"),
            ("Define Nash equilibrium.", "No player can do better by changing strategy alone"),
        ]),
        ("Strategic Interactions and Social Dilemmas", "34", [
            ("What is a dominant strategy?", "A strategy that gives the highest payoff whatever the others do"),
        ]),
        ("Strategic Interactions and Social Dilemmas", "16", [
            ("Why is the prisoners' dilemma a social dilemma?",
             "Each player's dominant strategy leads to an outcome worse for both than mutual cooperation"),
        ]),
        ("Scarcity, Wellbeing and Working Hours", "245", [
            ("What is opportunity cost?", "The value of the best alternative given up"),
        ]),
        ("Technology and Incentives", "3", [
            ("What is economic rent?", "The payment above what a person needs to take an action (their next best alternative)"),
        ]),
        ("Technology and Incentives", "78", [
            ("What is a public good?", "A good that is non-rival and non-excludable"),
        ]),
    ],
}


# Topics every demo learner starts. Learner k learns the first 4 + 2k slide cards of each
# (alphabetical), so early cards are learnt by all six sharers and later ones by fewer, which
# gives the Popular ranking (D83) a spread of counts. Everyone also learns their own cards.
STARTED: dict[str, list[str]] = {
    "CS203": ["Finite State Machines", "Registers and Counters", "Memory Organization"],
    "ECON101": ["Supply and Demand", "Strategic Interactions and Social Dilemmas"],
}


def learn(session: Session, user_id: uuid.UUID, k: int) -> int:
    """Start the STARTED topics and learn cards as a learn session would: the right answer
    (an exact match, so Gemini is never called), then Good. Cards already learnt are skipped."""
    topic_ids = {
        courses.find_topic(session, university_code="FUV", course_code=code, topic_name=name)
        for code, names in STARTED.items()
        for name in names
    }
    for topic_id in topic_ids:
        courses.start_topic(session, user_id, topic_id)
    new = review.new_item_ids(session, user_id)
    by_topic: dict[uuid.UUID, list[courses.SetItem]] = {}
    for item in courses.list_set_items(session, user_id):
        by_topic.setdefault(item.topic_id, []).append(item)
    chosen: list[courses.SetItem] = []
    for topic_id, items in by_topic.items():
        slide = sorted((i for i in items if not i.is_own), key=lambda i: i.question)
        if topic_id in topic_ids:
            chosen += slide[: 4 + 2 * k]
        chosen += [i for i in items if i.is_own]
    learnt = 0
    for item in chosen:
        if item.id not in new:
            continue
        attempt = review.grade_answer(session, user_id, item.id, item.answer, review.NoGrader())
        review.schedule_next_review(session, user_id, attempt.review_id, button="good")
        learnt += 1
    return learnt


def create(session: Session) -> None:
    for k in LEARNERS:
        user = get_or_create_user(session, f"{UID_PREFIX}{k}", None)
        written = 0
        for course_code, questions in QUESTIONS.items():
            course_id = courses.join_course(
                session, user.id, university_code="FUV", course_code=course_code, student_id=f"DEMO{k}"
            ).course_id
            items, _ = courses.course_set_links(session, course_id, {user.id})
            have = {i.question for i in items if isinstance(i, courses.AuthoredItem)}
            for topic_name, who, wordings in questions:
                if str(k) not in who:
                    continue
                question, answer = wordings[k % len(wordings)]
                if question in have:
                    continue
                topic_id = courses.find_topic(
                    session, university_code="FUV", course_code=course_code, topic_name=topic_name
                )
                courses.add_personal_item(
                    session, user.id, topic_id=topic_id, question=question, answer=answer, format="exam_concept"
                )
                written += 1
            if k in SHARING:
                pool.share_course(session, user.id, course_id)
        learnt = learn(session, user.id, k)
        state = "shares" if k in SHARING else "does not share"
        print(f"{UID_PREFIX}{k}: {written} new questions, {learnt} cards learnt, {state} CS203 and ECON101")


def remove(session: Session) -> None:
    demo = session.scalars(select(User).where(User.firebase_uid.startswith(UID_PREFIX))).all()
    for user in demo:
        # Remove items first: deleting the user alone would leave them authorless, which
        # would make them look like slide-derived items.
        for item in courses.list_set_items(session, user.id):
            courses.remove_from_set(session, user.id, item.id)
    ids: list[uuid.UUID] = [user.id for user in demo]
    session.execute(delete(User).where(User.id.in_(ids)))
    print(f"Removed {len(ids)} demo learners.")


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--remove", action="store_true", help="delete the demo learners")
    args = parser.parse_args()
    if settings.app_env == "production":
        print("Refusing to create demo learners with APP_ENV=production.")
        return 1
    with SessionLocal() as session:
        try:
            remove(session) if args.remove else create(session)
        except courses.TopicNotFound as error:
            print(f"Missing course or topic ({error}); run the course seed first.")
            return 1
        session.commit()
    return 0


if __name__ == "__main__":
    sys.exit(main())
