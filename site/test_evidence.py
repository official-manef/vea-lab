#!/usr/bin/env python3
"""Stdlib unittest coverage for site/build_evidence.py."""
from __future__ import annotations

import copy
import json
import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

SITE_DIR = Path(__file__).resolve().parent
if str(SITE_DIR) not in sys.path:
    sys.path.insert(0, str(SITE_DIR))

import build_evidence  # noqa: E402

VEA_LAB_REF = "98ea50ed7c95155ce70ea243b6620ce0faadcb06"
CORE_COMMIT = "fe4d86892cc86f262c4cb395bd1ad09c4906c503"
GRAPH = "9847b355ff79a79bc92ac2f326921ebd4c4baf40b8b3942e81b09f87cdeb9ced"
PUBLIC_URL = "https://github.com/official-manef/vea-lab/tree/main/evals/v3_3"

MCP_BY_RECIPE = {
    "website": {"classic": [10, 23938], "single": [6, 23588], "window2400": [2, 21961]},
    "video": {"classic": [15, 27260], "single": [14, 29108], "window2400": [2, 23725]},
    "shorts": {"classic": [6, 9274], "single": [5, 9337], "window2400": [1, 7570]},
    "copy": {"classic": [5, 7989], "single": [4, 7832], "window2400": [1, 6545]},
    "review": {"classic": [2, 4309], "single": [1, 3570], "window2400": [1, 3658]},
    "redesign": {"classic": [9, 22804], "single": [5, 22260], "window2400": [2, 21105]},
    "analytics": {"classic": [5, 10446], "single": [4, 10416], "window2400": [1, 9101]},
    "lesson": {"classic": [5, 9622], "single": [4, 9518], "window2400": [1, 8228]},
    "interviews": {"classic": [4, 10660], "single": [2, 9952], "window2400": [1, 9599]},
    "support": {"classic": [5, 8736], "single": [4, 8615], "window2400": [1, 7315]},
    "proposal": {"classic": [5, 8458], "single": [3, 7852], "window2400": [1, 7043]},
    "operations": {"classic": [5, 10768], "single": [4, 10751], "window2400": [1, 9430]},
    "localize": {"classic": [4, 9430], "single": [2, 8658], "window2400": [1, 8311]},
}

MCP_TOTALS = {
    "classic": {"calls": 80, "bytes": 163694},
    "single": {"calls": 58, "bytes": 161457},
    "window2400": {"calls": 16, "bytes": 143591},
}


def metric(mid, label, unit, direction, precision, delta_mode, **extra):
    data = {
        "id": mid,
        "label": label,
        "unit": unit,
        "direction": direction,
        "precision": precision,
        "selectable": True,
        "deltaMode": delta_mode,
        "denominator": extra.pop("denominator", "synthetic fixture denominator"),
        "aggregation": extra.pop("aggregation", "synthetic fixture aggregation"),
        "missing": extra.pop("missing", "N/A"),
        "comparability": extra.pop("comparability", "synthetic fixture comparability"),
        "basis": extra.pop("basis", "observed"),
    }
    data.update(extra)
    return data


def variant(
    vid,
    model_key,
    model_id,
    label,
    model_label,
    family,
    provider,
    runtime,
    condition,
    **extra,
):
    data = {
        "id": vid,
        "modelKey": model_key,
        "modelId": model_id,
        "label": label,
        "modelLabel": model_label,
        "family": family,
        "provider": provider,
        "runtime": runtime,
        "effort": None,
        "condition": condition,
        "status": "measured",
        "statusReason": None,
        "recipeVersion": "3.3.0",
        "notes": "synthetic fixture variant",
    }
    data.update(extra)
    return data


def base_study(sid, **overrides):
    study = {
        "id": sid,
        "title": f"Synthetic {sid} study",
        "shortTitle": f"Synthetic {sid}",
        "kind": "pilot",
        "question": f"What does the synthetic {sid} study answer?",
        "summary": f"Synthetic summary for {sid}.",
        "veaVersion": "3.3.0",
        "guideVersion": "3.3.0",
        "rubricVersion": "synthetic-r1",
        "recipeIds": ["website"],
        "measuredAt": None,
        "publishedAt": "2026-12-16",
        "protocol": "Synthetic protocol with fixed controls.",
        "unit": "Synthetic unit of observation.",
        "validity": {"label": "Pilot", "requires": ["synthetic control"], "passed": False, "note": "Pilot."},
        "access": {"level": "public-summary", "raw": "restricted", "note": "Raw files restricted."},
        "sources": [{"label": "Protocol and files", "url": PUBLIC_URL}],
        "limits": ["Synthetic fixture limit."],
        "metrics": [],
        "variants": [],
        "tasks": [],
        "observations": [],
        "aggregates": [],
        "notes": ["Synthetic fixture note."],
        "followup": None,
    }
    study.update(overrides)
    return study


def missing_reasons(**overrides):
    reasons = {
        "elapsedMs": "not reported publicly",
        "input": "not reported publicly",
        "output": "not reported publicly",
        "providerTotal": "not reported publicly",
        "cacheReadExtra": "not reported separately",
        "volume": "not reported publicly",
        "billedAmount": "provider billing not measured",
    }
    reasons.update(overrides)
    return reasons


