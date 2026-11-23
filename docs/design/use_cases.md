# Use Case Diagrams

One combined diagram, then one diagram per use case, each with its `includes` / `extends` relationships (CS301 Lecture 6, slide 17). Based on `decisions.md` D13, D19–D24.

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

## 2. Join university course

![Use case diagram: Join university course](diagrams/use_case_2_join.svg)

| Element | Why |
|---|---|
| FUV Student | A more specific role than Learner: someone taking an FUV course. |
| Join university course | One task: enter the university code, student ID and course code that identify the course. These are steps inside the use case, not separate use cases (D20, D21, D24). |
| includes Authenticate | The enrolment is attached to the signed-in account. |
| Unknown university or course code extends | The exception path, when the university code and course code match no course. |

## 3. Write own Q&A for a topic

![Use case diagram: Write own Q&A for a topic](diagrams/use_case_3_write_qa.svg)

| Element | Why |
|---|---|
| Write own Q&A for a topic | The write-first step: the student writes their own items before seeing slide-derived ones (D13). |
| includes View Q&A based on course slides | After writing, the app always shows the slide-derived Q&A, including the points the student's own items missed (D13). |
| Skip writing own Q&A extends | Optional: the student may skip, at no cost (D14). |

## 4. Add new item

![Use case diagram: Add new item](diagrams/use_case_4_add_item.svg)

| Element | Why |
|---|---|
| Learner | Anyone signed in can add items to their own set, FUV or not (D19). |
| Add new item | One task: enter a vocabulary word and its definition. Both fields are steps inside the use case, not separate use cases. |
| includes Authenticate | The item is saved to the signed-in learner's personal set. |

---

# Use Case Descriptions

The written form of diagrams 1–4 above; UC*n* matches diagram *n*. Each `«extends»` oval appears here as an extension, numbered after the main-scenario step it branches from (`3a` branches from step 3).

## UC1. Review due items

| | |
|---|---|
| **Primary actor** | Learner (any signed-in user, FUV or not — D19) |
| **Secondary actor** | Google Sign-In |
| **Goal** | Recall the items that are due today, and have each one rescheduled according to how well it was recalled. |
| **Trigger** | The learner opens the review session. |
| **Preconditions** | The learner has at least one revision item in their personal set. |
| **Postconditions** | Every answered item has an updated review state and next due date. Each answer is recorded in the review log. |

**Main success scenario**

1. The learner opens the review session.
2. The system authenticates the learner through Google Sign-In.
3. The system lists the due items, grouped by course topic or set; the learner starts with all of them or one group (D25). The system then shows the first item's prompt, with the answer hidden.
4. The learner types an answer and submits it.
5. The system grades the answer with the LLM grader and shows the verdict (Correct / Not quite) next to the target answer.
6. If the verdict is Correct, the learner rates how hard it was to recall: Hard, Good or Easy.
7. The system schedules the item's next review and shows the next due date.
8. Steps 3–7 repeat until no due items remain.
9. The system shows a summary of the session.

**Extensions**

- **2a. Sign-in fails or is cancelled.** The system shows the sign-in page again; no items are shown.
- **3a. Nothing is due.** The system says so and shows when the next item becomes due. The use case ends.
- **5a. The learner disagrees with a "wrong" verdict (Override verdict).** The learner presses "I was right". The system discards its own verdict, marks the answer correct, and continues at step 6, where the learner rates recall difficulty.
- **5b. The learner spots an error in the item (Report wrong items).** The learner reports the item, optionally saying what is wrong. The system records the report and continues at step 6. What happens to a reported item afterwards is still open (D12).
- **8a. The learner leaves mid-session.** Items already answered keep their new schedule; the rest stay due.

## UC2. Join university course

| | |
|---|---|
| **Primary actor** | FUV Student |
| **Secondary actor** | Google Sign-In |
| **Goal** | Get access to an FUV course's topics and revision items. |
| **Trigger** | The student chooses "Join university course". |
| **Preconditions** | The student has a Google account. |
| **Postconditions** | The course is attached to the student's account, and the student ID is stored with it. The student ID is never shown to other learners. |

