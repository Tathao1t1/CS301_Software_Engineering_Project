# Walkthrough script: `review/service.py` lines 138–188

What to say, in order. Part 1 sets the scene, Part 2 says what the function is for, Part 3 covers the 20 key lines. The backup section after it goes through every line. Lines marked **[connection]** are where one module talks to another, which is the focus of the review. Timing is about 10 minutes in total.

The background notes and likely questions are in `README.md` in this folder.

---

## Part 1: Context (about 3 minutes)

### The app (30 seconds)

> "This is a revision platform for FUV students. A learner sees a short-answer question and types an answer. Gemini grades it, then SuperMemo SM-2 decides when the question comes back: tomorrow if they got it wrong, after a longer and longer gap if they keep getting it right."

### The four modules and how they connect (1.5 minutes)

Draw or show this:

```
API layer ──► Review Engine ──► Courses & Content (hub) ◄── Question Generator
                   │                       ┊
             Grader → Gemini       Community Pool (empty)
```

> "The backend is one FastAPI service split into four domain modules.
>
> - **Courses & Content** holds the content: courses, topics, questions and which questions are in each learner's set.
> - The **Question Generator** is a batch job. It reads lecture slides, asks Gemini to write questions, and stores them through the Courses interface.
> - The **Review Engine** does the learning part: what's due today, grading and scheduling.
> - The **Community Pool** is planned but empty for now.
>
> The rule is that each module owns its own tables and exposes a small interface in its `__init__.py`. Other modules call that interface and never query its tables. Courses is the hub: Review and the Generator both call into it, it imports neither of them, and all calls go one way, so modules never import each other in a circle."

### Where this code sits (1 minute)

> "A review is three requests:
>
> 1. `GET /api/reviews/due` lists what's due today.
> 2. `POST /api/reviews` grades the typed answer. **That's the function I'm reviewing.**
> 3. `POST /api/reviews/{id}/outcome` happens when the learner presses Hard, Good or Easy, and SM-2 reschedules.
>
> I picked this function because it's where the modules meet. In one request it calls Courses, reads Review's own table, goes out to Gemini, and writes Review's own log."

---

## Part 2: Purpose of `submit_answer` (about 1 minute)

Show the signature (lines 117–126) for a moment. It's just above the segment:

```python
def submit_answer(session, user_id, item_id, typed_answer, grader: Grader,
                  *, peeked=False, today=None) -> Attempt:
```

> "The purpose: **take the learner's typed answer, decide whether it's correct, and record the attempt.** It does *not* change the schedule. That happens in the next request, once the learner has seen the verdict and pressed a button, because they can still say 'I was right'.
>
> Inputs: the database session, who is answering, which question, what they typed, and a `grader` object passed in from outside. `peeked` means they looked at the answer first.
>
> Output: an `Attempt`, which holds the ID of the log row, the verdict (correct, not quite, or empty if the learner must mark their own answer), where the verdict came from, Gemini's one-sentence reason, and the target answer to show.
>
> It's called from the route in `api/routes/reviews.py:84`. The route turns errors into HTTP codes and commits the transaction."

---

## Part 3: The 20 key lines (about 5 minutes)

Talk about these 20 lines only. Each group carries a module connection, a business rule, or the link to SM-2. Everything else in the segment either declares variables (143–146), keeps Gemini's result (161–164), copies fields into the log row (169–176, 178), or builds the return value (182–188). Skip those, or cover them in one sentence.

| # | Lines | Count | Why it's key | Selection criterion |
|---|---|---|---|---|
| 1 | 138 | 1 | **[connection]** Review → Courses through its public interface; also checks ownership | call chain |
| 2 | 139 | 1 | Review reads its own table, keyed by `learner_item_id` from Courses | call chain |
| 3 | 140–141 | 2 | Only due items can be reviewed (D47, D49) | business rule |
| 4 | 149–150 | 2 | Exact-match shortcut: Correct without calling Gemini (D30) | system-specific algorithm |
| 5 | 152–158 | 7 | **[connection]** Review → `Grader` protocol → Gemini; dependency inversion | call chain |
| 6 | 159–160 | 2 | Gemini fails → learner marks their own answer; never crashes (D31, D40) | business rule |
| 7 | 165–166 | 2 | Peeked on a reviewed item: the result is shown, but only Not quite can be recorded (D58, D67) | business rule |
| 8 | 168 | 1 | **[connection]** Review → its own log table, one row per attempt (D50) | call chain |
| 9 | 177 | 1 | SM-2 "before" snapshot; links grading to scheduling | system-specific algorithm |
| 10 | 181 | 1 | `flush`, not `commit`: the API layer owns the transaction | design convention |
| | | **20** | | |