def rona_fixture():
    variants = [
        variant(
            "deepseek-1214-plain",
            "deepseek-1214",
            "ollama-cloud/deepseek-v4.1-flash:1214",
            "DeepSeek 1214",
            "DeepSeek V4.1 Flash 1214",
            "DeepSeek",
            "Ollama API",
            "Ollama API",
            "plain",
        ),
        variant(
            "deepseek-1214-guide",
            "deepseek-1214",
            "ollama-cloud/deepseek-v4.1-flash:1214",
            "DeepSeek 1214",
            "DeepSeek V4.1 Flash 1214",
            "DeepSeek",
            "Ollama API",
            "Ollama API",
            "guide",
        ),
        variant(
            "gemini-4-neon-high-plain",
            "gemini-4-neon-high",
            "gemini-4-neon-high",
            "Gemini 4 Neon High",
            "Gemini 4 Neon High",
            "Gemini",
            "agy CLI",
            "agy CLI",
            "plain",
        ),
        variant(
            "gemini-4-neon-high-guide",
            "gemini-4-neon-high",
            "gemini-4-neon-high",
            "Gemini 4 Neon High",
            "Gemini 4 Neon High",
            "Gemini",
            "agy CLI",
            "agy CLI",
            "guide",
        ),
    ]
    rows = [
        ("deepseek-1214-plain", "deepseek-1214-pair", 108284, 32945, None, 32945),
        ("deepseek-1214-guide", "deepseek-1214-pair", 82674, 30829, None, 30829),
        ("gemini-4-neon-high-plain", "gemini-4-neon-high-pair", 118246, 35179, None, 35179),
        ("gemini-4-neon-high-guide", "gemini-4-neon-high-pair", 108763, 20631, 17185, 37816),
    ]
    observations = []
    for vid, pair_id, elapsed_ms, provider_total, cache_extra, volume in rows:
        reasons = {
            "input": "not reported publicly",
            "output": "not reported publicly",
            "billedAmount": "provider billing not measured",
        }
        if cache_extra is None:
            reasons["cacheReadExtra"] = "not reported separately"
        observations.append(
            {
                "id": f"rona-{vid}-1",
                "studyId": "rona",
                "variantId": vid,
                "taskId": "rona-booking",
                "repeatId": "1",
                "pairId": pair_id,
                "elapsedMs": elapsed_ms,
                "input": None,
                "output": None,
                "providerTotal": provider_total,
                "cacheReadExtra": cache_extra,
                "volume": volume,
                "checksPassed": 4,
                "checksTotal": 4,
                "constraintFailures": ["length_limit_14000"],
                "checks": None,
                "billedAmount": None,
                "currency": None,
                "missingReasons": reasons,
                "provenance": "public summary migrated into synthetic fixture",
            }
        )
    return base_study(
        "rona",
        title="RONA website",
        shortTitle="RONA",
        kind="pilot",
        recipeIds=["website"],
        measuredAt=None,
        publishedAt="2026-12-17",
        metrics=[
            metric("time", "Time", "s", "lower", 2, "relative-percent"),
            metric("volume", "Volume", "tokens", "lower", 0, "relative-percent"),
        ],
        variants=variants,
        tasks=[{"id": "rona-booking", "label": "RONA booking brief"}],
        observations=observations,
        notes=["Four pages passed 4/4 checks and exceeded 14,000 characters."],
    )


def three_files_fixture():
    scores = {
        ("deepseek-1017", "plain"): {"form": "11111", "funnel": "00100", "captions": "11111"},
        ("deepseek-1017", "guide"): {"form": "01111", "funnel": "11111", "captions": "11111"},
        ("deepseek-1214", "plain"): {"form": "11111", "funnel": "11111", "captions": "11111"},
        ("deepseek-1214", "guide"): {"form": "01111", "funnel": "11111", "captions": "11111"},
        ("gemini-4-neon-high", "plain"): {"form": "11111", "funnel": "11111", "captions": "11111"},
        ("gemini-4-neon-high", "guide"): {"form": "11111", "funnel": "11111", "captions": "11111"},
    }
    model_meta = {
        "deepseek-1017": (
            "ollama-cloud/deepseek-v4.1-flash:1017",
            "DeepSeek 1017",
            "DeepSeek V4.1 Flash 1017",
            "DeepSeek",
            "OpenCode",
        ),
        "deepseek-1214": (
            "ollama-cloud/deepseek-v4.1-flash:1214",
            "DeepSeek 1214",
            "DeepSeek V4.1 Flash 1214",
            "DeepSeek",
            "OpenCode",
        ),
        "gemini-4-neon-high": (
            "gemini-4-neon-high",
            "Gemini 4 Neon High",
            "Gemini 4 Neon High",
            "Gemini",
            "agy CLI",
        ),
    }
    tasks = [
        {"id": "form", "label": "HTML form"},
        {"id": "funnel", "label": "JSON funnel"},
        {"id": "captions", "label": "Timed captions"},
    ]
    variants = []
    observations = []
    for (model_key, condition), by_task in scores.items():
        model_id, label, model_label, family, runtime = model_meta[model_key]
        variant_id = f"{model_key}-{condition}"
        variants.append(
            variant(variant_id, model_key, model_id, label, model_label, family, runtime, runtime, condition)
        )
        for task in tasks:
            bits = by_task[task["id"]]
            checks = [char == "1" for char in bits]
            observations.append(
                {
                    "id": f"tf-{model_key}-{condition}-{task['id']}",
                    "studyId": "three-files",
                    "variantId": variant_id,
                    "taskId": task["id"],
                    "repeatId": "1",
                    "pairId": None,
                    "elapsedMs": None,
                    "input": None,
                    "output": None,
                    "providerTotal": None,
                    "cacheReadExtra": None,
                    "volume": None,
                    "checksPassed": sum(1 for item in checks if item),
                    "checksTotal": 5,
                    "constraintFailures": [] if bits == "11111" else ["format_check"],
                    "checks": checks,
                    "billedAmount": None,
                    "currency": None,
                    "missingReasons": missing_reasons(),
                    "provenance": "synthetic fixture from public score bits",
                }
            )
    return base_study(
        "three-files",
        title="Three short files",
        shortTitle="Three files",
        kind="artifact",
        recipeIds=["website", "video", "copy"],
        publishedAt="2026-12-16",
        metrics=[
            metric(
                "points",
                "Points",
                "checks",
                "higher",
                0,
                "percentage-points",
                denominatorValue=15,
                denominator="15 checks total (5 per artifact)",
            )
        ],
        variants=variants,
        tasks=tasks,
        observations=observations,
        notes=["18 observations; no raw HTML included."],
    )


