# Code review presentation script, 2026-11-27

**Segment:** `backend/app/modules/review/service.py`, lines 138–188 (51 continuous lines), the body of `submit_answer`.
**Focus:** how the four modules connect, shown through 20 key lines.
**Length:** about 15 minutes. If you're short on time, see "If time is short" at the end.

How to use this: the text in quote blocks (>) is what to say. Everything else is a note for you. The script assumes the listener knows nothing about the project.

Have these open in tabs: `review/service.py` at line 138, `review/sm2.py`, `review/__init__.py`, `api/routes/reviews.py`, `generator/jobs.py` at line 125.

---

## 1. Opening (15 seconds)

> "I'm going to review one continuous 51-line segment from my project, the function that grades a student's answer. Before the code, I'll explain what the app does, how its scheduling algorithm works, and how the four modules fit together, because the segment is where they meet."

---

## 2. The problem and the app (1 minute)

> "Students usually revise by rereading notes the night before an exam. Research on memory shows two things work much better. One is **active recall**: trying to answer a question from memory instead of rereading. The other is **spaced repetition**: reviewing just before you would forget, with the gaps growing each time you remember.
>
> My project is a revision web app for Fulbright students that does both. A student gets a short-answer question and types the answer from memory. An AI, Google's Gemini, checks whether it's right. Then an algorithm called SM-2 decides when that question should come back: tomorrow if they struggled, or in a week, a month, and so on if they keep getting it right.
>
> The questions come from two places. Students can write their own, and a batch job reads the lecture slides and generates questions from them."

---

## 3. What one review looks like to the student (1 minute)

> "Here's one review from the student's side:
>
> 1. The app shows a question that's due today, for example 'What does CPU stand for?'
> 2. The student types an answer.
> 3. The app shows the result: **Correct** or **Not quite**, with a one-sentence reason.
> 4. If it was Correct, the student says how hard it was to remember by pressing **Hard**, **Good** or **Easy**. If it was Not quite, they press **Continue**. If they think the grader was wrong, they can press **I was right**.
> 5. The app shows when the question comes back, for example 'Next review in 6 days'.
>
> There are two extra options. **I don't know** submits a blank answer. **Show answer first** lets them look at the answer before typing it, like flipping a flashcard."

Note: the result is decided by the app (steps 3–4). The *button* (Hard/Good/Easy) is the student's own feeling about how hard recall was. Only the button feeds the scheduling algorithm.

---

## 4. How the buttons become a schedule: SM-2 (3 minutes)

> "The scheduling uses **SuperMemo SM-2**, a published algorithm by Piotr Woźniak from 1987. I didn't invent the formula. I implemented it in a small file, `sm2.py`, as pure functions with no database and no clock, so it's easy to test. Every question in every student's set keeps three numbers."

| Number | Meaning | Starts at |
|---|---|---|
| **Ease factor (EF)** | how easy this question is *for this student*; the multiplier for the next gap | 2.5 |
| **Interval** | the current gap, in days, until the next review | 0 |
| **Repetitions** | correct answers in a row | 0 |

### Step 1: the button becomes a quality score q

> "First, the button becomes a number from 2 to 5 that SM-2 calls quality."

| Button | q |
|---|---|
| Not quite | 2 |
| Hard | 3 |
| Good | 4 |
| Easy | 5 |

### Step 2: q changes the ease factor

> "The ease factor changes with this formula from SM-2:"

$$EF' = EF + \big(0.1 - (5-q)(0.08 + (5-q) \times 0.02)\big), \quad \text{never below } 1.3$$

> "It looks complicated, but each button just adds a fixed amount:"

| Button | Change to EF | Meaning |
|---|---|---|
| Easy | **+0.10** | gaps will grow faster |
| Good | **0** | no change |
| Hard | **−0.14** | gaps will grow more slowly |
| Not quite | **no change** | handled separately: the interval resets instead |

> "The 1.3 floor stops a hard question from coming back every single day forever."

