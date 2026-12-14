# Software Design Principles

Collected on 2026-12-07 from the Collaborative Exam Revision Platform (SnowLearning) so they can be reused in another project. Each principle says what to do, then how this project did it, with the source in brackets. The examples come from this project; the principles do not depend on it.

Sources: `CLAUDE.md`, `docs/planning/decisions.md` (D-numbers), `docs/design/architecture.md`, `docs/planning/feasibility_report.md` §2–3, `docs/review/README.md` and `docs/code_review/` (class code review, 2026-11-27), `.claude/skills/two-axis-review/SKILL.md`, `docs/handoff/PROJECT_DELEGATE.md`.

---

## 1. Process and scope

### 1.1 Keep a decisions log as the source of truth
- Give every design decision a number, a date and one table row. Newest at the bottom.
- A new decision **amends** or **replaces** an older one and names it ("amends D55", "replaces D16"). Don't edit old rows silently.
- The log overrides the original spec wherever they conflict. Keep a list of **open questions**, and check it before building anything they touch.
- Refer to decision numbers in code comments, tests, commits and docs (`# shown as graded, scheduled as Not quite (D58, D67)`).
- *Source:* `decisions.md`, `CLAUDE.md` "Key Decisions".

### 1.2 Build in thin vertical slices
- Start with a walking skeleton (backend, test database, frontend, health check all wired up). Then add one feature at a time, each going through every layer: database → module → route → screen.
- Each slice ships only what that feature needs. For example, the items slice had no editing screens for courses or topics (D45).
- Get the hard-to-change foundations in from the first slice, even if a stub stands in for them. All learner data was keyed by user ID from the items slice onwards, with a development stub user until real auth arrived; the auth slice then replaced only the stub (D41).
- *Source:* git history, `CLAUDE.md` Project Status, D35, D41, D45.

### 1.3 Scope with MoSCoW, and write down what is committed
- Split features into **committed** and **only if time allows**. Open questions about optional features must not block committed ones (D35).
- Cut scope that was sized for a larger team (D27).
- *Source:* `feasibility_report.md` §3, D35–D37.

### 1.4 Local first; defer paid infrastructure
- Develop locally in containers at $0. Don't provision cloud databases while the schema still changes daily (CLAUDE.md "Development Phases").
- Prefer managed or serverless services that scale to zero when you deploy (Cloud Run with `min-instances 0`).
- Keep the deployed image light. Avoid heavy imports that slow cold starts, and solve the problem with a tool you already have, such as pgvector nearest-neighbour queries instead of scikit-learn (D18, D62: `google-auth` instead of `firebase-admin`).

### 1.5 Keep prototypes separate from the real app
- A throwaway prototype (mock data, `localStorage`) answers UX questions. It is not the start of the real app, and values in it are not decisions.
- A designer's reference prototype is ported one screen at a time, only once that screen's backend slice exists, and none of its shortcuts (e.g. calling an LLM from the browser) are reused.
- *Source:* `CLAUDE.md` Documents and Design.

### 1.6 Document as you go (bus factor 1)
- With one developer, write decisions, architecture, diagrams and API contracts while you work, not at the end (`feasibility_report.md` §2.2).
- Keep an as-built architecture doc that marks planned parts as planned (dashed borders, a "Status" column).
- Generate diagrams from a script and edit the script, never the SVG (`diagrams/draw_architecture.py`).
- Keep a handoff file and an agent-instructions file (`CLAUDE.md`), so a new session or machine can pick up the work.

---

## 2. Architecture

### 2.1 Choose the number of tiers from the requirements
List what the architecture must satisfy first (privacy, secrets, trusted results, shared data, change, team size, cost). Then compare the options (`architecture.md` "Why these choices"):
- **One tier** (all in the browser): no shared data, and nowhere safe for secrets.
- **Two tiers** (browser → database or backend-as-a-service): the rules end up in the client or in database security rules, so users can read raw data or fake results.
- **Three tiers** (browser → application server → database): **chosen.** Rules and secrets stay where users can't touch them, and each tier can change on its own.

A **tier** is physical (where code runs). A **layer** is logical (a group of code with one job). Decide tiers first, then layers.

### 2.2 Modular monolith: thin layers on top, feature modules underneath
- **Layers** cut horizontally by technical job: Presentation → API → Domain modules → Shared infrastructure, with Adapters to the outside world.
- **Modules** cut vertically by feature (Courses & Content, Review Engine, Question Generator, …). **The vertical cut is the strong one.**
- One service and one backend language for a small team (D18).