def guides_fixture():
    model_meta = {
        "deepseek-1017": (
            "ollama-cloud/deepseek-v4.1-flash:1017",
            "DeepSeek 1017",
            "DeepSeek V4.1 Flash 1017",
            "DeepSeek",
            "OpenCode",
        ),
        "deepseek-1214": (
            "ollama-cloud/deepseek-v4.1-flash:1214",
            "DeepSeek 1214",
            "DeepSeek V4.1 Flash 1214",
            "DeepSeek",
            "OpenCode",
        ),
        "gemini-4-neon-high": (
            "gemini-4-neon-high",
            "Gemini 4 Neon High",
            "Gemini 4 Neon High",
            "Gemini",
            "agy CLI",
        ),
    }
    primary_scores = {
        "deepseek-1017": {"none": 44, "v31": 48, "v32": 40},
        "deepseek-1214": {"none": 47, "v31": 48, "v32": 48},
        "gemini-4-neon-high": {"none": 48, "v31": 48, "v32": 48},
    }
    variants = []
    observations = []
    for model_key, by_version in primary_scores.items():
        model_id, label, model_label, family, runtime = model_meta[model_key]
        for condition in ("none", "v31", "v32"):
            variant_id = f"{model_key}-{condition}"
            variants.append(
                variant(
                    variant_id,
                    model_key,
                    model_id,
                    label,
                    model_label,
                    family,
                    runtime,
                    runtime,
                    condition,
                    recipeVersion="3.2.0",
                )
            )
            constraints = ["malformed_batch"] if (model_key == "deepseek-1017" and condition == "v32") else []
            observations.append(
                {
                    "id": f"guides-{model_key}-{condition}",
                    "studyId": "guides",
                    "variantId": variant_id,
                    "taskId": "guides-48",
                    "repeatId": "1",
                    "pairId": None,
                    "elapsedMs": None,
                    "input": None,
                    "output": None,
                    "providerTotal": None,
                    "cacheReadExtra": None,
                    "volume": None,
                    "checksPassed": by_version[condition],
                    "checksTotal": 48,
                    "constraintFailures": constraints,
                    "checks": None,
                    "billedAmount": None,
                    "currency": None,
                    "missingReasons": missing_reasons(),
                    "provenance": "synthetic fixture from public guide scores",
                }
            )
    followup = {
        "title": "Separate post hoc follow-up",
        "postHoc": True,
        "mergedIntoPrimary": False,
        "note": "Kept separate and not counted in primary n.",
        "protocol": "Synthetic fixture follow-up schema aligned with site/evidence/guides.json.",
        "results": [
            {"modelKey": "deepseek-1017", "condition": "v31", "protocolVersion": "3.1", "checksPassed": 42, "checksTotal": 48, "invalidCount": 0, "misses": []},
            {"modelKey": "deepseek-1017", "condition": "v32", "protocolVersion": "3.2", "checksPassed": 44, "checksTotal": 48, "invalidCount": 0, "misses": []},
            {"modelKey": "deepseek-1017", "condition": "guard", "protocolVersion": "3.2+guard", "checksPassed": 48, "checksTotal": 48, "invalidCount": 0, "misses": []},
        ],
        "sources": [{"label": "Follow-up", "url": "https://github.com/official-manef/vea-lab/blob/main/evals/v3_2/followup.txt"}],
        "observations": [{"id": "followup-1017-v31", "modelKey": "deepseek-1017", "condition": "v31"}],
    }
    return base_study(
        "guides",
        title="Guide checks",
        shortTitle="Guides",
        kind="diagnostic",
        veaVersion="3.2.0",
        guideVersion="3.2.0",
        publishedAt="2026-12-16",
        metrics=[
            metric(
                "score",
                "Score",
                "points",
                "higher",
                0,
                "percentage-points",
                denominatorValue=48,
                denominator="48 multiple-choice items",
            )
        ],
        variants=variants,
        tasks=[{"id": "guides-48", "label": "48 workflow items"}],
        observations=observations,
        followup=followup,
        notes=["Primary n is separate from the post hoc follow-up."],
    )


def planner_fixture():
    recipes = list(MCP_BY_RECIPE.keys())
    cases = [
        {
            "recipeId": recipe,
            "stages": 2 + index % 5,
            "skills": 1 + index % 9,
            "estimatedTokens": 900 + index * 250,
            "planId": f"{index + 1:064x}",
        }
        for index, recipe in enumerate(recipes)
    ]
    return base_study(
        "planner",
        title="Planner deterministic replays",
        shortTitle="Planner",
        kind="determinism",
        recipeIds=recipes,
        publishedAt="2026-12-16",
        summary={
            "replays": 130,
            "blocked": 6,
            "examples": 13,
            "skills": 48,
            "version": "3.3.0",
            "graph": GRAPH,
            "cases": cases,
        },
        notes=["Offline deterministic replay, not model quality."],
    )


def mcp_fixture():
    variants = [
        variant("classic", None, None, "Classic MCP", "Classic MCP", "MCP transport", None, None, "classic"),
        variant("single", None, None, "Compact one stage", "Compact one stage", "MCP transport", None, None, "single"),
        variant("window2400", None, None, "Compact window 2400", "Compact window 2400", "MCP transport", None, None, "window2400"),
    ]
    tasks = [{"id": recipe, "label": recipe.title()} for recipe in MCP_BY_RECIPE]
    aggregates = []
    for recipe, per_transport in MCP_BY_RECIPE.items():
        for transport in ("classic", "single", "window2400"):
            calls, bytes_value = per_transport[transport]
            aggregates.append(
                {
                    "id": f"mcp-{recipe}-{transport}",
                    "variantId": transport,
                    "taskId": recipe,
                    "n": 1,
                    "values": {"calls": calls, "bytes": bytes_value},
                    "missingReasons": {},
                }
            )
    by_recipe = {
        recipe: {transport: list(pair) for transport, pair in per_transport.items()}
        for recipe, per_transport in MCP_BY_RECIPE.items()
    }
    return base_study(
        "mcp",
        title="MCP transport replay",
        shortTitle="MCP",
        kind="determinism",
        recipeIds=list(MCP_BY_RECIPE),
        publishedAt="2026-12-16",
        metrics=[
            metric("calls", "Calls", "calls", "lower", 0, "absolute"),
            metric("bytes", "Bytes", "bytes", "lower", 0, "absolute"),
        ],
        variants=variants,
        tasks=tasks,
        aggregates=aggregates,
        totals=copy.deepcopy(MCP_TOTALS),
        by_recipe=by_recipe,
        notes=["Transport replay only; no provider/cost savings inferred."],
    )


