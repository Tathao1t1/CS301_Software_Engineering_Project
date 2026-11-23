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
| D53 | **Advanced Deep Learning (CS311) approved and added.** The CS311 professor has approved sending its course materials to Gemini / Vertex AI for item generation, on the same terms as D28. CS311 joins Computer Organization (catalogue code **CS203**) as a pilot course; Data Structures & Algorithms stays in the seed as a placeholder (amends D36). Topics for CS203 and CS311 follow the lectures in the course materials. | 2026-11-16 |
| D54 | **Generator sources and citation** (amends D9). The generator reads lecture slides **and review material** (worksheets, quizzes, review guides, answer keys, the sample midterm), not labs, syllabi, code walkthroughs, assignments or notebooks. Worksheet and quiz questions become short-answer items, with answers taken from the answer key where one exists. Each item cites a **document and page** (`source_document`, `source_slide`) plus a verbatim quote; the quote check is unchanged. Slides that are images with no text layer are read by OCR (Tesseract), and the quote is checked against that same OCR text; Gemini also sees the page image. Because OCR interleaves two-column slides, on OCR pages a quote also passes if its words appear on the page in the same order within a short stretch (at most about three times the quote's length); pages with a text layer need the exact passage. Generated items are written to files, reviewed by hand, then loaded; loading skips questions a topic already has. Target answers must not be formulas (the proposal in Open questions, applied for now). | 2026-11-16 |
| D55 | **Free tier for slide generation during development** (amends D26). Course slides and review material (approved under D28, D53) are sent to the Gemini API free tier for item generation while the app is in development, accepting that Google may use free-tier inputs to improve its products. Learner data (answers, review results, student IDs) still never goes to the free tier; real students use Vertex AI on the faculty credits. Paid tier estimated at about $2–4 per full run of both courses if needed later. The free tier offers no Pro model to new keys, so generation uses the newest working Flash model (`gemini-3.6-flash`), set by `GEMINI_GENERATION_MODEL`, until a paid or Vertex AI project allows a stronger one (D39). | 2026-11-16 |
| D57 | **Software Engineering (CS301) approved and added.** The CS301 professor has approved sending its course materials to Gemini / Vertex AI for item generation, on the same terms as D28. CS301 joins CS203 and CS311 as a pilot course. Its topics follow the lectures provided: Lectures 1–6 and Software Architecture (numbered Lecture 8; no Lecture 7 file yet), each course ending with General Review (D56). | 2026-11-19 |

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
| D38 | **Grader inputs and strictness.** Gemini sees the question, the target answer, the learner's answer and, when the item has one, the slide quote. Verdict is **Correct** when the answer contains every key idea of the target in any wording, **Not quite** when a key idea is missing or wrong. Spelling, grammar and extra correct detail are ignored. The grader returns a one-sentence reason, shown to the learner. Resolves the grading-details open question (D22). | 2026-11-13 |
| D39 | **Models.** Gemini stays for the deployed app (D26). Grading uses the cheapest Gemini Flash tier; generation uses a stronger Gemini model, since it runs once per course. Both model names are configuration settings behind one grader interface and one generator interface, so another model (e.g. Gemma) can be compared later using the review log. Self-hosting an open model was rejected: a cloud GPU bills per hour and costs far more than per-token calls at pilot scale. Check current prices and model names when the grader slice starts. | 2026-11-13 |
| D40 | **Grader timeout.** The app waits 8 seconds for Gemini, then switches to the self-marking fallback (D31). No automatic retry. The value is a tunable constant. | 2026-11-13 |
| D41 | **User ID from the first slice.** All learner data is keyed by a user ID from the items slice onward. Until Firebase auth is built, a development-only stub supplies a fixed test user; the auth slice replaces only the stub. | 2026-11-13 |
| D42 | **Personal items: one default group.** Personal items outside a course (UC4) go into one default personal group per learner. Named sets (D25 "set") come later. | 2026-11-13 |
| D43 | **Student ID purpose.** The self-declared student ID (D20) is stored only to count distinct pilot participants and to match feedback to usage. It is never shown to anyone and never used for access. Resolves the student-ID open question. | 2026-11-13 |
| D44 | **Mastered = interval of 21 days or more.** A display label only; no effect on scheduling. The value is a constant. Resolves the mastery-threshold open question. | 2026-11-13 |
| D45 | **Items slice scope.** Tables for course, topic, item and the learner–item link (D29); an "add item" form and a "my items" list for personal items; a seed script that creates the courses and their topics. No editing screens for courses or topics. `format` (vocabulary / exam concept) is stored as a label with no difference in behaviour. | 2026-11-13 |
| D46 | **Editing and removing own items.** A learner can edit the question and answer of an item they wrote; the schedule is kept. Removing an item from their set deletes its review state. | 2026-11-13 |
| D47 | **Slide-derived items enter a set per topic.** Joining a course adds nothing to the learner's set. The learner starts topics one at a time; a topic's items are added when they start it. An item is due immediately when it enters a set. No daily new-item limit in the first version. | 2026-11-13 |
| D48 | **Day boundary.** "Due" is decided by calendar date in Vietnam time (Asia/Ho_Chi_Minh) for everyone, not by exact hours or per-learner time zone. | 2026-11-13 |
| D49 | **Session rules.** Only due items can be reviewed (no "practise anyway" mode). After Not quite the item is due the next day, with no second attempt in the same session. Within the chosen group (D25), items are asked oldest due date first. | 2026-11-13 |
| D50 | **Review log.** One row per attempt: the learner–item link, the typed answer, the verdict, how it was reached (exact match, Gemini, or self-marked), the grader's reason, whether "I was right" was used, the rating, and the ease factor and interval before and after. The row is created at the verdict with an empty outcome and completed only when the learner presses a button: Hard / Good / Easy after Correct, "Continue" or "I was right" after Not quite. An incomplete row is ignored and the item is asked again as a fresh attempt (extends D32). Typed answers are readable only by that learner and the developer. | 2026-11-13 |
| D51 | **Ease factor after Not quite.** Not quite (q = 2) resets the interval to 1 day and leaves the ease factor unchanged, as in original SM-2. The EF formula applies only for q ≥ 3. | 2026-11-13 |
| D56 | **Personal items belong to a course** (replaces D42; amends D29). There is no per-learner personal group: the course is the group. When adding an item, the learner picks one of their courses and then either one of its topics or **General Review**, a topic every course has for questions that fit no single lecture topic (e.g. CS203 → General Review). Every item therefore has a topic. Personal items stay private to their author (sharing is the pool, D1–D7); the due list groups items by course and topic (D25). Vocabulary outside the FUV courses goes under a public course's General Review (D20). Until join course is built, the learner can pick any seeded course. | 2026-11-19 |
| D58 | **Study first, then recall** (amends D49). Every question in a review session has a "Show answer first" option: the answer is shown like a flashcard, then hidden, and the learner types it from memory. On a new item this is studying, and grading goes on as usual. On an item reviewed before, looking first makes the attempt Not quite (verdict source `peeked`, no grader call, no "I was right"), so it comes back the next day. Every attempt records whether the learner looked (`peeked` in the review log, D50). Like self-marking (D31) it relies on the learner's honesty, since their own answers are visible in My questions anyway. | 2026-11-20 |
| D59 | **"I don't know" skips a question.** During review the learner can press "I don't know" instead of typing. It is sent as a blank answer, which counts as Not quite straight away (verdict source `skipped`, no grader call, no "I was right"): the target answer is shown and the item comes back the next day. This applies to new and reviewed items alike. | 2026-11-20 |
| D60 | **Key terms are enough** (amends D38). A typed answer is Correct when it contains the essential terms or concepts of the target answer that the question does not already give, in any wording, language or abbreviation, and says nothing that contradicts the target. A short list of the right terms is enough; full sentences and a full explanation are not required. Spelling, grammar and extra correct detail are ignored. Not quite when an essential term is missing, a term is used wrongly (right word, wrong meaning or relationship) or a wrong claim is added. Gemini decides which terms are essential at grading time; storing keywords on each item is the fallback if its verdicts prove inconsistent. The one-sentence reason names the missing or wrong term. | 2026-11-23 |
| D61 | **Grader model and log.** Grading uses `gemini-3.5-flash-lite`, the cheapest Flash tier ($0.30 input / $2.50 output per million tokens on 2026-11-23, the same on Vertex AI), with the minimal thinking level and temperature 0; the name is the setting `GEMINI_GRADING_MODEL` (D39). Each grader verdict stores the model's name in the review log (`grader_model`), so models can be compared later from real attempts. The 8-second wait (D40) is enforced by the HTTP client, because the API refuses deadlines under 10 seconds. In development the grader uses the same free-tier key as the generator, so only test answers may be graded (D26); the free tier also allows only 15 grading requests a minute. Real learners need Vertex AI, which comes with the deploy slice. | 2026-11-23 |
| D63 | **Study a topic before review** (amends D58). Each lecture topic on the Courses screen has a **Study** page listing the topic's slide-derived questions with their answers, page citations and slide quotes, followed by the learner's own questions in that topic; it never shows other learners' items or any review state (D4). It works before the topic is started and is read-only: studying adds nothing to the set and does not change the schedule. Two views: a list whose answers can be hidden and revealed one by one, and flashcards. Like D58's "Show answer first" it relies on honesty: reading an answer here does not count as a peek in review. A lecture's slides are listed before its review material. **Planned, only after sign-in, deployment and join course, if time allows before finals:** a per-topic summary and a mind map, generated together from the slides by the Question Generator (course material only, D55), each point citing a page and checked like item quotes (D9), reviewed by hand, stored by Courses & Content and shown on the Study page; the mind map first as a collapsible outline. | 2026-11-23 |

## Scope & schedule

| # | Decision | Date |
|---|---|---|
| D16 | Demo courses (4): **Data Structures & Algorithms, Computer Organization, Principles of Economics 1, Introduction to Psychology.** *(Replaced by D36.)* | 2026-10-02 |
| D17 | Pilot with real students **this semester, before final exams**. | 2026-10-02 |
| D26 | **Pilot capped at 50 learners; Gemini stays the grader.** The pilot is limited to about 50 learners to keep LLM cost predictable. Grading and question generation stay on Gemini (D22): the Gemini API free tier during development with test data only, Vertex AI on the faculty credits once real students join. Estimated LLM cost for the pilot: about $5–20 a month for grading (up to about $50 in a heavy exam month on a Flash model at 2027 prices) and under $10 one-time to generate the four demo courses. | 2026-10-21 |
| D33 | **Final exams start 2026-12-21.** The pilot runs in the roughly two weeks before that (target start 2026-12-09), so it is a short usability pilot, not a measurement of long-term retention. Resolves the pilot-timing open question (D17). *(Target date replaced by D37.)* | 2026-11-11 |
| D34 | **No formal consent text for the class project.** A full Decree 13/2023 consent flow is out of scope. Minimum kept: a short plain-language notice when joining a course, saying that the student ID is stored and that review results are used in the background for sharing learners (D4–D5). | 2026-11-11 |
| D35 | **Committed scope ends at the generator.** The professor accepts the project stopping at the Sprint 3 or Sprint 4 content of `feasibility_report.md` §6. Committed: items, review loop with SM-2, Gemini grader, auth, GCP deployment (Cloud Run + Cloud SQL), question generator. Built only if time allows: write-first, the community pool and gap ranking. The open questions about the pool do not block the committed scope. | 2026-11-13 |
| D36 | **Courses (replaces D16).** First courses: **Computer Organization** and **Data Structures & Algorithms**, both approved under D28; the generator is built and checked on these. Possible later additions: Deep Learning and Principles of Economics 1. Introduction to Psychology is dropped. Deep Learning is not covered by D28 and needs its professor's approval before any slide is sent to Gemini. | 2026-11-13 |
| D37 | **Pilot timing (replaces the date in D33).** The pilot with real students still happens, but the 2026-12-09 target is removed. It starts when sign-in, join course and LLM-graded review of slide-derived and personal items are deployed, without waiting for write-first or the pool; the date is set at that point. Learners are recruited from the developer's friends and classmates; 50 stays a cap (D26), not a target. Finals still start 2026-12-21. | 2026-11-13 |

## Team

| # | Decision | Date |
|---|---|---|
| D27 | **Solo development.** The project is built by one developer; the Member 1 / Member 2 split (generalist vs AI specialist) no longer applies. Module boundaries stay as a design goal for maintainability, not for dividing work. Scope sized for two people may need cutting. | 2026-10-14 |
| D52 | **Changes stay inside one or two modules** (professor's advice). Modules and features are built so that changing or updating a feature means editing one or two modules, not many. In practice: each module owns its tables and hides its rules behind a small interface; other modules call that interface and never query its tables. Set membership (`learner_items`) belongs to Courses & Content; review state and the review log belong to the Review Engine, one state row per `learner_items` row (D29). When a design would force a routine change to touch three or more modules, treat that as a sign the boundary is wrong. | 2026-11-13 |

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
- **Gap-analysis module boundary (D27):** proposed — the Review Engine computes coverage over opaque groups of item IDs (`gap_signals`); Courses & Content owns syllabus → concepts and item ↔ concept links. Not yet confirmed.
- **Named vs counted** revising presence (D3).
- **Private items** under all-or-nothing sharing — allowed or not?
- **Turning sharing off** — what happens to own items in the pool and to others' forks.
- **Minimum cohort size k** before any peer-derived signal is shown.
- **Deep Learning (D36, D53):** slide approval is settled (D53). Still open: whether items may have a formula as the answer. The generator applies the proposal for now (formulas allowed in the question, rendered with KaTeX, but the target answer must be words; items whose answer would be a formula or derivation are skipped).

All of the above except the Deep Learning question concern the community pool, which is outside the committed scope (D35); they wait until the pool is started.

## Report sections to update

Done 2026-10-23: `feasibility_report.md` v4.0 reflects D1–D27 (open sign-in, give-to-get pool, slide baseline and Question Generator as Must-Have, LLM grading, no TA badges, solo developer, 4-course pilot, Gantt markers).
