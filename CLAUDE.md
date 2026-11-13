# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Status

**Walking skeleton (slice 0) is in place**, as of 2026-11-11: FastAPI backend with `/api/health`, PostgreSQL + pgvector, Alembic, and a React page that calls the health route through generated types. The items slice (D45) is built: personal items can be added, listed, edited and removed (`/api/items`), and the courses and topics are seeded. No review loop yet. The plan is about two sprints behind `feasibility_report.md` §6; work proceeds in thin vertical slices (items → review loop → Gemini grader → auth and deploy → generator; then write-first and a minimal pool only if time allows, D35).

## Commands

Backend and database run in Docker (OrbStack must be running); the frontend runs on the host.

```bash
docker compose up -d --build              # db on host port 5433, backend on http://localhost:8000 (auto-reload, migrates on start)
docker compose exec backend pytest -q     # all tests
docker compose exec backend pytest -q tests/test_health.py::test_health_reports_database_ok   # one test
docker compose exec backend ruff check .  # lint
docker compose exec backend alembic revision -m "message"   # new migration (hand-written; file name = <rev>_<slug>.py)
docker compose exec backend python -m app.modules.courses.seed   # create the pilot courses and topics (safe to re-run; names are still PLACEHOLDER)

cd frontend
npm run dev        # http://localhost:5173, proxies /api to the backend
npm run gen:api    # regenerate src/api/schema.d.ts from the running backend; run after any route or model change
npm run build      # type-check + bundle
npm run lint       # oxlint
```

- `uv` is not installed on the host; Python tooling runs inside the `backend` container. After changing `pyproject.toml`, rebuild the image.
- Tests use a separate `revision_test` database, created and migrated automatically; each test runs in a transaction that is rolled back. Use the `client` and `session` fixtures from `backend/tests/conftest.py`.
- `openapi-typescript` is run through `npx` (pinned in the `gen:api` script), not installed, because it needs TypeScript 5 and the frontend uses TypeScript 7. `src/api/schema.d.ts` is generated but committed.
- All backend routes live under `/api`.
- No real sign-in yet: `get_current_user` in `backend/app/api/deps.py` is a stub that acts as the user named by `AUTH_STUB_UID` (set in `docker-compose.yml`, and to `test-user` in tests). Without the variable every user route returns 401.

## Code layout