**Main success scenario**

1. The student chooses "Join university course".
2. The system authenticates the student through Google Sign-In.
3. The system asks for a university code, a student ID and a course code (D24).
4. The student enters all three (e.g. `FUV`, their ID, `CS201`) and submits.
5. The system finds the course that matches the university code and course code.
6. The system attaches the course to the student's account.
7. The system opens the course and shows its topics.

**Extensions**

- **2a. Sign-in fails or is cancelled.** The system shows the sign-in page again; the use case ends.
- **5a. The codes match no course (Unknown university or course code).** The system says which code is unknown (the university, or the course at that university) and keeps what the student typed. The student corrects the code and resubmits (back to step 4), or cancels.
- **5b. The student has already joined this course.** The system skips step 6 and opens the course.

**Notes**

- The student ID is self-declared and not verified, and the course code is the public catalogue code, so access is on an honour basis (D20, D21).
- Public content such as IELTS needs neither field and does not go through this use case (D20).

## UC3. Write own Q&A for a topic

| | |
|---|---|
| **Primary actor** | FUV Student |
| **Secondary actor** | Google Sign-In |
| **Goal** | Write questions and answers for a topic from memory, then find out which points from the slides were missed. |
| **Trigger** | The student opens a topic whose slide-derived items they have not yet seen. |
| **Preconditions** | The student has joined the course (UC2). The topic has slide-derived items (D8). |
| **Postconditions** | The student's own items are saved in their personal set for that topic. The topic's slide-derived items are now visible to the student. |

**Main success scenario**

1. The student opens a topic.
2. The system authenticates the student through Google Sign-In.
3. The system asks the student to write their own Q&A for the topic before showing the slide-derived items.
4. The student writes one or more short-answer question and answer pairs.
5. The student submits them.
6. The system saves the items to the student's personal set.
7. The system compares the student's items with the topic's slide-derived items.
8. The system shows the slide points the student's items did not cover, each with its source ("From Lecture N, slide M").

**Extensions**

- **2a. Sign-in fails or is cancelled.** The system shows the sign-in page again; the use case ends.
- **3a. The student skips writing (Skip writing own Q&A).** The system shows the topic's slide-derived items straight away. Nothing is saved and there is no penalty (D14). The use case ends.
- **5a. A pair is missing its question or its answer.** The system marks the incomplete pair and keeps the rest. The student completes or deletes it and resubmits.
- **8a. The student's items cover every slide point.** The system says nothing was missed and shows the slide-derived items.

## UC4. Add new item

| | |
|---|---|
| **Primary actor** | Learner (any signed-in user, FUV or not — D19) |
| **Secondary actor** | Google Sign-In |
| **Goal** | Add a vocabulary word and its definition to one of the learner's courses so it can be reviewed. |
| **Trigger** | The learner chooses "Add new item". |
| **Preconditions** | The learner has a Google account and belongs to at least one course (D56). |
| **Postconditions** | The item is saved under the chosen course topic, or the course's General Review, and added to the learner's personal set as a short-answer item (D15). It is private to the learner and Unattempted: it has no schedule until its first review. |

**Main success scenario**

1. The learner chooses "Add new item".
2. The system authenticates the learner through Google Sign-In.
3. The system asks for the course, the topic (one of the course's topics or General Review), the vocabulary word and its definition.
4. The learner chooses the course and topic, enters the word and definition, and submits.
5. The system saves the item under that topic and adds it to the learner's personal set (D56).
6. The system confirms the item was added.

**Extensions**

- **2a. Sign-in fails or is cancelled.** The system shows the sign-in page again; the use case ends.
- **3a. The learner belongs to no course yet.** The system offers to join a course (UC2); the use case resumes at step 3 after joining, or ends.
- **4a. The word or the definition is empty.** The system marks the missing field and keeps what the learner typed. The learner completes it and resubmits (back to step 4), or cancels.
