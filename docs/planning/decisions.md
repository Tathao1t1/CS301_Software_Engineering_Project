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
| D8 | Slide-derived items, organised by the syllabus, are **always in the pool** (solves cold start; anchors the syllabus coverage layer). Requires professor approval per course (obtained, D28). | 2026-10-02 |
| D9 | AI-generated items are grounded **strictly in the course slides** — no external sources. Each item cites `source_slide` + verbatim quote; the generator rejects items whose quote is not on the cited slide. The UI shows "From Lecture N, slide M". | 2026-10-02 |
| D10 | Slides that only make sense with the live lecture (bare diagrams, "discussed in class") are **skipped** for now. | 2026-10-02 |
| D11 | **TA verification is removed entirely.** Quality control = slide citation + learner reports + votes. | 2026-10-02 |
| D12 | Wrong items reported by learners are "grounded". *(Exact meaning pending — see open questions.)* | 2026-10-02 |
| D28 | **Slide use approved.** Professor approval obtained for all 4 demo courses (D16): slide-derived items may be generated, the slides may be sent to Gemini / Vertex AI for generation, and the items may be visible to anyone who signs in (course codes are public, D21). Resolves the slide-permission and professor-approval open questions. Slides stay out of git (`slides/` is ignored). | 2026-10-23 |

## Learning flow

| # | Decision | Date |
|---|---|---|
| D13 | **Write first, then compare:** per topic, learners are prompted to write their own Q&A before seeing slide-derived items, with a **skip** option. After writing, the app shows which slide-derived points their own items did not cover. | 2026-10-02 |
| D14 | Skipping the write-first step **costs nothing** (for now). | 2026-10-02 |
| D15 | **Short-answer items only** for now. No numeric-with-tolerance, multiple-choice, or image items. | 2026-10-02 |
| D22 | **LLM grading decides correctness.** Each typed answer is graded by an LLM (Gemini) against the item's target answer, giving a verdict of **Correct** or **Not quite**. The learner can still override a "Not quite" verdict with "I was right". | 2026-10-14 |
| D23 | **The learner rates recall difficulty, not correctness.** Only after a Correct verdict (including an override), the learner picks **Hard / Good / Easy**. A "Not quite" verdict needs no rating. SM-2 quality: Not quite → q = 2 (interval resets); Hard / Good / Easy → q = 3 / 4 / 5. Replaces the prototype's 3-point self-rating (flow B) and its fixed verdict → q mapping (flow A). | 2026-10-14 |
| D25 | **Review starts with the due list.** Opening Review shows the items that are due, grouped by course topic or set, before any question. The learner can review everything due or one group. | 2026-10-14 |

## Data model & grading details

| # | Decision | Date |
|---|---|---|
| D29 | **Item ownership.** A revision item has an **author** (the learner who wrote it; empty for slide-derived items) and an **optional topic** (empty for personal items outside any course, e.g. vocabulary added in UC4). A separate table links each learner to the items in their personal set; review state hangs off that link. `Course → Topic → RevisionItem` still holds for course items. | 2026-11-11 |
| D30 | **Exact-match shortcut.** If the typed answer equals the target answer after normalising (Unicode NFC, case-folding, trimming and collapsing whitespace, unifying quote and dash variants, dropping trailing punctuation), the verdict is Correct without calling Gemini. A mismatch never means Not quite; it only means "ask Gemini". Diacritics and internal punctuation are kept. No fuzzy (`rapidfuzz`) threshold in the first version. | 2026-11-11 |
| D31 | **Grader fallback.** When Gemini times out or is unavailable, the app shows the target answer and the learner marks their own answer right or wrong; the flow then continues as in D23. The review log records that the verdict was self-marked. | 2026-11-11 |
| D32 | **Abandoned verdicts.** If the learner leaves after the verdict but before the outcome is recorded, the schedule is unchanged and the item stays due; the pending review-log entry is ignored. | 2026-11-11 |

## Scope & schedule

