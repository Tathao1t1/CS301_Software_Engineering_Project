# Code review: one continuous 50-line segment

**Segment:** `backend/app/modules/review/service.py`, **lines 138–188** (51 lines, no gaps), the body of `submit_answer` in the Review Engine.

Reviewed on branch `items_slice`, working tree. Line numbers checked against the file on 2026-11-27. The walkthrough guide for the same lines is `docs/code_review/README.md`. This file holds the review findings.

Method: the two-axis review from `.claude/skills/two-axis-review/`, done by hand.

- **Standards**: does the code follow `CLAUDE.md` and `docs/planning/decisions.md`, plus Fowler code smells (judgement calls)?
- **Spec**: does the code do what the decisions (D-numbers) ask?

## Why this segment

The review focuses on how the four modules connect. Courses & Content is the hub: the Review Engine and the Question Generator both call its interface, and it imports neither of them. The Community Pool is empty for now. The full map, with every cross-module call, is in `docs/code_review/README.md` §1.

No 50 continuous lines can show all four modules, so the segment is the busiest connection point. `submit_answer` calls Courses (line 138), reads Review's own state (139), goes through the `Grader` protocol to Gemini (153) and writes Review's own log (168), all in one request. Findings #1, #4 and #7 are about those boundaries.

## The segment

```python
138      item = courses.get_set_item(session, user_id, item_id)
139      state = session.get(ReviewState, item.learner_item_id)
140      if _due_on(item, state) > today:
141          raise ItemNotDue
142
143      verdict: Verdict | None
144      source: VerdictSource
145      reason: str | None = None
146      model: str | None = None
147      if not typed_answer.strip():
148          verdict, source = "not_quite", "skipped"
149      elif is_exact_match(typed_answer, item.answer):
150          verdict, source = "correct", "exact_match"
151      else:
152          try:
153              graded = grader.grade(
154                  question=item.question,
155                  target=item.answer,
156                  answer=typed_answer,
157                  quote=item.source_quote,
158              )
159          except GraderUnavailable:
160              verdict, source = None, "self_marked"
161          else:
162              verdict, source = ("correct" if graded.correct else "not_quite"), "grader"
163              reason = graded.reason
164              model = graded.model
165      if peeked and state is not None:  # shown as graded, scheduled as Not quite (D58, D67)
166          source = "peeked"
167
168      entry = ReviewLog(
169          learner_item_id=item.learner_item_id,
170          user_id=user_id,
171          typed_answer=typed_answer,
172          verdict=verdict,
173          verdict_source=source,
174          grader_reason=reason,
175          grader_model=model,
176          peeked=peeked,
177          ease_factor_before=state.ease_factor if state else sm2.NEW_ITEM.ease_factor,
178          interval_days_before=state.interval_days if state else sm2.NEW_ITEM.interval_days,
179      )
180      session.add(entry)
181      session.flush()
182      return Attempt(
183          review_id=entry.id,
184          verdict=verdict,
185          verdict_source=source,
186          reason=reason,
187          target_answer=item.answer,
188      )
```

## At a glance

| # | Lines | Topic | Axis | Finding | Severity |
|---|---|---|---|---|---|
| 1 | 138–141 | Module boundary | Standards | Review reads items only through `courses.get_set_item`, which also checks ownership (D52) | ✔ Conforms |
| 2 | 147–166 | Verdict order | Spec | Blank, then exact match, then grader; peeking on a reviewed item changes only the source (D67) | Resolved 2026-11-27 |
| 3 | 151–164 | Gemini call | Spec | Learner answers reach the Gemini free tier | **Accepted** (D65, notice at sign-in) |
| 4 | 139 + 153 | Transaction | Standards | The database transaction stays open during the Gemini call (up to 8 s) | Minor |
| 5 | 143–166 | Method size | Standards | The verdict policy is inline; could be a pure `_decide_verdict` function (Long Method) | Judgement call |
| 6 | 177–178 | Before-snapshot | Standards | Duplicates the `state or sm2.NEW_ITEM` logic in `record_outcome`, and logs no `repetitions_before` | Minor |
| 7 | 180–181 | Commit convention | Standards | `flush()`, never `commit()`: the route owns the transaction | ✔ Conforms |

---

## 1. Review → Courses & Content (138–141) ✔

`courses.get_set_item` is the Courses public interface. Review never queries `revision_items` or `learner_items` itself, as D52 requires. The same call checks ownership: an item outside the learner's set raises `courses.ItemNotInSet`, which the route maps to 404. `learner_item_id` is the only key shared between the two modules. Lines 140–141 enforce D49 (only due items can be reviewed), and `_due_on` treats an item with no state row as due from the day it was added (D47).

## 2. The order of the verdict checks (147–166): resolved by D67

```
blank answer                      → Not quite (skipped)   D59
exact match after normalising     → Correct               D30
otherwise                         → ask the grader
then: peeked on a reviewed item   → source becomes peeked: verdict shown, only Not quite recorded   D58, D67
```

**Finding (Spec, was "confirm").** In the first version, peeking on a reviewed item was checked first and gave Not quite without grading, so a learner who then typed the answer correctly still saw "Not quite". The order was also written down nowhere.