### Step 3: the interval

> "The next gap depends on how many times in a row the student has been right:"

| Correct answers in a row | Next interval |
|---|---|
| 1st | 1 day |
| 2nd | 6 days |
| 3rd and after | previous interval × EF, rounded to whole days |
| any **Not quite** | back to **1 day**, and the count starts again |

> "The first two gaps are fixed because at that point every question still has the same starting EF, so the algorithm doesn't know yet whether this question is easy or hard for this student. The 1 and the 6 come from Woźniak's experiments. From the third correct answer on, the question's own EF decides how fast the gaps grow."

### Worked example (draw this)

> "Same question, four correct answers in a row, but different buttons:"

| Answer | Always **Easy** | Always **Good** | Always **Hard** |
|---|---|---|---|
| 1st | EF 2.6 → 1 day | EF 2.5 → 1 day | EF 2.36 → 1 day |
| 2nd | EF 2.7 → 6 days | EF 2.5 → 6 days | EF 2.22 → 6 days |
| 3rd | EF 2.8 → 6 × 2.8 = **17 days** | EF 2.5 → 6 × 2.5 = **15 days** | EF 2.08 → 6 × 2.08 = **12 days** |
| 4th | EF 2.9 → 17 × 2.9 = **49 days** | EF 2.5 → 15 × 2.5 = **38 days** | EF 1.94 → 12 × 1.94 = **23 days** |

> "After four correct answers, an easy question waits 49 days and a hard one 23. If the student then gets it wrong, the gap goes back to 1 day, but the EF is kept, so the algorithm remembers this question was hard. When the interval reaches 21 days, the app labels the question 'mastered'."

### Where this happens in the code

> "One important point for the code I'm reviewing: the schedule is **not** changed when the answer is graded. It's changed in a second request, when the student presses the button, because they need to see the result first and might say 'I was right'. So the function I'm reviewing grades the answer and records the attempt. A second function, `record_outcome`, runs SM-2."

---

## 5. The architecture: four modules and how they connect (2 minutes)

> "The backend is one Python web service, built with FastAPI, with a PostgreSQL database. Inside, the code is split into an **API layer**, which receives the web requests, and four **domain modules**, which hold the actual logic."

Show `module_connections.svg` (open it in a browser, next to the code). The blue numbered badges are lines in the segment: point at 138, 153 and 168 when you reach them in §7. Text version:

```
                Browser (React app)
                        │  HTTP requests
                        ▼
                API layer (routes)            receives requests, checks sign-in, saves the transaction
                 │                │
                 ▼                ▼
          Review Engine ───► Courses & Content ◄─── Question Generator
          (grading, SM-2)    (the hub: courses,      (batch job: slides →
                │             topics, questions,      questions)
                ▼             each student's set)
        Grader → Gemini                ┊
                              Community Pool (planned, empty)
```

> "The four modules:
>
> - **Courses & Content** holds the content: courses, topics, questions, and which questions are in each student's set.
> - The **Question Generator** is a batch job I run by hand. It reads slides, asks Gemini to write questions, and stores them through Courses.
> - The **Review Engine** decides what's due, grades answers and runs SM-2. It owns two tables: the schedule (`review_states`) and a log of every attempt (`review_log`).
> - The **Community Pool**, for students sharing questions, is planned but not built yet.
>
> The main design rule, which my professor suggested: **each module owns its own tables and offers a small public interface**, listed in its `__init__.py`. Other code calls that interface and never reads another module's tables directly. The goal is that a typical change touches one or two modules, not all of them.
>
> Courses is the hub. The Review Engine and the Generator both call it, and it calls neither of them. All calls go one way, so modules never import each other in a circle."

Show `review/__init__.py` briefly if asked what "interface" means: it re-exports `due_items`, `submit_answer`, `record_outcome` and a few types.

### Where the segment sits

