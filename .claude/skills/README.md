# Project skills

Claude Code loads each `<name>/SKILL.md` in this folder as a project skill. Type `/<name>` to run one, or let Claude pick it from its description.

| Skill | What it does | Source |
|---|---|---|
| `review-generated-items` | The Question Generator workflow for a course: extract → generate → review each item against its page with the user → recheck → load. Includes `scripts/items.py` to show items next to their page text and drop items by number. | Written for this project |
| `grill-me` | Starts a relentless interview to stress-test a plan or design. Only runs when typed (`disable-model-invocation`); it hands off to `grilling`. | [mattpocock/skills](https://github.com/mattpocock/skills), MIT, vendored unchanged (see `LICENSE` in each folder) |
| `grilling` | The interview itself: works through the design tree in rounds of numbered questions, each with a recommended answer, and looks up facts instead of asking for them. | Same as above |

Use `/grill-me` before starting a new slice (for example the Gemini grader or join course) to settle open decisions, then record the outcome in `docs/planning/decisions.md`.
