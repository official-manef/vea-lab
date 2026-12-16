#!/usr/bin/env python3
"""Offline deterministic checks for the VEA lab (stdlib only; zero model calls).

1. Legacy 3-skill router baseline formula vs a direct yes+privacy baseline on both frozen
   synthetic router holdouts (main holdout + precommitted blind holdout).
2. Structural/hash audit of all eight registered skills via the trusted catalog/loader.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import sys
import tempfile
from pathlib import Path
from typing import Any

REPO_ROOT = Path(__file__).resolve().parents[2]
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

from tools.common.io_utils import atomic_write_json  # noqa: E402
from tools.package.validator import validate_skill_dir  # noqa: E402
from tools.router.benchmark import _score_cases, run_frozen_benchmark  # noqa: E402
from tools.router.catalog import load_router_catalog  # noqa: E402
from tools.router.loader import load_selected_skills  # noqa: E402

SKILL_IDS = (
    "clear-writing",
    "code-review",
    "codebase-map",
    "concise-output",
    "debugging",
    "memory",
    "requirements",
    "ui-audit",
)


def _effective(case: dict[str, Any], qid: str) -> str | None:
    if qid in case.get("human_answers", {}):
        return case["human_answers"][qid]
    if qid in case.get("ai_evidence", {}):
        return case["ai_evidence"][qid]
    return None


def _direct_yes_privacy_prediction(case: dict[str, Any]) -> set[str]:
    """Naive baseline: direct yes answers + hard privacy veto, no probability model."""
    selected: set[str] = set()
    if _effective(case, "needs_code_review") == "yes":
        selected.add("code-review")
    if _effective(case, "needs_writing_polish") == "yes":
        selected.add("clear-writing")
    memory_yes = _effective(case, "needs_prior_context") == "yes"
    vetoed = _effective(case, "privacy_veto") == "yes" or _effective(case, "confirm_private_intent") == "no"
    cleared_needed = _effective(case, "confirm_private_intent") == "no"  # denied
    if memory_yes and not vetoed and not cleared_needed:
        selected.add("memory")
    return selected


def _direct_metrics(cases: list[dict[str, Any]]) -> dict[str, Any]:
    tp = fp = fn = tn = 0
    exact = 0
    per_skill: dict[str, dict[str, int]] = {
        sid: {"tp": 0, "fp": 0, "fn": 0, "tn": 0} for sid in ("memory", "clear-writing", "code-review")
    }
    for case in cases:
        gt = {k: bool(v) for k, v in case["ground_truth"].items()}
        pred = _direct_yes_privacy_prediction(case)
        if pred == {k for k, v in gt.items() if v}:
            exact += 1
        for sid in per_skill:
            y = gt[sid]
            p = sid in pred
            row = per_skill[sid]
            if p and y:
                tp += 1
                row["tp"] += 1
            elif p and not y:
                fp += 1
                row["fp"] += 1
            elif not p and y:
                fn += 1
                row["fn"] += 1
            else:
                tn += 1
                row["tn"] += 1
    precision = round(tp / (tp + fp), 6) if (tp + fp) else None
    recall = round(tp / (tp + fn), 6) if (tp + fn) else None
    f1 = (
        round(2 * precision * recall / (precision + recall), 6)
        if precision is not None and recall is not None and (precision + recall) > 0
        else None
    )
    per_skill_out = {}
    for sid, row in per_skill.items():
        p = row["tp"] / (row["tp"] + row["fp"]) if (row["tp"] + row["fp"]) else None
        r = row["tp"] / (row["tp"] + row["fn"]) if (row["tp"] + row["fn"]) else None
        per_skill_out[sid] = {
            **row,
            "precision": round(p, 6) if p is not None else None,
            "recall": round(r, 6) if r is not None else None,
        }
    return {
        "n_cases": len(cases),
        "exact_case_match": exact,
        "exact_case_rate": round(exact / len(cases), 6) if cases else None,
        "tp": tp,
        "fp": fp,
        "fn": fn,
        "tn": tn,
        "precision": precision,
        "recall": recall,
        "f1": f1,
        "per_skill": per_skill_out,
    }


def _f1_from_row(row: dict[str, Any]) -> float | None:
    tp, fp, fn = row.get("tp", 0), row.get("false_positives", row.get("fp", 0)), row.get("fn", 0)
    p = tp / (tp + fp) if (tp + fp) else None
    r = tp / (tp + fn) if (tp + fn) else None
    return round(2 * p * r / (p + r), 6) if p is not None and r is not None and (p + r) > 0 else None


def router_baseline_comparison() -> dict[str, Any]:
    catalog = load_router_catalog(REPO_ROOT)
    baseline_thresh = float(catalog["defaults"].get("baseline_select_threshold", 0.65))
    main_path = REPO_ROOT / "evals" / "router" / "synthetic-benchmark.json"
    blind_path = REPO_ROOT / "evals" / "router" / "synthetic-benchmark-blind.json"
    main_data = json.loads(main_path.read_text(encoding="utf-8"))
    blind_data = json.loads(blind_path.read_text(encoding="utf-8"))
    datasets = {
        "main_holdout": main_data["holdout"],
        "blind_holdout": blind_data["holdout"],
    }
    out: dict[str, Any] = {
        "verification_layer": "deterministic_offline",
        "is_live_model_eval": False,
        "synthetic": True,
        "old_router_definition": "previous main formula: group_damping=1.0, ai_evidence_weight=1.0, select_threshold=0.65",
        "direct_baseline_definition": "select skill when effective needs_* answer is yes; memory also requires privacy_veto != yes and confirm_private_intent != no",
        "datasets": {},
        "live_benchmark_check": None,
    }
    for name, cases in datasets.items():
        old = _score_cases(
            catalog,
            cases,
            group_damping=1.0,
            ai_evidence_weight=1.0,
            select_threshold=baseline_thresh,
        )
        old_out = {k: v for k, v in old.items() if k not in ("per_case_brier", "feedback_records")}
        old_out["f1"] = _f1_from_row(old)
        direct = _direct_metrics(cases)
        out["datasets"][name] = {"old_router_baseline": old_out, "direct_yes_privacy_baseline": direct}
    # Existing full frozen benchmark (holdout + blind) for reproducibility.
    full = run_frozen_benchmark(REPO_ROOT)
    out["live_benchmark_check"] = {
        "benchmark_id": full["benchmark_id"],
        "dataset_sha256": full["dataset_sha256"],
        "holdout_cases": full["holdout_cases"],
        "train_guarded_policy_holdout": full["train_guarded_policy_holdout"],
        "blind_seed_verification_present": full["blind_seed_verification"] is not None,
        "blind_baseline_brier": full["blind_seed_verification"]["baseline_formula_blind"]["brier"],
        "blind_guarded_brier": full["blind_seed_verification"]["train_guarded_policy_blind"]["brier"],
    }
    return out


def skill_audits() -> dict[str, Any]:
    catalog = load_router_catalog(REPO_ROOT)
    cfg = json.loads((REPO_ROOT / "registry" / "config.json").read_text(encoding="utf-8"))
    rows = []
    with tempfile.TemporaryDirectory(prefix="vea-skill-audit-cache-") as td:
        loaded = load_selected_skills(
            catalog,
            root=REPO_ROOT,
            skill_ids=list(SKILL_IDS),
            cache_dir=td,
        )
    loaded_by_id = {s["skill_id"]: s for s in loaded["skills"]}
    for sid in SKILL_IDS:
        skill_dir = REPO_ROOT / "skills" / sid
        skill_md = skill_dir / "SKILL.md"
        disk_sha = hashlib.sha256(skill_md.read_bytes()).hexdigest()
        entry = next(s for s in catalog["skills"] if s["skill_id"] == sid)
        validation = validate_skill_dir(skill_dir, spec_config=cfg["skill_spec"])
        loaded_skill = loaded_by_id[sid]
        rows.append(
            {
                "skill_id": sid,
                "version": entry.get("version"),
                "disk_sha256": disk_sha,
                "catalog_sha256_match": disk_sha == entry.get("skill_md_sha256"),
                "loaded_sha256_match": loaded_skill.get("sha256") == disk_sha,
                "catalog_id_sha_present": bool(entry.get("skill_md_sha256")),
                "requires_private_memory": bool(entry.get("requires_private_memory")),
                "validation_valid": bool(validation["valid"]),
                "validation_errors": validation.get("errors", []),
                "validation_warnings": validation.get("warnings", []),
                "line_count": validation.get("line_count"),
                "loaded_reference_count": len(loaded_skill.get("loaded_references", [])),
            }
        )
    return {
        "verification_layer": "deterministic_offline",
        "is_live_model_eval": False,
        "skills": rows,
        "all_eight_valid": len(rows) == 8 and all(r["validation_valid"] for r in rows),
        "all_hashes_match": all(r["catalog_sha256_match"] and r["loaded_sha256_match"] for r in rows),
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Run offline router baseline and 8-skill audit checks")
    parser.add_argument("--output", default=None)
    args = parser.parse_args(argv)
    result = {
        "router_baselines": router_baseline_comparison(),
        "skill_audits": skill_audits(),
    }
    if args.output:
        atomic_write_json(Path(args.output), result)
    print(json.dumps(result, indent=2, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