> "One review is three web requests:
>
> 1. `GET /api/reviews/due`: the list of questions due today.
> 2. `POST /api/reviews`: the student submits an answer. **That's the function I'm reviewing, `submit_answer`.**
> 3. `POST /api/reviews/{id}/outcome`: the student presses Hard, Good, Easy or Continue, and SM-2 runs.
>
> I chose `submit_answer` because it's where the modules meet. In one request it gets the question from Courses, reads the Review Engine's own tables, calls Gemini through an interface, and writes a log row. Fifty continuous lines can't show all four modules, so I picked the busiest connection point."

---

## 6. What `submit_answer` is for (1 minute)

Show the signature, just above the segment (lines 117–126):

```python
def submit_answer(session, user_id, item_id, typed_answer, grader: Grader,
                  *, peeked=False, today=None) -> Attempt:
```

> "Its job: **take the student's typed answer, decide whether it's correct, and record the attempt.** It doesn't change the schedule.
>
> Inputs: a database session, who is answering, which question, what they typed, a `grader` object passed in from outside, and `peeked`, which means they looked at the answer first.
>
> Output: an `Attempt`, a small object holding the ID of the log row, the result, how the result was decided, Gemini's reason, and the correct answer to show.
>
> It's called by the route in `api/routes/reviews.py`. The route turns errors into HTTP status codes and saves the database transaction at the end."

---

## 7. The 20 key lines (5 minutes)

Note: walk through these on screen. Skip the other lines, or give them one sentence. **[connection]** marks where one module talks to another.

| Lines | What | Why it matters |
|---|---|---|
| 138 | get the question from Courses | **[connection]** Review → Courses |
| 139 | load the schedule | Review's own table |
| 140–141 | only due questions | business rule |
| 149–150 | exact-match shortcut | avoids calling Gemini |
| 152–158 | ask the grader | **[connection]** Review → Grader → Gemini |
| 159–160 | Gemini failed | the request never crashes |
| 165–166 | peeked on a reviewed question | business rule, fixed during this review |
| 168 | create the log row | **[connection]** Review → its own log |
| 177 | the EF before the attempt | links grading to SM-2 |
| 181 | `flush`, not `commit` | the route owns the transaction |

### Lines 138–141: get the question and check it's due

```python
138      item = courses.get_set_item(session, user_id, item_id)
```
> "**First connection.** The Review Engine doesn't own questions, so it asks the Courses module through its public interface. This one call also checks ownership: if the question isn't in this student's set, Courses raises an error and the student gets 'not found'."

```python
139      state = session.get(ReviewState, item.learner_item_id)
```
> "Now Review reads its own table, `review_states`: this student's SM-2 numbers for this question, meaning the EF, the interval and the due date. It reads one row, looked up by `learner_item_id`, an ID that Courses gives each question in each student's set. That ID is the only thing the two modules share. If there's no row, the student has never reviewed this question."

```python
140      if _due_on(item, state) > today:
141          raise ItemNotDue
```
> "Only questions due today can be answered. A new question is due from the day it was added. Today is the calendar date in Vietnam."

*(One sentence for 143–148: "Then four empty variables for the result, and a first rule: a blank answer is 'I don't know', so it's Not quite without calling Gemini.")*

### Lines 149–150: the exact-match shortcut

```python
149      elif is_exact_match(typed_answer, item.answer):
150          verdict, source = "correct", "exact_match"
```
> "If the typed answer equals the correct answer, after ignoring capitals, extra spaces, quote styles and a final full stop, it's Correct straight away. That's free and instant and gives the same result every time. If they don't match, the answer isn't marked wrong. It just goes to Gemini."

Note: in the code, "verdict" means the grading result (Correct / Not quite). "source" records how it was decided.

### Lines 152–160: ask the grader, and survive if it fails

