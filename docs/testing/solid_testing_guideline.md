# SnowLearning — SOLID Unit Testing Guideline & Test Case Catalog

**Author Role:** Senior Testing / QA Engineer  
**Target System:** SnowLearning (Collaborative Exam Revision Platform — FastAPI Backend + React/TypeScript Frontend)  
**Aligned With:** `docs/design/architecture.md`, `docs/design/design_principles.md`, `docs/planning/decisions.md` (D1–D86)

---

## 1. Purpose & Testing Philosophy

Unit tests are **executable design feedback**. When code respects the **SOLID** principles, unit tests are fast (milliseconds), deterministic (no real network, LLM, or wall clock), and resilient to refactoring. When a unit is hard to test in isolation, that friction usually signals a SOLID violation (e.g., hidden global state, fat interfaces, or concrete vendor coupling).

This guideline defines:
1. **How each SOLID principle governs unit test design** in SnowLearning.
2. **Concrete testing rules and patterns** for both the FastAPI backend and the React/TypeScript frontend.
3. **A traceable Test Case Catalog** (`TC-S-*`, `TC-O-*`, `TC-L-*`, `TC-I-*`, `TC-D-*`) mapped directly to SnowLearning's modules.

---

## 2. Applying SOLID to Unit Testing in SnowLearning

### S — Single Responsibility Principle (SRP)
> *A unit should have one reason to change — and a unit test should have one reason to fail.*

* **Rule for Test Authors:**
  * Test **one behavior or invariant per test function**. Avoid "kitchen sink" tests that assert joining, grading, SM-2 math, and UI formatting all at once.
  * Separate **pure logic tests** (zero DB, zero HTTP, zero mocks) from **service/database slice tests** (rolled-back PostgreSQL transaction) and **route tests** (`TestClient`).
* **SnowLearning SRP Seams:**
  * `backend/app/modules/review/sm2.py` — pure scheduling math & memory-level bucketing.
  * `backend/app/modules/review/grading.py` — pure answer normalisation, exact-match, and unordered list-match.
  * `backend/app/modules/pool/clustering.py` — pure text normalisation, stemming, Jaccard similarity, and union-find clustering.
  * `backend/app/modules/generator/pipeline.py` — pure candidate validation (`rejection_reason`, `quote_problem`, `aid_problem`, `check`).
  * `backend/app/config.py` — fail-closed `Settings` environment validation.
  * `frontend/src/lib/` — pure session planner (`today.ts`), notification builder (`notifications.ts`), date formatting (`dates.ts`), and course lookup helpers (`courses.ts`).
* **Testability Observations (QA Refactor Watchlist):**
  * `review/service.py` (`grade_answer` and `schedule_next_review`) currently mixes verdict-priority policy (blank → exact → grader → peeked) and button-validation policy with SQLAlchemy persistence. Keep pure policy assertions distinct from DB persistence assertions, and consider extracting `_decide_verdict` and `_validate_outcome` as pure helpers if branching grows.
  * `courses.add_personal_item` stamps `learner_items.added_at` via database `func.now()` rather than an injected clock, so service tests injecting `today` into `review.grade_answer` must pick a date `>=` the database's current UTC+7 date (or inject `added_at` if past-date replay tests are needed).
  * `Settings` (`pydantic-settings`) reads `os.environ` by default when fields are omitted; unit tests verifying fail-closed production guards must pass explicit values for `auth_stub_uid`, `firebase_auth_emulator_host`, and `firebase_project_id` so the test never inherits `conftest.py`'s `AUTH_STUB_UID=test-user`.

---

### O — Open/Closed Principle (OCP)
> *Software entities should be open for extension, closed for modification — and test suites should verify extensibility without rewriting core tests.*

* **Rule for Test Authors:**
  * Drive rule matrices with **parameterized tests** (`@pytest.mark.parametrize` / Vitest `it.each`) so adding a new outcome, language, format, or retry status means adding one table row, not duplicating test logic.
  * Verify that **new strategy implementations** (e.g., a new `Grader` model/provider, a new `TokenVerifier`, or a new `ItemGenerator`) integrate cleanly into existing orchestrators without modifying the orchestrator.
* **SnowLearning OCP Seams:**
  * `review.service.grade_answer(..., grader=...)` works with any future `Grader` (Vertex AI, local model, rubric grader) without changing a line of `review/service.py`.
  * `generator.pipeline.check(candidates, request)` validates candidates regardless of whether Gemini, Claude, or a human authored them (`Candidate.model`).
  * `sm2.MEMORY_LEVEL_MIN_INTERVALS` and `review.service._QUALITY_FOR_BUTTON` table-drive levels and quality mappings.

