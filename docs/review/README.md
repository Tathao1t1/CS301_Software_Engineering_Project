# Code review: the ~55 lines to walk through with the professor

Reviewed 2026-11-25 on branch `items_slice`, working tree (most of the work is uncommitted, so `git diff main...HEAD` would show only the first commit).

Method: the two-axis review from `.claude/skills/two-axis-review/` (adapted from mattpocock/skills `code-review`), done by hand in one session, not with its two subagents.

- **Standards**: does the code follow `CLAUDE.md` and `docs/planning/decisions.md`, plus a baseline of Fowler code smells (always judgement calls)?
- **Spec**: does the code do what the decisions (D-numbers) ask?

The two axes are reported separately and not ranked against each other.

## At a glance

| # | Where | Lines | Topic | Axis | Finding | Severity |
|---|---|---|---|---|---|---|
| 1 | `backend/app/modules/review/service.py` | 147–166 | Verdict decision | Spec | Learner answers reach the Gemini free tier and nothing stops this in production (D26, D55) | **Accepted 2026-11-25** (D65: free tier + notice at sign-in) |
| 2 | `backend/app/modules/review/service.py` | 213–234 | Outcome rules | Standards | `result` + `i_was_right` encode one choice in two fields (possible Data Clump) | Judgement call |
| 3 | `backend/app/modules/review/sm2.py` | 35–48 | SM-2 | Spec | Matches D51; Not quite also resets `repetitions` to 0, which D51 does not state | Confirm |
| 4 | `backend/app/modules/courses/service.py` + `migrations/versions/0003_review_state_and_log.py` | 316 + 21–27 | Module boundary | Standards | A database cascade deletes Review-owned rows when Courses deletes a set entry (D52) | **Discuss** |
| 5 | `backend/app/api/deps.py` | 59 | Commit convention | Standards | A dependency commits; the convention is that only routes commit | Minor |
| 6 | `backend/app/modules/courses/service.py` | 318–321 | Removing an item | Standards | Checks for other users of a personal item, which can't happen today (possible Speculative Generality) | Minor |

Items 1–4 are the ~55 lines to review. 5 and 6 are if time allows.

---

## 1. Deciding the verdict: `review/service.py:147-166`

**What it does.** The whole grading policy in one block, in priority order:

```python
if peeked and state is not None:
    verdict, source = "not_quite", "peeked"          # D58
elif not typed_answer.strip():
    verdict, source = "not_quite", "skipped"         # D59, "I don't know"
elif is_exact_match(typed_answer, item.answer):
    verdict, source = "correct", "exact_match"       # D30
else:
    try:
        graded = grader.grade(question=..., target=..., answer=typed_answer, quote=...)
    except GraderUnavailable:
        verdict, source = None, "self_marked"        # D31, timeout or 429
    else:
        verdict, source = ("correct" if graded.correct else "not_quite"), "grader"
```

**Finding (Spec, high).** The `grader.grade(...)` call sends the learner's typed answer to Gemini. D26 and D55 say learner data never goes to the free tier, and today the grader runs on the free-tier key (D61). Settings already refuse to start in production with the stub user or the emulator (`backend/app/config.py:35`), but there's no matching check for the grader. Once deployed, nothing in the code stops real students' answers going to the free tier.

