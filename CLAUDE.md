# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Status

As of 2026-11-23, built: personal items under a course topic or the course's General Review (`/api/items`, with `/api/courses` for the picker; every seeded course is offered until join course exists, D56), the review loop with SM-2, a review log and an optional study-first look at the answer (`/api/reviews`, D58), starting a topic from the Courses screen (`/api/topics/{id}/start`, D47), a Study page per topic with a generated learning journey (`/api/topics/{id}/journey`, `src/courses/JourneyView.tsx`, D64) and its questions and answers as a list or flashcards (`/api/topics/{id}/study`, D63), the Question Generator batch job (CS203, CS311 and CS301 topics are real, D57; DSA is a placeholder), the Gemini grader (`review.GeminiGrader`, on the development free-tier key, D60–D61), and Google sign-in with Firebase, verified by the backend and run against the Firebase Auth Emulator locally (D62). Not built: joining a course, deployment, and journeys for most topics (generate, review and load them per topic, D64). Work proceeds in thin vertical slices: deploy → join course; write-first and a minimal pool only if time allows (D35). The plan is about two sprints behind `docs/planning/feasibility_report.md` §6.

## Commands

Backend and database run in Docker (OrbStack must be running); the frontend runs on the host.

```bash
docker compose up -d --build              # db on host port 5433, backend on http://localhost:8000 (auto-reload, migrates on start), Firebase Auth Emulator on :9099 (image built from firebase/)
docker compose exec backend pytest -q     # all tests
docker compose exec backend pytest -q tests/test_health.py::test_health_reports_database_ok   # one test
docker compose exec backend ruff check .  # lint
docker compose exec backend alembic revision -m "message"   # new migration (hand-written; file name = <rev>_<slug>.py)
docker compose exec backend python -m app.modules.courses.seed   # create the pilot courses and topics, each ending with General Review (safe to re-run)
docker compose exec -e PYTHONPATH=/app backend python scripts/grader_check.py   # grade the labelled answers in backend/scripts/grader_cases.json with real Gemini; run after changing the grader prompt or model

# Question Generator (course files in slides/<CS203|CS311|CS301>/, git-ignored; GEMINI_API_KEY in .env)
docker compose exec backend python -m app.modules.generator extract CS203             # read PDFs, OCR image-only slides, cache in slides/*/.text/; no Gemini
docker compose exec backend python -m app.modules.generator generate CS203 --topic 5  # Gemini -> slides/CS203/generated/NN-topic.json (accepted + rejected)
docker compose exec backend python -m app.modules.generator recheck CS203             # re-run the checks on stored output after changing them; no Gemini; hand-deleted items stay deleted
docker compose exec backend python -m app.modules.generator load CS203                # accepted items -> revision_items; skips questions already loaded
docker compose exec backend python -m app.modules.generator journey CS203 --topic 5   # learning journey (D64) -> slides/CS203/journeys/NN-topic.json; then journey-recheck, journey-load
# --topic N is numbered from 1 in manifest order and can be repeated; leave it out to run every topic

cd frontend
npm run dev        # http://localhost:5173, proxies /api to the backend
npm run gen:api    # regenerate src/api/schema.d.ts from the running backend; run after any route or model change
npm run build      # type-check + bundle
npm run lint       # oxlint
```

- `uv` is not installed on the host; Python tooling runs inside the `backend` container. After changing `pyproject.toml`, rebuild the image.
- Tests use a separate `revision_test` database, created and migrated automatically; each test runs in a transaction that is rolled back. Use the `client` and `session` fixtures from `backend/tests/conftest.py`.
- `openapi-typescript` is run through `npx` (pinned in the `gen:api` script), not installed, because it needs TypeScript 5 and the frontend uses TypeScript 7. `src/api/schema.d.ts` is generated but committed.
- The dev database migrates only when the backend container starts. After adding a migration, run `docker compose exec backend alembic upgrade head` (the test database migrates itself).
- Sign-in (D62): the frontend signs in with Google through Firebase and the API client sends the ID token as `Authorization: Bearer`; `get_current_user` (`backend/app/api/deps.py`) verifies it with the verifier from `backend/app/api/auth.py` and creates the `users` row on first sign-in. The Firebase project is `snowlearning-tt` (personal, Spark plan); real sign-in locally comes from `FIREBASE_PROJECT_ID=snowlearning-tt` plus an empty `FIREBASE_AUTH_EMULATOR_HOST` in `.env`, and the web config in `frontend/.env.local` (both git-ignored). Without them the `auth-emulator` service stands in for Firebase (project `demo-snowlearning`; its sign-in popup offers fake accounts; accounts persist in the `authdata` volume). A request **without** a token acts as the stub user `AUTH_STUB_UID` (`dev-user` in `docker-compose.yml`, `test-user` in tests), so curl and `/api/docs` work; a bad token is always 401. `APP_ENV` defaults to `production`, where settings refuse to start with the stub or emulator set or without `FIREBASE_PROJECT_ID`.
- Tests act as the stub user unless they install a fake verifier through `app.dependency_overrides[get_token_verifier]` (see the `signed_in` fixture in `backend/tests/test_auth.py`, which has two learners for cross-user checks).