---

### L — Liskov Substitution Principle (LSP)
> *Any concrete implementation of a protocol must honor the exact contract expected by its callers.*

* **Rule for Test Authors:**
  * Write **Protocol Contract Test Suites**: a shared set of tests parameterized over every concrete implementation of a protocol (including test fakes!).
  * Never let a concrete adapter weaken preconditions, strengthen postconditions, or leak vendor-specific exceptions across the boundary.
* **SnowLearning LSP Contracts to Enforce:**
  1. **`review.Grader` Protocol** (`NoGrader`, `GeminiGrader`, test fakes):
     * Must return `GraderVerdict(correct: bool, reason: str, model: str | None)` where `reason.strip()` is non-empty, **OR** raise `GraderUnavailable`.
     * Must **never** leak `TimeoutError`, `APIError`, `ValidationError`, or raw SDK exceptions to `review.service`.
  2. **`api.auth.TokenVerifier` Protocol** (`FirebaseTokenVerifier`, `EmulatorTokenVerifier`, test fakes):
     * Must return `Identity(uid, email)` for valid claims, **OR** raise `InvalidToken` / `AuthUnavailable`.
     * Every implementation must enforce the same Firebase claim invariants (`aud`, `iss`, non-empty `sub` ≤ 128 chars, numeric `exp`/`iat`/`auth_time`, `CLOCK_SKEW_SECONDS = 10` bounds).
  3. **`generator.ItemGenerator` Protocol** (`GeminiGenerator`, test fakes):
     * Must expose `model_name: str` and return `list[Candidate]` or raise `GeneratorUnavailable`.

---

### I — Interface Segregation Principle (ISP)
> *No client — and no unit test — should be forced to depend on methods or fields it does not use.*

* **Rule for Test Authors:**
  * Pass **minimal stubs/tuples** instead of constructing heavy ORM graphs when testing pure algorithms.
  * Keep test fixtures small and focused (avoid a single mega-fixture that seeds 5 courses, 10 users, and 200 items when a test only needs one `SetItem` or two strings).
  * Enforce SnowLearning's **module boundary rule (D52)**: tests for `pool` or `review` must call public module interfaces (`from app.modules import courses, review, pool`), not poke internal tables across modules.
* **SnowLearning ISP Seams:**
  * `pool.clustering.cluster(items, question=..., topic=...)` accepts any generic `Sequence[T]` with two small extractor callables — unit tests pass lightweight `(topic, text)` tuples instead of database `RevisionItem` models.
  * `GeminiGrader.__init__` accepts narrow callables (`clock: Callable[[], float]`, `sleep: Callable[[float], None]`) and a duck-typed `client` needing only `.models.generate_content(...)`.
  * `courses.SetItem` and `review.reviewed_learner_items(...)` expose narrow DTOs/ID sets so `pool` never sees mastery scores or student IDs (Privacy by ISP, D4 & D43).

---

### D — Dependency Inversion Principle (DIP)
> *High-level logic and tests must depend on abstractions, never on volatile concretions (network, LLM, clock, env).*

* **Rule for Test Authors:**
  * **Zero real external calls in unit tests**: never hit Gemini, Google's x509 cert URL, Firebase Auth, or real `time.sleep`.
  * Always inject deterministic dependencies:
    * **Time:** pass `today: date` to `due_items`, `upcoming_reviews`, `grade_answer`, `schedule_next_review`; inject `clock` into `GeminiGrader` and `FirebaseTokenVerifier` / `EmulatorTokenVerifier`.
    * **External APIs:** inject fake `Grader`, fake `TokenVerifier` (`app.dependency_overrides[get_token_verifier]`), fake `CertsFetcher`, fake `client`.
    * **Database:** use the rolled-back `session` fixture (`revision_test` DB) for service/integration slices; keep pure unit tests completely DB-free.
  * Never mutate global `os.environ` or module singletons when a constructor parameter works (e.g., instantiate `Settings(database_url=..., app_env=...)` directly).

---

## 3. Test Pyramid & Layer Strategy

