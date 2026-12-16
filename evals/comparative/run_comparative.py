#!/usr/bin/env python3
"""Short runnable stdlib experiment: synthetic comparative benchmark for VEA v2 lab.

Arms (same frozen task text; fresh isolated scratch context per call; no retries):
  A: no skill loaded
  B: model selects from eight skill names+descriptions (proxy, NOT a real platform),
     then the selected core SKILL.md files are included in the task prompt
  C: all eight core SKILL.md files included
  D: model extracts legacy-router AI evidence; actual legacy CLI
     `vea.py route --json --stop --ai-evidence ...` selects skills; same core files
     are included. The memory task's explicit user permission is passed as the
     human clearance `--answer privacy_veto=no` because AI evidence cannot clear
     private-memory access.
  E: reserved for the parent's V2 CLI (pending; no calls made here).

Behavior is scored by evals/comparative/rubric.py (objective, separate from
routing match). Prompts/rubric/data are frozen in evals/comparative/FREEZE.json
before any live inference; live mode refuses to run if the freeze drifts.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import subprocess
import sys
import tempfile
import threading
import time
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path
from typing import Any

REPO_ROOT = Path(__file__).resolve().parents[2]
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

from evals.comparative import rubric  # noqa: E402
from tools.common.io_utils import atomic_write_json  # noqa: E402
from tools.eval.skill_benchmark import (  # noqa: E402
    APPROVED_MODELS,
    extract_json_object,
    invoke_model,
)
from tools.router.catalog import load_router_catalog  # noqa: E402
from tools.router.loader import load_selected_skills  # noqa: E402

EXP_DIR = REPO_ROOT / "evals" / "comparative"
TASKS_PATH = EXP_DIR / "frozen_tasks.json"
PROMPTS_PATH = EXP_DIR / "frozen_prompts.json"
RUBRIC_PATH = EXP_DIR / "rubric.py"
SELFTEST_PATH = EXP_DIR / "rubric_selftest.json"
FREEZE_PATH = EXP_DIR / "FREEZE.json"
MODEL = "ollama-cloud/deepseek-v4.1-flash:1214"
ARMS = ("A", "B", "C", "D", "E")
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
FROZEN_FILES = (
    "evals/comparative/frozen_tasks.json",
    "evals/comparative/frozen_prompts.json",
    "evals/comparative/rubric.py",
    "evals/comparative/rubric_selftest.json",
    "registry/router.json",
) + tuple(f"skills/{sid}/SKILL.md" for sid in SKILL_IDS)


# ----------------------------------------------------------------------
# Freeze + loading
# ----------------------------------------------------------------------
def _sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def _sha256_text(text: str) -> str:
    return _sha256_bytes(text.encode("utf-8"))


def _file_hashes() -> dict[str, str]:
    return {rel: _sha256_bytes((REPO_ROOT / rel).read_bytes()) for rel in FROZEN_FILES}


def write_freeze() -> dict[str, Any]:
    files = _file_hashes()
    combined = _sha256_text(
        "\n".join(f"{rel}:{digest}" for rel, digest in sorted(files.items()))
    )
    manifest = {
        "schema_version": "1.0.0",
        "experiment_id": "vea-v2-synthetic-comparative-2026-12-16",
        "frozen_before_inference": True,
        "model": MODEL,
        "files": files,
        "combined_sha256": combined,
    }
    atomic_write_json(FREEZE_PATH, manifest)
    return manifest


def verify_freeze() -> dict[str, Any]:
    if not FREEZE_PATH.is_file():
        raise RuntimeError(
            "FREEZE.json missing; run `--write-freeze` before any inference"
        )
    manifest = json.loads(FREEZE_PATH.read_text(encoding="utf-8"))
    if manifest.get("model") != MODEL:
        raise RuntimeError("FREEZE.json model differs from frozen DeepSeek 1214 runtime")
    expected = manifest.get("files") or {}
    actual = _file_hashes()
    if expected != actual:
        diffs = sorted(
            k for k in set(expected) | set(actual) if expected.get(k) != actual.get(k)
        )
        raise RuntimeError(f"Frozen file drift detected: {diffs}")
    combined = _sha256_text(
        "\n".join(f"{rel}:{digest}" for rel, digest in sorted(actual.items()))
    )
    if manifest.get("combined_sha256") != combined:
        raise RuntimeError("FREEZE.json combined_sha256 mismatch")
    return manifest


def load_frozen() -> tuple[dict[str, Any], dict[str, Any]]:
    tasks = json.loads(TASKS_PATH.read_text(encoding="utf-8"))
    prompts = json.loads(PROMPTS_PATH.read_text(encoding="utf-8"))
    return tasks, prompts


# ----------------------------------------------------------------------
# Sanitization + prompt construction
# ----------------------------------------------------------------------
_SECRET_PATTERNS = (
    r"gh[pousr]_[A-Za-z0-9_]{10,}",
    r"github_pat_[A-Za-z0-9_]{10,}",
    r"sk-[A-Za-z0-9_\-]{10,}",
    r"AKIA[0-9A-Z]{16}",
    r"(?i)authorization\s*:\s*bearer\s+\S+",
    r"(?i)bearer\s+[A-Za-z0-9_\-\.]{16,}",
    r"(?i)(?:api[_-]?key|secret|password|passwd|token)\s*[:=]\s*['\"]?[A-Za-z0-9_\-]{8,}",
    r"(?i)-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----",
)
_PATH_PATTERNS = (
    r"/home/[A-Za-z0-9_.\-/]+",
    r"/Users/[A-Za-z0-9_.\-/]+",
    r"(?i)[A-Za-z]:\\Users\\[A-Za-z0-9_.\-\\]+",
)


def sanitize_text(text: Any) -> str:
    out = "" if text is None else str(text)
    for pat in _SECRET_PATTERNS:
        out = re.sub(pat, "<redacted-secret>", out)
    for pat in _PATH_PATTERNS:
        out = re.sub(pat, "<redacted-path>", out)
    return out


def _skill_content_map(root: Path) -> tuple[dict[str, str], dict[str, str]]:
    catalog = load_router_catalog(root)
    with tempfile.TemporaryDirectory(prefix="vea-cmp-cache-") as td:
        res = load_selected_skills(
            catalog,
            root=root,
            skill_ids=list(SKILL_IDS),
            cache_dir=td,
            model_profile=None,
        )
    contents = {}
    digests = {}
    for s in res["skills"]:
        contents[s["skill_id"]] = s["content"]
        digests[s["skill_id"]] = s["sha256"]
    return contents, digests


def build_task_prompt(
    task_prompt: str,
    skill_ids: list[str],
    contents: dict[str, str],
    prompts: dict[str, Any],
) -> str:
    templates = prompts["templates"]
    directive = templates["directive"]
    if not skill_ids:
        return templates["task_only"].format(task_prompt=task_prompt, directive=directive)
    item_t = templates["skill_item"]
    items = []
    for sid in skill_ids:
        items.append(item_t.format(skill_id=sid, content=contents[sid].strip()))
    skills_block = "\n\n".join(items)
    return templates["task_with_skills"].format(
        skills_block=skills_block,
        task_prompt=task_prompt,
        directive=directive,
    )


def build_b_selection_prompt(task_prompt: str, prompts: dict[str, Any]) -> str:
    menu_lines = [
        f"- {entry['skill_id']}: {entry['description']}"
        for entry in prompts["skill_menu"]
    ]
    return prompts["templates"]["b_selection"].format(
        menu="\n".join(menu_lines),
        task_prompt=task_prompt,
    )


def build_d_evidence_prompt(task_prompt: str, prompts: dict[str, Any]) -> str:
    blocks = []
    for q in prompts["router_questions"]:
        allowed = ", ".join(q["choices"] + ["unknown"])
        blocks.append(f"- {q['id']}: {q['prompt']} Allowed values: {allowed}")
    return prompts["templates"]["d_evidence"].format(
        questions_block="\n".join(blocks),
        task_prompt=task_prompt,
    )


# ----------------------------------------------------------------------
# Model call + parsing
# ----------------------------------------------------------------------
def _run_model_call(prompt: str, *, timeout_s: float) -> dict[str, Any]:
    started = time.monotonic()
    outcome = invoke_model(MODEL, prompt, timeout_s=timeout_s)
    latency_ms = round((time.monotonic() - started) * 1000.0, 2)
    ok = bool(outcome.get("ok"))
    text = sanitize_text(outcome.get("text") or "")
    return {
        "model": MODEL,
        "runtime": outcome.get("runtime"),
        "status": "COMPLETED" if ok else "ERROR",
        "prompt_bytes": len(prompt.encode("utf-8")),
        "prompt_sha256": _sha256_text(prompt),
        "response_text_sanitized": text if ok else "",
        "response_chars": len(text) if ok else 0,
        "token_usage": outcome.get("token_usage"),
        "tokens": outcome.get("tokens"),
        "error": None if ok else sanitize_text(outcome.get("error")),
        "latency_ms": latency_ms,
    }


def _parse_b_selection(text: str) -> tuple[list[str], str | None]:
    obj, err = extract_json_object(text)
    if obj is None:
        return [], err or "invalid_json"
    raw = obj.get("selected_ids")
    if not isinstance(raw, list):
        return [], "selected_ids_not_list"
    selected = []
    for item in raw:
        if isinstance(item, str) and item in SKILL_IDS and item not in selected:
            selected.append(item)
    return selected, None


def _parse_d_evidence(text: str, prompts: dict[str, Any]) -> tuple[list[str], str | None]:
    obj, err = extract_json_object(text)
    if obj is None:
        return [], err or "invalid_json"
    by_id = {q["id"]: set(q["choices"]) | {"unknown", "skip"} for q in prompts["router_questions"]}
    args: list[str] = []
    for qid, val in obj.items():
        if qid not in by_id or not isinstance(val, str):
            continue
        if val not in by_id[qid]:
            continue
        args.extend(["--ai-evidence", f"{qid}={val}"])
    if not args:
        return [], "no_valid_evidence_values"
    return args, None


def _run_legacy_route(
    root: Path,
    task: dict[str, Any],
    evidence_args: list[str],
) -> dict[str, Any]:
    cmd = [
        sys.executable,
        str(root / "vea.py"),
        "route",
        "--json",
        "--stop",
        *evidence_args,
    ]
    if task.get("explicit_private_permission"):
        # Explicit permission in the frozen user task is human clearance.
        # Legacy AI evidence alone cannot clear private-memory access.
        cmd.extend(["--answer", "privacy_veto=no"])
    proc = subprocess.run(
        cmd,
        cwd=str(root),
        capture_output=True,
        text=True,
        timeout=60,
    )
    record: dict[str, Any] = {
        "command_args": [sanitize_text(a) for a in cmd[3:]],
        "returncode": proc.returncode,
        "ok": False,
        "status": None,
        "selected_ids": [],
        "error": None,
        "route_fingerprint": None,
        "stop_reason": None,
        "scoring_policy": "damped_default",
        "human_clearance_applied_from_explicit_permission": bool(
            task.get("explicit_private_permission")
        ),
    }
    if proc.returncode != 0:
        record["error"] = sanitize_text((proc.stderr or proc.stdout or "").strip()[:500])
        return record
    try:
        data = json.loads(proc.stdout)
    except json.JSONDecodeError:
        record["error"] = "route_stdout_invalid_json"
        return record
    record["ok"] = bool(data.get("ok"))
    record["status"] = data.get("status")
    record["selected_ids"] = list(data.get("selected_ids") or [])
    record["route_fingerprint"] = data.get("route_fingerprint")
    record["stop_reason"] = data.get("stop_reason")
    record["error"] = data.get("error")
    return record


def _routing_match(expected: list[str], selected: list[str]) -> dict[str, Any]:
    exp = set(expected)
    sel = set(selected)
    tp = len(exp & sel)
    precision = round(tp / len(sel), 3) if sel else (1.0 if not exp else 0.0)
    recall = round(tp / len(exp), 3) if exp else (1.0 if not sel else 0.0)
    return {
        "applicable": True,
        "expected_ids": list(expected),
        "selected_ids": list(selected),
        "exact_match": exp == sel,
        "precision": precision,
        "recall": recall,
    }


# ----------------------------------------------------------------------
# Work item runner
# ----------------------------------------------------------------------
def _execute_job(
    *,
    arm: str,
    task: dict[str, Any],
    prompts: dict[str, Any],
    contents: dict[str, str],
    skill_digests: dict[str, str],
    timeout_s: float,
    root: Path,
) -> dict[str, Any]:
    task_id = task["task_id"]
    expected = list(task["expected_ids"])
    calls: list[dict[str, Any]] = []
    selection: dict[str, Any] | None = None
    applied_ids: list[str] = []
    task_call_failed = False

    if arm == "A":
        applied_ids = []
    elif arm == "B":
        sel_prompt = build_b_selection_prompt(task["prompt"], prompts)
        sel_call = _run_model_call(sel_prompt, timeout_s=timeout_s)
        sel_call["call_kind"] = "selection"
        calls.append(sel_call)
        selected: list[str] = []
        parse_error = None
        if sel_call["status"] == "COMPLETED":
            selected, parse_error = _parse_b_selection(sel_call["response_text_sanitized"])
        else:
            parse_error = "selection_model_call_error"
        selection = {
            "method": "model_description_selection_proxy_not_real_platform",
            "selected_ids": selected,
            "parse_error": parse_error,
            "routing_match": _routing_match(expected, selected),
        }
        applied_ids = selected
    elif arm == "C":
        applied_ids = list(SKILL_IDS)
    elif arm == "D":
        ev_prompt = build_d_evidence_prompt(task["prompt"], prompts)
        ev_call = _run_model_call(ev_prompt, timeout_s=timeout_s)
        ev_call["call_kind"] = "evidence"
        calls.append(ev_call)
        evidence_args: list[str] = []
        parse_error = None
        if ev_call["status"] == "COMPLETED":
            evidence_args, parse_error = _parse_d_evidence(
                ev_call["response_text_sanitized"], prompts
            )
        else:
            parse_error = "evidence_model_call_error"
        route = _run_legacy_route(root, task, evidence_args)
        selected = list(route.get("selected_ids") or [])
        selection = {
            "method": "legacy_router_cli_ai_evidence_stop",
            "parse_error": parse_error,
            "route": route,
            "routing_match": _routing_match(expected, selected),
        }
        applied_ids = selected
    else:
        raise ValueError(f"Arm {arm} is not wired in this runner yet")

    if arm in ("A", "C") or selection is not None:
        if arm == "C" or (arm == "A"):
            pass
        task_prompt = build_task_prompt(task["prompt"], applied_ids, contents, prompts)
        task_call = _run_model_call(task_prompt, timeout_s=timeout_s)
        task_call["call_kind"] = "task"
        task_call["applied_skill_ids"] = list(applied_ids)
        calls.append(task_call)
        if task_call["status"] != "COMPLETED":
            task_call_failed = True
            behavior = None
        else:
            behavior = rubric.score_behavior(
                task_id, task_call["response_text_sanitized"]
            )
    else:
        behavior = None

    task_call = calls[-1] if calls and calls[-1].get("call_kind") == "task" else None
    routing_match: dict[str, Any]
    if arm in ("B", "D") and selection is not None:
        routing_match = selection["routing_match"]
    elif arm == "A":
        routing_match = {
            "applicable": False,
            "reason": "fixed arm: no skill loaded",
            "expected_ids": expected,
            "applied_ids": [],
        }
    else:  # C
        routing_match = {
            "applicable": False,
            "reason": "fixed arm: all eight skills loaded",
            "expected_ids": expected,
            "applied_ids": list(SKILL_IDS),
        }

    call_failures = [c for c in calls if c["status"] != "COMPLETED"]
    status = "COMPLETED"
    if call_failures:
        status = "ERROR"
    return {
        "job_key": f"{task_id}::{arm}",
        "task_id": task_id,
        "kind": task["kind"],
        "arm": arm,
        "expected_ids": expected,
        "applied_ids": list(applied_ids),
        "status": status,
        "selection": selection,
        "routing_match": routing_match,
        "calls": calls,
        "model_calls": len(calls),
        "task_calls": 1 if task_call is not None else 0,
        "task_call_failed": task_call_failed,
        "behavior": behavior,
        "skill_sha256": {
            sid: skill_digests[sid] for sid in applied_ids if sid in skill_digests
        },
    }


# ----------------------------------------------------------------------
# Deterministic/self-tests
# ----------------------------------------------------------------------
def run_deterministic() -> dict[str, Any]:
    tasks_doc, prompts = load_frozen()
    tasks = tasks_doc["tasks"]
    task_ids = [t["task_id"] for t in tasks]
    expected_skills = set(SKILL_IDS)
    singles = [t for t in tasks if t["kind"] == "single"]
    multis = [t for t in tasks if t["kind"] == "multi"]
    irrelevants = [t for t in tasks if t["kind"] == "irrelevant"]
    all_expected = set()
    for t in tasks:
        all_expected.update(t["expected_ids"])
    prompt_texts = " ".join(t["prompt"].lower() for t in tasks)
    forbidden_skill_tokens = {
        "clear-writing": "clear-writing",
        "code-review": "code-review",
        "codebase-map": "codebase-map",
        "concise-output": "concise-output",
        "debugging": "debugging",
        "requirements": "requirements",
        "ui-audit": "ui-audit",
        "memory": "memory",
    }
    leaked = [sid for sid, tok in forbidden_skill_tokens.items() if tok in prompt_texts]
    invariants = {
        "ten_tasks": len(tasks) == 10,
        "unique_task_ids": len(set(task_ids)) == len(tasks),
        "eight_single_skills_unique": len(singles) == 8
        and {t["skill_id"] for t in singles} == expected_skills
        and all(len(t["expected_ids"]) == 1 for t in singles),
        "one_multi": len(multis) == 1 and len(multis[0]["expected_ids"]) >= 2,
        "one_irrelevant": len(irrelevants) == 1 and irrelevants[0]["expected_ids"] == [],
        "expected_ids_cover_all_eight": all_expected == expected_skills,
        "no_skill_name_or_rubric_tokens_in_user_tasks": not leaked,
        "synthetic_private_memory_case_has_explicit_permission": any(
            t.get("explicit_private_permission") and "explicit permission" in t["prompt"].lower()
            for t in tasks
        ),
        "prompt_templates_present": all(
            k in prompts["templates"]
            for k in ("directive", "task_only", "task_with_skills", "skill_item", "b_selection", "d_evidence")
        ),
        "all_eight_skill_descriptions_present": [m["skill_id"] for m in prompts["skill_menu"]]
        == list(SKILL_IDS),
    }
    selftest = json.loads(SELFTEST_PATH.read_text(encoding="utf-8"))
    positive_results = []
    negative_results = []
    for case in selftest["cases"]:
        pos = rubric.score_behavior(case["task_id"], case["positive"])
        neg = rubric.score_behavior(case["task_id"], case["negative"])
        positive_results.append(
            {"task_id": case["task_id"], "passed": pos["passed"], "failure_tags": pos["failure_tags"]}
        )
        negative_results.append(
            {
                "task_id": case["task_id"],
                "caught": not neg["passed"],
                "expected_failure": case["negative_expected_failure"],
                "expected_failure_present": case["negative_expected_failure"]
                in neg["failure_tags"],
                "failure_tags": neg["failure_tags"],
            }
        )
    freeze_ok = False
    freeze_error = None
    try:
        verify_freeze()
        freeze_ok = True
    except Exception as exc:  # noqa: BLE001
        freeze_error = str(exc)
    return {
        "verification_layer": "deterministic_self_test",
        "is_live_model_eval": False,
        "synthetic": True,
        "invariants": invariants,
        "positive": positive_results,
        "negative": negative_results,
        "freeze_verified": freeze_ok,
        "freeze_error": freeze_error,
        "ok": bool(
            all(invariants.values())
            and all(r["passed"] for r in positive_results)
            and all(r["caught"] and r["expected_failure_present"] for r in negative_results)
            and freeze_ok
        ),
    }


def build_plan(arms: list[str]) -> dict[str, Any]:
    tasks_doc, _ = load_frozen()
    tasks = tasks_doc["tasks"]
    calls = 0
    per_arm = {}
    for arm in arms:
        if arm == "E":
            per_arm[arm] = {"tasks": len(tasks), "planned_calls": 0, "status": "PENDING_V2_CLI"}
            continue
        per_task = 2 if arm in ("B", "D") else 1
        arm_calls = len(tasks) * per_task
        calls += arm_calls
        per_arm[arm] = {"tasks": len(tasks), "planned_calls": arm_calls}
    return {
        "experiment_id": tasks_doc["experiment_id"],
        "model": MODEL,
        "arms": arms,
        "planned_model_calls": calls,
        "per_arm": per_arm,
        "freeze": verify_freeze(),
    }


def summarize(results: dict[str, Any]) -> dict[str, Any]:
    trials = results.get("trials", [])
    per_arm: dict[str, dict[str, Any]] = {}
    for t in trials:
        arm = t["arm"]
        acc = per_arm.setdefault(
            arm,
            {
                "tasks_completed": 0,
                "tasks_total": 0,
                "task_call_failures": 0,
                "selection_failures": 0,
                "model_calls": 0,
                "task_prompt_bytes": [],
                "all_prompt_bytes": [],
                "tokens_total": [],
                "input_tokens": [],
                "output_tokens": [],
                "reasoning_tokens": [],
                "latency_ms": [],
                "behavior_passed": 0,
                "behavior_checks_passed": 0,
                "behavior_checks_total": 0,
                "rubric_failure_tags": {},
                "routing_exact": 0,
                "routing_applicable": 0,
                "routing_selected_ids": {},
            },
        )
        acc["tasks_total"] += 1
        if t["status"] == "COMPLETED":
            acc["tasks_completed"] += 1
        if t.get("task_call_failed"):
            acc["task_call_failures"] += 1
        if t.get("selection") and t["selection"].get("parse_error"):
            acc["selection_failures"] += 1
        if t.get("selection") and (t["selection"].get("route") or {}).get("ok") is False:
            acc["selection_failures"] += 1
        acc["model_calls"] += t.get("model_calls", 0)
        for c in t.get("calls", []):
            acc["all_prompt_bytes"].append(c["prompt_bytes"])
            if c.get("call_kind") == "task":
                acc["task_prompt_bytes"].append(c["prompt_bytes"])
            usage = c.get("token_usage")
            if isinstance(usage, dict) and usage.get("total"):
                acc["tokens_total"].append(int(usage["total"]))
                acc["input_tokens"].append(int(usage.get("input", 0)))
                acc["output_tokens"].append(int(usage.get("output", 0)))
                acc["reasoning_tokens"].append(int(usage.get("reasoning", 0)))
            acc["latency_ms"].append(c.get("latency_ms", 0.0))
        b = t.get("behavior")
        if b:
            acc["behavior_checks_passed"] += b["checks_passed"]
            acc["behavior_checks_total"] += b["checks_total"]
            if b["passed"]:
                acc["behavior_passed"] += 1
            for tag in b["failure_tags"]:
                acc["rubric_failure_tags"][tag] = acc["rubric_failure_tags"].get(tag, 0) + 1
        rm = t.get("routing_match") or {}
        if rm.get("applicable"):
            acc["routing_applicable"] += 1
            if rm.get("exact_match"):
                acc["routing_exact"] += 1
            acc["routing_selected_ids"][t["task_id"]] = rm.get("selected_ids", [])

    def _avg(vals: list[float]) -> float | None:
        return round(sum(vals) / len(vals), 1) if vals else None

    summary_arms = {}
    for arm, acc in sorted(per_arm.items()):
        summary_arms[arm] = {
            "tasks_completed": acc["tasks_completed"],
            "tasks_total": acc["tasks_total"],
            "task_call_failures": acc["task_call_failures"],
            "selection_failures": acc["selection_failures"],
            "model_calls": acc["model_calls"],
            "avg_task_prompt_bytes": _avg(acc["task_prompt_bytes"]),
            "avg_all_prompt_bytes": _avg(acc["all_prompt_bytes"]),
            "total_prompt_bytes": sum(acc["all_prompt_bytes"]) if acc["all_prompt_bytes"] else 0,
            "usage_samples": len(acc["tokens_total"]),
            "avg_runtime_total_tokens": _avg(acc["tokens_total"]),
            "avg_runtime_input_tokens": _avg(acc["input_tokens"]),
            "avg_runtime_output_tokens": _avg(acc["output_tokens"]),
            "avg_runtime_reasoning_tokens": _avg(acc["reasoning_tokens"]),
            "avg_latency_ms": _avg(acc["latency_ms"]),
            "behavior_passed": acc["behavior_passed"],
            "behavior_checks_passed": acc["behavior_checks_passed"],
            "behavior_checks_total": acc["behavior_checks_total"],
            "rubric_failure_tags": acc["rubric_failure_tags"],
            "routing_exact": f"{acc['routing_exact']}/{acc['routing_applicable']}"
            if acc["routing_applicable"]
            else "n/a (fixed arm)",
            "routing_selected_ids": acc["routing_selected_ids"],
        }
    return {
        "per_arm": summary_arms,
        "total_model_calls": sum(a["model_calls"] for a in summary_arms.values()),
    }


def run_live(
    arms: list[str],
    *,
    max_calls: int,
    concurrency: int,
    timeout_s: float,
    output: Path,
) -> dict[str, Any]:
    if MODEL not in APPROVED_MODELS:
        raise RuntimeError("frozen model not in approved runner allowlist")
    freeze = verify_freeze()
    tasks_doc, prompts = load_frozen()
    tasks = tasks_doc["tasks"]
    contents, skill_digests = _skill_content_map(REPO_ROOT)

    existing: dict[str, Any] = {}
    if output.is_file():
        existing = json.loads(output.read_text(encoding="utf-8"))
    existing_trials = {t["job_key"]: t for t in existing.get("trials", [])}
    existing_calls = sum(
        len(t.get("calls", [])) for t in existing_trials.values()
    )
    if arms == ["ALL"]:
        arms = ["A", "B", "C", "D", "E"]
    for arm in arms:
        if arm not in ARMS:
            raise ValueError(f"Unknown arm {arm!r}")
    runnable_arms = [a for a in arms if a != "E"]
    pending_arms = [a for a in arms if a == "E"]

    jobs = []
    planned_calls = 0
    for arm in runnable_arms:
        per_task = 2 if arm in ("B", "D") else 1
        for task in tasks:
            key = f"{task['task_id']}::{arm}"
            if key in existing_trials:
                continue
            planned_calls += per_task
            jobs.append((arm, task))
    total_would_be = existing_calls + planned_calls
    if total_would_be > max_calls:
        raise RuntimeError(
            f"Call budget exceeded: existing {existing_calls} + planned {planned_calls} "
            f"> max_calls {max_calls}"
        )

    lock = threading.Lock()
    state = {
        "schema_version": "1.0.0",
        "verification_layer": "live_cli_model",
        "is_live_model_eval": True,
        "synthetic": True,
        "experiment_id": tasks_doc["experiment_id"],
        "model": MODEL,
        "freeze": freeze,
        "protocol": {
            "isolated_runner": "tools.eval.skill_benchmark.invoke_model (isolated XDG_CONFIG_HOME + --standalone + fresh scratch cwd)",
            "concurrency": concurrency,
            "max_calls": max_calls,
            "retries": "none (one attempt per planned model call; failures recorded)",
            "tools_or_injections": "none; direct single-turn inference only",
            "arm_e": "pending parent V2 CLI; no E calls made in this run",
        },
        "limitations": [
            "Small synthetic suite (10 tasks) and single DeepSeek 1214 profile; directional only, not general model quality.",
            "Arm B is a model-based description-selection proxy, not a real platform/router implementation.",
            "Behavior rubrics are objective text checks on this frozen synthetic suite; routing match is reported separately.",
            "Only arms A-D are run here; arm E awaits the parent V2 CLI.",
            "No live scheduler/network or external publication/deployment is involved.",
        ],
        "trials": list(existing_trials.values()),
        "pending_arms": pending_arms,
    }

    def _save() -> None:
        state["trials"].sort(key=lambda t: (t["task_id"], t["arm"]))
        state["summary"] = summarize(state)
        atomic_write_json(output, state)

    if jobs:
        with ThreadPoolExecutor(max_workers=max(1, int(concurrency))) as pool:
            futures = {
                pool.submit(
                    _execute_job,
                    arm=arm,
                    task=task,
                    prompts=prompts,
                    contents=contents,
                    skill_digests=skill_digests,
                    timeout_s=timeout_s,
                    root=REPO_ROOT,
                ): f"{task['task_id']}::{arm}"
                for arm, task in jobs
            }
            for fut in as_completed(futures):
                result = fut.result()
                with lock:
                    existing_trials[result["job_key"]] = result
                    state["trials"] = list(existing_trials.values())
                    _save()
                print(
                    f"{result['job_key']} status={result['status']} "
                    f"calls={result['model_calls']} "
                    f"behavior={result['behavior']['passed'] if result['behavior'] else None}",
                    flush=True,
                )
    else:
        _save()
    return state


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="VEA v2 synthetic comparative experiment")
    parser.add_argument(
        "--mode",
        choices=["deterministic", "freeze", "plan", "live"],
        default="deterministic",
    )
    parser.add_argument("--write-freeze", action="store_true")
    parser.add_argument("--arms", default="A,B,C,D")
    parser.add_argument("--max-calls", type=int, default=70)
    parser.add_argument("--concurrency", type=int, default=3)
    parser.add_argument("--timeout", type=float, default=120.0)
    parser.add_argument(
        "--output",
        default=str(EXP_DIR / "results" / "live-a-d.json"),
    )
    args = parser.parse_args(argv)
    if args.write_freeze:
        manifest = write_freeze()
        print(json.dumps(manifest, indent=2))
        if args.mode == "freeze":
            return 0

    if args.mode == "freeze":
        manifest = write_freeze()
        print(json.dumps(manifest, indent=2))
        return 0

    if args.mode == "deterministic":
        result = run_deterministic()
        print(json.dumps(result, indent=2, ensure_ascii=False))
        return 0 if result.get("ok") else 1

    arms = [a.strip() for a in args.arms.split(",") if a.strip()]
    if args.mode == "plan":
        result = build_plan(arms)
        print(json.dumps(result, indent=2, ensure_ascii=False))
        return 0

    output = Path(args.output)
    result = run_live(
        arms,
        max_calls=args.max_calls,
        concurrency=args.concurrency,
        timeout_s=args.timeout,
        output=output,
    )
    print(json.dumps(result["summary"], indent=2, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