**Resolution (2026-11-27), D67.** The answer is now graded as usual, so the screen shows the real result, with a note that it still counts as Not quite. Lines 165–166 then change only the source to `peeked`, so `record_outcome` accepts only Not quite and the item comes back tomorrow. The log keeps the real verdict with quality 2. Cost: a peeked answer that isn't an exact match now uses one grading request. Tests: `test_peeking_at_a_reviewed_item_shows_correct_but_counts_as_not_quite` and `test_peeking_at_a_reviewed_item_asks_the_grader_when_not_an_exact_match` in `backend/tests/test_reviews.py`.

## 3. Review → Grader → Gemini (151–164): accepted under D65

`grader` is injected by the API layer (`get_grader`, `api/routes/reviews.py:16-25`). This code knows only the `Grader` protocol, so `GeminiGrader`, `NoGrader` and test fakes are interchangeable (dependency inversion). A timeout (8 s, D40) or rate limit raises `GraderUnavailable`, and the learner marks their own answer (D31), so an outside failure never fails the request.

**Finding (Spec).** Line 156 sends the learner's typed answer to Gemini, and the key is on the free tier. D26 and D55 originally said learner data never goes there.

**Resolution (2026-11-25).** D65 (amends D26, D55, D61) accepts the free tier for grading to keep the project at zero cost. Only the typed answer, question, target and slide quote go out, never names, emails or IDs. `frontend/src/auth/SignInPage.tsx` tells learners this before they sign in. At busy times the free tier's 15 requests a minute push attempts to self-marking.

**Question for the professor:** is a notice at sign-in enough, or does FUV need to approve it?

## 4. The transaction stays open during the Gemini call (139 + 153)

Line 139 runs a query, which starts a database transaction and takes a pooled connection. That connection stays checked out while line 153 waits for Gemini, for up to 8 s. The engine uses SQLAlchemy's default pool (5 connections plus 10 overflow, `infra/db.py:8`), so about 15 learners waiting on Gemini at the same moment would make the next request wait for a connection.

**Finding (Standards, minor).** Harmless at about 50 learners and 15 grading requests a minute, but the coupling is invisible in the code. The fix would read the item, call the grader with no transaction open, then write the log, which means the route or the service would have to manage the session in two steps.

**Question for the professor:** worth changing now, or note it as a known limit?

## 5. Inline verdict policy (143–166), judgement call

The verdict policy is mixed in with loading and logging. Pulled out as

```python
def _decide_verdict(item, state, typed_answer, peeked, grader) -> tuple[Verdict | None, VerdictSource, str | None, str | None]
```

it could be unit-tested without a database. Against that: the function is 50 lines, reads top to bottom, and every branch is already covered through the API tests (`backend/tests/test_reviews.py`).

## 6. The "before" snapshot (177–178)

`state.x if state else sm2.NEW_ITEM.x` appears twice here and again, as `sm2.Schedule(...) if state else sm2.NEW_ITEM`, in `record_outcome` (lines 237–241). If the defaults for a new item change, both places must agree. The log also stores EF and interval before, but not `repetitions`, which SM-2 uses to choose 1 day, 6 days or I×EF, so a log row can't fully replay the schedule.

**Finding (Standards, minor: Duplicated Code).** A small helper such as `_schedule_of(state) -> sm2.Schedule` would remove the duplication. Adding `repetitions_before` is a migration, so do it only if replaying the log matters.

## 7. `flush()`, not `commit()` (180–181) ✔

`flush()` gives the log row its `id` for the response without ending the transaction. The route commits after the call succeeds, as `CLAUDE.md` requires, so one request is one transaction. The schedule doesn't change here: it changes in `record_outcome`, after the learner has seen the verdict and can say "I was right" (D50).

---

## Summary

- **Standards:** 2 conformances (#1, #7), 3 minor or judgement findings (#4, #5, #6).
- **Spec:** #3 accepted under D65; #2 resolved by D67.

## Follow-up checklist

- [x] **#2** Verdict order settled and recorded in D67
- [ ] **#3** Before the pilot: ask FUV (or the professor) whether the free-tier notice is enough
- [ ] **#4** Decide: split the read / grade / write transaction, or record it as a known limit
- [ ] **#5** Decide whether to extract `_decide_verdict`
- [ ] **#6** Add a `_schedule_of(state)` helper; decide on `repetitions_before`

## Appendix: findings outside the segment (from the 2026-11-25 pass)

These were in the earlier, non-continuous version of this review. They are outside lines 138–188, so they are not part of the session, but they are still open.

- `review/service.py:213-234`: `result` + `i_was_right` encode one choice in two fields (possible Data Clump); duplicates are detected from `state.due_on > today`, an unstated rule.
- `review/sm2.py:35-48`: Not quite also resets `repetitions` to 0, which D51 doesn't state. Confirm and record it.
- `courses/service.py:316` + `migrations/versions/0003_review_state_and_log.py:21-27`: a database cascade deletes Review-owned `review_states` and `review_log` rows when Courses deletes a set entry (D52 boundary; D46 vs D61 on keeping the log).
- `api/deps.py:59`: a dependency commits; the convention is that only routes commit.
- `courses/service.py:318-321`: checks for other users of a personal item, which can't happen until the pool exists (possible Speculative Generality).
