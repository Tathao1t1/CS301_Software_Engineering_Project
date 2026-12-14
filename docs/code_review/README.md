# Code Review Session: Review Engine, `submit_answer`

A guide for the code review on Friday 2026-11-27.

**Segment:** `backend/app/modules/review/service.py`, lines 138–188 (51 lines), the body of `submit_answer`.
**Focus:** how the four modules connect, seen through the 20 lines where the Review Engine calls the others.

Requirement: pick a 50-line segment of an important module, then review the 10–30 most important lines: (i) class/method definitions, (ii) call chains that carry the business logic, (iii) algorithms specific to the system.

---

## 1. Context and how the modules connect (about 4 minutes)

### What the platform does
A revision platform for FUV students. Learners answer short-answer questions, Gemini grades the typed answer, and SuperMemo SM-2 decides when each question comes back.

### The modules

```
backend/app/
├── api/                      API layer: HTTP routes, sign-in, request/response models
│   ├── deps.py                  get_current_user, DbSession
│   ├── users.py                 owns the users table
│   └── routes/reviews.py        calls the Review Engine
│
└── modules/                  domain modules (business logic)
    ├── review/               REVIEW ENGINE  ← the segment is here
    │   ├── __init__.py          public interface (__all__)
    │   ├── service.py           due_items, submit_answer, record_outcome
    │   ├── sm2.py               SM-2 algorithm (pure functions)
    │   ├── grading.py           Grader protocol, exact-match check, NoGrader
    │   ├── gemini_grader.py     GeminiGrader
    │   └── models.py            review_states, review_log tables
    ├── courses/              Courses & Content: courses, topics, items, each learner's set
    ├── generator/            Question Generator: batch job, slides → items (no tables)
    └── pool/                 placeholder for the community pool (not built)
```

### How the four modules connect (the focus of this review)

```
                    ┌───────────────────────────────┐
                    │ API layer (routes, sign-in)   │  commits the transaction
                    └──────┬─────────────────┬──────┘
                           │                 │
                           ▼                 ▼
   ┌───────────────────────────┐     ┌───────────────────────────┐
   │ Review Engine             │────►│ Courses & Content (hub)   │◄──── Question Generator
   │ owns review_states,       │     │ owns courses, topics,     │      batch CLI, owns no tables
   │ review_log                │     │ revision_items,           │
   └─────────────┬─────────────┘     │ learner_items, journeys   │
                 │                   └───────────────────────────┘
                 ▼                                 ┊
       Grader protocol → Gemini         Community Pool: planned, empty today
```

Every cross-module call in the code (from `grep`, nothing else crosses a boundary):

| From → to | Call | Where | When |
|---|---|---|---|
| Review → Courses | `courses.list_set_items` | `review/service.py:91` | build the due list |
| **Review → Courses** | **`courses.get_set_item`** | **`review/service.py:138`** ← **in the segment** | grade one answer |
| Generator → Courses | `courses.find_topic`, `courses.add_slide_items` | `generator/jobs.py:133, 151` | load generated items |
| Generator → Courses | `courses.find_topic`, `courses.save_journey` | `generator/jobs.py:236, 242` | load a learning journey |
| API → Courses | `list_courses`, `start_topic`, `add_personal_item`, … | `api/routes/courses.py`, `items.py` | HTTP requests |
| API → Review | `due_items`, `submit_answer`, `record_outcome` | `api/routes/reviews.py:75, 84, 101` | HTTP requests |
| Review tables → Courses table | foreign key `learner_item_id … ON DELETE CASCADE` | `migrations/versions/0003_review_state_and_log.py:21-27` | removing an item |
| Pool | nothing yet | `modules/pool/__init__.py` (docstring only) | if time allows (D35) |

What to say:

- **Courses is the hub and depends on no other module.** Review and Generator call into it; it never imports them. All arrows point one way, so there are no import cycles.
- **Each module owns its tables and exposes a small interface** in `__init__.py` (D52). Review reads items only through `courses.get_set_item`; the Generator stores items only through `courses.add_slide_items`. Neither touches the Courses tables.
- **The one key shared across the boundary is `learner_item_id`.** Courses owns set membership, and Review hangs its state and log rows on that key.
- **Where the boundary leaks:** Courses can't call Review when a learner removes an item, because Review already imports Courses (that would be a cycle). So the database cascade deletes Review's rows instead. It's outside the segment, but a good answer if asked "what would you change?"
- **The Pool will connect the same way:** it will read items through Courses and rank them by gaps through a Review interface, without exposing mastery data (D4).

**Why this segment:** `submit_answer` is the busiest connection point. It's the only function that, in one request, calls Courses (line 138), reads Review's own state (139), goes through the `Grader` protocol to Gemini (153) and writes Review's own log (168). The Generator → Courses link follows the same pattern, but at batch time and with less going on.

### Where the segment sits in a review

