# SOLID Test Plan: Execution Report

**Date:** 2026-12-13. **Branch:** `items_slice` (working tree, not committed).
**Plan:** `docs/testing/solid_testing_guideline.md` §5.1 and §5.2.
**Tools:** Node 25.9.0, Vitest 4.1.12, Vite 8.3.8, TypeScript 7.0.2; backend in the running Docker container.

**Result:** all six commands exit 0. `TC-FE-01`–`TC-FE-06` are implemented and pass. No production bug was found and no production code was changed. One catalog case, `TC-S-08`, is only partly covered (§5.2 below).

## 1. Summary Table

Duration is wall time for the whole command, with the tool's own figure in brackets where it prints one.

| # | Command | Exit Code | Passed | Failed | Skipped | Duration |
| :-- | :--- | :---: | :---: | :---: | :---: | :--- |
| 1 | `cd frontend && npm test` | 0 | 73 (5 files) | 0 | 0 | 1.3 s (0.38 s) |
| 2 | `cd frontend && npm run lint` | 0 | no findings | – | – | 0.6 s |
| 3 | `cd frontend && npm run build` | 0 | type check and bundle | – | – | 6.2 s (4.92 s bundling) |
| 4 | `docker compose exec backend pytest -q tests/test_solid_unit.py` | 0 | 97 | 0 | 0 | 4.8 s (2.16 s) |
| 5 | `docker compose exec backend pytest -q` | 0 | 354 | 0 | 0 | 21.0 s (18.59 s) |
| 6 | `docker compose exec backend ruff check .` | 0 | all checks passed | – | – | 0.4 s |

The backend commands were run with `exec -T` (no terminal), because their output was captured to files. The build prints Vite's "chunks larger than 500 kB" notice, as it did before this work.

## 2. Test Case Traceability Matrix

"Cases" counts parameterized runs.

### Backend: `backend/tests/test_solid_unit.py`

| Test ID | SOLID | Test function(s) | Cases | Status |
| :--- | :---: | :--- | :---: | :---: |
| TC-S-01 | S | `test_tc_s_01_rejects_out_of_range_quality_and_keeps_new_item_immutable` | 5 | PASS |
| TC-S-02 | S | `test_tc_s_02_rounds_half_up_and_grows_monotonically_on_good_and_easy` | 1 | PASS |
| TC-S-03 | S | `test_tc_s_03_memory_level_boundaries` | 11 | PASS |
| TC-S-04 | S | `test_tc_s_04_normalise_preserves_vietnamese_diacritics_and_normalises_unicode` | 1 | PASS |
| TC-S-05 | S | `test_tc_s_05_same_list_edge_cases` | 7 | PASS |
| TC-S-06 | S | `test_tc_s_06_production_settings_fail_closed` | 1 | PASS |
| TC-S-07 | S | `test_tc_s_07_clustering_edge_cases_and_stemming` | 1 | PASS |
| TC-S-08 | S | No test of its own; one step inside `test_tc_d_03_cross_user_isolation_and_privacy_invariants` | (shared) | PASS, partial: see §5.2 |
| TC-O-01 | O | `test_tc_o_01_outcome_decision_table` | 18 | PASS |
| TC-O-02 | O | `test_tc_o_02_generator_learning_aid_validation_and_page_correction` | 10 | PASS |
| TC-L-01 | L | `test_tc_l_01_grader_substitutability_contract` | 6 | PASS |
| TC-L-02 | L | `test_tc_l_02_valid_token_and_clock_skew_boundary` (2), `test_tc_l_02_invalid_claims_always_raise_invalid_token` (22), `test_tc_l_02_malformed_jwt_raises_invalid_token` (2) | 26 | PASS |
| TC-I-01 | I | `test_tc_i_01_cluster_works_on_minimal_non_orm_stubs` | 1 | PASS |
| TC-I-02 | I | `test_tc_i_02_gemini_grader_retries_transient_statuses_with_narrow_clock_and_sleep` (3), `test_tc_i_02_gemini_grader_does_not_retry_non_retryable_errors` (3) | 6 | PASS |
| TC-D-01 | D | `test_tc_d_01_firebase_verifier_caches_and_refreshes_certs_using_injected_clock` | 1 | PASS |
| TC-D-02 | D | `test_tc_d_02_review_service_short_circuits_grader_and_respects_injected_today` | 1 | PASS |
| TC-D-03 | D | `test_tc_d_03_cross_user_isolation_and_privacy_invariants` | 1 | PASS |

Total: 97. These tests already existed; they were run, not changed, and beyond TC-S-08 their coverage of the catalog wording was not audited.

### Frontend: `frontend/src/lib/`

Each name starts with its Test ID in the code, omitted here. `$x` is filled in per case.