| Layer | Job | Knows nothing about |
|---|---|---|
| Presentation | Draws screens; typed client generated from the API spec | Business rules, the database, external APIs |
| API | Routes, request/response models, current user, which adapter to use; calls one module function, commits, maps errors to HTTP | Business rules, SQL on module tables |
| Domain modules | Business rules and the module's own tables | HTTP, which vendor is used, other modules' tables |
| Shared infrastructure | DB engine/session, ORM base, settings | Any feature |
| Adapters | Talk to the outside world behind a protocol | Why they are being asked |

### 2.3 Deep modules (Ousterhout)
Each module has a **small, simple interface that hides a lot of complexity**. The Review Engine exposes `due_items`, `grade_answer` and `schedule_next_review`, and hides answer normalisation, SM-2 numbers and the time-zone calendar (`feasibility_report.md` §2.1, `architecture.md` "Module view").

### 2.4 The one-or-two-modules rule (professor's advice, D52)
- A feature change should mean editing **one or two modules, not many**.
- **Each module owns its tables.** Only that module reads or writes them. Other modules call its interface.
- **If a routine change would touch three or more modules, the boundary is wrong.** Rethink it before writing code.
- With one developer, module boundaries are there for maintainability, not for dividing work (D27).

### 2.5 An explicit public interface per module
- A module's interface is its `__init__.py`, which re-exports names with `__all__`. Callers write `from app.modules import courses` and call `courses.get_set_item(...)`. They never import `courses.models` or `courses.service`.
- Domain errors are part of the interface (`courses.ItemNotInSet`, `review.ItemNotDue`).
- Tables that belong to no feature have one clear owner. The `users` table belongs to the API layer.
- Boundaries are **rules, not walls**. A tool such as `import-linter` could enforce them (`architecture.md` "Trade-offs").

### 2.6 Know your dependency direction; settle the hub first
- Map every call between modules. The module everyone depends on (here Courses & Content, which calls no other module) must settle its interface first.
- Batch jobs that own no tables store their output through the hub's interface (`courses.add_slide_items`).

### 2.7 Keep only the layers that pay for themselves
The first plan had four strict layers with a repository layer. Building the first slices dropped the repository layer (`architecture.md` Step 2):
- A shared repository layer puts every module's queries in one place, which works **against** per-module table ownership.
- The ORM is already an abstraction over SQL, and the database choice is fixed. A repository would mostly forward calls.
- Without it, a feature touches one module plus its route, instead of module, repository and route.

**Kept:** the API layer as the only way in (sign-in changed only `get_current_user`, and no route can forget the check), and the external service behind a protocol.