def routing_fixture():
    approach_meta = [
        ("no-skill", "No skill", 8, 454.9, None, 5823.6),
        ("description-proxy", "Description proxy", 9, 4079.5, 9, 13998.3),
        ("all-eight", "All eight skills", 9, 27822.9, None, 11745.7),
        ("original-router", "Original router", 8, 3399.7, 8, 12918.3),
        ("phrase-prototype", "Phrase prototype", 7, 2938.1, 4, 7413.2),
    ]
    variants = []
    aggregates = []
    for aid, label, passed, prompt_bytes, exact, tokens in approach_meta:
        variants.append(
            variant(aid, None, None, label, label, "Approach", None, None, aid, recipeVersion="study-01")
        )
        missing = {} if exact is not None else {"exactMatches": "fixed method; exact matches N/A"}
        aggregates.append(
            {
                "id": f"routing-{aid}",
                "variantId": aid,
                "taskId": None,
                "n": 10,
                "values": {
                    "tasksPassed": passed,
                    "promptBytes": prompt_bytes,
                    "exactMatches": exact,
                    "totalTokens": tokens,
                },
                "missingReasons": missing,
            }
        )
    return base_study(
        "routing",
        title="Routing study 01",
        shortTitle="Routing",
        kind="model-study",
        veaVersion="3.0.0",
        guideVersion="3.0.0",
        publishedAt="2026-12-16",
        metrics=[
            metric("tasksPassed", "Tasks passed", "tasks", "higher", 0, "percentage-points", denominatorValue=10),
            metric("promptBytes", "Prompt bytes", "bytes", "lower", 1, "relative-percent"),
            metric("exactMatches", "Exact matches", "tasks", "higher", 0, "percentage-points", denominatorValue=10),
            metric("totalTokens", "Total tokens", "tokens", "lower", 1, "relative-percent"),
        ],
        variants=variants,
        tasks=[{"id": f"task-{index:02d}", "label": f"Synthetic task {index}"} for index in range(1, 11)],
        aggregates=aggregates,
        notes=["No per-task observations were available; aggregates only."],
    )


def changes_fixture():
    return [
        {
            "id": "change-rona-2026-12-17",
            "date": "2026-12-17",
            "title": "RONA pilot published",
            "summary": "Public RONA pilot summary published with cache-inclusive volume.",
            "studyId": "rona",
            "kind": "data",
            "breaksTrend": False,
            "sources": [{"label": "PR #8", "url": "https://github.com/official-manef/vea-lab/pull/8"}],
        },
        {
            "id": "change-vea-3-3",
            "date": "2026-12-16",
            "title": "VEA 3.3 artifact and traffic results",
            "summary": "Artifact scoring and MCP traffic results published.",
            "studyId": "three-files",
            "kind": "scorer",
            "breaksTrend": True,
            "sources": [{"label": "Lab home", "url": "https://vea.manef.dev/"}],
        },
        {
            "id": "change-guides-followup",
            "date": "2026-12-16",
            "title": "Guide checks and follow-up",
            "summary": "Guide diagnostic published; follow-up kept separate as a correction note.",
            "studyId": "guides",
            "kind": "correction",
            "breaksTrend": True,
            "sources": [{"label": "VEA repo", "url": "https://github.com/rahmanef63/vea"}],
        },
        {
            "id": "change-withdrawal-2026-12-16",
            "date": "2026-12-16",
            "title": "Unsupported claim withdrawn",
            "summary": "A claim not backed by observations was withdrawn from display.",
            "studyId": None,
            "kind": "withdrawal",
            "breaksTrend": False,
            "sources": [{"label": "Lab tree", "url": "https://github.com/official-manef/vea-lab/tree/main/evals/v3_3"}],
        },
    ]


def fixture_files():
    return {
        "registry.json": {
            "schemaVersion": 1,
            "reference": VEA_LAB_REF,
            "studies": [
                {"id": "rona", "file": "rona.json"},
                {"id": "three-files", "file": "three-files.json"},
                {"id": "guides", "file": "guides.json"},
                {"id": "planner", "file": "planner.json"},
                {"id": "mcp", "file": "mcp.json"},
                {"id": "routing", "file": "routing.json"},
            ],
        },
        "rona.json": rona_fixture(),
        "three-files.json": three_files_fixture(),
        "guides.json": guides_fixture(),
        "planner.json": planner_fixture(),
        "mcp.json": mcp_fixture(),
        "routing.json": routing_fixture(),
        "changes.json": changes_fixture(),
    }


def write_fixture(root, files):
    evidence = Path(root) / "evidence"
    evidence.mkdir(parents=True, exist_ok=True)
    for name, data in files.items():
        (evidence / name).write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
    return Path(root)


def build_fixture(root, files):
    site_dir = write_fixture(root, files)
    return build_evidence.build(site_dir)


def snapshot_tree(root):
    snapshot = {}
    for path in sorted(Path(root).rglob("*")):
        if path.is_file():
            snapshot[str(path.relative_to(root))] = path.read_bytes()
    return snapshot


