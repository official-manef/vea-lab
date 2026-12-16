#!/usr/bin/env python3
"""Arm E for the VEA v2 synthetic comparative experiment (actual V2 CLI).

Uses the pinned product v2 commit in a separate checkout; never modifies the
product repository or the frozen A-D inputs. The E protocol/freeze is written
before any E model call. The V2 CLI runs offline (`run - --json`), returns
selected_ids/memory/skills content, then the same isolated DeepSeek 1214
runner answers the identical frozen task prompt condition.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import subprocess
import sys
import threading
import time
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path
from typing import Any

REPO_ROOT = Path(__file__).resolve().parents[2]
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

from evals.comparative import rubric  # noqa: E402
from evals.comparative.run_comparative import (  # noqa: E402
    EXP_DIR,
    MODEL,
    _run_model_call,
    _routing_match,
    atomic_write_json,
    load_frozen,
    sanitize_text,
    summarize,
    verify_freeze,
)

E_FREEZE_PATH = EXP_DIR / "FROZEN-E.json"
PRODUCT_COMMIT = "28f5ac0a02bbb3e09e5b57c8e4d933ee61da45c9"
PRODUCT_BRANCH = "feat/vea-v2"
PRODUCT_REPO = "https://github.com/rahmanef63/vea"

E_PROTOCOL: dict[str, Any] = {
    "arm": "E",
    "product_repo": PRODUCT_REPO,
    "product_branch": PRODUCT_BRANCH,
    "product_commit": PRODUCT_COMMIT,
    "cli_invocation": "python3 vea.py run - --json --model ollama-cloud/deepseek-v4.1-flash:1214",
    "stdin": "exact frozen task prompt text (no extra newline)",
    "allow_memory_policy": "append --allow-memory only when frozen task has explicit_private_permission=true (CMP-06)",
    "json_fields_used": [
        "selected_ids",
        "memory",
        "skills[].content",
        "skills[].loaded_references[].content",
    ],
    "task_prompt_rule": (
        "Same frozen directive and task_only/task_with_skills/skill_item templates as arms A-D. "
        "If selected_ids is empty, use task_only. Otherwise each skills[] entry becomes one "
        "skill_item whose content is skills[].content.strip() followed by each "
        "loaded_references[].content.strip() in returned order, joined by two newlines."
    ),
    "model_runner": (
        "tools.eval.skill_benchmark.invoke_model isolated runner; fresh scratch cwd; "
        "direct single-turn inference; no tools/injections; no retries."
    ),
}


def _sha_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def _sha_text(text: str) -> str:
    return _sha_bytes(text.encode("utf-8"))


def _product_hashes(v2_repo: Path) -> dict[str, str]:
    files = ["vea.py", "catalog.json"]
    skills_root = v2_repo / "skills"
    for p in sorted(skills_root.rglob("*")):
        if p.is_file():
            files.append(p.relative_to(v2_repo).as_posix())
    out = {}
    for rel in sorted(set(files)):
        path = v2_repo / rel
        if not path.is_file():
            raise RuntimeError(f"Product v2 file missing: {rel}")
        out[rel] = _sha_bytes(path.read_bytes())
    return out


def _product_commit(v2_repo: Path) -> str:
    proc = subprocess.run(
        ["git", "rev-parse", "HEAD"],
        cwd=str(v2_repo),
        capture_output=True,
        text=True,
        timeout=30,
    )
    if proc.returncode != 0:
        raise RuntimeError(f"Cannot read product commit: {proc.stderr.strip()[:200]}")
    return proc.stdout.strip()


def write_e_freeze(v2_repo: Path) -> dict[str, Any]:
    verify_freeze()
    commit = _product_commit(v2_repo)
    if commit != PRODUCT_COMMIT:
        raise RuntimeError(f"Product checkout is at {commit}, expected frozen {PRODUCT_COMMIT}")
    manifest = {
        "schema_version": "1.0.0",
        "frozen_before_e_inference": True,
        "protocol": E_PROTOCOL,
        "base_freeze_sha256": _sha_bytes((EXP_DIR / "FREEZE.json").read_bytes()),
        "product_commit": commit,
        "product_files": _product_hashes(v2_repo),
    }
    atomic_write_json(E_FREEZE_PATH, manifest)
    return manifest


def verify_e_freeze(v2_repo: Path) -> dict[str, Any]:
    verify_freeze()
    if not E_FREEZE_PATH.is_file():
        raise RuntimeError("FROZEN-E.json missing; freeze E before any E model call")
    manifest = json.loads(E_FREEZE_PATH.read_text(encoding="utf-8"))
    if manifest.get("protocol") != E_PROTOCOL:
        raise RuntimeError("FROZEN-E.json protocol mismatch")
    base_sha = _sha_bytes((EXP_DIR / "FREEZE.json").read_bytes())
    if manifest.get("base_freeze_sha256") != base_sha:
        raise RuntimeError("FROZEN-E.json base freeze changed")
    if _product_commit(v2_repo) != manifest.get("product_commit"):
        raise RuntimeError("Product v2 commit differs from frozen commit")
    if _product_hashes(v2_repo) != manifest.get("product_files"):
        raise RuntimeError("Product v2 file hashes changed since E freeze")
    return manifest


def run_v2_cli(v2_repo: Path, task: dict[str, Any]) -> dict[str, Any]:
    cmd = [
        sys.executable,
        str(v2_repo / "vea.py"),
        "run",
        "-",
        "--json",
        "--model",
        MODEL,
    ]
    if task.get("explicit_private_permission"):
        cmd.append("--allow-memory")
    started = time.monotonic()
    proc = subprocess.run(
        cmd,
        cwd=str(v2_repo),
        input=task["prompt"],
        capture_output=True,
        text=True,
        timeout=60,
    )
    elapsed_ms = round((time.monotonic() - started) * 1000.0, 2)
    record: dict[str, Any] = {
        "command": ["python3", "vea.py", *cmd[3:]],
        "product_commit": PRODUCT_COMMIT,
        "returncode": proc.returncode,
        "ok": False,
        "latency_ms": elapsed_ms,
        "stderr": sanitize_text(proc.stderr.strip()[:500]),
        "error": None,
        "selected_ids": [],
        "memory": None,
        "skills": [],
    }
    if proc.returncode != 0:
        record["error"] = "v2_cli_nonzero_exit"
        return record
    try:
        payload = json.loads(proc.stdout)
    except json.JSONDecodeError:
        record["error"] = "v2_cli_invalid_json"
        return record
    if not isinstance(payload, dict):
        record["error"] = "v2_cli_non_object_json"
        return record
    record["ok"] = True
    record["selected_ids"] = list(payload.get("selected_ids") or [])
    record["memory"] = payload.get("memory")
    record["skills"] = payload.get("skills") or []
    record["raw_json"] = payload
    return record


def build_e_prompt(task_prompt: str, v2_result: dict[str, Any], prompts: dict[str, Any]) -> str:
    templates = prompts["templates"]
    directive = templates["directive"]
    selected = list(v2_result.get("selected_ids") or [])
    skills = list(v2_result.get("skills") or [])
    if not selected or not skills:
        return templates["task_only"].format(task_prompt=task_prompt, directive=directive)
    items = []
    for skill in skills:
        parts = [str(skill.get("content") or "").strip()]
        for ref in skill.get("loaded_references") or []:
            parts.append(str(ref.get("content") or "").strip())
        blob = "\n\n".join(parts)
        items.append(
            templates["skill_item"].format(
                skill_id=skill.get("skill_id"),
                content=blob,
            )
        )
    return templates["task_with_skills"].format(
        skills_block="\n\n".join(items),
        task_prompt=task_prompt,
        directive=directive,
    )


def _v2_summary(v2_result: dict[str, Any]) -> dict[str, Any]:
    skills = []
    for s in v2_result.get("skills") or []:
        refs = [
            {
                "name": r.get("name"),
                "bytes": len(str(r.get("content") or "").encode("utf-8")),
                "sha256": _sha_text(str(r.get("content") or "")),
            }
            for r in (s.get("loaded_references") or [])
        ]
        content = str(s.get("content") or "")
        skills.append(
            {
                "skill_id": s.get("skill_id"),
                "content_bytes": len(content.encode("utf-8")),
                "content_sha256": _sha_text(content),
                "loaded_references": refs,
            }
        )
    return {
        "selected_ids": list(v2_result.get("selected_ids") or []),
        "memory": v2_result.get("memory"),
        "skills": skills,
        "raw_json": v2_result.get("raw_json") or {
            "selected_ids": list(v2_result.get("selected_ids") or []),
            "memory": v2_result.get("memory"),
            "skills": v2_result.get("skills") or [],
        },
    }


def execute_e_job(
    task: dict[str, Any],
    *,
    prompts: dict[str, Any],
    timeout_s: float,
    v2_repo: Path,
) -> dict[str, Any]:
    task_id = task["task_id"]
    expected = list(task["expected_ids"])
    v2_result = run_v2_cli(v2_repo, task)
    selected = list(v2_result.get("selected_ids") or [])
    parse_error = None if v2_result.get("ok") else (v2_result.get("error") or "v2_cli_error")
    prompt = build_e_prompt(task["prompt"], v2_result, prompts)
    call = _run_model_call(prompt, timeout_s=timeout_s)
    call["call_kind"] = "task"
    call["applied_skill_ids"] = list(selected)
    if call["status"] != "COMPLETED":
        task_call_failed = True
        behavior = None
    else:
        task_call_failed = False
        behavior = rubric.score_behavior(task_id, call["response_text_sanitized"])
    routing_match = _routing_match(expected, selected)
    status = "COMPLETED" if call["status"] == "COMPLETED" and v2_result.get("ok") else "ERROR"
    return {
        "job_key": f"{task_id}::E",
        "task_id": task_id,
        "kind": task["kind"],
        "arm": "E",
        "expected_ids": expected,
        "applied_ids": selected,
        "status": status,
        "selection": {
            "method": "v2_cli_run_json_pinned_28f5ac0",
            "selected_ids": selected,
            "memory_state": v2_result.get("memory"),
            "parse_error": parse_error,
            "routing_match": routing_match,
            "v2_cli": {
                "command": v2_result.get("command"),
                "product_commit": PRODUCT_COMMIT,
                "returncode": v2_result.get("returncode"),
                "ok": v2_result.get("ok"),
                "latency_ms": v2_result.get("latency_ms"),
                "stderr": v2_result.get("stderr"),
                "error": v2_result.get("error"),
                "selected_ids": selected,
                "memory": v2_result.get("memory"),
                "skills_meta": _v2_summary(v2_result)["skills"],
                "raw_json": v2_result.get("raw_json"),
            },
        },
        "routing_match": routing_match,
        "calls": [call],
        "model_calls": 1,
        "task_calls": 1,
        "task_call_failed": task_call_failed,
        "behavior": behavior,
        "skill_sha256": {},
    }


def run_live_e(
    *,
    v2_repo: Path,
    base_results: Path,
    output: Path,
    max_calls: int,
    concurrency: int,
    timeout_s: float,
) -> dict[str, Any]:
    if MODEL not in ("ollama-cloud/deepseek-v4.1-flash:1214",):
        raise RuntimeError("frozen model mismatch")
    e_freeze = verify_e_freeze(v2_repo)
    tasks_doc, prompts = load_frozen()
    tasks = tasks_doc["tasks"]

    base = json.loads(base_results.read_text(encoding="utf-8"))
    existing_trials = {t["job_key"]: t for t in base.get("trials", [])}
    existing_calls = sum(len(t.get("calls", [])) for t in existing_trials.values())
    jobs = [t for t in tasks if f"{t['task_id']}::E" not in existing_trials]
    planned_calls = len(jobs)
    if existing_calls + planned_calls > max_calls:
        raise RuntimeError(
            f"Call budget exceeded: existing {existing_calls} + planned {planned_calls} > {max_calls}"
        )

    state = dict(base)
    state["protocol"] = dict(base.get("protocol") or {})
    state["protocol"]["arm_e"] = (
        "actual V2 CLI run - --json --model ollama-cloud/deepseek-v4.1-flash:1214 "
        "from pinned product commit 28f5ac0; frozen E protocol/FROZEN-E.json"
    )
    state["protocol"]["e_freeze"] = e_freeze
    state["limitations"] = [
        "Small synthetic suite (10 tasks) and single DeepSeek 1214 profile; directional only, not general model quality.",
        "Arm B is a model-based description-selection proxy, not a real platform/router implementation.",
        "Arm E uses the actual product V2 CLI at pinned commit 28f5ac0; its offline phrase-rule routing misses are reported separately from task behavior.",
        "Behavior rubrics are objective text checks on this frozen synthetic suite; routing match is reported separately.",
        "No live scheduler/network or external publication/deployment is involved.",
    ]
    state["pending_arms"] = []
    state["trials"] = list(existing_trials.values())

    lock = threading.Lock()

    def _save() -> None:
        state["trials"].sort(key=lambda t: (t["task_id"], t["arm"]))
        state["summary"] = summarize(state)
        atomic_write_json(output, state)

    if jobs:
        with ThreadPoolExecutor(max_workers=max(1, int(concurrency))) as pool:
            futures = {
                pool.submit(
                    execute_e_job,
                    task,
                    prompts=prompts,
                    timeout_s=timeout_s,
                    v2_repo=v2_repo,
                ): f"{task['task_id']}::E"
                for task in jobs
            }
            for fut in as_completed(futures):
                result = fut.result()
                with lock:
                    existing_trials[result["job_key"]] = result
                    state["trials"] = list(existing_trials.values())
                    _save()
                print(
                    f"{result['job_key']} status={result['status']} "
                    f"selected={result['applied_ids']} "
                    f"memory={result['selection'].get('memory_state')} "
                    f"behavior={result['behavior']['passed'] if result['behavior'] else None}",
                    flush=True,
                )
    else:
        _save()
    return state


def deterministic_e(v2_repo: Path) -> dict[str, Any]:
    verify_e_freeze(v2_repo)
    tasks_doc, prompts = load_frozen()
    rows = []
    for task in tasks_doc["tasks"]:
        r = run_v2_cli(v2_repo, task)
        prompt = build_e_prompt(task["prompt"], r, prompts)
        rows.append(
            {
                "task_id": task["task_id"],
                "expected_ids": task["expected_ids"],
                "selected_ids": r.get("selected_ids"),
                "memory": r.get("memory"),
                "routing_exact": _routing_match(task["expected_ids"], r.get("selected_ids") or [])["exact_match"],
                "skills": [(s.get("skill_id"), len(s.get("content") or ""), [ref.get("name") for ref in s.get("loaded_references") or []]) for s in r.get("skills") or []],
                "prompt_bytes": len(prompt.encode("utf-8")),
                "prompt_sha256": _sha_text(prompt),
                "v2_cli_ok": r.get("ok"),
            }
        )
    return {
        "verification_layer": "deterministic_v2_cli_protocol",
        "is_live_model_eval": False,
        "synthetic": True,
        "model_calls": 0,
        "e_freeze": json.loads(E_FREEZE_PATH.read_text(encoding="utf-8")),
        "tasks": rows,
        "routing_exact": sum(1 for r in rows if r["routing_exact"]),
        "tasks_total": len(rows),
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Run arm E using the actual product V2 CLI")
    parser.add_argument("--mode", choices=["freeze-e", "deterministic-e", "live", "plan"], default="deterministic-e")
    parser.add_argument("--v2-repo", required=True)
    parser.add_argument("--base-results", default=str(EXP_DIR / "results" / "live-a-d.json"))
    parser.add_argument("--output", default=str(EXP_DIR / "results" / "live-all.json"))
    parser.add_argument("--max-calls", type=int, default=70)
    parser.add_argument("--concurrency", type=int, default=3)
    parser.add_argument("--timeout", type=float, default=120.0)
    args = parser.parse_args(argv)
    v2_repo = Path(args.v2_repo).resolve()
    if args.mode == "freeze-e":
        print(json.dumps(write_e_freeze(v2_repo), indent=2))
        return 0
    if args.mode == "deterministic-e":
        result = deterministic_e(v2_repo)
        print(json.dumps(result, indent=2, ensure_ascii=False))
        return 0 if result["routing_exact"] >= 0 and all(r["v2_cli_ok"] for r in result["tasks"]) else 1
    if args.mode == "plan":
        verify_e_freeze(v2_repo)
        tasks_doc, _ = load_frozen()
        base = json.loads(Path(args.base_results).read_text(encoding="utf-8"))
        existing_calls = sum(len(t.get("calls", [])) for t in base.get("trials", []))
        print(json.dumps({
            "arm": "E",
            "planned_model_calls": len(tasks_doc["tasks"]),
            "existing_model_calls": existing_calls,
            "total_with_e": existing_calls + len(tasks_doc["tasks"]),
            "max_calls": args.max_calls,
            "e_freeze": verify_e_freeze(v2_repo),
        }, indent=2))
        return 0
    state = run_live_e(
        v2_repo=v2_repo,
        base_results=Path(args.base_results),
        output=Path(args.output),
        max_calls=args.max_calls,
        concurrency=args.concurrency,
        timeout_s=args.timeout,
    )
    print(json.dumps(state["summary"], indent=2, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