### 2.8 Put what varies behind a protocol the module defines (dependency inversion)
- The parts that really change (the LLM vendor, the model, free vs paid tier) sit behind protocols **defined by the module** (`review.Grader`, `generator.ItemGenerator`). The outer code supplies the implementation.
- The API layer picks the implementation through dependency injection (`get_grader` returns `GeminiGrader`, or `NoGrader` when no key is set). Tests pass fakes.
- Changing model or provider then touches one adapter and its settings (`architecture.md`, review finding #3).
- Model names and tunable limits are **settings or constants**, not literals in the logic (D39, D40, D44).

### 2.9 Write down the trade-offs you accept
Next to the design, record each cost you accept and why it's acceptable: network round trips, direct dependence on the ORM, more parts to deploy, boundaries enforced only by convention (`architecture.md` "Trade-offs we accept", "Risks").

---

## 3. Code conventions

### 3.1 One request is one transaction
- Module service functions take a `Session` plus plain values, and **never commit**. They may `flush()` to get IDs.
- The route calls one service function, then `session.commit()`. If the call raises, nothing is saved.
- Dependencies don't commit either. The review found one that did, and logged it as a deviation (`docs/review/README.md` appendix).

### 3.2 Keep rules out of routes and frameworks
- A route validates, gets the user, calls one module function, commits and maps errors. That's all.
- Because module functions take a session and plain values, the same rule runs from a route, a batch job or a test.
- A module never imports from the API layer. It receives the user ID, the session and any adapter as arguments.

### 3.3 Domain errors are exceptions; the edge maps them
Modules raise named exceptions. Routes map them to HTTP codes (404, 409). Inside a module, an outside failure becomes a domain exception (`GraderUnavailable`) and never fails the request.

### 3.4 Pure functions for the core rules
Scheduling (`review/sm2.py`), normalisation (`grading.normalise`) and the generator's checks (`pipeline.check`) are pure functions on plain data, with their own unit tests. The review also suggested pulling an inline policy out into a pure `_decide_verdict` function (finding #5, a judgement call).

### 3.5 Generated types across the boundary
Frontend API types are generated from the backend's OpenAPI spec (`npm run gen:api`) and committed. Regenerate them after any route or model change. The frontend holds no business rules.

### 3.6 Configuration refuses unsafe states
Settings default to `production`, and in production they refuse to start with the dev stub user, the auth emulator, or a missing project ID. A request without a token acts as a stub user only in development; a bad token is always 401 (D62).

### 3.7 Intention-revealing names
After the professor's feedback, `submit_answer` and `record_outcome` were renamed `grade_answer` and `schedule_next_review`, names that say what each step does (`CLAUDE.md` Documents). If no honest name comes to mind, the design is murky (Mysterious Name smell).

### 3.8 Migrations by hand
Write schema changes as Alembic migrations by hand, one file per change (`<rev>_<slug>.py`).

---

## 4. Domain modelling

### 4.1 Unify near-identical concepts
Vocabulary cards and exam questions share one `RevisionItem` model. `format` is a stored label with **no difference in behaviour**. Don't split them into separate subsystems; it removes about half the backend code (`feasibility_report.md` §3, D45). Make the one exception explicit 
and bounded (D70: ungraded tap steps, only in learn sessions).

### 4.2 Split operations where the user can still change their mind
Grading (`POST /reviews`) and scheduling (`POST /reviews/{id}/outcome`) are two requests. The schedule changes only when the learner presses a button. So an override ("I was right") never has to undo an update, and a learner who leaves after the verdict leaves the schedule untouched (D23, D32, `architecture.md`).

### 4.3 Log attempts with before/after state; ignore incomplete rows
One log row per attempt, created at the first step and completed at the second, holding the inputs, how the result was reached and the state before and after. Incomplete rows are ignored (D50). The review noted the log should store everything needed to replay the schedule (finding #6: `repetitions_before` is missing).

### 4.4 Make implicit rules explicit and single-sourced
- Write the order of checks down (blank → exact match → grader → peeked adjustment; D59, D30, D67). The review found that order was written nowhere.
- Shared defaults (`sm2.NEW_ITEM`) should come from one helper, not copies (finding #6, Duplicated Code).
- Pick one clear rule for time ("due" by calendar date in one fixed time zone, D48).
- A label that only displays something stays display-only ("Mastered = interval ≥ 21 days", no effect on scheduling, D44).

---

## 5. Resilience and external services

### 5.1 Timeout, no retry, graceful fallback
An external call gets a fixed timeout (8 s) and no automatic retry. On a timeout, quota error or unusable response, the app falls back to a degraded but working path (the learner marks their own answer), and the fallback is logged (D31, D40). Rate limits then turn overload into degraded service, not a bill (D65).

### 5.2 A cheap deterministic check before the expensive call
An exact match after normalising means Correct without calling the LLM. A mismatch **only** means "ask the LLM", never "wrong". No fuzzy threshold (D30).

### 5.3 Keep batch work off the request path
Content generation is a CLI batch job, run by hand, that owns no tables. Heavy dependencies (PDF parsing, OCR) are used only by the batch job, not the web server (D54, `architecture.md` "Batch path").

### 5.4 Validate generated content mechanically, then by a person
- Every generated item must cite its source, and an automatic check rejects it if the quote isn't on the cited page (D9).
- Generation writes **files only**. A person reviews them and deletes bad items, then a separate `load` step stores them. `recheck` re-runs the checks without calling the LLM again.
- Failing entries stay in the file with a `problem` note, so they can be fixed or deleted (D64).
- Keep a labelled set of cases and a script that runs the real model against them after any prompt or model change (`scripts/grader_check.py`).

### 5.5 Gate external use on recorded approval
The generator refuses to send a course's material to the LLM unless that course's manifest names the decision that approved it (`NotApprovedForGemini`, D28, D53, D57).

---

## 6. Privacy and security by structure

- **Rules run on the server**, where users can't touch them. The browser sends only the raw input and the button pressed (`architecture.md` need 1, 3).
- **Privacy through ownership.** Only the module that owns sensitive data (mastery state) can read it. A future feature gets aggregates through an interface, never by reading the table (D4, D52, `architecture.md` Step 3).
- **Never return what isn't needed.** Student IDs and emails are stored but never returned by any endpoint (D43, D62).
- **Send third parties as little as possible.** Only the typed answer, question, target and quote go to the LLM, with no names, emails or IDs. Users are told before they sign in (D65).
- **Secrets stay server-side**: `.env` locally, a secret manager when deployed.
- **Store data for a stated purpose only.** The student ID is used only to count participants, never for access (D43).

---

## 7. Testing

- A **separate test database**, created and migrated automatically. **Each test runs in a transaction that is rolled back.**
- **Tests never call real external services.** The test client installs a no-op adapter, and tests that need a result install a fake through dependency overrides (`use_grader`, `app.dependency_overrides[get_token_verifier]`).
- Test **cross-user isolation** with at least two users (the `signed_in` fixture).
- Shared helpers for common setup (`tests/joining.py`).
- Name tests after the behaviour and decision they cover (`test_peeking_at_a_reviewed_item_shows_correct_but_counts_as_not_quite`).
- When content and its rules are checked in code, add a test that keeps them in step (manifest topic names must match the seed).

---

## 8. Code review

### 8.1 Review on two axes and keep them apart
- **Standards:** does the code follow the repo's documented rules (agent-instructions file, decisions log)?
- **Spec:** does it do what the decision, use case or issue asked? Is anything missing, unrequested (scope creep), or implemented wrongly?
- Report the two separately and don't rank across them, so one axis can't hide the other (`two-axis-review/SKILL.md`).

### 8.2 Code-smell baseline (Fowler, *Refactoring* ch. 3)
Always a judgement call ("possible Feature Envy"), never a hard violation. A documented repo standard overrides it. Skip anything tooling already enforces.

| Smell | What it is | Fix |
|---|---|---|
| Mysterious Name | Name doesn't reveal what it does or holds | Rename; if no honest name, the design is murky |
| Duplicated Code | Same logic shape in more than one place | Extract and call it from both |
| Feature Envy | Method uses another object's data more than its own | Move it to that data |
| Data Clumps | Same fields or params keep travelling together | Bundle them into one type |
| Primitive Obsession | A string or primitive stands in for a domain concept | Give it its own small type |
| Repeated Switches | Same if-cascade on the same type in several places | Polymorphism, or one shared map |
| Shotgun Surgery | One change forces scattered edits | Gather what changes together |
| Divergent Change | One module edited for unrelated reasons | Split by reason to change |
| Speculative Generality | Hooks or abstractions for needs the spec doesn't have | Delete; inline until a real need shows |
| Message Chains | Long `a.b().c().d()` navigation | Hide the walk behind one method |
| Middle Man | Mostly delegates onward | Call the real target directly |
| Refused Bequest | Subclass ignores most of what it inherits | Use composition |

### 8.3 Record findings with their outcome
For each finding, record the lines, axis, severity (conforms / minor / judgement call / accepted / resolved) and a follow-up checklist. A resolved spec finding becomes a new decision (finding #2 → D67). An accepted risk names the decision that accepts it (finding #3 → D65).

### 8.4 Findings from this project worth carrying over
- Don't hold a DB transaction open while waiting on a slow external call. It ties up a pooled connection; read, then call with no transaction open, then write (finding #4).
- A database cascade from one module's table into another module's tables crosses the ownership boundary (appendix).
- One choice spread across two fields (`result` + `i_was_right`) is a possible Data Clump (appendix).
- Code guarding against cases that can't happen yet is Speculative Generality (appendix).

---

## 9. Checklist for a new project

1. Start `decisions.md` (numbered, dated, amend/replace links, open questions) before writing code.
2. List the architecture's needs, then choose tiers, then layers and modules. Write down the rejected options and the accepted trade-offs.
3. Define modules as deep modules. Give each one its tables, a public interface file and its domain errors.
4. Adopt the rule: a routine change touches one or two modules; three or more means rethink the boundary.
5. Put every external service behind a protocol the module defines, injected at the edge, with a fake for tests and a timeout plus fallback in production.
6. Services take a session and don't commit; routes commit; errors are mapped at the edge.
7. Keep core rules as pure functions with unit tests. Use a separate test database with a rollback per test, and never call real services in tests.
8. Generate frontend types from the API spec.
9. Make settings fail closed in production.
10. Build a walking skeleton, then thin vertical slices. Scope with MoSCoW.
11. Keep the docs as-built, generate diagrams from scripts, and keep an agent-instructions file and a handoff file.
12. Review on two axes (standards and spec), with the smell baseline as judgement calls, and record each finding's outcome.