| Test ID | SOLID | File | Test name(s) | Cases | Status |
| :--- | :---: | :--- | :--- | :---: | :---: |
| TC-FE-01 | S | `today.test.ts` | plans $reviews reviews and still reports all $due due (0, 19, 20, 21, 35) | 5 | PASS |
| TC-FE-02 | S | `today.test.ts` | never counts new cards as due reviews (D69); learns the topic of the first new card, skipping reviews and cards without a topic; plans no learn stop when every new card lacks a topic; gives an empty plan of at least one minute when nothing is due; estimates $minutes min for $reviews due and $newCards new (6) | 10 | PASS |
| TC-FE-03 | S / O | `notifications.test.ts` | separates due reviews from new cards, reviews first; words the title "$title" (4); lists the course with the most cards first; adds unknown and missing topics together as "other courses"; groups entries by day, shows three days by default and calls only the first "Next review"; shows $days upcoming day(s) when asked to (2); shows one quiet notice leading to Courses when nothing is due, new or upcoming; urgentCount of $tones is $count (6) | 17 | PASS |
| TC-FE-04 | D | `dates.test.ts` | $delta days away reads "$due" / "$when" (7: −10, −1, 0, 1, 2, 14, 15); counts $days calendar day(s) from $base to $target (4: year end, leap day, two clock changes); shows $timestamp as $label (4, around 17:00 UTC) | 15 | PASS |
| TC-FE-05 | S | `courses.test.ts` | maps every topic of every course to its course and topic; labels a place "<course_code> · <topic_name>"; labels a topic outside the joined courses "Unknown topic"; finds the flagged topic whatever its name or position; returns undefined for a course without one; $code read in $language is "$label" (4); the $code word list is $tone (3); cycles four colours over university courses, and word lists do not use up a turn | 13 | PASS |
| TC-FE-06 | I / D | `typing.test.ts` | ticks once and restarts the glow for "%s" (4); stays silent for "%s" (3); stays silent for $modifier + $key (6) | 13 | PASS |

Total: 73.

### Extra checks on the frontend tests

- **Can they fail?** 36 single-line faults were put into a scratch copy of the five helpers, one at a time (for example `delta <= 14` → `<= 13`, a cap of 21, a dropped `altKey` check). The suite failed for all 36. They were chosen by hand, so this is evidence, not a coverage score.
- **Timezone:** all 73 pass with `TZ` set to UTC, America/Los_Angeles, Pacific/Kiritimati and Asia/Ho_Chi_Minh.

## 3. Files Created / Modified

| File | Change | Why |
| :--- | :--- | :--- |
| `frontend/package.json` | Modified | `vitest` devDependency (`^4.1.12`) and the `"test": "vitest run"` script |
| `frontend/package-lock.json` | Modified | 29 packages added by that install; no existing package changed version |
| `frontend/src/lib/testFixtures.ts` | Created | Small typed builders for courses, topics and due items, shared by three test files; not in the production bundle |
| `frontend/src/lib/today.test.ts` | Created | TC-FE-01, TC-FE-02 |
| `frontend/src/lib/notifications.test.ts` | Created | TC-FE-03 |
| `frontend/src/lib/dates.test.ts` | Created | TC-FE-04 |
| `frontend/src/lib/courses.test.ts` | Created | TC-FE-05 |
| `frontend/src/lib/typing.test.ts` | Created | TC-FE-06 |
| `docs/testing/test_execution_report.md` | Created | This report |

Both `package*.json` files already had uncommitted edits before this work, so `git diff` on them shows more than the Vitest change. `npm run build` also refreshed the git-ignored `frontend/dist/`.

## 4. SOLID Compliance Self-Check

- **S:** Each test performs one action and checks one rule, so a failure names that rule. One test file per helper module. Where several fields are checked together, they are one result (a plan, a notice, a date's two wordings).
- **O:** Boundaries, titles, languages, tones and keys are `it.each` tables. A new case is a new row.
- **L:** No frontend protocol has several implementations, so there is no contract suite to write. The fixtures are typed against the generated API schema, so they cannot drift from the real shape without failing the build. The keyboard event stub is the exception: it is cast to React's type.
- **I:** The keyboard stub has only the fields `keyFeedback` reads. `urgentCount` gets bare notices. No React rendering, jsdom or `App` state.
- **D:** `today` is passed explicitly to every date helper that accepts it. `./sound` is mocked, so `AudioContext` is never reached. No network, sleeps or DOM. `buildNotices` accepts no `today`, so its tests pin `Date` instead (§5.1).

## 5. Issues, Edge Cases, or Deviations

**Production bugs:** none found.

1. **`buildNotices` reads the real clock (DIP gap).** It calls `formatWhen(day)` without `today` and has no parameter for it. `notifications.test.ts` therefore fixes `Date` at 2026-12-01 with Vitest's fake clock (`Date` only). Recommended: add an optional `today` parameter, as in `dates.ts`, and drop the fake clock.
2. **TC-S-08 is only partly covered.** The catalog's example has a tab and repeated spaces (`"  cs \t 203 "`), but the only check in `test_solid_unit.py` joins with `" fuv "` and `" cs 203 "`, inside the TC-D-03 test. Recommended: give it its own parameterized test. Left alone because the backend suite was supplied as the reference.
3. **Vitest 4.1.12, not the latest 5.1.2.** Vitest 5 declares Node `^22.12 || ^24 || >=26`, which leaves out the installed Node 25.9. Vitest 4.1.12 supports Node 25 and Vite 8. Vite and TypeScript were not changed, and no Vitest config or `tsconfig` change was needed. Move to Vitest 5 together with a Node 24 or 26 install.
4. **npm audit reports 5 high-severity findings, all there before Vitest.** They come from `firebase` 13.2.0 (through `@grpc/grpc-js` and Firestore) and `websocket-driver`. npm's fix for the first is `firebase` 13.5.0. Not changed here; worth its own task with a sign-in check.
5. **Cases added beyond the plan:** 19/20/21 due reviews, calendar days across a year end, leap day and clock changes, the exact 17:00 UTC Vietnam midnight, a `generalReview` course without such a topic, and modifiers with Backspace.
6. **Documents now out of date:** guideline §5.2 still says the frontend has no test runner, and `CLAUDE.md` does not list `npm test`. Both were left for their owners to update.
