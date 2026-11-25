# Software Architecture

![Architecture sketch of the Revision Platform](diagrams/architecture.svg)

Reading the sketch:

- Large shaded box: where a group of code runs (the learner's browser, the backend container).
- White box: a layer, or a module inside the backend.
- Dashed border: planned, not built yet. Everything with a solid border exists in the code today.
- Solid arrow: a request or data moving in that direction. Dashed arrow: a planned connection.

This document describes the code **as built on 2026-11-23**, and marks what is still planned. Status by slice: personal items, the review loop (SM-2 and review log), starting a topic, the Question Generator, the Gemini grader (on the development free-tier key) and Google sign-in (against the Firebase Auth Emulator locally, D62) are built; joining a course, the community pool, and the Google Cloud deployment are not (see `CLAUDE.md`, "Project Status").

## Architectural style

**Three tiers; inside the backend, a modular monolith: thin layers on top, feature modules that own their data underneath.**

The backend is cut in two directions:

- **Layers** cut it horizontally, by technical job: the API layer receives HTTP, the modules hold the rules.
- **Modules** cut it vertically, by feature: Courses & Content, Review Engine, Question Generator, and (planned) Community Pool. Each module owns its tables and is reached only through a small interface (D52).

The vertical cut is the strong one. Each module contains its own rules, its own ORM models and its own queries; there is no separate repository layer. The parts that really vary, namely the LLM calls, sit behind protocols that the module defines and the outer code supplies.

### Layers

| Layer | Where in the code | Job | Knows nothing about |
|---|---|---|---|
| **Presentation** | `frontend/src/` (React 19, Vite) | Draws the screens and sends requests through a typed client generated from the OpenAPI spec | Business rules, the database, Gemini |
| **API** | `backend/app/api/` | Routes under `/api`, request and response models, the current user (`get_current_user`), the grader to use (`get_grader`). Calls one module function, commits the session, maps domain errors to HTTP codes. Owns the `users` table. | Business rules, SQL on module tables |
| **Domain modules** | `backend/app/modules/{courses,review,generator,pool}/` | The business rules (set membership, exact match, SM-2, due dates, the quote check) and the module's own tables | HTTP, which LLM is used, other modules' tables |
| **Shared infrastructure** | `backend/app/infra/db.py`, `backend/app/config.py` | The database engine and session, the ORM base class, settings from the environment | Any feature |
| **Adapters** | `review.Grader` implementations, `generator/gemini.py`, `generator/extract.py` | Talk to the outside world (Gemini, PDF files, OCR) behind a protocol | Why they are being asked |

Below sit the data stores and external services: PostgreSQL with pgvector, the slides folder, and the Gemini API. Firebase Authentication runs as its local emulator; the real project, Cloud Storage, Secret Manager and Vertex AI come with deployment.

Rules that hold today:

- The frontend never talks to the database or to Gemini.
- A route calls a module's public interface and never queries a module's tables.
- A module never imports from `app.api`. It receives the user ID, the session and the grader as arguments.
- Module service functions do not commit; the route commits after the call succeeds, so one request is one transaction.

### Modules

| Module | Feature area | Status |
|---|---|---|
| **Courses & Content** | Courses, topics, revision items (one model for every format, D45), each learner's set (`learner_items`) | Built: personal items, slide items loaded by the generator, starting a topic (D47), studying a topic (D63) with learning journeys and per-learner journey progress (D64). Planned: join course. |
| **Review Engine** | Due list, grading (exact match, then the grader), SM-2 scheduling, review log | Built; `GeminiGrader` grades non-exact answers when a Gemini key is set, and `NoGrader` (self-marking, D31) is used without one |
| **Question Generator** | Turns course slides and review material into cited items (batch job, D54) | Built: extract, generate, recheck, load for CS203 and CS311 |
| **Community Pool** | Give-to-get sharing, clustering, ranking by gaps (D1–D7) | Empty placeholder; only if time allows (D35) |

Two rules apply (D52):

- **Modules call each other only through their interfaces.** A module's interface is its `__init__.py`; callers write `from app.modules import courses` and use `courses.get_set_item(...)`, never `courses.models` or `courses.service`.
- **A module reads and writes only its own tables.** Only the Review Engine touches `review_states` and `review_log`, so no other module can see how well a learner is doing (D4).

## Main components

| Component | Responsibility | Status |
|---|---|---|
| **React SPA** | Home (due count, one card per course), Review (due list grouped by course topic; recall, verdict, Hard / Good / Easy) and Items (personal items, with a course and topic picker) screens. Holds no business rules. Types come from the backend's OpenAPI spec (`npm run gen:api`). | Built; runs on the Vite dev server. Courses & topics, Write first and Community pool screens are planned. |
| **API layer** | REST routes `/api/health`, `/api/courses`, `/api/topics/{id}/start`, `/api/topics/{id}/study`, `/api/topics/{id}/journey` (+ `/progress`), `/api/items`, `/api/reviews/due`, `/api/reviews`, `/api/reviews/{id}/outcome`; validation; the current user; the grader dependency. | Built. `get_current_user` verifies the Firebase ID token (`app/api/auth.py`, D62) and creates the `users` row on first sign-in; a request without a token acts as the development stub user `AUTH_STUB_UID` if set, else gets 401. |
| **Courses & Content** | `courses`, `topics`, `revision_items`, `learner_items`, `learner_topics`, `topic_journeys`, `journey_progress`. Lists courses and topics; every course ends with a General Review topic. Adds personal items under a course topic or General Review (D56), edits and removes them (D46); lists a learner's set; starts a topic (D47); lists a topic's questions and answers for study (D63); stores and serves topic learning journeys and each learner's progress through them (D64); stores generator output, skipping questions a topic already has. | Built (join course planned) |
| **Review Engine** | `review_states`, `review_log`. Due list by calendar date in UTC+7 (D48–D49); exact-match shortcut (D30); grader call with self-mark fallback (D31); SM-2 on the button press (D23, D51). | Built (real grader planned) |
| **Question Generator** | Reads PDFs with PyMuPDF, OCRs image-only pages with Tesseract, asks Gemini for items, keeps only items whose quote is on the cited page (D9, D54), writes them to JSON files for review, then loads accepted ones through Courses & Content. Refuses courses whose manifest names no approval decision. | Built |
| **Community Pool** | Sharing, clustering with pgvector, gap ranking; never exposes another learner's mastery (D3–D5). | Planned |
| **PostgreSQL + pgvector** | All tables. Schema changes by hand-written Alembic migrations. | Docker container now; Cloud SQL from Sprint 3 |
| **Slides folder** | Course PDFs, the OCR text cache and generated items (`slides/<course>/`, git-ignored, mounted into the container). | Local folder now; Cloud Storage later if needed |
| **Gemini** | Generates slide-grounded items (free tier, course material only, D55) and grades answers (`gemini-3.5-flash-lite`, D60–D61). | Both built on the free-tier key; real learners are graded on it too, with a notice at sign-in (D65) |
| **Firebase Authentication** | Google sign-in for any Google account (D19); ID token checked by the API layer with `google-auth` (D62). | Built against the Firebase Auth Emulator; the real project comes with deployment |
| **Secret Manager** | Database password and API keys at deploy time. | Planned; `.env` locally |

## Why these choices

### Tiers and layers answer different questions

- A **tier** is **physical**: a separate place where code runs (the browser, the server, the database server). Tiers talk over a network.
- A **layer** is **logical**: a group of code with one kind of responsibility. Layers can share one machine.

A three-tier client–server system is a layered system spread over three machines, so the choice was made in steps: first how many tiers, then how to organise the code inside the backend.

| Tier (where it runs) | What it holds |
|---|---|
| **Client:** the learner's browser | Presentation |
| **Application:** the backend container (Docker now, Cloud Run later) | API layer, domain modules, shared infrastructure, adapters |
| **Data:** PostgreSQL (and later Cloud Storage) | The stored data itself |

### What the architecture had to satisfy

1. **Privacy rules learners cannot get around.** Others may see that a learner revises an item, never how well (D3–D5). Student IDs are never shown to anyone (D21, D43). Learner data never goes to the Gemini free tier (D55).
2. **Secrets kept off learners' devices:** the Gemini key and the database password.
3. **Verdicts that can be trusted.** Verdicts and ratings drive the SM-2 schedule, so a learner must not be able to fake them.
4. **Shared data across learners.** The planned pool, clustering and cohort gaps need one central database with SQL and pgvector.
5. **Change in the parts still moving.** The grader is not built, the LLM model names change, and the pool is undecided.
6. **One developer and a 12-week schedule** (D27). Few moving parts, code that can be tested piece by piece, and features that touch one or two modules (D52).
7. **Low cost** (D26).

### Step 1: how many tiers

| Option | What it means | Verdict |
|---|---|---|
| **One tier** | Everything runs in the browser and data stays on the device | Rejected for the real app: no sharing between learners and nowhere safe for the Gemini key. The throwaway prototype (`prototype/index.html`) works this way. |
| **Two tiers** | The browser talks straight to a database or a backend-as-a-service (such as Firestore) | Rejected: the rules would sit in the browser or in database security rules. Learners could read raw data, fake verdicts or bypass the privacy rules, and calling Gemini still needs server code. |
| **Three tiers** | Browser → application server → database | **Chosen.** |

Why three tiers satisfies the needs above:

- **The rules run where learners cannot touch them** (needs 1 and 3). Grading, scheduling and privacy rules all run on the server. The exact-match check, the grader call and the SM-2 update happen in `review.submit_answer` and `review.record_outcome`; the browser only sends the typed answer and the button pressed.
- **Secrets stay on the server** (need 2).
- **One shared database** (need 4).
- **Each tier can change on its own.** The React app was restyled (SnowLearning design) without touching the backend.
- **Each tier maps onto a managed Google Cloud service** for the pilot: Firebase Hosting, Cloud Run and Cloud SQL (needs 6 and 7).

### Step 2: modules first, thin layers around them

The first plan (in `feasibility_report.md`) put four strict layers inside the backend, with all SQL in an infrastructure layer of repositories and the Gemini client next to it. Building the first slices changed that. The code keeps the layer boundaries that pay for themselves and drops the one that did not:

**Kept: the API layer as the only way in.** Every request passes through a route, the `CurrentUser` dependency and a request model. Firebase sign-in (D62) changed only `get_current_user` and added the token verifier beside it; no route changed, and no route can forget the check (need 1).

**Kept: the LLM behind a protocol.** `review.Grader` and `generator.ItemGenerator` are protocols defined by the modules. The API layer chooses the grader (`get_grader`), and the generator CLI builds a `GeminiGenerator`. Tests pass fakes that return fixed verdicts or fixed candidates, so the review loop and the quote check are tested without Gemini (need 6). Changing model, or moving from the free API to Vertex AI (D26, D55), touches one adapter (need 5).

**Dropped: a separate repository layer.** Each module queries its own tables with SQLAlchemy inside its service functions. Reasons:

- The boundary that matters is **table ownership per module** (D52). A shared repository layer would hold every module's queries in one place, which works against that boundary instead of enforcing it.
- SQLAlchemy is already an abstraction over SQL, and PostgreSQL with pgvector is a fixed choice (D18). A repository interface in front of it would mostly forward calls.
- For one developer, a feature change then touches one module plus its route, not a module, a repository and a route.
- The pure rules are still separate where testing needs it: `review/sm2.py` and `review/grading.normalise` are pure functions with their own unit tests, and the generator's `pipeline.check` works on plain data.

**Why the domain rules stay out of the routes.** Without modules, one route function could check the user, query SQL, call Gemini and apply SM-2 at once. Keeping the rules in module functions that take a `Session` and plain values means they can be called from a route, from the generator's batch job, or from a test, and they never commit on their own.

### Step 3: what the module split buys

- **Changes stay local** (needs 5 and 6). Building the review loop added `review_states` and `review_log` inside the Review Engine; Courses & Content only gained a read function (`get_set_item`), and how items are stored did not change. The generator stores items only through `courses.find_topic` and `courses.add_slide_items`, and owns no tables.
- **Privacy by structure** (need 1). Only the Review Engine owns review state. When the pool is built, it can get gap information only through an interface that returns aggregates (`gap_signals`, an open question in `decisions.md`), never by reading `review_states`.
- **Room to grow.** A later feature such as the Pomodoro timer becomes a new module instead of code spread across the existing ones.

### Trade-offs we accept

| Cost of this choice | Why it is acceptable |
|---|---|
| Every action is a network round trip from browser to server to database | A few queries take milliseconds; the noticeable wait will be the Gemini grading call, which any design has. |
| Module code depends on SQLAlchemy and PostgreSQL directly | The database is a fixed choice (D18). Switching it would touch every module, which is unlikely and acceptable. |
| More parts to deploy than a two-tier app: hosting, Cloud Run and Cloud SQL | All managed services; Cloud SQL, the biggest fixed cost, is not created until Sprint 3. |
| Module boundaries are rules, not walls | Each module's `__init__.py` lists its interface in `__all__`; a check such as `import-linter` could flag imports of `models` or `service` from outside a module. |

## Deep dive

### Module view

The sketch shows what talks to what. This view shows what each module offers, what it hides and which tables it owns. Names in the interface boxes are the real function names in each `__init__.py`; names in dashed boxes are planned.

![Module view of the backend](diagrams/architecture_modules.svg)

| Module | Public interface (built) | Hides | Owns |
|---|---|---|---|
| **Courses & Content** | `list_courses`, `start_topic`, `study_topic`, `save_journey`, `get_journey`, `save_progress`, `add_personal_item`, `list_set_items`, `get_set_item`, `update_own_item`, `remove_from_set`, `find_topic`, `add_slide_items`; errors `ItemNotInSet`, `NotItemAuthor`, `TopicNotFound`, `JourneyNotFound`, `InvalidProgress` | The item model, set membership, duplicate-question detection | `courses`, `topics`, `revision_items`, `learner_items`, `learner_topics`, `topic_journeys`, `journey_progress` |
| **Review Engine** | `due_items`, `submit_answer`, `record_outcome`; the `Grader` protocol, `GraderUnavailable`, `GeminiGrader`, `NoGrader`; errors `ItemNotDue`, `ReviewNotFound`, `OutcomeAlreadyRecorded`, `InvalidOutcome` | Answer normalisation, SM-2 numbers, the UTC+7 calendar date | `review_states`, `review_log` |
| **Question Generator** | `generate_topic`, `load_topic`; the `ItemGenerator` protocol; `NotApprovedForGemini`; CLI `python -m app.modules.generator extract/generate/recheck/load` | Course manifests and approvals, PDF extraction and OCR, the prompt, the quote check | No tables; JSON files in `slides/<course>/generated/` |
| **Community Pool** | none yet | | |
| **API layer** (not a module) | Routes only | Firebase token check (`auth.py`), HTTP status mapping | `users` |

Calls between modules today: Review Engine → Courses & Content (`list_set_items`, `get_set_item`); Question Generator → Courses & Content (`find_topic`, `add_slide_items`). Courses & Content calls no other module, so it is the one everything depends on and its interface had to settle first.

### One request through the code: answering an item

The busiest path in the system; the sequence diagram in `UML_diagram.md` shows the same flow from the learner's side.

1. **Browser.** The Review screen sends `POST /api/reviews` with `item_id` and the typed answer. The API client adds the Firebase ID token as `Authorization: Bearer`.
2. **API layer.** FastAPI validates the body, `get_current_user` supplies the user, `get_grader` supplies the grader, and the route calls `review.submit_answer(session, user.id, item_id, answer, grader)`.
3. **Review Engine.** Gets the item through `courses.get_set_item` (raises `ItemNotInSet` if it is not in this learner's set), checks it is due (`ItemNotDue` otherwise), then:
   - if the normalised answer equals the normalised target, the verdict is Correct with source `exact_match` and the grader is not called (D30);
   - otherwise it calls `grader.grade(question, target, answer, quote)`; if that raises `GraderUnavailable` (always, with `NoGrader`; with Gemini on an 8-second timeout (D40), a quota or network error, or an unusable response), there is no verdict and the source is `self_marked` (D31). A Gemini verdict has source `grader`, and the log row records the model that gave it (`grader_model`, D61).

   It adds a review-log row with the verdict and the EF and interval before, and returns the verdict, reason and target answer. **The schedule is not changed.**
4. **API layer.** Commits the transaction and returns the attempt; domain errors become 404 or 409.
5. **Browser.** Shows the verdict, or the target answer with self-mark buttons. The learner may press "I was right", then Hard / Good / Easy, or Next after Not quite.
6. **Second request.** `POST /api/reviews/{review_id}/outcome` with the button pressed. `review.record_outcome` maps it to an SM-2 quality (D23), applies `sm2` (D51), creates or updates the review state, completes the log row and returns the next due date and interval.

Splitting grading from scheduling means an override never has to undo an update, and a learner who closes the tab after seeing the verdict leaves the schedule unchanged (the item stays due).

### Batch path: generating items from slides

The Question Generator is never on the request path. Run by hand inside the backend container:

1. `extract` reads the course's PDFs (named in `manifests.py`), OCRs pages that have no text layer, and caches the text in `slides/<course>/.text/`.
2. `generate` builds a `TopicRequest` (page text, plus a page image for OCR pages), sends it to Gemini through `GeminiGenerator`, runs `pipeline.check` on every candidate (known format, length limits, quote on the cited page; the prompt also asks for answers that are not formulas), and writes accepted and rejected items to a JSON file.
3. The developer reviews the file and deletes bad items; `recheck` re-runs the checks without Gemini.
4. `load` passes accepted items to `courses.add_slide_items`, which skips questions the topic already has.

Generated items are not in any learner's set until the "start topic" slice exists (D47).

### Where it runs: local first, then Google Cloud

| Part | Now (Sprints 1–2, $0) | Sprint 3 onwards: pilot |
|---|---|---|
| React app | Vite dev server, proxies `/api` | Firebase Hosting |
| Backend | FastAPI in Docker (`docker compose`, OrbStack), auto-reload, migrates on start | The same image on Cloud Run, `min-instances: 0`, built for `linux/amd64` |
| Database | PostgreSQL + pgvector container; separate `revision_test` database for tests | Cloud SQL `db-f1-micro` |
| Sign-in | Firebase Auth Emulator container (`demo-snowlearning`); stub user `AUTH_STUB_UID` for requests without a token | Firebase Authentication (stub and emulator refused in production) |
| Gemini | Free tier for generation from course material (D55) and for grading development test answers (D61) | The same free tier for grading real learners, with a notice at sign-in; no Vertex AI, no paid tier (D65) |
| Slides | Local `slides/` folder mounted at `/slides` | Local generation is enough; Cloud Storage only if the job moves to the cloud |
| Secrets | `.env`, never committed | Secret Manager |
| Question Generator | CLI run by hand | The same CLI |

Only the adapters and settings know which column they are in: switching the grader from the free tier to the paid tier later is a settings change (a key from a billed project), not a change in the Review Engine.

### Quality goals and how the architecture meets them

| Goal | How |
|---|---|
| **Privacy** (D3–D5, D21, D43, D55) | Mastery data stays inside the Review Engine; the API returns only the learner's own due dates. No endpoint returns a student ID. Only course material goes to the Gemini free tier; grading prompts (learner answers) will go to Vertex AI. |
| **Low cost** (D26) | The backend scales to zero on Cloud Run; a Flash model for generation (D55) and the cheapest Flash tier for grading; the exact-match shortcut skips Gemini for identical answers (D30); generation runs once per topic as a batch. |
| **Responsiveness** | Only `submit_answer` will wait on Gemini, capped at 8 seconds before self-marking (D40). The due list, outcomes and items are plain database queries. |
| **Maintainability for one developer** | One repository, one backend language, modules with narrow interfaces (D52), frontend types generated from the OpenAPI spec. |
| **Testability** | Pure SM-2 and normalisation functions; the grader and generator are protocols replaced by fakes in tests (`app.dependency_overrides[get_grader]`); each test runs in a rolled-back transaction on a separate test database. |
| **Trustworthy content** (D9, D54) | The generator rejects any item whose quote is not on the cited page, and a person reviews the file before `load`. |

### Alternatives considered

| Alternative | Why not |
|---|---|
| **Firebase only** (Firestore + Cloud Functions, no own backend) | Fewer parts, but cohort aggregates and pgvector clustering need SQL, and the privacy rules would be spread across security rules and functions instead of one module. |
| **Node API plus a Python worker** | Two languages and two deployments; rejected in D18 because grading, embeddings and slide extraction are all Python. |
| **Strict four-layer backend with repositories** (the first plan) | Clean on paper, but for one developer it adds a file per module per feature and works against per-module table ownership. Replaced by modules that own their queries, with protocols only around the LLM (see Step 2). |
| **Server-rendered pages** instead of a single-page app | Simpler, but the review loop (hidden answer, verdict, override, rating) is highly interactive, and the stack already chose React. A reasonable alternative, not a wrong one. |

## Risks this architecture must handle

- **LLM grading latency.** Every non-exact answer will wait on Gemini. Handled by an 8-second timeout with no retry and the self-mark fallback (D31, D40), which also covers free-tier quota errors (15 requests a minute, D61).
- **Cold starts.** After an idle period Cloud Run starts a new container. Keeping imports light (no scikit-learn, D18) keeps this short. PyMuPDF and Tesseract are used only by the batch job.
- **LLM cost.** Grading cost grows with every answer. The pilot is capped at about 50 learners (D26); the exact-match shortcut removes some calls; the free tier costs nothing, and its rate limits turn overload into self-marking rather than a bill (D65).
- **Module boundaries eroding under deadline pressure.** Nothing technical stops a module importing another's `models`. The rule is in `CLAUDE.md` and the module docstrings, and a routine change touching three or more modules is the signal to rethink the boundary (D52).
