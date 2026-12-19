"""Replay the blinded decisions and local file checks on a complete Field 1 batch."""
import argparse
import hashlib
from collections import Counter
from pathlib import Path

import bench
from verify_output import VALIDATORS, verify


def evidence(task, result, language):
    if result["status"] == "failed":
        return "undelivered"
    if task not in VALIDATORS:
        return "unavailable"
    # Diagnostics are advisory and never alter a human decision.
    try:
        return verify(task, result["output"], language)["status"]
    except (ArithmeticError, ValueError, AssertionError, RecursionError):
        return "checker_error"


def replay(folder, raw, reviews):
    data, outputs, judged = bench.reviewed_outcomes(folder, raw, reviews)
    # Slot numbers keep provider labels out of these private diagnostics.
    slots = {m: i + 1 for i, m in enumerate(data["models"])}
    counts = Counter()
    diagnostic = Counter()
    reasons = Counter()
    rows = []
    for job in data["runs"]:
        rid = job["id"]
        result = outputs[rid]
        review = judged.get(rid)
        missed = [] if review is None else [i + 1 for i, ok in enumerate(review["checks"]) if not ok]
        outcome = "technical" if review is None else ("rubric" if missed else "pass")
        state = evidence(job["task"], result, data["language"])
        counts[outcome] += 1
        diagnostic[state] += 1
        for i in missed:
            reasons[f'{job["task"]}/{job["arm"]}/C{i}'] += 1
        if outcome == "pass" and state not in ("fail", "checker_error"):
            continue
        rows.append(dict(run=rid, slot=slots[job["model"]], task=job["task"], arm=job["arm"],
                         repeat=job["repeat"], outcome=outcome, missed=missed, diagnostic=state,
                         seconds=result["seconds"], revision_minutes=review["revision_minutes"] if review else None))
    bench.require(len(data["runs"]) == 3000 and len(slots) == 5, "Incomplete study")
    return dict(version="vea-failures-1", protocol=data["protocol"], batch=data["batch"],
                tasks=data["tasks"], graph=data["graph"], language=data["language"],
                raw_digest=bench.digest(raw), review_digest=bench.digest(reviews),
                tool_digest={name: hashlib.sha256((bench.HERE / name).read_bytes()).hexdigest()
                             for name in ("bench.py", "review_failures.py", "verify_output.py")},
                attempts=len(data["runs"]), outcomes=dict(counts), missed_by_task_and_arm=dict(reasons),
                diagnostics=dict(diagnostic), cases=rows)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for arg in ("folder", "raw", "reviews", "destination"):
        parser.add_argument(arg, type=Path)
    args = parser.parse_args()
    report = replay(args.folder, bench.load(args.raw), bench.load(args.reviews))
    bench.write(args.destination, report)
    print(report["attempts"], "attempts,", len(report["cases"]), "cases to inspect")


if __name__ == "__main__":
    main()