```python
152          try:
153              graded = grader.grade(
154                  question=item.question,
155                  target=item.answer,
156                  answer=typed_answer,
157                  quote=item.source_quote,
158              )
```
> "**Second connection.** Otherwise we ask the grader. Three of these four values come from the question Courses returned: the question, the correct answer, and the slide quote it was generated from. Only these and the typed answer are sent to Gemini, never names or student IDs.
>
> The design point: `grader` is a parameter, and its type is an interface called `Grader`, which only promises a `grade` method. This function doesn't know whether it's the real Gemini grader, a stand-in used when there's no API key, or a fake in the tests. The API layer decides which to pass in. That's **dependency inversion**. Swapping the AI model changes nothing here, and the tests never call Gemini."

```python
159          except GraderUnavailable:
160              verdict, source = None, "self_marked"
```
> "If Gemini takes more than 8 seconds, hits the free-tier limit or returns nonsense, the grader raises `GraderUnavailable`. We don't crash: the result stays empty, the student sees the correct answer and marks their own. A failure outside the app never breaks a review."

*(One sentence for 161–164: "If Gemini answered, its yes or no becomes the result, and we keep its reason and the model name.")*

### Lines 165–166: looking at the answer first

```python
165      if peeked and state is not None:  # shown as graded, scheduled as Not quite (D58, D67)
166          source = "peeked"
```
> "If the student looked at the answer first, on a question they've reviewed before, they couldn't recall it on their own. The answer has already been graded above, so they still see whether what they typed was right. But the source becomes 'peeked', and the next request then only accepts Not quite, so the question comes back tomorrow. On a brand-new question, looking first is just studying, so nothing changes.
>
> I changed this during the review. Originally this check came first and skipped grading, so a student who typed the right answer still saw 'Not quite', which felt unfair. Now the screen shows the real result, and the schedule is the same as before."

### Lines 168, 177, 181: record the attempt

```python
168      entry = ReviewLog(
```
> "**Third connection**, to Review's own log table. `ReviewLog` is a database model class: one object is one row. Every attempt gets a row: what was typed, the result, how it was decided, Gemini's reason and model, and whether they peeked."

```python
177          ease_factor_before=state.ease_factor if state else sm2.NEW_ITEM.ease_factor,
```
> "It also saves the SM-2 numbers **before** this attempt. A new question has no schedule yet, so it uses SM-2's starting value, 2.5. When the student presses a button, `record_outcome` adds the values after. So each log row shows exactly how one answer changed the schedule, for example EF 2.5 to 2.36, interval 6 to 15 days."

```python
181      session.flush()
```
> "`flush` sends the row to the database so it gets its ID, but doesn't save the transaction for good. Module functions never commit. The route commits once everything has succeeded, so a failure halfway leaves nothing half-saved."

*(One sentence for 182–188: "Finally it returns an `Attempt` with the log row's ID, the result, the reason and the correct answer, and no EF or interval, because a student's progress data stays inside the Review Engine.")*

---

## 8. What happens next: `record_outcome` (1 minute)

Note: this function is outside the segment. Only describe it, to close the SM-2 loop.

> "To connect this to SM-2: when the student presses a button, the frontend sends the log row's ID and the button to `record_outcome`. That function:
>
> 1. loads the log row, checking that it belongs to this student and isn't already finished;
> 2. checks that the button fits the result (for example, after 'peeked' only Not quite is allowed);
> 3. turns the button into q (Hard 3, Good 4, Easy 5, Not quite 2);
> 4. calls `sm2.next_schedule`, which gives the new EF, interval and repetitions;
> 5. saves them in `review_states`, with the due date set to today plus the interval;
> 6. completes the log row with the values after.
>
> That's the only place the schedule changes."

---

## 9. Findings: what the review found (1.5 minutes)

> "Reviewing these lines, I found:"

