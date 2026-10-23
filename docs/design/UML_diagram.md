# UML and Data Flow Diagrams

Use case, sequence, data flow and state diagrams for the Revision Platform.

# UML Use Case Diagrams

The use case diagrams and their written descriptions (UC1–UC4) live in `use_cases.md`, so there is one copy to keep up to date. The combined diagram:

![Use case diagram for the Revision Platform](diagrams/use_cases.svg)

---

# UML Sequence Diagram

## Review due items

One review session, following UC1 in `use_cases.md` and decisions D22, D23 and D25: the learner picks which due items to review, recalls each answer from memory, the LLM grades it, and the learner rates how hard the recall was.

Reading the diagram:

- Each stick figure or box across the top is a participant (stick figures are the actors from the use case diagram); the dashed vertical line below it is its lifeline. Time runs downward.
- Solid arrow with a filled head: a call or request. Dashed arrow with an open head: the reply.
- `loop`: the enclosed messages repeat, once per item.
- `opt`: the enclosed messages happen only when the condition holds.
- `alt`: exactly one of the sections runs; a dashed line separates them, each with its own condition.

![Sequence diagram: Review due items](diagrams/sequence_1_review.svg)

What happens:

1. **Due list (D25).** After sign-in, the Web App shows the due items grouped by course topic or set. The learner reviews all of them or one group.
2. **Recall.** For each item, the Web App shows only the question. The learner types the answer from memory.
3. **LLM grading (D22).** The Review Engine sends the typed answer and the target answer to Gemini, which returns **Correct** or **Not quite**. The Web App shows the verdict next to the target answer.
4. **Override (D22).** If the verdict is Not quite and the learner disagrees, they press "I was right" and the answer counts as Correct.
5. **Rating (D23).** After a Correct verdict, including an override, the learner rates the recall: Hard, Good or Easy (SM-2 quality 3, 4 or 5). After Not quite there is no rating; the Review Engine records quality 2, which resets the interval.
6. **Schedule.** The Review Engine computes the next due date with SM-2 and returns it.

The schedule is written only once the outcome is final (step 5), so an override never has to undo an earlier update. The rating request carries whether the verdict was overridden, so the review log keeps both the LLM's verdict and the learner's.

| SM-2 quality | When |
|---|---|
| 2 | Not quite (no rating); the interval resets to 1 day. |
| 3 | Correct, rated Hard. |
| 4 | Correct, rated Good. |
| 5 | Correct, rated Easy. |

| Participant | Why |
|---|---|
| Learner | The primary actor of UC1. |
| Web App | The React front end; the only part the learner touches. It handles the "I was right" override on screen and sends it with the rating. |
| Backend API | The FastAPI service; every request from the Web App goes through it. |
| Review Engine | Lists due items, has each answer graded and schedules the next review (SM-2). It hides the grading prompt and the SM-2 numbers behind "submit answer" and "record rating". |
| Gemini (LLM) | The external grader (D22). Only the Review Engine talks to it. |
| Google Sign-In | The secondary actor from the use case diagram; it issues the ID token. |

---

# Data Flow Diagram

A data flow diagram (DFD) shows what data enters the system, which process handles it, and where it is stored. It says nothing about order or timing; that is the sequence diagram's job. A DFD is not part of UML, but it is kept in this file with the other diagrams.

Reading the diagrams (Yourdon–DeMarco notation):

- Rectangle: an external entity, a person or system outside the platform that sends or receives data.
- Circle: a process, something the platform does to data. Named with a verb.
- Open-ended box labelled D1, D2, …: a data store, where data rests between processes.
- Arrow: a data flow, labelled with the data that moves (a noun, never an action).

## Level 0: context diagram

The whole platform as a single process, showing only what crosses its boundary.

![Context diagram for the Revision Platform](diagrams/dfd_0_context.svg)

## Level 1

The single process opened up into five. Processes 2.0–5.0 are the four use cases; 1.0 is the Authenticate step they all include.

Gemini appears as an external entity because it grades every typed answer (D22). Slide-derived items in D3 are written by the Question Generator, an offline batch job outside the four use cases, so it is left off both levels.

![Level 1 data flow diagram](diagrams/dfd_1_level1.svg)

| Process | Data in | Data out |
|---|---|---|
| 1.0 Authenticate | Sign-in request from the Learner; ID token from Google Sign-In. | Signed-in session to the Learner; user account to D1. |
| 2.0 Join university course | University code, course code and student ID from the Learner (D24); the matching course from D2. | Enrolment to D2; course topics to the Learner. |
| 3.0 Add new item | Vocabulary and definition from the Learner. | New item to D3. |
| 4.0 Write own Q&A | Own questions and answers from the Learner; slide-based Q&A from D3. | Own items to D3; slide-based Q&A and missed points to the Learner. |
| 5.0 Review due items | Due items from D4; question and target answer from D3; typed answer, "I was right" override and Hard / Good / Easy rating from the Learner; verdict from Gemini. | Typed answer and target answer to Gemini; question, verdict and target answer to the Learner; new due date and review record to D4. |

| Data store | Holds |
|---|---|
| D1 Users | One account per signed-in Google user. |
| D2 Courses and enrolments | Courses, their topics, and which learner has joined which course. |
| D3 Revision items | Every item: learner-written and slide-based, vocabulary and exam questions alike (one item model). |
| D4 Review schedule and log | For each learner and item: the next due date, the SM-2 state, and a record of every review. |

Processes 2.0–5.0 all need a signed-in user. That dependency on D1 is left off the diagram to keep it readable.

---

# UML State Diagram

## One revision item in one learner's schedule

A state diagram follows a single object through its life. The object here is one revision item as one learner sees it; the same item is in a different state for each learner.

Reading the diagram:

- Filled circle: the starting point.
- Rounded box: a state, a condition the item stays in for a while.
- Arrow: a transition, labelled `event [guard] / action`. The event is what happens, the guard is a condition that must be true, and the action is what the system does in response.
- An arrow that loops back to the same box: the event is handled without changing state.

![State diagram: a revision item in a learner's schedule](diagrams/state_1_item.svg)

| State | Meaning |
|---|---|
| Unattempted | The item is in the learner's set but has never been reviewed. It has no schedule yet. |
| Learning | The item has been reviewed at least once and comes back at short intervals. |
| Mastered | The learner has recalled the item confidently often enough that its review interval has reached the mastery threshold. |

| Event | Effect |
|---|---|
| First review | The schedule is created and the item moves to Learning, whatever the outcome. |
| Correct + rating | The verdict is Correct (from Gemini, or by "I was right") and the learner rates Hard, Good or Easy: SM-2 quality 3, 4 or 5 (D23). The interval gets longer. In Learning, once it reaches the threshold the item moves to Mastered. |
| Not quite | SM-2 quality 2, no rating (D23). The interval resets to 1 day. A Mastered item drops back to Learning. |

The outcomes are the ones from the sequence diagram. An item can also be removed from the learner's set in any state; that is left off the diagram.

Not yet decided, shown as a placeholder:

- **The mastery threshold.** Nothing defines how long the interval must be before an item counts as Mastered (open question in `decisions.md`).