### What to say for each

**138** `item = courses.get_set_item(session, user_id, item_id)`
> "Review doesn't own questions, so it asks Courses through its public interface. That's the first module connection. It also checks that the item is in this learner's set, otherwise 404."

**139** `state = session.get(ReviewState, item.learner_item_id)`
> "Now Review reads its own table. The key, `learner_item_id`, comes from Courses. It's the only thing the two modules share. No row means a new item."

**140–141** `if _due_on(item, state) > today: raise ItemNotDue`
> "Only due items can be reviewed. A new item is due from the day it was added."

*(One sentence for 147–148: "First, a blank answer is the 'I don't know' button: Not quite, without asking Gemini.")*

**149–150** `elif is_exact_match(...): verdict, source = "correct", "exact_match"`
> "If the normalised answers are equal, it's Correct without calling Gemini: fast, free, and the same result every time. A mismatch only means 'ask Gemini'."

**152–158** `try: graded = grader.grade(question=..., target=..., answer=..., quote=...)`
> "Second connection: the grader. The question, target and slide quote come from the item Courses returned. `grader` is passed in and typed as a protocol, so this code doesn't know whether it's Gemini, `NoGrader` or a test fake. The API layer chooses. That's dependency inversion."

**159–160** `except GraderUnavailable: verdict, source = None, "self_marked"`
> "If Gemini times out or hits the rate limit, we don't crash. The learner sees the answer and marks their own."

*(One sentence for 161–164: "If Gemini answered, its yes/no becomes our verdict, and we keep its reason and model name.")*

**165–166** `if peeked and state is not None: source = "peeked"`
> "If the learner looked at the answer first on an item they've reviewed before, the answer has still been graded, so they see the real result, Correct or Not quite. But we change the source to `peeked`, so the next request only accepts Not quite, and the item comes back tomorrow: they couldn't recall it without help. On a new item, peeking is studying, so nothing changes."

**168** `entry = ReviewLog(`
> "Third connection: every attempt becomes a row in Review's own log, keyed by the same `learner_item_id`."

**177** `ease_factor_before=state.ease_factor if state else sm2.NEW_ITEM.ease_factor`
> "The log saves the SM-2 state before the attempt (a new item starts at ease factor 2.5). The schedule doesn't change here. It changes when the learner presses Hard, Good or Easy, because they can still say 'I was right'."

**181** `session.flush()`
> "`flush`, not `commit`: the row gets its ID, but the route commits, so one request is one transaction."

*(One sentence for 182–188: "We return the verdict and target answer to the route, and no SM-2 data, so mastery stays inside Review.")*

---

## Backup: every line, in order

Use this if the professor asks about a line you skipped.


### Lines 138–141: load the item and check that it's due **[connection: Review → Courses]**

```python
138      item = courses.get_set_item(session, user_id, item_id)
```
> "First, Review needs the question and its answer. It doesn't own those, so it asks the Courses module through its public interface, `courses.get_set_item`. This is the first module connection. The same call checks ownership: if the item isn't in this learner's set, Courses raises `ItemNotInSet` and the route returns 404."

```python
139      state = session.get(ReviewState, item.learner_item_id)
```
> "Now Review reads its *own* table, `review_states`, which holds the SM-2 data for this learner and this item. The key is `learner_item_id`, which comes from Courses. That ID is the only thing the two modules share. If there's no row, the item has never been reviewed."

```python
140      if _due_on(item, state) > today:
141          raise ItemNotDue
```
> "Only due items can be reviewed (D49). `_due_on` uses the state's due date, or, for a new item, the day it was added to the set (D47). `today` is the calendar date in Vietnam. If it isn't due yet, raise `ItemNotDue`, which the route turns into 409."

### Lines 143–146: declare what the verdict logic will fill in

```python
143      verdict: Verdict | None
144      source: VerdictSource
145      reason: str | None = None
146      model: str | None = None
```
> "Four variables that the next block fills in. `verdict` is correct or not quite, or `None` when the learner has to mark their own answer. `source` records *how* we decided, for the log. `reason` and `model` are only set when Gemini decides."

### Lines 147–166: decide the verdict, cheapest check first

```python
147      if not typed_answer.strip():
148          verdict, source = "not_quite", "skipped"
```
> "Rule one: a blank answer is the 'I don't know' button. Not quite, with no need to call Gemini (D59)."

