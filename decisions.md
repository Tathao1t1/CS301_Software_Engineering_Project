# Decisions Log

Decisions made during design review. Newest at the bottom. Each entry supersedes anything contradicting it in `feasibility_report.md` until the report is updated.

## Sharing & the community pool

| # | Decision | Date |
|---|---|---|
| D1 | **Give-to-get:** a learner sees other learners' items only if they share their own. | 2026-10-02 |
| D2 | **All-or-nothing sharing, per course.** No per-item or per-collection sharing. *(Scope "per course" vs "per account" pending confirmation.)* | 2026-10-02 |
| D3 | Others can see **that** a learner is revising an item, never **how well**. | 2026-10-02 |
| D4 | Mastery data (SM-2 state, scores) is used **only in the background** for gap calculation; never displayed to other users. | 2026-10-02 |
| D5 | Only learners who share contribute their mastery data to the background calculation. | 2026-10-02 |
| D6 | Pool scope = all sharing learners in the **same course**. | 2026-10-02 |
| D7 | The pool is shown **consolidated**: near-duplicate questions clustered (embeddings), ranked by importance + learner's gap, filterable. | 2026-10-02 |

## Course baseline (slide-derived items)

| # | Decision | Date |
|---|---|---|
| D8 | Slide-derived items, organised by the syllabus, are **always in the pool** (solves cold start; anchors the syllabus coverage layer). Requires professor approval per course. | 2026-10-02 |
| D9 | AI-generated items are grounded **strictly in the course slides** — no external sources. Each item cites `source_slide` + verbatim quote; the generator rejects items whose quote is not on the cited slide. The UI shows "From Lecture N, slide M". | 2026-10-02 |
| D10 | Slides that only make sense with the live lecture (bare diagrams, "discussed in class") are **skipped** for now. | 2026-10-02 |
| D11 | **TA verification is removed entirely.** Quality control = slide citation + learner reports + votes. | 2026-10-02 |
| D12 | Wrong items reported by learners are "grounded". *(Exact meaning pending — see open questions.)* | 2026-10-02 |

## Learning flow

| # | Decision | Date |
|---|---|---|
| D13 | **Write first, then compare:** per topic, learners are prompted to write their own Q&A before seeing slide-derived items, with a **skip** option. After writing, the app shows which slide-derived points their own items did not cover. | 2026-10-02 |
| D14 | Skipping the write-first step **costs nothing** (for now). | 2026-10-02 |
| D15 | **Short-answer items only** for now. No numeric-with-tolerance, multiple-choice, or image items. | 2026-10-02 |

## Scope & schedule

| # | Decision | Date |
|---|---|---|
| D16 | Demo courses (4): **Data Structures & Algorithms, Computer Organization, Principles of Economics 1, Introduction to Psychology.** | 2026-10-02 |
| D17 | Pilot with real students **this semester, before final exams**. | 2026-10-02 |

## Tech stack

| # | Decision | Date |
|---|---|---|
| D18 | **Backend: Python + FastAPI, single service** (no separate Node API). Rationale: grading (`rapidfuzz`), embeddings, slide extraction (`python-pptx`/PyMuPDF) and Gemini SDK are strongest in Python; one backend language for both members. Frontend stays React + TypeScript (Vite); API types shared via FastAPI OpenAPI → `openapi-typescript` codegen. Avoid heavy imports (e.g. scikit-learn) to keep Cloud Run cold starts low — cluster via pgvector nearest-neighbour queries. | 2026-10-02 |

## Authentication & course access

| # | Decision | Date |
|---|---|---|
| D19 | **Open sign-in:** any Google account via Firebase Authentication. The `@fulbright.edu.vn` domain lock is removed (professor's advice; reduces workload and opens the app to IELTS learners). No custom passwords. Personal review state is keyed by the Firebase user ID. | 2026-10-04 |
| D20 | **FUV course access = student ID + course code.** To enter an FUV course a learner enters their student ID (self-declared, not verified) and that course's code. Public content (e.g. IELTS) needs neither. | 2026-10-04 |
| D21 | **Course code = the ordinary catalogue code** (e.g. `CS201`, `ECON101`), not a secret. It identifies the course; it does not restrict access. FUV course access is therefore on an honour basis. | 2026-10-04 |

## Open questions

- **"Ground the wrong items" (D12):** does a reported item get hidden from everyone, flagged with a warning, or hidden only after N reports? Who un-grounds it?
- **Pilot timing (D17):** spaced repetition needs weeks to show anything; a pilot only just before finals leaves no time to iterate or measure. Target start week?
- **Gap-analysis ownership:** proposed — Review Engine (Member 2) computes coverage over opaque groups of item IDs; Member 1 owns syllabus → concepts and item ↔ concept links. Not yet confirmed.
- **SM-2 rating scale** (1–5 in report vs 0–5 in SM-2) and verdict → q mapping.
- **Named vs counted** revising presence (D3).
- **Private items** under all-or-nothing sharing — allowed or not?
- **Turning sharing off** — what happens to own items in the pool and to others' forks.
- **Consent text** for background use of mastery data (Decree 13/2023).
- **Minimum cohort size k** before any peer-derived signal is shown.
- **Member 2 access** — sign-in solved by D19 (any Google account); IAM on the faculty GCP project still open.
- **Student ID (D20):** what is it used for, given it is unverified? Must be covered by the consent text and never shown to other learners.
- **Slide permission under D21:** course codes are public, so anyone can reach slide-derived items. Ask professors for approval on that basis ("visible to anyone who signs in"), not "FUV students only".
- **Professor approvals** — slide permission + sending slides to Vertex AI, ×4 courses.

## Report sections to update

- §2 / §2.1 — remove "cohort gap analysis" from Member 2 unless ownership confirmed; add Question Generator as Must-Have.
- §3.1 — community bank → all-or-nothing give-to-get pool; add slide-derived baseline; add write-first flow.
- §3.2 / R3 — remove TA badge; replace with slide citation + reports + votes.
- §3.3 — move embeddings/clustering and Vertex AI generation out of Could-Have.
- §6 — fix Gantt `done`/`active` markers; pilot scope 1 course → 4.
- R5 — cold start now handled by slide baseline, not synthetic telemetry.
- §2.1 note / §3.1 / §4.1 / §4.2 / §5.1 / §8 — remove the `@fulbright.edu.vn` domain lock; replace with open Google sign-in + student ID and course code for FUV courses (D19, D20).