class ValidBuildTests(unittest.TestCase):
    def test_valid_build_shape_and_derived_values(self):
        with tempfile.TemporaryDirectory() as tmp:
            files = fixture_files()
            before = write_fixture(tmp, files)
            tree_before = snapshot_tree(tmp)
            result = build_evidence.build(before)
            tree_after = snapshot_tree(tmp)

        self.assertEqual(tree_before, tree_after, "build must not write files")
        self.assertEqual(result["schemaVersion"], 1)
        self.assertEqual(
            result["meta"],
            {
                "veaLabRef": VEA_LAB_REF,
                "veaVersion": "3.3.0",
                "coreCommit": CORE_COMMIT,
                "graph": GRAPH,
                "builtFrom": "site/evidence",
            },
        )
        self.assertEqual(
            result["studyOrder"],
            ["rona", "three-files", "guides", "planner", "mcp", "routing"],
        )
        for sid in result["studyOrder"]:
            derived = result["studies"][sid]["derived"]
            self.assertTrue(derived["validated"])
            self.assertEqual(
                set(derived),
                {"availableMetrics", "variantRows", "taskRows", "pairRows", "totals", "validated"},
            )

        rona = result["studies"]["rona"]["derived"]
        self.assertEqual(rona["availableMetrics"], ["time", "volume"])
        by_id = {row["variantId"]: row for row in rona["variantRows"]}
        self.assertEqual(len(by_id), 4)
        self.assertEqual(by_id["deepseek-1214-plain"]["values"]["time"], 108.284)
        self.assertEqual(by_id["deepseek-1214-plain"]["values"]["volume"], 32945)
        self.assertEqual(by_id["deepseek-1214-guide"]["values"]["time"], 82.674)
        self.assertEqual(by_id["gemini-4-neon-high-plain"]["values"]["time"], 118.246)
        self.assertEqual(by_id["gemini-4-neon-high-plain"]["values"]["volume"], 35179)
        self.assertEqual(by_id["gemini-4-neon-high-guide"]["values"]["time"], 108.763)
        self.assertEqual(by_id["gemini-4-neon-high-guide"]["values"]["volume"], 37816)
        self.assertEqual(by_id["gemini-4-neon-high-guide"]["checksPassed"], 4)
        self.assertEqual(by_id["gemini-4-neon-high-guide"]["checksTotal"], 4)
        self.assertEqual(by_id["gemini-4-neon-high-guide"]["n"], 1)
        self.assertEqual(by_id["gemini-4-neon-high-guide"]["missingReasons"], {})
        raw_gemini = next(
            obs for obs in result["studies"]["rona"]["observations"]
            if obs["variantId"] == "gemini-4-neon-high-guide"
        )
        self.assertEqual(raw_gemini["providerTotal"], 20631)
        self.assertEqual(raw_gemini["cacheReadExtra"], 17185)
        self.assertEqual(raw_gemini["volume"], 37816)
        self.assertEqual(len(rona["pairRows"]), 2)
        pair_models = {row["modelKey"] for row in rona["pairRows"]}
        self.assertEqual(pair_models, {"deepseek-1214", "gemini-4-neon-high"})

        three = result["studies"]["three-files"]
        self.assertEqual(len(three["observations"]), 18)
        derived_three = three["derived"]
        self.assertEqual(derived_three["totals"]["observations"], 18)
        totals = derived_three["totals"]["variantTotals"]
        self.assertEqual(totals["deepseek-1017-plain"], 11)
        self.assertEqual(totals["deepseek-1017-guide"], 14)
        self.assertEqual(totals["deepseek-1214-plain"], 15)
        self.assertEqual(totals["deepseek-1214-guide"], 14)
        self.assertEqual(totals["gemini-4-neon-high-plain"], 15)
        self.assertEqual(totals["gemini-4-neon-high-guide"], 15)
        three_rows = {row["variantId"]: row for row in derived_three["variantRows"]}
        self.assertEqual(three_rows["deepseek-1017-plain"]["values"]["points"], 11)
        self.assertEqual(three_rows["deepseek-1017-plain"]["checksTotal"], 15)
        self.assertEqual(three_rows["deepseek-1017-plain"]["n"], 3)
        self.assertEqual(len(derived_three["taskRows"]), 18)
        for row in derived_three["taskRows"]:
            self.assertEqual(row["taskId"] in {"form", "funnel", "captions"}, True)
            self.assertIsInstance(row["checks"], list)
            self.assertEqual(len(row["checks"]), 5)
            self.assertEqual(sum(1 for item in row["checks"] if item), row["checksPassed"])
        self.assertEqual(len(derived_three["pairRows"]), 3)
        task_1017_guide_form = next(
            row for row in derived_three["taskRows"]
            if row["variantId"] == "deepseek-1017-guide" and row["taskId"] == "form"
        )
        self.assertEqual(task_1017_guide_form["checks"], [False, True, True, True, True])
        self.assertEqual(task_1017_guide_form["checksPassed"], 4)

        guides = result["studies"]["guides"]
        derived_guides = guides["derived"]
        self.assertEqual(len(guides["observations"]), 9)
        self.assertEqual(len(derived_guides["variantRows"]), 9)
        self.assertEqual(derived_guides["totals"]["observations"], 9)
        self.assertIsNotNone(guides["followup"])
        self.assertEqual([r["checksPassed"] for r in guides["followup"]["results"]], [42, 44, 48])
        self.assertNotIn(
            "followup-1017-v31",
            [obs["id"] for obs in guides["observations"]],
        )
        guide_rows = {row["variantId"]: row for row in derived_guides["variantRows"]}
        self.assertEqual(guide_rows["deepseek-1017-none"]["values"]["score"], 44)
        self.assertEqual(guide_rows["deepseek-1017-v31"]["values"]["score"], 48)
        self.assertEqual(guide_rows["deepseek-1017-v32"]["values"]["score"], 40)
        self.assertEqual(guide_rows["deepseek-1214-none"]["values"]["score"], 47)
        self.assertEqual(guide_rows["deepseek-1214-v31"]["values"]["score"], 48)
        self.assertEqual(guide_rows["deepseek-1214-v32"]["values"]["score"], 48)
        self.assertEqual(guide_rows["gemini-4-neon-high-none"]["values"]["score"], 48)
        self.assertFalse(any("guard" in vid for vid in guide_rows))

        planner = result["studies"]["planner"]["derived"]
        self.assertEqual(planner["variantRows"], [])
        self.assertEqual(planner["taskRows"], [])
        self.assertEqual(result["studies"]["planner"]["summary"]["replays"], 130)
        self.assertEqual(len(result["studies"]["planner"]["summary"]["cases"]), 13)

        mcp = result["studies"]["mcp"]["derived"]
        mcp_rows = {row["variantId"]: row for row in mcp["variantRows"]}
        self.assertEqual(len(mcp_rows), 3)
        self.assertEqual(mcp_rows["classic"]["values"], {"calls": 80, "bytes": 163694})
        self.assertEqual(mcp_rows["single"]["values"], {"calls": 58, "bytes": 161457})
        self.assertEqual(mcp_rows["window2400"]["values"], {"calls": 16, "bytes": 143591})
        self.assertEqual(len(mcp["taskRows"]), 39)
        website_classic = next(
            row for row in mcp["taskRows"]
            if row["variantId"] == "classic" and row["taskId"] == "website"
        )
        self.assertEqual(website_classic["values"], {"calls": 10, "bytes": 23938})
        self.assertEqual(mcp["totals"]["transports"], MCP_TOTALS)

        routing = result["studies"]["routing"]
        derived_routing = routing["derived"]
        self.assertEqual(routing["observations"], [])
        self.assertEqual(derived_routing["observations"] if "observations" in derived_routing else 0, 0)
        self.assertEqual(derived_routing["taskRows"], [])
        routing_rows = {row["variantId"]: row for row in derived_routing["variantRows"]}
        self.assertEqual(set(routing_rows), {"no-skill", "description-proxy", "all-eight", "original-router", "phrase-prototype"})
        self.assertEqual(routing_rows["no-skill"]["values"]["tasksPassed"], 8)
        self.assertEqual(routing_rows["no-skill"]["values"]["promptBytes"], 454.9)
        self.assertIsNone(routing_rows["no-skill"]["values"]["exactMatches"])
        self.assertEqual(routing_rows["no-skill"]["values"]["totalTokens"], 5823.6)
        self.assertEqual(routing_rows["no-skill"]["missingReasons"]["exactMatches"], "fixed method; exact matches N/A")
        self.assertIsNone(routing_rows["all-eight"]["values"]["exactMatches"])
        self.assertEqual(routing_rows["description-proxy"]["values"]["exactMatches"], 9)
        self.assertEqual(routing_rows["original-router"]["values"]["exactMatches"], 8)
        self.assertEqual(routing_rows["phrase-prototype"]["values"]["exactMatches"], 4)
        self.assertEqual(routing_rows["phrase-prototype"]["values"]["promptBytes"], 2938.1)
        self.assertEqual(routing_rows["phrase-prototype"]["n"], 10)
        self.assertEqual(
            derived_routing["availableMetrics"],
            ["tasksPassed", "promptBytes", "exactMatches", "totalTokens"],
        )

        models = result["models"]
        self.assertEqual(set(models), {"deepseek-1017", "deepseek-1214", "gemini-4-neon-high"})
        self.assertEqual(result["modelOrder"], ["deepseek-1214", "gemini-4-neon-high", "deepseek-1017"])
        self.assertTrue(all(entry["isModel"] for entry in models.values()))
        ds1214 = models["deepseek-1214"]
        self.assertEqual(ds1214["modelId"], "ollama-cloud/deepseek-v4.1-flash:1214")
        self.assertEqual(ds1214["label"], "DeepSeek 1214")
        self.assertEqual(ds1214["modelLabel"], "DeepSeek V4.1 Flash 1214")
        self.assertEqual(ds1214["family"], "DeepSeek")
        self.assertIsNone(ds1214["effort"])
        self.assertEqual(ds1214["studies"], ["rona", "three-files", "guides"])
        self.assertEqual(ds1214["summary"]["studies"], 3)
        self.assertEqual(ds1214["summary"]["observations"], 11)
        self.assertEqual(ds1214["summary"]["missing"], [])
        self.assertEqual(len(ds1214["variants"]), 2 + 2 + 3)
        self.assertEqual(models["deepseek-1017"]["studies"], ["three-files", "guides"])
        self.assertEqual(models["deepseek-1017"]["summary"]["observations"], 6 + 3)
        self.assertEqual(models["gemini-4-neon-high"]["summary"]["observations"], 2 + 6 + 3)

        self.assertEqual(len(result["changes"]), 4)
        self.assertEqual(result["changes"][0]["id"], "change-rona-2026-12-17")
        self.assertTrue(result["changes"][1]["breaksTrend"])

    def test_build_twice_is_deterministic(self):
        with tempfile.TemporaryDirectory() as tmp:
            files = fixture_files()
            site_dir = write_fixture(tmp, files)
            first = build_evidence.build(site_dir)
            second = build_evidence.build(site_dir)
        one = json.dumps(first, sort_keys=True, ensure_ascii=False)
        two = json.dumps(second, sort_keys=True, ensure_ascii=False)
        self.assertEqual(one, two)
        self.assertEqual(first, second)

    def test_cli_prints_json_and_fails_nonzero_on_invalid(self):
        with tempfile.TemporaryDirectory() as tmp:
            site_dir = write_fixture(tmp, fixture_files())
            env = dict(os.environ, PYTHONDONTWRITEBYTECODE="1")
            ok = subprocess.run(
                [sys.executable, str(SITE_DIR / "build_evidence.py"), str(site_dir)],
                capture_output=True,
                text=True,
                env=env,
                check=False,
            )
            self.assertEqual(ok.returncode, 0, ok.stderr)
            parsed = json.loads(ok.stdout)
            self.assertEqual(parsed["schemaVersion"], 1)

            bad_files = fixture_files()
            bad_files["rona.json"]["observations"][0]["elapsedMs"] = -1
            bad_dir = Path(tmp) / "bad"
            write_fixture(bad_dir, bad_files)
            bad = subprocess.run(
                [sys.executable, str(SITE_DIR / "build_evidence.py"), str(bad_dir)],
                capture_output=True,
                text=True,
                env=env,
                check=False,
            )
            self.assertNotEqual(bad.returncode, 0)
            self.assertIn("validation failed", bad.stderr.lower())

    def test_routing_bytes_and_tokens_use_different_call_scopes(self):
        study = json.loads((SITE_DIR / "evidence/routing.json").read_text(encoding="utf-8"))
        archive = SITE_DIR.parent / "evals/comparative/results/live-all.json"
        trials = json.loads(archive.read_text(encoding="utf-8"))["trials"]
        variants = dict(A="no-skill", B="description-proxy", C="all-eight",
                        D="original-router", E="phrase-prototype")
        rows = {r["variantId"]: r for r in study["aggregates"]}
        self.assertEqual(set(rows), set(variants.values()))
        self.assertEqual(len(trials), 50)
        labels = {m["id"]: m["label"] for m in study["metrics"]}
        self.assertIn("final task", labels["promptBytes"].lower())
        for arm, name in variants.items():
            with self.subTest(arm=arm):
                group = [t for t in trials if t["arm"] == arm]
                row = rows[name]
                self.assertEqual(len(group), row["n"])
                self.assertEqual(len({t["task_id"] for t in group}), 10)
                calls = [c for t in group for c in t["calls"]]
                final = [c for c in calls if c["call_kind"] == "task"]
                self.assertEqual(len(final), row["n"])
                values = row["values"]
                self.assertEqual(values["promptBytes"], sum(c["prompt_bytes"] for c in final) / row["n"])
                self.assertEqual(values["totalTokens"], sum(c["tokens"] for c in calls) / row["n"])

    def test_actual_site_evidence_when_complete(self):
        evidence = SITE_DIR / "evidence"
        registry_path = evidence / "registry.json"
        if not registry_path.exists():
            self.skipTest("actual site/evidence/registry.json is not present")
        registry = json.loads(registry_path.read_text(encoding="utf-8"))
        expected_files = [entry["file"] for entry in registry.get("studies", [])] + ["changes.json"]
        missing = [name for name in expected_files if not (evidence / name).exists()]
        if missing:
            self.skipTest("actual site/evidence inputs incomplete: " + ", ".join(missing))
        result = build_evidence.build(SITE_DIR)
        self.assertEqual(result["schemaVersion"], 1)
        self.assertEqual(result["meta"]["veaLabRef"], VEA_LAB_REF)
        self.assertEqual(result["meta"]["veaVersion"], "3.3.0")
        self.assertEqual(result["meta"]["coreCommit"], CORE_COMMIT)
        self.assertEqual(result["meta"]["graph"], GRAPH)
        self.assertEqual(
            result["studyOrder"],
            [entry["id"] for entry in registry.get("studies", [])],
        )
        for sid in result["studyOrder"]:
            self.assertTrue(result["studies"][sid]["derived"]["validated"])
        self.assertEqual(
            result["modelOrder"],
            ["deepseek-1214", "gemini-4-neon-high", "deepseek-1017"],
        )
        self.assertEqual(len(result["models"]), 11)
        self.assertEqual(
            {key for key, entry in result["models"].items() if entry.get("isModel") is True},
            set(result["modelOrder"]),
        )
        self.assertEqual(
            [row["checksPassed"] for row in result["studies"]["guides"]["followup"]["results"]],
            [42, 44, 48],
        )
        self.assertEqual(
            [row["checksPassed"] for row in result["studies"]["three-files"]["followup"]["results"]],
            [5, None],
        )