| Layer | Scope | Dependencies | Speed Target | Where |
| :--- | :--- | :--- | :--- | :--- |
| **1. Pure Unit Tests** | SM-2, exact/list grading, clustering, generator checks, config guards, frontend `src/lib/*` | None (pure memory) | < 5 ms / test | `backend/tests/test_solid_unit.py`, `test_sm2_and_grading.py`, `frontend/src/lib/*.test.ts` |
| **2. Protocol Contract Tests (LSP)** | `Grader`, `TokenVerifier`, `ItemGenerator` | Fake clients, fake clocks, throwaway RSA keys | < 20 ms / test | `backend/tests/test_solid_unit.py`, `test_gemini_grader.py`, `test_auth.py` |
| **3. Service & API Slice Tests** | Module services + FastAPI routes + SQLAlchemy queries | Rolled-back `revision_test` Postgres, `NoGrader` / `FakeGrader` | < 100 ms / test | `backend/tests/test_reviews.py`, `test_pool.py`, `test_items.py`, `test_joining.py`, etc. |
| **4. Real-LLM Regression Eval** | Prompt/model accuracy checks | Real Gemini (manual, opt-in) | Seconds | `backend/scripts/grader_check.py` |

---

## 4. Engineering Standards for Writing Unit Tests

1. **AAA Structure (Arrange – Act – Assert):** Visually separate setup, single action, and focused assertions.
2. **Behavior-Focused Naming:** Name tests after the domain rule and decision ID, not internal method names:
   * Good: `test_peeking_on_reviewed_item_forces_peeked_source_and_blocks_rating_d58_d67`
   * Bad: `test_grade_answer_case_3`
