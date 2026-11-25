"""Check the Gemini grader's strictness against hand-labelled answers (D60). Calls Gemini.

    docker compose exec -e PYTHONPATH=/app backend python scripts/grader_check.py \
        [--model NAME] [--repeat N] [--pause SECONDS]

Prints every case where the grader disagrees with the label, the agreement rate and call
times. --repeat runs each case N times to show whether verdicts are stable. Cases are in
grader_cases.json next to this file; they are test data, not learner answers (D26).
"""

import argparse
import json
import sys
import time
from pathlib import Path

from app.config import settings
from app.modules.review import GeminiGrader, GraderUnavailable


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--model", default=settings.gemini_grading_model)
    parser.add_argument("--repeat", type=int, default=1)
    # The free tier allows only a few requests a minute.
    parser.add_argument("--pause", type=float, default=4.5, help="seconds between calls")
    args = parser.parse_args()
    if not settings.gemini_api_key:
        print("GEMINI_API_KEY is not set.")
        return 1

    cases = json.loads((Path(__file__).parent / "grader_cases.json").read_text())
    grader = GeminiGrader(settings.gemini_api_key, args.model)
    agree = total = unavailable = unstable = 0
    times: list[float] = []

    for number, case in enumerate(cases, 1):
        verdicts = []
        for _ in range(args.repeat):
            time.sleep(args.pause)
            start = time.monotonic()
            try:
                verdict = grader.grade(
                    question=case["question"], target=case["target"],
                    answer=case["answer"], quote=None,
                )
            except GraderUnavailable as error:
                unavailable += 1
                print(f"{number:>2} UNAVAILABLE {case['kind']}: {error}"[:200])
                continue
            finally:
                times.append(time.monotonic() - start)
            verdicts.append(verdict)
            total += 1
            if verdict.correct == case["expected"]:
                agree += 1
            else:
                label = "correct" if case["expected"] else "not quite"
                print(f"{number:>2} WRONG ({case['kind']}, expected {label})")
                print(f"     answer: {case['answer']}")
                print(f"     reason: {verdict.reason}")
        if len({v.correct for v in verdicts}) > 1:
            unstable += 1
            print(f"{number:>2} UNSTABLE ({case['kind']}): verdict changed between runs")

    times.sort()
    print(f"\n{args.model}: {agree}/{total} agree with the label, {unavailable} unavailable, "
          f"{unstable} unstable cases")
    if times:
        print(f"call time: median {times[len(times) // 2]:.2f} s, max {times[-1]:.2f} s "
              f"(timeout 8 s)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