class InvalidBuildTests(unittest.TestCase):
    def assert_invalid(self, mutate, *expected_substrings):
        files = fixture_files()
        mutate(files)
        with tempfile.TemporaryDirectory() as tmp:
            site_dir = write_fixture(tmp, files)
            with self.assertRaises(ValueError) as ctx:
                build_evidence.build(site_dir)
        message = str(ctx.exception)
        for needle in expected_substrings:
            self.assertIn(needle.lower(), message.lower(), f"missing {needle!r} in:\n{message}")
        return message

    def test_duplicate_ids(self):
        cases = [
            ("duplicate study id", lambda f: f["registry.json"]["studies"].append({"id": "rona", "file": "rona.json"})),
            (
                "duplicate variant id",
                lambda f: f["rona.json"]["variants"].append(copy.deepcopy(f["rona.json"]["variants"][0])),
            ),
            (
                "duplicate task id",
                lambda f: f["three-files.json"]["tasks"].append(copy.deepcopy(f["three-files.json"]["tasks"][0])),
            ),
            (
                "duplicate observation id",
                lambda f: f["rona.json"]["observations"][1].__setitem__(
                    "id", f["rona.json"]["observations"][0]["id"]
                ),
            ),
            (
                "duplicate aggregate id",
                lambda f: f["routing.json"]["aggregates"][1].__setitem__(
                    "id", f["routing.json"]["aggregates"][0]["id"]
                ),
            ),
        ]
        for label, mutate in cases:
            with self.subTest(label=label):
                self.assert_invalid(mutate, "duplicate")

    def test_unknown_refs_and_study_id_mismatch(self):
        self.assert_invalid(
            lambda f: f["rona.json"]["observations"][0].__setitem__("variantId", "does-not-exist"),
            "unknown variantId",
        )
        self.assert_invalid(
            lambda f: f["rona.json"]["observations"][0].__setitem__("taskId", "does-not-exist"),
            "unknown taskId",
        )
        self.assert_invalid(
            lambda f: f["routing.json"]["aggregates"][0].__setitem__("variantId", "does-not-exist"),
            "unknown variantId",
        )
        self.assert_invalid(
            lambda f: f["routing.json"]["aggregates"][0].__setitem__("taskId", "does-not-exist"),
            "unknown taskId",
        )
        self.assert_invalid(
            lambda f: f["rona.json"]["observations"][0].__setitem__("studyId", "three-files"),
            "does not match study",
        )

    def test_negative_and_non_numeric_values(self):
        self.assert_invalid(
            lambda f: f["rona.json"]["observations"][0].__setitem__("elapsedMs", -1),
            "elapsedMs",
            "non-negative",
        )
        self.assert_invalid(
            lambda f: f["rona.json"]["observations"][0].__setitem__("volume", -5),
            "volume",
            "non-negative",
        )
        self.assert_invalid(
            lambda f: f["routing.json"]["aggregates"][0]["values"].__setitem__("promptBytes", -0.1),
            "promptBytes",
            "non-negative",
        )
        self.assert_invalid(
            lambda f: f["mcp.json"]["aggregates"][0]["values"].__setitem__("calls", -1),
            "calls",
            "non-negative",
        )

    def test_checks_bounds_and_array_consistency(self):
        self.assert_invalid(
            lambda f: f["rona.json"]["observations"][0].__setitem__("checksPassed", 5),
            "exceeds checksTotal",
        )
        def add_true_check(f):
            obs = next(
                item for item in f["three-files.json"]["observations"]
                if item["checks"] and item["checks"][0] is False
            )
            obs["checks"][0] = True

        self.assert_invalid(add_true_check, "checks true count")
        self.assert_invalid(
            lambda f: f["three-files.json"]["observations"][0].__setitem__("checksTotal", 4),
            "checks array",
        )
        self.assert_invalid(
            lambda f: f["three-files.json"]["observations"][0]["checks"].__setitem__(0, 1),
            "only booleans",
        )

    def test_urls_https_allowlist_and_recursion(self):
        invalid_urls = [
            "http://github.com/official-manef/vea-lab",
            "https://github.com/someone/other-repo",
            "https://raw.githubusercontent.com/official-manef/vea-lab/main/README.md",
            "https://github.com/official-manef/vea-lab-evil",
            "https://user:pass@github.com/official-manef/vea-lab",
            "https://github.com:8443/official-manef/vea-lab",
            "https://example.com/vea",
        ]
        for url in invalid_urls:
            with self.subTest(url=url):
                self.assert_invalid(
                    lambda f, u=url: f["rona.json"]["sources"][0].__setitem__("url", u),
                    "url",
                )
        self.assert_invalid(
            lambda f: f["changes.json"][0]["sources"][0].__setitem__("url", "http://vea.manef.dev/"),
            "HTTPS",
        )
        self.assert_invalid(
            lambda f: f["guides.json"]["followup"]["sources"][0].__setitem__(
                "url", "https://github.com/official-manef/other"
            ),
            "must point under",
        )
        self.assert_invalid(
            lambda f: f["planner.json"]["summary"]["cases"][0].__setitem__(
                "url", "https://example.com/nested"
            ),
            "not allowlisted",
        )
        for valid_url in (
            "https://github.com/official-manef/vea-lab",
            "https://github.com/official-manef/vea-lab/pull/8",
            "https://github.com/rahmanef63/vea/blob/main/docs/logic.md",
            "https://vea.manef.dev/",
        ):
            with self.subTest(valid_url=valid_url):
                files = fixture_files()
                files["changes.json"][0]["sources"][0]["url"] = valid_url
                with tempfile.TemporaryDirectory() as tmp:
                    result = build_fixture(tmp, files)
                self.assertEqual(result["changes"][0]["sources"][0]["url"], valid_url)

    def test_mcp_total_mismatch(self):
        self.assert_invalid(
            lambda f: f["mcp.json"]["totals"]["classic"].__setitem__("calls", 81),
            "mcp totals mismatch",
            "classic",
        )
        self.assert_invalid(
            lambda f: f["mcp.json"]["totals"]["window2400"].__setitem__("bytes", 1),
            "mcp totals mismatch",
            "window2400",
        )
        self.assert_invalid(
            lambda f: f["mcp.json"]["aggregates"][0]["values"].__setitem__("calls", 11),
            "mcp totals mismatch",
        )
        self.assert_invalid(
            lambda f: f["mcp.json"]["by_recipe"]["website"]["classic"].__setitem__(0, 11),
            "mcp by_recipe sums",
        )

    def test_missing_values_not_zero_and_require_missing_reasons(self):
        # Null metric/reporting field without a missingReasons entry is rejected.
        files = fixture_files()
        del files["rona.json"]["observations"][0]["missingReasons"]["input"]
        files["rona.json"]["observations"][0]["volume"] = None
        files["rona.json"]["observations"][0]["missingReasons"].pop("volume", None)
        with tempfile.TemporaryDirectory() as tmp:
            with self.assertRaises(ValueError) as ctx:
                build_fixture(tmp, files)
        self.assertIn("missing metric 'volume'", str(ctx.exception).lower())

        self.assert_invalid(
            lambda f: f["rona.json"]["observations"][0]["missingReasons"].pop("input"),
            "null numeric field 'input'",
            "missingReasons",
        )

        # Zero substituted for a field that missingReasons declares missing is rejected.
        self.assert_invalid(
            lambda f: f["rona.json"]["observations"][0]["missingReasons"].__setitem__("providerTotal", "not reported")
            or f["rona.json"]["observations"][0].__setitem__("providerTotal", 0),
            "do not substitute 0",
        )
        self.assert_invalid(
            lambda f: f["routing.json"]["aggregates"][0]["missingReasons"].pop("exactMatches"),
            "requires a missingReasons entry",
        )
        # Valid null stays null in derived output, never 0.
        files = fixture_files()
        self.assertIsNone(files["routing.json"]["aggregates"][0]["values"]["exactMatches"])
        with tempfile.TemporaryDirectory() as tmp:
            result = build_fixture(tmp, files)
        row = next(r for r in result["studies"]["routing"]["derived"]["variantRows"] if r["variantId"] == "no-skill")
        self.assertIsNone(row["values"]["exactMatches"])

    def test_rona_cache_split_and_time_precision(self):
        self.assert_invalid(
            lambda f: f["rona.json"]["observations"][3].__setitem__("volume", 55001),
            "cache reads must not be double counted",
            "gemini-4-neon-high-guide",
        )
        self.assert_invalid(
            lambda f: f["rona.json"]["observations"][3].__setitem__("volume", 37816 * 2),
            "RONA volume",
        )
        self.assert_invalid(
            lambda f: f["rona.json"]["observations"][3].__setitem__("volume", 20631),
            "cache reads must not be double counted",
        )
        self.assert_invalid(
            lambda f: f["rona.json"]["observations"][0].__setitem__("elapsedMs", 108.284),
            "integer number of milliseconds",
        )

    def test_three_files_structure_and_totals(self):
        self.assert_invalid(
            lambda f: f["three-files.json"]["observations"].pop(),
            "requires 18 observations",
        )
        self.assert_invalid(
            lambda f: f["three-files.json"]["tasks"].pop(),
            "requires 3 tasks",
        )
        self.assert_invalid(
            lambda f: f["three-files.json"]["observations"][0].__setitem__("checksTotal", 6),
            "checksTotal must be 5",
        )

    def test_guides_followup_must_not_merge_into_primary(self):
        def merge_guard_variant(f):
            guide = f["guides.json"]
            guide["variants"].append(
                variant(
                    "deepseek-1017-guard",
                    "deepseek-1017",
                    "ollama-cloud/deepseek-v4.1-flash:1017",
                    "DeepSeek 1017",
                    "DeepSeek V4.1 Flash 1017",
                    "DeepSeek",
                    "OpenCode",
                    "OpenCode",
                    "guard",
                )
            )
            obs = copy.deepcopy(guide["observations"][0])
            obs["id"] = "followup-1017-guard"
            obs["variantId"] = "deepseek-1017-guard"
            obs["checksPassed"] = 48
            guide["observations"].append(obs)

        self.assert_invalid(merge_guard_variant, "followup", "guard")
        self.assert_invalid(
            lambda f: f["guides.json"]["observations"].append(
                copy.deepcopy(f["guides.json"]["observations"][0])
            ),
            "guides primary observations must be 9",
            "duplicate observation id",
        )
        self.assert_invalid(
            lambda f: f["guides.json"]["followup"]["observations"].append(
                {"id": f["guides.json"]["observations"][0]["id"], "modelKey": "deepseek-1017"}
            ),
            "overlaps primary observations",
        )
        self.assert_invalid(
            lambda f: f["guides.json"]["followup"]["results"][0].__setitem__("checksPassed", 49),
            "exceeds checksTotal",
        )
        self.assert_invalid(
            lambda f: f["guides.json"]["followup"]["results"][0].__setitem__("modelKey", "unknown-model"),
            "unknown modelKey",
        )

    def test_model_id_model_key_consistency(self):
        self.assert_invalid(
            lambda f: f["three-files.json"]["variants"][0].__setitem__(
                "modelId", "ollama-cloud/conflicting-model:9999"
            ),
            "conflicting modelId",
            "deepseek-1017",
        )
        self.assert_invalid(
            lambda f: f["guides.json"]["variants"][0].__setitem__("modelKey", "deepseek-1017-alias"),
            "conflicting modelKey",
        )

    def test_missing_changes_or_bad_change_fields(self):
        def drop_changes(f):
            del f["changes.json"]

        self.assert_invalid(drop_changes, "missing file changes.json")
        self.assert_invalid(
            lambda f: f["changes.json"][0].__setitem__("kind", "rumor"),
            "invalid change kind",
        )
        self.assert_invalid(
            lambda f: f["changes.json"][0].__setitem__("date", "2026-13-99"),
            "invalid change date",
        )
        self.assert_invalid(
            lambda f: f["changes.json"][0].__setitem__("studyId", "unknown-study"),
            "not a known study",
        )


if __name__ == "__main__":
    unittest.main()