3. **Test Design Techniques Required:**
   * **Boundary Value Analysis (BVA):** `quality ∈ {1, 2, 3, 4, 5, 6}`, `MIN_EASE_FACTOR = 1.3`, `memory_level` edges (`0, 1, 2, 3, 6, 7, 20, 21, 59, 60`), `CLOCK_SKEW_SECONDS = 10` (`-10, -11, +10, +11`), `MAX_STUDENT_ID_CHARS = 40` (`0, 1, 40, 41`), `MIN_COHORT = 3` (`2 vs 3`), `MIN_RETRY_MS = 3000`, `SESSION_REVIEWS = 20`.
   * **Equivalence Partitioning (EP):** blank / exact / unordered-list / semantic-correct / semantic-wrong / grader-unavailable answers; university vs public courses; EN vs VI language.
   * **Decision Table Testing:** `(verdict_source, verdict, button, i_was_right)` matrix in `schedule_next_review`.
   * **State Transition Testing:** `New → Learned (interval=1) → Rep2 (interval=6) → Rep3 (interval*EF) → Lapse (Not quite → interval=1, rep=0, EF kept)`.
   * **Privacy & Security Invariants:** cross-user isolation (User A cannot see/modify/complete User B's items or review logs); student ID never serialized; pool never leaks author IDs or counts `< 3`; production config fails closed.
4. **Determinism & Isolation:**
   * Zero reliance on test execution order.
   * Zero reliance on local timezone (`vietnam_today()` uses fixed UTC+7; tests pass explicit `today=date(...)`).
   * Zero real sleeps (`sleep=lambda _: ...` spy).

---

## 5. Master Test Case Catalog

### 5.1 Backend Test Cases (Implemented in `backend/tests/test_solid_unit.py`)

| Test ID | SOLID | Target Unit | Technique | Scenario & Expected Outcome |
| :--- | :---: | :--- | :--- | :--- |
| **TC-S-01** | S | `review.sm2` | BVA / State | `next_schedule` rejects invalid qualities (`-1, 0, 1, 6, 99`) with `ValueError` and never mutates `NEW_ITEM` (frozen dataclass). |
| **TC-S-02** | S | `review.sm2` | BVA | Half-up rounding (`int(x + 0.5)`) on `.5` boundary intervals and monotonic interval growth across repeated `QUALITY_GOOD` / `QUALITY_EASY`. |
| **TC-S-03** | S | `review.sm2` | BVA | `memory_level` returns `1` whenever `repetitions == 0` regardless of `interval_days` (even if `interval_days >= 60`), and hits exact boundaries at `1, 2, 3, 6, 7, 20, 21, 59, 60`. |
| **TC-S-04** | S | `review.grading` | EP / BVA | `normalise` preserves Vietnamese diacritics (`"phở"` ≠ `"pho"`), normalises Unicode NFD/NFC, collapses whitespace/tabs/newlines, unifies curly quotes & Unicode dashes, strips trailing punctuation only. |
| **TC-S-05** | S | `review.grading` | EP / BVA | `is_same_list` rejects duplicate-item spoofing (`"hue, hue, hue, hue"` vs 4 distinct terms), rejects all `_ORDERED` keywords (`order, sequence, step, stages, first, then, rank, ranking`), and accepts up to `MAX_LIST_ITEM_WORDS = 4` words per term while rejecting 5-word phrases. |
| **TC-S-06** | S | `config.Settings` | Decision Table | Production `Settings` fails closed when `auth_stub_uid` is set, `firebase_auth_emulator_host` is set, or `firebase_project_id` is missing; succeeds when properly configured; `development`/`test` allow stub & emulator. |
| **TC-S-07** | S | `pool.clustering` | BVA / EP | Empty sequence returns `[]`; single item returns `[[item]]`; short questions with `< MIN_CONTENT_WORDS` (1 content word) do NOT cluster by similarity unless exact normalised match; plural stemming strips trailing `s` (`outputs` → `output`) but preserves `ss` (`class`) and ≤3-char words (`bus`). |
| **TC-S-08** | S | `courses.membership._code` | EP | Course/university code normalisation strips all internal/outer whitespace and uppercases (`"  cs \t 203 "` → `"CS203"`). |
| **TC-O-01** | O | `review.service` | Decision Table | Parameterized matrix over `(verdict_source, verdict, button, i_was_right)` confirming every legal combination succeeds and every illegal combination raises `InvalidOutcome` without mutating `ReviewState`. |
| **TC-O-02** | O | `generator.pipeline` | EP / BVA | Parameterized `aid_problem` & `rejection_reason` matrix validating `gap` blank count (`0, 1, 2`), max gap length (`200 vs 201`), gap answer word limit (`4 vs 5`), gap answer provenance (must appear in answer or quote), distinct wrong options, key term count (`4 vs 5`), and off-by-one slide page auto-correction (`cited_page`). |
| **TC-L-01** | L | `review.Grader` (all impls) | Contract | Shared LSP contract run against `NoGrader`, `GeminiGrader` (valid/malformed/error fake clients), and custom `Grader` doubles: every call either returns `GraderVerdict` with non-empty `reason` or raises `GraderUnavailable` (never raw `RuntimeError`/`TimeoutError`/`ValidationError`). |
| **TC-L-02** | L | `api.auth.TokenVerifier` (all impls) | Contract | Shared LSP contract run against both `FirebaseTokenVerifier` and `EmulatorTokenVerifier`: both return identical `Identity` for valid claims (including `CLOCK_SKEW_SECONDS = 10` edge) and both raise `InvalidToken` for wrong `aud`, wrong `iss`, missing/empty/`>128`-char `sub`, missing `exp`/`iat`/`auth_time`, expired (`now - 11`), future `iat`/`auth_time` (`now + 11`), and malformed JWTs. |
| **TC-I-01** | I | `pool.clustering.cluster` | Stub Isolation | Clusters arbitrary lightweight non-ORM structs using only narrow `question` and `topic` callables; verifies exact match clusters across topics while Jaccard similarity clusters only within the same topic, preserving deterministic first-seen group order. |
| **TC-I-02** | I | `review.GeminiGrader` | Stub Isolation | Injects minimal duck-typed client + deterministic `clock` & `sleep` callables to verify exact retry rules: retries once on `429/500/503` when remaining budget `>= MIN_RETRY_MS` (3000 ms) with `RETRY_PAUSE_S` (1.0 s) pause; does NOT retry when budget `< 3000 ms`, on non-retryable `400/403`, or on `TimeoutError`. |
| **TC-D-01** | D | `api.auth.FirebaseTokenVerifier` | Injected Clock & Fetcher | Injects fake `clock` and `fetch_certs` spy to verify cert caching (1 fetch across multiple calls before expiry), automatic refresh once `clock() >= expire_at`, and `AuthUnavailable` propagation when cert fetch fails. |
| **TC-D-02** | D | `review.service` | Injected `Grader` & `today` | Verifies short-circuit hierarchy (`blank` → `skipped`, `exact`/`same_list` → `exact_match`) invokes injected `Grader` **0 times**; non-exact calls `Grader` once; `GraderUnavailable` logs `grader_error` and falls back to `self_marked`; `peeked=True` on previously reviewed item shows verdict but forces `verdict_source="peeked"` and blocks rating; `today` injection drives deterministic due/not-due transitions. |
| **TC-D-03** | D | `review` + `courses` Privacy | Invariant / Isolation | Cross-user isolation: User B cannot grade User A's item (`ItemNotInSet`) or complete User A's `review_id` (`ReviewNotFound`); `reviewed_learner_items` returns only IDs of reviewed items and exposes zero mastery metrics. |

---

### 5.2 Frontend Unit Test Cases (Recommended Vitest Suite)

The frontend currently has no unit test runner configured in `frontend/package.json`. Because business rules stay on the server, frontend unit tests should focus strictly on **pure view-model helpers** in `frontend/src/lib/` (SRP/ISP/DIP):

| Test ID | SOLID | Target File | Scenario & Expected Outcome |
| :--- | :---: | :--- | :--- |
| **TC-FE-01** | S | `src/lib/today.ts` (`todayPlan`) | Caps `reviews` at `SESSION_REVIEWS` (20) while reporting full `reviewsDue` count (e.g., 35 due → `reviews: 20, reviewsDue: 35`). |
| **TC-FE-02** | S | `src/lib/today.ts` (`todayPlan`) | Picks the first new item with a non-null `topic_id` as `learnTopicId`; excludes `is_new` items from `reviewsDue`; returns `minutes >= 1` even when everything is empty. |
| **TC-FE-03** | S / O | `src/lib/notifications.ts` (`buildNotices`, `urgentCount`) | Separates due reviews (`tone: 'due'`) from new cards (`tone: 'learn'`), formats course breakdown largest-count first (`"HSK1 · 12, CS203 · 3"`), slices upcoming days to `days` (default 3), returns `'quiet'` notice when empty, and `urgentCount` counts only `'due'` and `'learn'`. |
| **TC-FE-04** | D | `src/lib/dates.ts` (`diffDays`, `formatDue`, `formatWhen`) | Uses the built-in optional `today` parameter (DIP) to test boundaries (`delta <= 0 → "Today"`, `1 → "Tomorrow"`, `2–14 → "in N days"`, `>= 15 → "Dec 3" / "on Dec 3"`) deterministically across timezones. |
| **TC-FE-05** | S | `src/lib/courses.ts` (`placesByTopic`, `placeLabel`) | Maps every topic ID to its parent course and formats `"<course_code> · <topic_name>"`; gracefully handles missing/unjoined topic IDs. |
| **TC-FE-06** | I | `src/lib/typing.ts` (`keyFeedback`) | Triggers sound + CSS pulse only on printable single characters, `Backspace`, and IME `Process`; ignores `Enter`, `Escape`, and `Ctrl`/`Cmd`/`Alt` shortcuts using a minimal keyboard-event stub. |
| **TC-FE-07** | S | `src/lib/focus.ts` (`startRound`, `startBreak`, `tick`, `pause`, `resume`, `addProgress`) | Runs 25 minutes of learning and a 5-minute break, each ending exactly on time and then waiting for the learner; keeps the time left while paused; counts cards per round (D87). |
| **TC-FE-08** | S | `src/lib/focus.ts` (`restore`, `formatClock`, `progressLabel`) | Restores a saved timer and catches up with time passed; reads anything unreadable as no timer; words the clock and the round's progress. |

**Minimal Vitest Setup (when ready to enable frontend unit tests):**
```bash
cd frontend
npm install -D vitest
# Add "test": "vitest run" to package.json scripts
```

---

## 6. Running & Maintaining the Test Suite

```bash
# Run only the SOLID unit test suite (fast)
docker compose exec backend pytest -q tests/test_solid_unit.py

# Run the entire backend test suite
docker compose exec backend pytest -q

# Lint tests and production code
docker compose exec backend ruff check .

# Optional: run real Gemini grading accuracy suite after prompt/model changes
docker compose exec -e PYTHONPATH=/app backend python scripts/grader_check.py
```

### Pre-Commit QA Checklist
- [ ] Every new pure rule has DB-free unit tests (SRP).
- [ ] Every new implementation of `Grader`, `TokenVerifier`, or `ItemGenerator` is added to its LSP contract suite.
- [ ] No unit test makes real network/LLM calls or calls real `time.sleep` (DIP).
- [ ] Boundary values and privacy invariants (no student ID leak, no cross-user access, pool `MIN_COHORT >= 3`) are verified.
- [ ] `pytest -q` and `ruff check .` both pass cleanly.
