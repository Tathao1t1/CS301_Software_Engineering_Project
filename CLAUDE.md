# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Status

This is a **pre-development planning repository**. No application code exists yet. Development is scheduled to begin Sprint 1 (week of 2026-10-01). Update this file with build/test/run commands once the stack is scaffolded.

## What This Project Is

**Collaborative Exam Revision Platform** — a web app for Fulbright University Vietnam (FUV) students combining spaced repetition (SuperMemo SM-2) with a give-to-get community item pool per course, seeded by slide-derived items and ranked by each learner's gaps ("What Am I Missing?"). Open to any Google account; FUV courses are entered with a student ID + course code (the ordinary catalogue code, e.g. `CS201`; honour-based, not a secret — see `decisions.md` D19–D21).

Planned by a 2-person team: one CS generalist (full-stack/cloud), one CS/AI specialist (algorithms, similarity engine, Vertex AI).

## Planned Architecture

```
Firebase Hosting (React/Vite SPA)
       │
       ▼
Google Cloud Run  ──►  Google Cloud SQL (PostgreSQL + pgvector)
  (Docker container)        │
       │              GCP Secret Manager
       └──►  Google Cloud Storage (seed data)
       └──►  Vertex AI / Gemini (slide-grounded item generation + embeddings)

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

**SM-2 Algorithm owner:** The AI-specialization team member owns this. Key implementation notes from the spec:
- Initial EF: 2.5, floor: 1.3
- Rating < 3 resets interval to 1 (do not skip this)
- $EF' = EF + (0.1 - (5-q)(0.08 + (5-q) \times 0.02))$
- $I(1)=1$, $I(2)=6$, $I(n) = I(n-1) \times EF'$

**Grading & SM-2 quality (D22–D23):**
- Correctness is decided by an LLM (Gemini) grading the typed answer against the target answer → Correct / Not quite. The learner can override "Not quite" with "I was right".
- The learner rates recall difficulty only after a Correct verdict: Hard / Good / Easy → q = 3 / 4 / 5. Not quite → q = 2, no rating.
- Grader inputs, strictness, fallback, and whether `rapidfuzz` short-circuits exact matches are still open.

**Data model hierarchy:** `Course → Topic → RevisionItem` (polymorphic on `format`: vocabulary or exam concept)

## Feature Decisions

Summarised from `decisions.md`, which is the source of truth and overrides `feasibility_report.md` where they conflict. Check its "Open questions" section before building anything touched by one.

**Sharing & the community pool (D1–D7)**
- **Give-to-get:** a learner sees other learners' items only if they share their own.
- Sharing is **all-or-nothing per course** — no per-item or per-collection sharing. (Per course vs per account is still pending confirmation.)
- Pool scope = all sharing learners in the **same course**.
- Others may see **that** a learner is revising an item, never **how well**. Mastery data (SM-2 state, scores) is used only in the background for gap calculation and must never be exposed to other users through the API or UI.
- Only learners who share contribute mastery data to that background calculation.
- The pool is shown **consolidated**: near-duplicates clustered by embeddings, ranked by importance + the learner's gap, filterable.

**Course baseline — slide-derived items (D8–D12)**
- Slide-derived items, organised by syllabus, are **always in the pool** (solves cold start; anchors syllabus coverage). Requires professor approval per course.
- AI-generated items are grounded **strictly in the course slides**, no external sources. Each item stores `source_slide` + a verbatim quote; the generator must reject any item whose quote is not on the cited slide. UI shows "From Lecture N, slide M".
- Slides that only make sense with the live lecture (bare diagrams, "discussed in class") are skipped.
- **No TA verification.** Quality control = slide citation + learner reports + votes.
- Reported wrong items are "grounded" — exact behaviour is an open question.

**Learning flow (D13–D15)**
- **Write first, then compare:** per topic, learners are prompted to write their own Q&A before seeing slide-derived items, then shown which slide-derived points they missed. The step is skippable at no cost.
- **Short-answer items only.** No numeric-with-tolerance, multiple-choice, or image items.

**Auth & course access (D19–D21)**
- Any Google account via Firebase Authentication; no `@fulbright.edu.vn` domain lock, no custom passwords. Personal review state is keyed by the Firebase user ID.
- FUV course access = self-declared student ID (unverified) + the course's catalogue code. The code identifies the course; it does not restrict access. Public content (e.g. IELTS) needs neither.
- Never show a learner's student ID to other learners.

**Scope (D16–D17, D26)**
- Demo courses (4): Data Structures & Algorithms, Computer Organization, Principles of Economics 1, Introduction to Psychology.
- Pilot with real students this semester, before final exams.
- Pilot capped at about 50 learners to keep LLM cost predictable; Gemini stays the grader — free tier for development with test data only, Vertex AI on faculty credits for real students (D26).

**Still open (do not assume an answer):** LLM grading details (grader inputs, strictness, fallback, `rapidfuzz` shortcut); meaning of "grounding" a reported item; whether private items are allowed; what happens when sharing is turned off; minimum cohort size before peer-derived signals show; consent text for background use of mastery data (Decree 13/2023); gap-analysis ownership between the two members.

## Development Phases

| Sprints | Focus | Cloud spend |
|---|---|---|
| 1–2 (Weeks 1–4) | Local Docker only — PostgreSQL + backend + React via `docker compose` | $0 |
| 3+ (Weeks 5–12) | Deploy to GCP (Cloud Run + Cloud SQL) | ~$12–18/mo |

Do not provision Cloud SQL before Sprint 3 — schema changes daily in early sprints and the faculty GCP credits are limited.

## Documents

- `feasibility_report.md` — full spec: MoSCoW scope, GCP architecture, SM-2 spec, sprint plan, risk register
- `diagram.md` — Mermaid concept diagram of the personal vs. community revision flow
- `use_cases.md` — use case diagrams and use case descriptions (UC1 review due items, UC2 join FUV course, UC3 write own Q&A)
- `UML_diagram.md` — use case, sequence, data flow (level 0 and 1) and state diagrams
- `architecture.md` — architecture sketch: style (layered, with a modular domain layer), main components, module interfaces and table ownership, the grading request path, local vs cloud setup, quality goals
- `diagrams/` — the SVG files embedded by `use_cases.md`, `UML_diagram.md` and `architecture.md`
- `decisions.md` — design decisions log (D1…); overrides `feasibility_report.md` where they conflict
- `prototype/index.html` — throwaway single-file UX prototype of the four use cases, the D22–D23 grading flow and the community pool (no backend, mock data, state in `localStorage`); open it directly in a browser. Not the start of the real app; values marked `PLACEHOLDER` in it are not decisions
