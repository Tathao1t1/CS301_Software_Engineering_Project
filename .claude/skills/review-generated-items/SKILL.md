---
name: review-generated-items
description: Run the Question Generator workflow for a course (CS203, CS311, CS301, ECON101, CS201) — extract slides, generate items or learning journeys with Gemini, review the output with the user, recheck, and load into the database. Use when the user wants to generate, review, clean up, regenerate or load slide-derived revision items or learning journeys, or mentions `slides/<course>/generated/` or `slides/<course>/journeys/`.
---

# Generate, review and load slide-derived items

The Question Generator is a batch job (D54): `generate` only writes JSON files, a person reviews them, and only then `load` puts accepted items into `revision_items`. Your job in this workflow is the review: read every accepted item against its page, propose what to delete or fix, and act only on what the user approves.

All generator commands run inside the backend container. `<C>` is the course code (`CS203`, `CS311`, `CS301`, `ECON101` or `CS201`); `--topic N` is numbered from 1 in manifest order (`backend/app/modules/generator/manifests.py`) and can be repeated.

## 0. Preconditions

- OrbStack is running and `docker compose up -d` has started `db` and `backend`.
- The course PDFs are in `slides/<C>/` (git-ignored, mounted at `/slides`).
- `GEMINI_API_KEY` is in `.env` (only needed for `generate`).
- The course's manifest names an approval decision; otherwise `generate` stops with `NotApprovedForGemini`. Never work around that: an unapproved course must not go to Gemini (D28, D53).
- Only course material goes to Gemini here. Never paste learner data (answers, review log, student IDs) into a prompt or a generator input (D55).

## 1. Extract (no Gemini)

```bash
docker compose exec backend python -m app.modules.generator extract <C> --topic N
```

Prints pages per topic, how many were OCR'd and the character count. Flag to the user any topic with 0 pages or almost no characters (a missing or image-only file the OCR could not read) before generating.

## 2. Generate (uses Gemini free-tier quota)

Ask the user before generating, and say which topics. Regenerating a topic **overwrites its file, including any review edits**, and `slides/` is not in git, so there is no undo: if `slides/<C>/generated/NN-*.json` already exists, confirm the user really wants to replace it (or copy it aside first).

```bash
docker compose exec backend python -m app.modules.generator generate <C> --topic N
```

The free tier often returns 503; the client retries after 30, 90 and 180 s, then reports the topic as failed with nothing written. Re-run just that topic later.

## 3. Review — the main step

Show the items with their page text:

```bash
python3 .claude/skills/review-generated-items/scripts/items.py show slides/<C>/generated/NN-<slug>.json
python3 .claude/skills/review-generated-items/scripts/items.py show slides/<C>/generated/NN-<slug>.json --rejected
```

The automatic checks (`pipeline.check`) already enforce: known format, length limits, the quote is on the cited page (D9; on OCR pages, its words in order within a short stretch), no repeated question. They do **not** judge content. Check every accepted item for:

| Problem | Example | Action |
|---|---|---|
| Answer not supported by the quote or page | Answer adds a fact the page does not state | Drop, or fix the answer to what the page says |
| Question not self-contained | "What does the figure show?", "in this lecture" | Drop or reword |
| The question gives its answer away (D89) | "What is trained on the target data?" → "A classifier trained on the target data"; "the likelihood or the consequence?" | Ask it openly, without the answer's words or options |
| More than one thing asked, or it is unclear which answer is wanted (D89) | "What is X, and why, and how many…?" | Keep the one idea that matters; state the situation and numbers it needs |
| A gap sentence that no longer fits the question or answer (D89) | Question about the total cost, gap about "Technology B" | Rewrite the gap with the question |
| Not short-answer (D15) | Yes/no, true/false, multiple choice, a list of five things | Drop or reword |
| Answer is a formula (Open questions, D36/D53) | "Y = A·B + C̄" | Drop or reword as words |
| Trivial or logistics | Course codes, lecture dates, "what is the title of…" | Drop |
| Near-duplicate of another item | Same idea, different wording | Keep the clearer one |
| Wrong `format` label | Definition item marked `exam_concept` | Fix to `vocabulary` (D45: label only) |
| Answer would be hard to grade | Several equally valid answers, the target names only one | Reword the question to narrow it |

Also skim the rejected list. A good item rejected only for "quote is not on the cited page" can be rescued: change its `quote` to text copied exactly from the cached page text (or its `page`), leave it in `rejected`, and `recheck` will move it to `accepted`.

Report to the user as a numbered table (item number, verdict: keep / drop / edit, one-line reason, proposed new wording for edits), plus counts. Wait for approval. Do not edit the file before the user agrees.

Then apply:

- Drops: `python3 .claude/skills/review-generated-items/scripts/items.py drop FILE 3 7 12` (numbers from the `show` output of the **accepted** list; run once per round, since numbers shift after a drop).
- Edits: edit the JSON fields `question`, `answer`, `format` or `quote` with the Edit tool. Keep the file valid JSON and never change `document_file`.

## 4. Recheck (no Gemini)

```bash
docker compose exec backend python -m app.modules.generator recheck <C> --topic N
```

Re-runs the checks on `accepted` + `rejected`; hand-deleted items stay deleted. If an edited item dropped to `rejected`, show its reason and fix it or let it go.

## 5. Load

Confirm with the user, then:

```bash
docker compose exec backend python -m app.modules.generator load <C> --topic N
```

This writes to the **dev** database through `courses.add_slide_items` and skips questions the topic already has, so it is safe to re-run. Consequence for items already loaded: an edited answer with the same question is skipped (the database keeps the old answer), and a reworded question is added as a second item next to the old one. To reword or remove items that are already loaded, change the database first: back it up, update `question` and `answer` in place (learners keep their schedules) or delete the row (their history of it goes too), in one transaction, then `load`, which must report 0 new items. Review before the first load. Loaded items are not in any learner's set until the "start topic" slice exists (D47).

## Learning journeys (D64)

Same flow, other commands and folder: `journey <C> --topic N` writes `slides/<C>/journeys/NN-<slug>.json` (regenerating overwrites the file and any review edits), `journey-recheck`, then `journey-load` (re-checks, leaves flagged entries out, replaces the topic's stored journey).

A journey has `stops` (each a `question`, a `title` and `cards`), `takeaways` and `cheat_sheet`. Cards that failed a check carry a `problem`: fix the `cite.quote` from the cached page text or delete the card. Review every card for:

| Problem | Action |
|---|---|
| A fact, definition or formula the cited page does not support | Fix to what the page says, or delete |
| An `example` whose numbers are wrong, or an `analogy` that misleads | Fix or delete (these are not quote-checked) |
| A `think` card whose answer the stop has not shown | Reword or move it |
| LaTeX that will not render, or a `read_as` that spells out symbols | Fix |
| Stops out of lecture order, repeated content, logistics | Reorder, merge or delete |
| Text that runs on (cards must read in seconds) | Shorten |

Report per stop (keep / edit / delete with a reason), wait for approval, edit with the Edit tool keeping valid JSON, then `journey-recheck` and `journey-load`.

## Rules

- Never `git add` anything under `slides/` (course material, D28).
- Do not change the checks or the prompt as part of a review. If the same problem keeps coming back, tell the user and suggest changing `gemini.py` `INSTRUCTIONS` or `pipeline.rejection_reason` as a separate task (then `recheck` every topic).
- Finish with a short summary per topic: accepted before → after review, edits made, rejected items rescued, loaded count.