## Code layout

- `backend/app/api/` — routes (`routes/`, all under `/api`) and dependencies; `backend/app/modules/{courses,review,pool,generator}/` — domain modules (`pool` is an empty placeholder); `backend/app/infra/` — database; `backend/migrations/` — Alembic.
- `frontend/src/api/` — typed client (`openapi-fetch`) and generated schema; one folder per feature screen (`src/home/`, `src/review/`, `src/courses/`, `src/items/`), wired up in `App.tsx`, which shows `src/auth/SignInPage` until Firebase reports a user, then loads the due list and item set and passes them down. `src/auth/firebase.ts` connects to the emulator in `npm run dev` and reads `VITE_FIREBASE_*` in a production build. There is no router: `App.tsx` switches screens on a `route` state value (`home` / `review` / `courses` / `questions`); the Study page (`StudyPage`, `JourneyView`) is not a route but opens inside `CoursesPage`. Shared UI lives in `src/components/` (shell, logo, toasts, KaTeX `MathText`, class strings in `ui.ts`); date helpers in `src/lib/`.
- **Design (SnowLearning):** tokens are CSS variables `--sl-*` in `src/index.css` (light, plus `.dark`); style with `bg-[var(--sl-surface)]` etc. and the strings in `components/ui.ts`. `frontend/design-reference/` is the designer's mock-data prototype (not built or linted); port a screen from it when its backend slice exists — its README lists which screens wait for what. Never reuse its in-browser Gemini grading or its logo image.
- **Module rule (D52, professor's advice):** a feature change should need edits in one or two modules, not many. Each module owns its tables and exposes a small interface; other modules call the interface and never query those tables. Courses & Content owns `courses`, `topics`, `revision_items`, `learner_items` (set membership), `learner_topics`, `topic_journeys` and `journey_progress`; the Review Engine owns `review_states` and the review log. If a routine change would touch three or more modules, rethink the boundary before writing code.
- A module's public interface is its `__init__.py` (re-exports with `__all__`). Callers write `from app.modules import courses, review` and use `courses.add_personal_item(...)`, never importing `models` or `service` from outside the module. The `users` table is owned by the API layer (`backend/app/api/users.py`).
- Module service functions take a `Session` and do not commit; the route calls `session.commit()` after the service call succeeds. Domain errors are exceptions exported by the module (e.g. `courses.ItemNotInSet`, `review.ItemNotDue`), and routes map them to HTTP status codes.

### Review loop request flow

1. `GET /api/reviews/due` → `review.due_items`: reads the learner's set through `courses.list_set_items`, joins its own `review_states`; an item with no state row is new and due from the day it was added. `today` is `vietnam_today()` (fixed UTC+7).
2. `POST /api/reviews` → `review.submit_answer`: `peeked` on an item reviewed before means Not quite with source `peeked` (D58); a blank answer ("I don't know") means Not quite with source `skipped` (D59); otherwise exact match first (`grading.normalise`, D30), then the injected `Grader`; `GraderUnavailable` means self-mark (D31). Creates a review log row with an empty outcome. The schedule does not change here.
3. `POST /api/reviews/{id}/outcome` → `review.record_outcome`: the button pressed (Hard / Good / Easy, Not quite, or `i_was_right`) completes the log row and applies SM-2 (`review/sm2.py`, pure functions, intervals rounded to the nearest day); the state row is created on the first outcome.

The grader is a FastAPI dependency (`get_grader` in `backend/app/api/routes/reviews.py`, cached) returning a `review.Grader` (protocol in `review/grading.py`): `GeminiGrader` (`review/gemini_grader.py`) when `GEMINI_API_KEY` is set, else `NoGrader`. The `client` fixture installs `NoGrader`, so tests never call Gemini even though the container has a key; tests that need a verdict install a fake with the `use_grader` fixture (`backend/tests/test_reviews.py`). The free tier allows 15 grading requests a minute; a 429 becomes self-marking. The API refuses deadlines under 10 s, so the 8 s timeout (D40) is enforced by the HTTP client via an explicit `X-Server-Timeout` header.

### Question Generator

A batch job, never on the request path. It owns no tables: `load` stores accepted items through the Courses & Content interface. `./slides` is mounted into the backend container at `/slides` (`SLIDES_DIR`).

- Topics map to files by hand in `manifests.py` (topic names must match the seed; a test checks this). A course's manifest must name its approval decision, or the generator refuses to send it to Gemini (`NotApprovedForGemini`).
- CS203 lecture PDFs are images with no text layer, so pages are OCR'd with Tesseract (installed in the image); Gemini gets the OCR text plus a page image. Each quote must appear in that page's text (case, spacing, curly quotes and dashes ignored) or the item is rejected; on OCR pages the quote's words may instead appear in order within a short stretch, because OCR interleaves two-column slides (D9, D54).
- Learning journeys (D64, `generator/journey.py`) follow the same flow from the same request: concept, formula, compare and think cards, takeaways and cheat-sheet formulas must pass the quote check; analogy and example cards may go beyond the slides. A failing card stays in the file with a `problem` so the reviewer can fix its quote or delete it; `journey-load` re-checks, leaves flagged entries out and replaces the topic's stored journey (`topic_journeys`, owned by Courses & Content, with per-learner `journey_progress`).
- Generate writes files only: review them, delete bad items, then load. The `/review-generated-items` skill runs this workflow (review checklist, and `scripts/items.py` to show items beside their page text and drop them by number). The model is `GEMINI_GENERATION_MODEL` (default in `backend/app/config.py`; a Flash model because the free tier offers no Pro model to new keys, D55).

## What This Project Is

**Collaborative Exam Revision Platform** — a web app for Fulbright University Vietnam (FUV) students combining spaced repetition (SuperMemo SM-2) with a give-to-get community item pool per course, seeded by slide-derived items and ranked by each learner's gaps ("What Am I Missing?"). Open to any Google account; FUV courses are joined with a university code (`FUV`) + student ID + course code (the ordinary catalogue code, e.g. `CS201`; honour-based, not a secret — D19–D21, D24).

Built by a solo developer since 2026-10-14 (D27). The original 2-person plan (Member 1 / Member 2) no longer applies.

## Architecture and Tech Stack

In use now: React 19 + TypeScript 7 (Vite), Tailwind 4, KaTeX, TanStack Table v8 (items table), lucide-react icons, `openapi-fetch` with types generated from FastAPI's OpenAPI spec; Python FastAPI as a single service (D18), SQLAlchemy 2, Alembic, PostgreSQL + pgvector, PyMuPDF and Tesseract for slide extraction, `google-genai` for Gemini.

Firebase Authentication (Google sign-in, any Google account, no custom passwords) is built against its local emulator; token checks use `google-auth`, not `firebase-admin` (D62). Planned, not yet installed: the GCP deployment below. Avoid heavy imports such as scikit-learn — they hurt Cloud Run cold starts; cluster with pgvector nearest-neighbour queries instead (D18).

```
Firebase Hosting (React/Vite SPA)
       │
       ▼
Google Cloud Run  ──►  Google Cloud SQL (PostgreSQL + pgvector, db-f1-micro)
  (Docker container, min-instances 0)
       │              GCP Secret Manager
       └──►  Google Cloud Storage (seed data)
       └──►  Gemini API, free tier (answer grading, D65; embeddings)

Question Generator (batch, run locally)  ──►  Gemini API, free tier (course material, D55)
```

## Key Decisions That Constrain Code

`docs/planning/decisions.md` is the source of truth and overrides `feasibility_report.md` where they conflict. Check its "Open questions" section before building anything touched by one.

**Unified Item Engine:** vocabulary cards and exam questions share one `RevisionItem` model; `format` is a stored label with no behaviour difference (D45). Do not split them into separate subsystems. Hierarchy: `Course → Topic → RevisionItem`; an item has an author (null for slide-derived) and a topic; a personal item goes under a topic of one of the learner's courses or under that course's **General Review** topic, and there is no separate personal group (D29, D56); `learner_items` links learners to the items in their set. Short-answer items only, no multiple choice or numeric tolerance (D15).

**SM-2:**
- Initial EF 2.5, floor 1.3; $EF' = EF + (0.1 - (5-q)(0.08 + (5-q) \times 0.02))$, applied only for q ≥ 3 (D51)
- $I(1)=1$, $I(2)=6$, $I(n) = I(n-1) \times EF'$
- Not quite (q = 2) resets the interval to 1 day and leaves EF unchanged (D51)

**Grading (D22–D23, D30–D32, D38–D40, D60–D61):**
- Gemini decides Correct / Not quite; the learner can override Not quite with "I was right". Only after Correct does the learner rate Hard / Good / Easy → q = 3 / 4 / 5.
- Exact-match shortcut: normalised typed answer equals normalised target → Correct without calling Gemini. A mismatch only means "ask Gemini"; no fuzzy threshold.
- Gemini timeout (8 s, no retry) → show the target answer and let the learner self-mark; log it as self-marked. No outcome recorded → schedule unchanged, item stays due.
- Gemini sees question, target answer, learner's answer and the slide quote if any. Correct = the essential terms of the target that the question does not already give are present (a bare list of terms is enough), in any wording, and nothing contradicts the target; spelling, grammar and extra correct detail ignored (D60). Returns a one-sentence reason naming any missing term.
- Cheapest Flash tier for grading; model names are settings behind one grader interface and one generator interface.

**Items and review loop (D41–D50):**
- All learner data is keyed by user ID (D41). Personal items belong to a course topic or the course's General Review (D56). A learner can edit their own item (schedule kept) or remove it from their set (review state deleted) (D46).
- Slide-derived items enter a learner's set per topic when the learner starts that topic, due immediately, no daily new-item limit (D47).
- Due is by calendar date in Asia/Ho_Chi_Minh (D48). Only due items can be reviewed; no same-session repeat after Not quite; oldest due date first (D49).
- Review log (D50): one row per attempt (typed answer, verdict, verdict source, grader reason, override flag, rating, EF and interval before and after); created at the verdict, completed on a button press; incomplete rows are ignored.
- Mastered = interval ≥ 21 days, a display label only (D44).

**Privacy:** mastery data (SM-2 state, scores) must never be exposed to other users through the API or UI (D4); never show a learner's student ID to anyone (D43). Only typed answers go to the Gemini free tier, for grading (D65, which amends D55): with the question, target and slide quote, never names, emails, user IDs or student IDs; the sign-in page tells learners. Review results, mastery data and student IDs never go to Gemini. No Vertex AI and no paid tier.

**Scope (D35–D37):** committed — items, review loop, Gemini grader, auth, GCP deployment, question generator. Write-first, the community pool (D1–D7) and gap ranking only if time allows. Pilot starts once sign-in, join course and LLM-graded review are deployed; finals start 2026-12-21; capped at about 50 learners.

## Development Phases

Sprints 1–2: local Docker only ($0). Sprint 3+: deploy to GCP (~$11–16/mo infrastructure; Gemini $0 on the free tier, D65). Do not provision Cloud SQL before Sprint 3 — schema changes daily and the faculty GCP credits are limited.

Local container runtime is **OrbStack** (Docker-compatible; context `orbstack`). The dev Mac is Apple Silicon (arm64): build Cloud Run images with `--platform linux/amd64`.

## Documents

- `docs/planning/decisions.md` — design decisions log (D1–D65), source of truth; `docs/planning/feasibility_report.md` — full spec (MoSCoW scope, GCP architecture, sprint plan, risk register)
- `docs/design/` — `use_cases.md` (UC1–UC4), `UML_diagram.md` (sequence, data flow, state), `architecture.md` (as built: tiers, modules and their real interfaces, table ownership, grading and generator paths; planned parts marked), `concept_diagram.md`; `diagrams/` holds the SVGs they link to relatively, so keep it next to them. `architecture.svg` and `architecture_modules.svg` are drawn by `diagrams/draw_architecture.py`: edit the script and re-run it, never the SVGs
- `docs/handoff/PROJECT_DELEGATE.md` — handoff context for a new session or machine
- `.claude/skills/` — project skills: `review-generated-items` (generate → review → recheck → load, with `scripts/items.py`), `grill-me` / `grilling` vendored from mattpocock/skills (MIT), and `two-axis-review` (that repo's `code-review`, renamed so it does not shadow the built-in `/code-review`; tracked in `skills-lock.json`); see its README
- `CS301-SE-HW3/` (git-ignored, absent unless recreated for a submission) — homework submission copies of `CLAUDE.md`, `architecture.md` (with its two diagrams) and `.claude/skills/`; edit the originals, then re-copy
- `prototype/index.html` — throwaway single-file UX prototype (mock data, `localStorage`); not the start of the real app, and values marked `PLACEHOLDER` in it are not decisions
