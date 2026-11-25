# Code Review Session: Review Engine, `submit_answer`

A guide for the code review on Friday 2026-11-27.

**Segment:** `backend/app/modules/review/service.py`, lines 138–188 (51 lines), the body of `submit_answer`.
**Focus:** 24 lines that show how the Review Engine connects to the other components.

Requirement: pick a 50-line segment of an important module, then review the 10–30 most important lines: (i) class/method definitions, (ii) call chains that carry the business logic, (iii) algorithms specific to the system.

---

## 1. Context (about 2 minutes)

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

**Why the Review Engine:** the other modules hold the content and fill it in. The Review Engine is where grading and scheduling happen, so it's what turns content into learning.

**The module rule (D52):** each module owns its tables and exposes a small interface in `__init__.py`. Other code calls that interface and never queries another module's tables. A feature change should touch one or two modules, not many.

### Where the segment sits in a review

```
1. GET  /api/reviews/due            → review.due_items        list what is due today
2. POST /api/reviews                → review.submit_answer    grade the typed answer   ← THIS SEGMENT
3. POST /api/reviews/{id}/outcome   → review.record_outcome   learner presses Hard/Good/Easy → SM-2 reschedules
```

---

## 2. The segment: `service.py`, lines 138–188

Lines marked ◀ are the 24 to focus on. The number is the block in section 4.

```python
138      item = courses.get_set_item(session, user_id, item_id)        ◀ 1 Courses & Content module
139      state = session.get(ReviewState, item.learner_item_id)        ◀ 1 Review's own table
140      if _due_on(item, state) > today:                              ◀ 1
141          raise ItemNotDue                                          ◀ 1
142  
143      verdict: Verdict | None
144      source: VerdictSource
145      reason: str | None = None
146      model: str | None = None
147      if peeked and state is not None:
148          verdict, source = "not_quite", "peeked"
149      elif not typed_answer.strip():
150          verdict, source = "not_quite", "skipped"
151      elif is_exact_match(typed_answer, item.answer):               ◀ 2 grading helper
152          verdict, source = "correct", "exact_match"                ◀ 2
153      else:
154          try:                                                      ◀ 3 Grader → Gemini
155              graded = grader.grade(                                ◀ 3
156                  question=item.question,                           ◀ 3
157                  target=item.answer,                               ◀ 3
158                  answer=typed_answer,                              ◀ 3
159                  quote=item.source_quote,                          ◀ 3
160              )                                                     ◀ 3
161          except GraderUnavailable:                                 ◀ 3
162              verdict, source = None, "self_marked"                 ◀ 3
163          else:
164              verdict, source = ("correct" if graded.correct else "not_quite"), "grader"   ◀ 3
165              reason = graded.reason                                ◀ 3
166              model = graded.model                                  ◀ 3
167  
168      entry = ReviewLog(                                            ◀ 4 Review's own table
169          learner_item_id=item.learner_item_id,                     ◀ 4
170          user_id=user_id,
171          typed_answer=typed_answer,
172          verdict=verdict,
173          verdict_source=source,
174          grader_reason=reason,
175          grader_model=model,
176          peeked=peeked,
177          ease_factor_before=state.ease_factor if state else sm2.NEW_ITEM.ease_factor,     ◀ 4
178          interval_days_before=state.interval_days if state else sm2.NEW_ITEM.interval_days,
179      )
180      session.add(entry)                                            ◀ 4
181      session.flush()                                               ◀ 4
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
| `is_exact_match`, `GraderUnavailable` (151, 161) | `modules/review/grading.py` | Review Engine |
| `grader.grade` (155) | `Grader` protocol in `review/grading.py`; real class `GeminiGrader` in `review/gemini_grader.py` | Review Engine |
| `sm2.NEW_ITEM` (177) | `modules/review/sm2.py` | Review Engine |
| where `grader` comes from | `get_grader` in `api/routes/reviews.py:16-27` | API layer |

---

## 4. Walkthrough (about 8 minutes, 2 per block)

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

### Block 2: the exact-match shortcut (lines 151–152)

```python
elif is_exact_match(typed_answer, item.answer):
    verdict, source = "correct", "exact_match"
```

- A cheap check before calling Gemini. Both answers are normalised (case, whitespace, quote and dash styles, trailing punctuation) and compared.
- A mismatch only means "ask Gemini". There's no fuzzy threshold (D30).

Lines 147–150 are two shortcuts that skip the grader: the learner peeked at the answer on an item they've reviewed before (D58), or left the answer blank (D59). Both give Not quite. Mention them in one sentence.

### Block 3: Review → Grader → Gemini (lines 154–166)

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

### Block 4: Review → its own log (lines 168–181)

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
| Where does `grader` come from? | `get_grader` in `api/routes/reviews.py:16-27` returns `GeminiGrader` when an API key is set, otherwise `NoGrader`. It's a FastAPI dependency. |
| Why does Review call Courses instead of reading the table? | The module rule (D52). If Courses changes how items are stored, Review doesn't change. The dependency goes one way: Review → Courses, never back. |
| Why save the attempt before the outcome is known? | Grading and rating are two separate moments. A log row without an outcome is ignored and the schedule stays unchanged, so the item stays due. |
| Why not commit inside the service? | The route decides where the transaction begins and ends, so a failure partway leaves nothing half-saved. |
| How would you switch to Vertex AI? | Write a new class that implements `Grader` and return it from `get_grader`. This segment doesn't change. |
| Is learner data sent to Gemini? | Yes, the typed answer is, which is why the free-tier key is for development only. Vertex AI is needed before real learners (D26). |
| What would you improve? | The if/elif chain will grow if new verdict sources are added, and `due_items` loads all state rows and filters in Python (fine for about 50 learners, not at scale). |

---

## 6. Before the session

- [ ] Open `backend/app/modules/review/service.py` at line 138
- [ ] Open in tabs: `review/__init__.py`, `review/grading.py`, `api/routes/reviews.py`, `backend/tests/test_reviews.py`
- [ ] Have `review/sm2.py:26-49` ready in case of questions about scheduling
- [ ] Optional: run the tests to show they pass: `docker compose exec backend pytest -q tests/test_reviews.py`
- [ ] Practise each block: what it does, which component it calls, which decision it follows