1. **Fixed:** the peek rule (165–166). It used to hide a correct answer behind 'Not quite'. Now the real result is shown and the schedule is unchanged. Recorded as decision D67, with two new tests.
2. **The database connection stays open while waiting for Gemini** (lines 139 and 153). Line 139 starts a transaction, and it stays open for up to 8 seconds. That's fine for about 50 students, but around 15 students waiting at once would use up the connection pool. The fix would be to read, close, call Gemini, then write.
3. **Duplicated code** (line 177). The 'state, or the starting values' logic is repeated in `record_outcome`. The log also doesn't store repetitions-before, so a row can't fully replay the schedule.
4. **Accepted risk:** typed answers go to Gemini's free tier (lines 152–158). The project accepts it to stay at zero cost. Students are told on the sign-in page, and only the answer, never their identity, is sent.
5. **Where the module boundary leaks** (outside the segment): when a student removes a question, Courses can't call Review, because that would create an import cycle. So a database cascade deletes Review's rows instead.

Note: full details in `docs/review/README.md`.

---

## 10. Closing (30 seconds)

> "To sum up: in these 51 lines the Review Engine gets content from Courses only through its interface (line 138), reads and writes only its own tables (139, 168), reaches Gemini only through the `Grader` interface, so the model can be swapped and the tests never call it (153), and leaves the commit to the API layer (181). The Generator connects to Courses in the same way. Then, in the next request, the student's Hard, Good or Easy becomes a quality score, the quality score changes the ease factor, and the ease factor sets how long until the question comes back.
>
> Thank you. I'm happy to take questions."

---

## If time is short

Cut in this order:
1. §8 (`record_outcome`): say one sentence, "the button press runs SM-2 in a second function".
2. §9: keep findings 1 and 2 only.
3. §4: keep the button → q table, the EF change table and the "Always Good" column of the example; skip the formula.

Don't cut §5 (the modules). It's the focus of the review.

---

## Words the listener may not know

| Word | Plain meaning |
|---|---|
| route | the backend code that handles one web address, such as `POST /api/reviews` |
| module | a folder of code that owns one area of the app and its tables |
| interface | the short list of functions a module lets others call (`__init__.py`) |
| table / row | where data is stored in the database / one record |
| model class | a Python class that maps to a table; one object is one row (`ReviewLog`, `ReviewState`) |
| `learner_item_id` | the ID of one question in one student's set |
| session / transaction | the connection to the database / a group of changes saved together or not at all |
| flush vs commit | send changes to the database now vs make them permanent |
| Gemini | Google's AI model, used to grade answers |
| protocol | Python's word for an interface type: "anything with a `grade` method" |
| dependency inversion | code depends on an interface, not a specific class; the caller picks the class |
| EF, interval, q | the SM-2 numbers, explained in §4 |

---

## Likely questions

| Question | Answer |
|---|---|
| Where does the EF formula come from? | Published SuperMemo SM-2, Piotr Woźniak, 1987. The constants come from his experiments. What I decided: the button → q mapping, the EF staying the same after a miss, and no repeat in the same session. |
| Why 6 days for the second interval? | A fixed value from Woźniak's experiments (his earlier paper method used 1, 7, 16, 35 days). For the first two reviews every question has the same EF, so fixed safe gaps are used. |
| Does EF stop changing after a few answers? | No. It changes on every correct answer, by the button: Easy +0.1, Good 0, Hard −0.14. The count only decides the interval rule. |
| Why not let Gemini grade everything? | Cost, speed, and the free tier's 15 requests a minute. The exact match is also consistent. |
| How do you test without Gemini? | Tests pass in a fake grader through the same interface. No code change is needed. |
| Why does Review call Courses instead of reading the table? | The module rule. If Courses changes how questions are stored, Review doesn't change. |
| Why save the attempt before the button is pressed? | Grading and rating are two moments. An unfinished row is ignored and the schedule stays the same. |
| Why `flush` and not `commit`? | The route decides where the transaction ends, so one request is all or nothing. |
| What if the student peeks and answers correctly? | New question: counts as correct (studying). Reviewed question: shown as correct, but scheduled as Not quite and back tomorrow (D67). |
| What would you improve? | Close the transaction before calling Gemini; remove the duplicated "before" logic; possibly extract the result rules into a pure function. |

The full line-by-line backup is in `walkthrough_script.md`.