```python
149      elif is_exact_match(typed_answer, item.answer):
150          verdict, source = "correct", "exact_match"
```
> "Rule two: the exact-match shortcut. Both answers are normalised (case, whitespace, quote and dash styles, trailing punctuation) and compared. If they're equal, the answer is Correct without calling Gemini, which is fast, free and gives the same result every time. A mismatch doesn't mean wrong. It only means 'ask the grader' (D30)."

```python
151      else:
152          try:
153              graded = grader.grade(
154                  question=item.question,
155                  target=item.answer,
156                  answer=typed_answer,
157                  quote=item.source_quote,
158              )
```
> "**Second connection: Review → Grader → Gemini.** Otherwise we ask the grader. Notice that the data comes from the item Courses returned: the question, the target answer, and the slide quote the question was generated from. Only these and the typed answer go to Gemini, never names or IDs (D65).
>
> The important design point: `grader` is a parameter, typed as the `Grader` protocol. This function doesn't know whether it's the real `GeminiGrader`, the `NoGrader` used when there's no API key, or a fake in the tests. The API layer decides which one to pass in. That's dependency inversion. Switching models or providers doesn't touch this code."

```python
159          except GraderUnavailable:
160              verdict, source = None, "self_marked"
```
> "If Gemini times out after 8 seconds, hits the free-tier limit or returns something unusable, the grader raises `GraderUnavailable`. We don't crash. The verdict stays empty, the learner sees the target answer and marks their own (D31, D40). Something going wrong outside the app never breaks a review."

```python
161          else:
162              verdict, source = ("correct" if graded.correct else "not_quite"), "grader"
163              reason = graded.reason
164              model = graded.model
```
> "If Gemini answered, we turn its yes/no into our verdict and keep its one-sentence reason, which the learner sees. We also keep which model decided, so models can be compared later from the log (D61)."

```python
165      if peeked and state is not None:  # shown as graded, scheduled as Not quite (D58, D67)
166          source = "peeked"
```
> "Last rule: the learner looked at the answer first, on an item they've reviewed before. The answer has already been graded, so the screen shows the real result. But the source becomes `peeked`, and `record_outcome` then accepts only Not quite: no rating, no 'I was right'. So the item comes back tomorrow, because they couldn't recall it without help. On a brand-new item, peeking is just studying, so nothing changes."

### Lines 168–181: record the attempt in Review's own log **[connection: Review → its own table]**

```python
168      entry = ReviewLog(
169          learner_item_id=item.learner_item_id,
170          user_id=user_id,
```
> "Every attempt becomes one row in `review_log`, Review's second table. Again it's keyed by `learner_item_id` from Courses, plus the user."

```python
171          typed_answer=typed_answer,
172          verdict=verdict,
173          verdict_source=source,
174          grader_reason=reason,
175          grader_model=model,
176          peeked=peeked,
```
> "What happened: what they typed, the verdict, how it was decided, Gemini's reason and model, and whether they peeked."

```python
177          ease_factor_before=state.ease_factor if state else sm2.NEW_ITEM.ease_factor,
178          interval_days_before=state.interval_days if state else sm2.NEW_ITEM.interval_days,
179      )
```
> "A snapshot of the SM-2 state *before* this attempt: the ease factor and the interval. A new item has no state row, so we use SM-2's starting values (ease factor 2.5, interval 0). The 'after' values are filled in by `record_outcome` when the learner presses a button (D50)."

```python
180      session.add(entry)
181      session.flush()
```
> "`flush` sends the row to the database so it gets its ID, but it doesn't commit. Module functions never commit. The route commits once the whole call has succeeded, so one request is one transaction, and a failure halfway leaves nothing half-saved."

### Lines 182–188: return the result to the API layer

```python
182      return Attempt(
183          review_id=entry.id,
184          verdict=verdict,
185          verdict_source=source,
186          reason=reason,
187          target_answer=item.answer,
188      )
```
> "Finally we return an `Attempt` to the route. `review_id` is what the frontend sends back in the outcome request to complete this log row. The target answer is included so the learner can compare. Notice what's *not* here: no ease factor, no interval. Mastery data stays inside the Review module (D4)."

---

## Closing (about 30 seconds)

> "To sum up, in 51 lines this function touches every boundary of the Review Engine. It gets content from Courses only through its interface (line 138). It reads and writes only its own tables (139, 168). It reaches Gemini only through the `Grader` protocol, so the provider can be swapped and tests never call it (153). And it leaves the commit to the API layer (181). The Generator connects to Courses the same way, through `find_topic` and `add_slide_items`, without touching its tables."

Then move on to the findings in `docs/review/README.md` if there's time.
