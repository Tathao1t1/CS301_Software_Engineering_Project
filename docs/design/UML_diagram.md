# UML Use Case Diagrams

One combined diagram, then one diagram per use case, each with its `includes` / `extends` relationships (CS301 Lecture 6, slide 17). Based on `decisions.md` D13, D19–D21.

Reading the diagrams:

- Solid line: an actor takes part in a use case.
- Dashed arrow `«includes»`: base → the step it always performs.
- Dashed arrow `«extends»`: optional or exceptional behaviour → the base it sometimes adds to.
- Hollow-triangle arrow: generalization. An FUV Student is a Learner, so they can do everything a Learner can.
- The box is the system boundary; actors sit outside it.

## Combined diagram

![Use case diagram for the Revision Platform](diagrams/use_cases.svg)

## 1. Review due items

![Use case diagram: Review due items](diagrams/use_case_1_review.svg)

| Element | Why |
|---|---|
| Learner | Anyone signed in, FUV or not (D19). |
| Google Sign-In | A secondary actor: another system the platform talks to. |
| includes Authenticate | Reviewing is never possible without being signed in; the schedule is stored per user. |
| Override verdict extends | Happens only when the learner disagrees with the automatic grade: "I was right" discards the system's verdict. |
| Report wrong items extends | Happens only when the learner spots an error in an item. |

## 2. Add new item

![Use case diagram: Add new item](diagrams/use_case_2_add_item.svg)

| Element | Why |
|---|---|
| Learner | Anyone signed in can add items to their own set, FUV or not (D19). |
| Add new item | One task: enter a vocabulary word and its definition. Both fields are steps inside the use case, not separate use cases. |
| includes Authenticate | The item is saved to the signed-in learner's personal set. |

## 3. Join FUV course

![Use case diagram: Join FUV course](diagrams/use_case_3_join.svg)

| Element | Why |
|---|---|
| FUV Student | A more specific role than Learner: someone taking an FUV course. |
| Join FUV course | One task: enter the details that identify the course. These are steps inside the use case, not separate use cases (D20, D21). |
| includes Authenticate | The enrolment is attached to the signed-in account. |
| Unknown course code & professor extends | The exception path, when the course code and professor match no course. |

## 4. Write own Q&A for a topic

![Use case diagram: Write own Q&A for a topic](diagrams/use_case_4_write_qa.svg)

| Element | Why |
|---|---|
| Write own Q&A for a topic | The write-first step: the student writes their own items before seeing slide-derived ones (D13). |
| includes View Q&A based on course slides | After writing, the app always shows the slide-derived Q&A, including the points the student's own items missed (D13). |
| Skip writing own Q&A extends | Optional: the student may skip, at no cost (D14). |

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

![Level 1 data flow diagram](diagrams/dfd_1_level1.svg)

| Process | Data in | Data out |
|---|---|---|
| 1.0 Authenticate | Sign-in request from the Learner; ID token from Google Sign-In. | Signed-in session to the Learner; user account to D1. |
| 2.0 Join FUV course | Student ID and course code from the Learner; the matching course from D2. | Enrolment to D2; course topics to the Learner. |
| 3.0 Add new item | Vocabulary and definition from the Learner. | New item to D3. |
| 4.0 Write own Q&A | Own questions and answers from the Learner; slide-based Q&A from D3. | Own items to D3; slide-based Q&A and missed points to the Learner. |
| 5.0 Review due items | Due items from D4; question and answer from D3; typed answer and self-rating from the Learner. | Question, answer and similarity grade to the Learner; new due date and review record to D4. |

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
| First self-rating | The schedule is created and the item moves to Learning, whatever the rating. |
| Rating 3 (confidently recall) | The interval gets longer. In Learning, once it reaches the threshold the item moves to Mastered. |
| Rating 1 or 2 (no idea / cannot recall yet) | The interval resets to 1 day. A Mastered item drops back to Learning. |

The self-ratings are the three options from the sequence diagram. An item can also be removed from the learner's set in any state; that is left off the diagram.

Not yet decided, shown as placeholders:

- **The mastery threshold.** Nothing defines how long the interval must be before an item counts as Mastered.
- **Whether rating 2 resets the interval.** The diagram assumes it does, because the learner could not recall the answer. The mapping from the three ratings onto SM-2's 0–5 score is still open in `decisions.md`.