- `backend/app/api/` — routes and dependencies (API layer); `backend/app/modules/{courses,review,pool,generator}/` — domain modules; `backend/app/infra/` — database, later the Gemini client; `backend/migrations/` — Alembic.
- `frontend/src/api/` — typed client (`openapi-fetch`) and generated schema.
- **Module rule (D52, professor's advice):** a feature change should need edits in one or two modules, not many. Each module owns its tables and exposes a small interface; other modules call the interface and never query those tables. Courses & Content owns `courses`, `topics`, `revision_items` and `learner_items` (set membership); the Review Engine owns review state and the review log. If a routine change would touch three or more modules, rethink the boundary before writing code.

## What This Project Is

**Collaborative Exam Revision Platform** — a web app for Fulbright University Vietnam (FUV) students combining spaced repetition (SuperMemo SM-2) with a give-to-get community item pool per course, seeded by slide-derived items and ranked by each learner's gaps ("What Am I Missing?"). Open to any Google account; FUV courses are joined with a university code (`FUV`) + student ID + course code (the ordinary catalogue code, e.g. `CS201`; honour-based, not a secret — see `docs/planning/decisions.md` D19–D21, D24).

Built by a solo developer since 2026-10-14 (`decisions.md` D27). The original 2-person plan (Member 1 / Member 2) no longer applies.

## Planned Architecture

```
Firebase Hosting (React/Vite SPA)
       │
       ▼
Google Cloud Run  ──►  Google Cloud SQL (PostgreSQL + pgvector)
  (Docker container)        │
       │              GCP Secret Manager
       └──►  Google Cloud Storage (seed data)
       └──►  Vertex AI / Gemini (answer grading, slide-grounded item generation, embeddings)

Auth: Firebase Authentication, Google OAuth, any Google account (no domain lock)
```

## Planned Tech Stack

- **Frontend:** React + TypeScript (Vite), TanStack Table v8, TailwindCSS, KaTeX
- **Backend:** Python + FastAPI, single service (decided 2026-10-02, see `decisions.md` D18). Frontend types generated from FastAPI's OpenAPI spec via `openapi-typescript`.
- **Database:** PostgreSQL on Cloud SQL, `pgvector` extension for semantic search and near-duplicate clustering
- **Python libraries:** `rapidfuzz` (grading), `python-pptx` / PyMuPDF (slide extraction), Gemini SDK. Avoid heavy imports such as scikit-learn — they hurt Cloud Run cold starts; cluster with pgvector nearest-neighbour queries instead (D18).
- **Auth:** Firebase Authentication (no custom password flow)
- **Infra:** Cloud Run (scale-to-zero, `min-instances: 0`), `db-f1-micro` Cloud SQL

## Key Architectural Decisions

**Unified Item Engine:** Vocabulary cards and exam questions share one `RevisionItem` data model, differing only in prompt length and answer validation method. Do not split these into separate subsystems.

**SM-2 implementation notes** (from the spec):
- Initial EF: 2.5, floor: 1.3
- Rating < 3 resets interval to 1 (do not skip this)
- $EF' = EF + (0.1 - (5-q)(0.08 + (5-q) \times 0.02))$
- $I(1)=1$, $I(2)=6$, $I(n) = I(n-1) \times EF'$

**Grading & SM-2 quality (D22–D23):**
- Correctness is decided by an LLM (Gemini) grading the typed answer against the target answer → Correct / Not quite. The learner can override "Not quite" with "I was right".
- The learner rates recall difficulty only after a Correct verdict: Hard / Good / Easy → q = 3 / 4 / 5. Not quite → q = 2, no rating.
- Exact-match shortcut (D30): if the normalised typed answer equals the normalised target, return Correct without calling Gemini. A mismatch only means "ask Gemini". No fuzzy threshold.
- Fallback (D31): on Gemini timeout, show the target answer and let the learner self-mark; log it as self-marked.
- Abandoned verdicts (D32): no outcome recorded → schedule unchanged, item stays due.
- Grader inputs and strictness (D38): Gemini sees the question, target answer, learner's answer and the slide quote when there is one. Correct = every key idea of the target present in any wording; Not quite = a key idea missing or wrong; spelling, grammar and extra correct detail ignored. The grader returns a one-sentence reason shown to the learner.
- Models (D39): cheapest Gemini Flash tier for grading, a stronger Gemini model for generation; model names are configuration settings behind one grader interface and one generator interface. Timeout is 8 seconds, then the D31 fallback, no retry (D40).
- Not quite resets the interval to 1 day and leaves EF unchanged; the EF formula applies only for q ≥ 3 (D51).

**Items and review loop (D41–D50):**
- All learner data is keyed by user ID from the first slice; a development-only stub supplies a fixed test user until Firebase auth is built (D41).
- Personal items go into one default personal group per learner; no named sets yet (D42). `format` is a stored label with no behaviour difference (D45).
- Courses and topics are created by a seed script, with no editing screens (D45). A learner can edit their own item (schedule kept) or remove it from their set (review state deleted) (D46).
- Slide-derived items enter a learner's set per topic, when the learner starts that topic; an item is due immediately on entering a set; no daily new-item limit (D47).
- "Due" is by calendar date in Asia/Ho_Chi_Minh for everyone (D48). Only due items can be reviewed; no same-session repeat after Not quite; oldest due date first within the chosen group (D49).
- Review log (D50): one row per attempt with typed answer, verdict, verdict source (exact match / Gemini / self-marked), grader reason, override flag, rating, and EF and interval before and after. The row is created at the verdict with an empty outcome and completed only on a button press (Hard / Good / Easy, Continue, or I was right); incomplete rows are ignored.
- Mastered = interval of 21 days or more, a display label only (D44).

**Data model hierarchy:** `Course → Topic → RevisionItem` (polymorphic on `format`: vocabulary or exam concept). An item has an author (null for slide-derived) and an optional topic (null for personal items outside a course); a separate table links learners to the items in their set (D29).

## Feature Decisions

Summarised from `docs/planning/decisions.md`, which is the source of truth and overrides `feasibility_report.md` where they conflict. Check its "Open questions" section before building anything touched by one.

**Sharing & the community pool (D1–D7)**
- **Give-to-get:** a learner sees other learners' items only if they share their own.
- Sharing is **all-or-nothing per course** — no per-item or per-collection sharing. (Per course vs per account is still pending confirmation.)
- Pool scope = all sharing learners in the **same course**.
- Others may see **that** a learner is revising an item, never **how well**. Mastery data (SM-2 state, scores) is used only in the background for gap calculation and must never be exposed to other users through the API or UI.
- Only learners who share contribute mastery data to that background calculation.
- The pool is shown **consolidated**: near-duplicates clustered by embeddings, ranked by importance + the learner's gap, filterable.

**Course baseline — slide-derived items (D8–D12)**
- Slide-derived items, organised by syllabus, are **always in the pool** (solves cold start; anchors syllabus coverage). Professor approval obtained for all 4 demo courses, including sending slides to Gemini / Vertex AI and visibility to anyone who signs in (D28).
- AI-generated items are grounded **strictly in the course slides**, no external sources. Each item stores `source_slide` + a verbatim quote; the generator must reject any item whose quote is not on the cited slide. UI shows "From Lecture N, slide M".
- Slides that only make sense with the live lecture (bare diagrams, "discussed in class") are skipped.
- **No TA verification.** Quality control = slide citation + learner reports + votes.
- Reported wrong items are "grounded" — exact behaviour is an open question.

**Learning flow (D13–D15)**
- **Write first, then compare:** per topic, learners are prompted to write their own Q&A before seeing slide-derived items, then shown which slide-derived points they missed. The step is skippable at no cost.
- **Short-answer items only.** No numeric-with-tolerance, multiple-choice, or image items.

**Auth & course access (D19–D21, D24)**
- Any Google account via Firebase Authentication; no `@fulbright.edu.vn` domain lock, no custom passwords. Personal review state is keyed by the Firebase user ID.
- University course access = university code (e.g. `FUV`) + self-declared student ID (unverified) + the course's catalogue code (D24). University code + course code identify the course; they do not restrict access. Public content (e.g. IELTS) needs none of these.
- Never show a learner's student ID to other learners.

**Scope (D17, D26, D35–D37)**
- Committed scope (D35): items, review loop with SM-2, Gemini grader, auth, GCP deployment, question generator. Write-first, the community pool and gap ranking are built only if time allows.
- Courses (D36, replaces D16): Computer Organization and Data Structures & Algorithms first. Deep Learning and Principles of Economics 1 are possible later additions; Introduction to Psychology is dropped. Deep Learning is not covered by D28 — do not send its slides to Gemini until its professor approves.
- Pilot with real students (D37): no fixed date; it starts once sign-in, join course and LLM-graded review are deployed, without waiting for write-first or the pool. Finals start 2026-12-21.
- The student ID is stored only to count pilot participants and match feedback to usage (D43).
- No formal consent flow; a short notice at course join covers student ID storage and background use of review results (D34).
- Pilot capped at about 50 learners to keep LLM cost predictable; Gemini stays the grader — free tier for development with test data only, Vertex AI on faculty credits for real students (D26).

**Still open (do not assume an answer):** meaning of "grounding" a reported item; whether private items are allowed; what happens when sharing is turned off; minimum cohort size before peer-derived signals show; where gap analysis sits between the Review Engine and Courses & Content modules; named vs counted revising presence; for Deep Learning, slide approval and whether an answer may be a formula. All but the Deep Learning question concern the pool, which is outside the committed scope.

## Development Phases

| Sprints | Focus | Cloud spend |
|---|---|---|
| 1–2 (Weeks 1–4) | Local Docker only — PostgreSQL + backend + React via `docker compose` | $0 |
| 3+ (Weeks 5–12) | Deploy to GCP (Cloud Run + Cloud SQL) | ~$11–16/mo infrastructure + ~$5–20/mo Gemini (D26) |

Local container runtime is **OrbStack** (Docker-compatible; same `docker` / `docker compose` CLI, context `orbstack`). The dev Mac is Apple Silicon (arm64): build Cloud Run images with `--platform linux/amd64`.

Do not provision Cloud SQL before Sprint 3 — schema changes daily in early sprints and the faculty GCP credits are limited.

## Documents

Markdown docs live under `docs/`, grouped by content:

- `docs/planning/` — what to build and why
  - `decisions.md` — design decisions log (D1–D51); source of truth, overrides `feasibility_report.md` where they conflict
  - `feasibility_report.md` — full spec: MoSCoW scope, GCP architecture, SM-2 spec, sprint plan, risk register
- `docs/design/` — how it is designed
  - `use_cases.md` — use case diagrams and use case descriptions (UC1 review due items, UC2 join university course, UC3 write own Q&A, UC4 add new item)
  - `UML_diagram.md` — sequence, data flow (level 0 and 1) and state diagrams; use case diagrams link to `use_cases.md`
  - `architecture.md` — architecture sketch: style (layered, with a modular domain layer), main components, module interfaces and table ownership, the grading request path, local vs cloud setup, quality goals
  - `concept_diagram.md` — Mermaid concept diagram of the personal vs. community revision flow
  - `diagrams/` — the SVG files embedded by the design docs (keep it next to them; the docs link to `diagrams/…` relatively)
- `docs/handoff/PROJECT_DELEGATE.md` — handoff context for a new session or machine
- `prototype/index.html` — throwaway single-file UX prototype of the four use cases, the D22–D23 grading flow and the community pool (no backend, mock data, state in `localStorage`); open it directly in a browser. Not the start of the real app; values marked `PLACEHOLDER` in it are not decisions