| # | Decision | Date |
|---|---|---|
| D16 | Demo courses (4): **Data Structures & Algorithms, Computer Organization, Principles of Economics 1, Introduction to Psychology.** | 2026-10-02 |
| D17 | Pilot with real students **this semester, before final exams**. | 2026-10-02 |
| D26 | **Pilot capped at 50 learners; Gemini stays the grader.** The pilot is limited to about 50 learners to keep LLM cost predictable. Grading and question generation stay on Gemini (D22): the Gemini API free tier during development with test data only, Vertex AI on the faculty credits once real students join. Estimated LLM cost for the pilot: about $5–20 a month for grading (up to about $50 in a heavy exam month on a Flash model at 2027 prices) and under $10 one-time to generate the four demo courses. | 2026-10-21 |

## Team

| # | Decision | Date |
|---|---|---|
| D27 | **Solo development.** The project is built by one developer; the Member 1 / Member 2 split (generalist vs AI specialist) no longer applies. Module boundaries stay as a design goal for maintainability, not for dividing work. Scope sized for two people may need cutting. | 2026-10-14 |

## Tech stack

| # | Decision | Date |
|---|---|---|
| D18 | **Backend: Python + FastAPI, single service** (no separate Node API). Rationale: grading (`rapidfuzz`), embeddings, slide extraction (`python-pptx`/PyMuPDF) and Gemini SDK are strongest in Python; one backend language for the whole project. Frontend stays React + TypeScript (Vite); API types shared via FastAPI OpenAPI → `openapi-typescript` codegen. Avoid heavy imports (e.g. scikit-learn) to keep Cloud Run cold starts low — cluster via pgvector nearest-neighbour queries. | 2026-10-02 |

## Authentication & course access

| # | Decision | Date |
|---|---|---|
| D19 | **Open sign-in:** any Google account via Firebase Authentication. The `@fulbright.edu.vn` domain lock is removed (professor's advice; reduces workload and opens the app to IELTS learners). No custom passwords. Personal review state is keyed by the Firebase user ID. | 2026-10-04 |
| D20 | **FUV course access = student ID + course code.** To enter an FUV course a learner enters their student ID (self-declared, not verified) and that course's code. Public content (e.g. IELTS) needs neither. | 2026-10-04 |
| D21 | **Course code = the ordinary catalogue code** (e.g. `CS201`, `ECON101`), not a secret. It identifies the course; it does not restrict access. FUV course access is therefore on an honour basis. | 2026-10-04 |
| D24 | **Join university course** (replaces "Join FUV course"; extends D20). A learner enters a **university code** (e.g. `FUV` for Fulbright University Vietnam), their student ID and the course code. A course is identified by university code + course code, since catalogue codes can repeat across universities. FUV is the only university in the pilot. | 2026-10-14 |

## Open questions

- **"Ground the wrong items" (D12):** does a reported item get hidden from everyone, flagged with a warning, or hidden only after N reports? Who un-grounds it?
- **Pilot timing (D17):** spaced repetition needs weeks to show anything; a pilot only just before finals leaves no time to iterate or measure. Target start week?
- **Gap-analysis module boundary (D27):** proposed — the Review Engine computes coverage over opaque groups of item IDs (`gap_signals`); Courses & Content owns syllabus → concepts and item ↔ concept links. Not yet confirmed.
- **LLM grading details (D22):** what the grader sees (target answer only, or also the slide quote) and how strict it is on partial answers. *(Fallback and exact-match shortcut resolved by D30–D31.)*
- **Named vs counted** revising presence (D3).
- **Private items** under all-or-nothing sharing — allowed or not?
- **Turning sharing off** — what happens to own items in the pool and to others' forks.
- **Consent text** for background use of mastery data (Decree 13/2023).
- **Minimum cohort size k** before any peer-derived signal is shown.
- **Mastery threshold:** how long an item's interval must be before it counts as Mastered (state diagram in `UML_diagram.md`).
- **Student ID (D20):** what is it used for, given it is unverified? Must be covered by the consent text and never shown to other learners.

## Report sections to update

Done 2026-10-23: `feasibility_report.md` v4.0 reflects D1–D27 (open sign-in, give-to-get pool, slide baseline and Question Generator as Must-Have, LLM grading, no TA badges, solo developer, 4-course pilot, Gantt markers).