**Questions for the professor**
- Is the order right? For example, should a blank answer on a peeked item count as "skipped" or "peeked"? (Today it's "peeked" if the item was reviewed before.)
- Is a startup check enough, or should the grader itself refuse to run on an API key in production?

**Resolution (2026-11-25): accepted, with conditions.** To keep a class project at zero cost, **D65** (amends D26, D55, D61) grades real learners on the **Gemini free tier**, with no Vertex AI and no paid tier. Only the typed answer goes out, together with the question, target answer and slide quote. Names, emails, user IDs and student IDs are never sent, and review results stay in the app.

What was done:
- **Notice:** `frontend/src/auth/SignInPage.tsx` now tells learners, before they sign in, that typed answers are graded by Google's free Gemini service, may be used by Google and read by its reviewers, and shouldn't contain personal information.
- **No startup block:** a paid-tier check was added and then removed, since the free key is now allowed in production.

What we accept:
- The free tier allows about 15 grading requests a minute plus a daily cap. At busy times before finals, attempts fall back to self-marking (D31).
- Moving to the paid tier later needs only a new key (about $5–20 a month, $5 minimum prepay). The Google Cloud $300 trial credit doesn't cover the Gemini API.

**Question for the professor:** is a notice at sign-in enough, or does FUV need to approve sending students' answers to Google's free tier?

---

## 2. Which buttons fit which verdict: `review/service.py:213-234`

**What it does.** Checks that the button pressed fits the verdict, and refuses to record the same review twice.

```python
# A state due in the future means another attempt on this item was recorded meanwhile.
if entry.completed_at is not None or (state is not None and state.due_on > today):
    raise OutcomeAlreadyRecorded

rated = result != "not_quite"
if entry.verdict_source in ("peeked", "skipped"):
    if rated or i_was_right: raise InvalidOutcome   # no override (D58, D59)
elif entry.verdict is None:                         # self-marked (D31)
    if i_was_right: raise InvalidOutcome
    entry.verdict = "correct" if rated else "not_quite"
elif entry.verdict == "correct":
    if not rated or i_was_right: raise InvalidOutcome
else:                                               # grader said Not quite
    if rated != i_was_right: raise InvalidOutcome
    entry.overridden = i_was_right
```

| Verdict source | Allowed presses |
|---|---|
| peeked / skipped | Not quite only |
| self-marked (verdict empty) | Hard / Good / Easy ("I was right") or Not quite ("I was wrong") |
| grader: Correct | Hard / Good / Easy |
| grader: Not quite | Not quite, or `i_was_right` + Hard / Good / Easy |

**Finding (Standards, judgement call: possible Data Clump).** `result` and `i_was_right` always travel together and together encode one choice. Most branches exist only to reject combinations that make no sense. A single value (`hard | good | easy | not_quite | i_was_right_hard | …`, or a small type) would make those combinations impossible to send.

**Also worth explaining.** Line 214 spots a stale attempt from `state.due_on > today`. It works because every outcome moves the due date at least one day ahead, but that's an unstated rule.

**Questions for the professor**
- Two flags with validation, or one combined value: which is clearer?
- Is relying on "due date in the future" to detect duplicates acceptable, or should the log row record which state version it was graded against?

---

## 3. SM-2: `review/sm2.py:35-48`

**What it does.** The scheduling algorithm, as pure functions with no database and no clock.

```python
if quality < QUALITY_HARD:                       # Not quite (q = 2)
    return Schedule(ease_factor=current.ease_factor, interval_days=1, repetitions=0)

miss = 5 - quality
ease_factor = max(MIN_EASE_FACTOR,
                  round(current.ease_factor + (0.1 - miss * (0.08 + miss * 0.02)), 4))
repetitions = current.repetitions + 1
if repetitions == 1:   interval_days = 1
elif repetitions == 2: interval_days = 6
else:                  interval_days = int(current.interval_days * ease_factor + 0.5)
```

**Check against D51:** EF starts at 2.5 with a floor of 1.3 ✔ · EF only changes when q ≥ 3 ✔ · I(1)=1, I(2)=6, I(n)=I(n−1)×EF′ ✔ · rounded to the nearest day ✔ · Not quite gives 1 day with EF unchanged ✔

**Finding (Spec, confirm).** Not quite also sets `repetitions = 0`, so after a miss the item goes 1 → 6 → … again. That's classic SM-2, but D51 only says "resets the interval to 1 day".

**Worked example for the whiteboard** (Good every time, q = 4, so EF stays 2.5): 1 day → 6 → 15 → 38. One Not quite → 1 → 6 → …

**Question for the professor:** after a lapse, a full restart or a gentler one? Record the answer in D51 either way.

---

## 4. The module boundary: `courses/service.py:316` and migration `0003:21-27`

**What it does.** Removing an item from a learner's set (D46) deletes the `learner_items` row in Courses & Content:

```python
# courses/service.py:316
session.delete(link)
```

The Review Engine's tables point at that row with a database-level cascade:

```python
# migrations/versions/0003_review_state_and_log.py:21-27
def _learner_item(**kwargs) -> sa.Column:
    return sa.Column(
        "learner_item_id", sa.Uuid(),
        sa.ForeignKey("learner_items.id", ondelete="CASCADE"),
        **kwargs,
    )
# used by both review_states and review_log
```

So one delete in Courses also deletes the item's `review_states` row **and its whole `review_log` history**.

**Finding (Standards, D52: discuss).** D52 says each module owns its tables and other modules never touch them. Here Courses never queries Review's tables, but its delete changes them through the database. The cascade is deliberate, explained in the `review/models.py` docstring, and tested (`backend/tests/test_reviews.py:320`). Still, the dependency lives in the database, not in either module's interface.

**Why not just call Review?** The obvious fix, Courses calling `review.forget(...)`, would create an import cycle: Review already imports Courses (`review/service.py:15`). The other options:

| Option | Effect on D52 | Cost |
|---|---|---|
| Keep the database cascade (today) | The dependency is in the database, written down in a docstring | None |
| The route calls `review.forget(...)`, then `courses.remove_from_set(...)` | Each module deletes only its own rows; the API layer coordinates | One more call per route; easy to forget in a new route |
| Courses raises an event that Review listens to | Cleanest separation | Overkill at this size |

**Second question: should the log be deleted?** D46 says removing deletes the *review state*. It says nothing about the *log*, and D61 wants log rows kept so grader models can be compared. Changing the log's foreign key to `SET NULL`, or dropping it, would keep that history.

**Questions for the professor**
- Is a database cascade an acceptable way to cross a module boundary under D52?
- Should removing an item erase its review history?

---

## 5. A dependency that commits: `api/deps.py:59` (minor)

`get_current_user` calls `session.commit()` after creating the user on first sign-in. `CLAUDE.md` says services don't commit and routes do. It's defensible, since the user row should persist even if the route then fails, but it's an exception nobody has written down. **Follow-up:** either note the exception in `CLAUDE.md` or use a separate session for user creation.

## 6. Checking for other users of a private item: `courses/service.py:318-321` (minor)

`remove_from_set` deletes a personal item only if no other learner has it in their set. Personal items are private to their author today (D56), so that case can only come from the pool (D1–D7), which isn't built. **Follow-up:** keep it if the pool is still planned (and say so in a comment), otherwise simplify.

---

## Summary

- **Standards: 4 findings.** The worst is #4, a database cascade crossing the D52 module boundary and wiping review history.
- **Spec: 2 findings.** #1 (learner answers reaching the Gemini free tier) is accepted under D65, with a notice at sign-in; #3 (reset after a lapse) needs confirming.

## Follow-up checklist

- [x] **#1** Record D65 (free tier for grading, no Vertex AI or paid tier) and add the notice on the sign-in page
- [ ] **#1** Before the pilot: ask FUV (or the professor) whether sending students' answers to the Gemini free tier needs approval
- [ ] **#2** Decide: keep `result` + `i_was_right`, or one combined value
- [ ] **#3** Confirm the full restart after Not quite and add it to D51
- [ ] **#4** Decide: keep the cascade, or have the route call Review first; record it as a decision
- [ ] **#4** Decide whether removing an item keeps its `review_log` rows (D46 / D61)
- [ ] **#5** Write down the commit-in-a-dependency exception, or remove it
- [ ] **#6** Keep or simplify the other-users check, depending on the pool plans
- [ ] Commit the work, then run `/two-axis-review main` for a full two-subagent pass