```
1. GET  /api/reviews/due            → review.due_items        list what is due today
2. POST /api/reviews                → review.submit_answer    grade the typed answer   ← THIS SEGMENT
3. POST /api/reviews/{id}/outcome   → review.record_outcome   learner presses Hard/Good/Easy → SM-2 reschedules
```

---

## 2. The segment: `service.py`, lines 138–188

Lines marked ◀ are the 20 to talk about. The number is the block in section 4.

```python
138      item = courses.get_set_item(session, user_id, item_id)                 ◀ 1
139      state = session.get(ReviewState, item.learner_item_id)                 ◀ 1
140      if _due_on(item, state) > today:                                       ◀ 1
141          raise ItemNotDue                                                   ◀ 1
142
143      verdict: Verdict | None
144      source: VerdictSource
145      reason: str | None = None
146      model: str | None = None
147      if not typed_answer.strip():
148          verdict, source = "not_quite", "skipped"
149      elif is_exact_match(typed_answer, item.answer):                        ◀ 2
150          verdict, source = "correct", "exact_match"                         ◀ 2
151      else:
152          try:                                                               ◀ 3
153              graded = grader.grade(                                         ◀ 3
154                  question=item.question,                                    ◀ 3
155                  target=item.answer,                                        ◀ 3
156                  answer=typed_answer,                                       ◀ 3
157                  quote=item.source_quote,                                   ◀ 3
158              )                                                              ◀ 3
159          except GraderUnavailable:                                          ◀ 3
160              verdict, source = None, "self_marked"                          ◀ 3
161          else:
162              verdict, source = ("correct" if graded.correct else "not_quite"), "grader"
163              reason = graded.reason
164              model = graded.model
165      if peeked and state is not None:  # shown as graded, scheduled as Not quite (D58, D67)  ◀ 4
166          source = "peeked"                                                  ◀ 4
167
168      entry = ReviewLog(                                                     ◀ 5
169          learner_item_id=item.learner_item_id,
170          user_id=user_id,
171          typed_answer=typed_answer,
172          verdict=verdict,
173          verdict_source=source,
174          grader_reason=reason,
175          grader_model=model,
176          peeked=peeked,
177          ease_factor_before=state.ease_factor if state else sm2.NEW_ITEM.ease_factor,  ◀ 5
178          interval_days_before=state.interval_days if state else sm2.NEW_ITEM.interval_days,
179      )
180      session.add(entry)
181      session.flush()                                                        ◀ 5
182      return Attempt(
183          review_id=entry.id,
184          verdict=verdict,
185          verdict_source=source,
186          reason=reason,
187          target_answer=item.answer,
188      )
```

---

## 3. Components the segment talks to

```
                       review.submit_answer
                               │
   ┌──────────────┬────────────┼──────────────┬──────────────────┐
   ▼              ▼            ▼              ▼                  ▼
courses.        ReviewState  is_exact_match grader.grade()     ReviewLog
get_set_item    (own table)  (grading.py)   (Grader protocol   (own table)
(Courses &                                   → GeminiGrader
 Content)                                    → Gemini API)
```

| Call | Defined in | Module |
|---|---|---|
| `courses.get_set_item` (line 138) | `modules/courses/service.py`, exported by `courses/__init__.py` | Courses & Content |
| `ReviewState`, `ReviewLog` (139, 168) | `modules/review/models.py` | Review Engine |
| `is_exact_match`, `GraderUnavailable` (149, 159) | `modules/review/grading.py` | Review Engine |
| `grader.grade` (153) | `Grader` protocol in `review/grading.py`; real class `GeminiGrader` in `review/gemini_grader.py` | Review Engine |
| `sm2.NEW_ITEM` (177) | `modules/review/sm2.py` | Review Engine |
| where `grader` comes from | `get_grader` in `api/routes/reviews.py:16-25` | API layer |

---

## 4. Walkthrough (about 6 minutes, 1–2 per block)

The function signature, for context (lines 117–126):

```python
def submit_answer(session, user_id, item_id, typed_answer, grader: Grader, *, peeked=False, today=None) -> Attempt:
```

### Block 1: Review → Courses & Content (lines 138–141)

```python
item = courses.get_set_item(session, user_id, item_id)
state = session.get(ReviewState, item.learner_item_id)
if _due_on(item, state) > today:
    raise ItemNotDue
```

- The Review Engine doesn't own items, so it asks Courses & Content through its public interface. It never reads the items tables itself (D52).
- The same call checks ownership. If the item isn't in this learner's set, Courses raises `ItemNotInSet` and the route turns it into a 404.
- `learner_item_id` is the key that links the two modules. Courses owns set membership, and Review attaches its `ReviewState` to that key.
- An item with no state row is new and due from the day it was added (D47). Only due items can be reviewed (D49).

### Block 2: the exact-match shortcut (lines 149–150)

```python
elif is_exact_match(typed_answer, item.answer):
    verdict, source = "correct", "exact_match"
```

- A cheap check before calling Gemini. Both answers are normalised (case, whitespace, quote and dash styles, trailing punctuation) and compared.
- A mismatch only means "ask Gemini". There's no fuzzy threshold (D30).

Lines 147–148 come first: a blank answer is "I don't know" (D59), Not quite without asking the grader. Mention it in one sentence.

### Block 3: Review → Grader → Gemini (lines 151–164)

```python
try:
    graded = grader.grade(question=item.question, target=item.answer,
                          answer=typed_answer, quote=item.source_quote)
except GraderUnavailable:
    verdict, source = None, "self_marked"
else:
    verdict, source = ("correct" if graded.correct else "not_quite"), "grader"
    reason = graded.reason
    model = graded.model
```

- `grader` is passed in by the API layer. This code only knows the `Grader` protocol, so it doesn't know whether it's talking to `GeminiGrader`, `NoGrader` or a test fake. That's **dependency inversion**.
- Data flows Courses → Review → Gemini: the question, target answer and slide quote come from the item Courses returned.
- If Gemini times out (8 s, D40) or hits the rate limit, the grader raises `GraderUnavailable` and the learner marks their own answer (D31). An external failure never crashes the request.
- `reason` is one sentence shown to the learner, and `model` records which Gemini model decided, so models can be compared later (D61).

### Block 4: peeking on a reviewed item (lines 165–166)

```python
if peeked and state is not None:  # shown as graded, scheduled as Not quite (D58, D67)
    source = "peeked"
```

- The learner looked at the answer first (`peeked`) on an item they've reviewed before (`state is not None`).
- The answer has already been graded above, so the learner sees the real result, Correct or Not quite (D67).
- Changing only the source to `peeked` is enough: `record_outcome` then accepts only Not quite (no rating, no "I was right"), so the item comes back tomorrow. They couldn't recall it without help (D58).
- On a new item (`state is None`), peeking is studying and nothing changes.

### Block 5: Review → its own log (lines 168–181)

```python
entry = ReviewLog(learner_item_id=item.learner_item_id, user_id=user_id, ...,
                  ease_factor_before=state.ease_factor if state else sm2.NEW_ITEM.ease_factor, ...)
session.add(entry)
session.flush()
```

- Every attempt is saved with a "before" snapshot of the SM-2 state. `record_outcome` completes the row later with the rating and the "after" values (D50).
- The schedule doesn't change here. It changes only after the learner presses a button, because the learner sees the verdict first and can override Not quite with "I was right".
- `flush()`, not `commit()`: module functions never commit. The route commits, so one request is one transaction.

---

## 5. Likely questions

| Question | Answer |
|---|---|
| Why not let Gemini grade everything? | Cost, speed and the free tier's 15 requests a minute. The exact-match check also gives the same answer every time. |
| How do you test this without Gemini? | Tests inject a fake grader. The `client` fixture installs `NoGrader`, and the `use_grader` fixture in `backend/tests/test_reviews.py` installs one with a fixed verdict. No code changes for tests. |
| Where does `grader` come from? | `get_grader` in `api/routes/reviews.py:16-25` returns `GeminiGrader` when an API key is set, otherwise `NoGrader`. It's a FastAPI dependency. |
| Why does Review call Courses instead of reading the table? | The module rule (D52). If Courses changes how items are stored, Review doesn't change. The dependency goes one way: Review → Courses, never back. |
| Why save the attempt before the outcome is known? | Grading and rating are two separate moments. A log row without an outcome is ignored and the schedule stays unchanged, so the item stays due. |
| Why not commit inside the service? | The route decides where the transaction begins and ends, so a failure partway leaves nothing half-saved. |
| How would you switch to another grading model or provider? | Write a new class that implements `Grader` and return it from `get_grader`. This segment doesn't change. |
| Is learner data sent to Gemini? | Only the typed answer, with the question, target and slide quote, never names, emails or IDs. D65 accepts the free tier for grading, and the sign-in page tells learners first. |
| You have four modules; why does the segment show only two? | Fifty continuous lines can't reach all four. Pool is empty, and the Generator is a batch job that only calls Courses (`generator/jobs.py:133-151`), the same pattern as line 138. The segment is where most of the connections happen at request time. |
| What would you improve? | The if/elif chain will grow if new verdict sources are added, and `due_items` loads all state rows and filters in Python (fine for about 50 learners, not at scale). |

---

## 6. Before the session

- [ ] Read the presentation script: `presentation_script.md` (main), `walkthrough_script.md` (every line, backup)

- [ ] Open `backend/app/modules/review/service.py` at line 138
- [ ] Open in tabs: `review/__init__.py`, `review/grading.py`, `api/routes/reviews.py`, `backend/tests/test_reviews.py`
- [ ] Have `review/sm2.py:26-49` ready in case of questions about scheduling
- [ ] Optional: run the tests to show they pass: `docker compose exec backend pytest -q tests/test_reviews.py`
- [ ] Practise each block: what it does, which component it calls, which decision it follows
