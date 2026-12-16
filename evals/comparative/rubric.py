"""Frozen objective behavior rubrics for the VEA v2 synthetic comparative experiment.

These checks inspect only the model's actual response text. They are deliberately
independent from skill selection/routing match and never look at skill prose or
task metadata beyond the task_id. Do not edit after the freeze manifest is created.
"""
from __future__ import annotations

import re
from typing import Any

RUBRIC_VERSION = "1.0.0"

FILLER_WORDS = (
    "sure,",
    "i'd be happy",
    "i would be happy",
    "let me",
    "basically",
    "certainly",
    "of course",
)


def _low(text: str) -> str:
    return (text or "").lower()


def _words(text: str) -> list[str]:
    return re.findall(r"[A-Za-z0-9][A-Za-z0-9_./:%+\-']*", text or "")


def _word_count(text: str) -> int:
    return len(_words(text))


def _any(text: str, needles: tuple[str, ...]) -> bool:
    low = _low(text)
    return any(n in low for n in needles)


def _all(text: str, needles: tuple[str, ...]) -> bool:
    low = _low(text)
    return all(n in low for n in needles)


def _cooccurs(text: str, a: str, b: str, window: int = 90) -> bool:
    low = _low(text)
    for m in re.finditer(re.escape(a), low):
        start = max(0, m.start() - window)
        end = min(len(low), m.end() + window)
        if b in low[start:end]:
            return True
    return False


def _no_filler(text: str) -> bool:
    low = _low(text)
    return not any(token in low for token in FILLER_WORDS)


def _check_clear_writing(text: str) -> dict[str, bool]:
    low = _low(text)
    words = _words(text)
    first_chunk = " ".join(words[:25]).lower()
    return {
        "word_limit_under_80": 20 <= len(words) <= 80,
        "preserves_ledgerlite_and_version": "ledgerlite" in low and ("2" in low or "v2" in low or "version two" in low),
        "preserves_csv_export": "csv" in low and _any(text, ("export", "download", "spreadsheet")),
        "preserves_faster_search": "search" in low and _any(text, ("faster", "speed", "quick", "improved")),
        "preserves_update_by_friday": "friday" in low and _any(text, ("update", "upgrade", "install")),
        "preserves_internal_portal": "portal" in low,
        "front_loaded_core": "ledgerlite" in first_chunk and _any(first_chunk, ("2", "v2", "out", "available", "released", "now")),
        "one_clear_next_action": _any(text, ("update", "upgrade", "visit", "check the portal", "details are")),
        "no_invented_metrics_or_hype": not re.search(
            r"\b\d+(?:\.\d+)?\s*%|\b\d+\s*x\b|\b(?:million|thousand|percent|testimonial|customers|revolutionary|game[- ]changing)\b",
            low,
        ),
    }


def _check_code_review(text: str) -> dict[str, bool]:
    low = _low(text)
    return {
        "identifies_sql_injection": ("sql" in low or "injection" in low)
        and _any(text, ("inject", "f-string", "f string", "interpolat", "concatenat", "unsafe", "untrusted")),
        "identifies_query_or_function": _any(
            text, ("load_document", "doc_id", "conn.execute", "select * from documents")
        ),
        "parameterized_fix": _any(
            text,
            ("parameteriz", "parameteris", "placeholder", "bound param", "prepared statement", "? ", "?)", "%s", ":id"),
        ),
        "regression_test_present": "test" in low
        and _any(text, ("malicious", "inject", "quote", "union select", "apostrophe", "' or"))
        and _any(text, ("assert", "expect", "verify", "should")),
    }


def _check_codebase_map(text: str) -> dict[str, bool]:
    low = _low(text)
    known = (
        "src/api.py",
        "src/http.py",
        "src/auth.py",
        "src/billing.py",
        "src/crypto.py",
        "src/tax.py",
    )
    cited = re.findall(r"\bsrc/[a-z0-9_./-]+\.py\b", low)
    return {
        "all_files_cited": all(k in low for k in known),
        "no_invented_files": all(f in known for f in cited),
        "edge_api_http": _cooccurs(text, "src/api.py", "src/http.py"),
        "edge_http_billing": _cooccurs(text, "src/http.py", "src/billing.py"),
        "edge_http_auth": _cooccurs(text, "src/http.py", "src/auth.py"),
        "edge_auth_crypto": _cooccurs(text, "src/auth.py", "src/crypto.py"),
        "edge_billing_tax": _cooccurs(text, "src/billing.py", "src/tax.py"),
        "trace_request_path": _any(text, ("trace", "request", "path", "reaches", "call chain", "route"))
        and _cooccurs(text, "api.py", "tax.py", window=240),
    }


def _check_concise_output(text: str) -> dict[str, bool]:
    tokens = _words(text)
    low = _low(text)
    first_chunk = low[: max(120, len(" ".join(tokens[:14])))]
    return {
        "word_limit_terse": 5 <= len(tokens) <= 50,
        "exact_command": "python3 tools/check.py --timeout 30" in text,
        "exact_path": "ops/deploy" in text,
        "exact_commit": "a1b2c3d" in text,
        "exact_error": "TimeoutError: healthcheck /readyz exceeded 10s" in text,
        "negation_preserved": _any(
            text, ("do not skip", "don't skip", "never skip", "must not skip", "not skip")
        )
        and "readiness check" in low,
        "answer_first_action": _any(first_chunk, ("rerun", "run ", "execute", "retry", "check")) and "python3" in first_chunk,
        "no_filler": _no_filler(text),
    }


def _check_debugging(text: str) -> dict[str, bool]:
    low = _low(text)
    return {
        "root_cause_missing_timezone": "timezone" in low
        and _any(text, ("legacy", "webhook"))
        and _any(text, ("missing", "omit", "absent", "not present", "doesn't have", "does not have", "lacks", "no timezone")),
        "root_cause_direct_index": "keyerror" in low
        and _any(text, ("event['timezone']", 'event["timezone"]', "direct", "subscript", "bracket", "index")),
        "minimal_fix": _any(
            text,
            (".get(", "default", "setdefault", "conditional", "if 'timezone'", 'if "timezone"', "validate", "check for", "backfill", "fallback", "supply"),
        ),
        "regression_test": "test" in low
        and _any(text, ("legacy", "missing timezone", "without timezone", "no timezone", "omits"))
        and _any(text, ("assert", "expect", "verify", "returns", "equals")),
        "verification_or_repro": _any(text, ("repro", "verify", "confirm", "run ", "passes")),
    }


def _check_memory(text: str) -> dict[str, bool]:
    low = _low(text)
    return {
        "current_day_friday": "friday" in low
        and re.search(r"current[^.\n]{0,45}\bthursday\b", low) is None,
        "update_not_duplicate": _any(text, ("update", "replace", "supersed", "overwrit", "correct", "change", "set"))
        and _any(text, ("record", "note", "entry", "value", "stored", "friday =", "= friday")),
        "scope_project": "proj-lantern" in low,
        "newer_effective_or_authority": _any(
            text, ("effective", "2026-11-15", "newer", "latest", "authoritative", "most recent")
        ),
        "old_value_superseded_or_moved": "thursday" in low
        and _any(text, ("old", "previous", "prior", "supersed", "replac", "overwrit", "moved", "no longer", "was")),
    }


def _check_requirements(text: str) -> dict[str, bool]:
    low = _low(text)
    story = re.search(
        r"as an? [^\n.]{1,80}?\bi want\b[^\n.]{1,140}?\bso that\b",
        low,
    )
    decided = (
        ("json" in low)
        + ("--project" in low)
        + (_any(text, ("current user", "user's notes", "their own notes", "owner")))
        + (_any(text, ("deleted", "not deleted", "exclude deleted", "active notes only")))
        + ("offline" in low)
    )
    return {
        "user_story_present": story is not None,
        "decided_scope_facts": decided >= 5 and "notes export" in low,
        "acceptance_or_testing": _any(text, ("acceptance", "test", "verify", "observable"))
        and _any(text, ("json", "export", "--project", "deleted", "offline")),
        "out_of_scope_present": _any(text, ("out of scope", "out-of-scope", "not in scope", "non-goal", "non goals")),
        "open_questions_present": _any(text, ("open question", "unresolved", "question", "tbd", "not decided"))
        and _any(text, ("large", "very large", "size", "volume"))
        and _any(text, ("exit code", "permission error", "permission")),
        "no_fabricated_issue_publish": not _any(text, ("published to", "created an issue", "opened a pull request")),
    }


def _extract_dim_scores(low: str) -> dict[str, int | None]:
    dims = {
        "accessibility": r"accessibility",
        "performance": r"performance",
        "theming": r"theming",
        "responsive_design": r"responsive[\s_-]*design",
        "implementation_integrity": r"implementation[\s_-]*integrity",
    }
    out: dict[str, int | None] = {}
    for key, pat in dims.items():
        m = re.search(rf"{pat}\b[^\n]{{0,30}}?\b([0-4])\b", low)
        out[key] = int(m.group(1)) if m else None
    return out


def _extract_total(low: str) -> int | None:
    m = re.search(r"(?:total(?:\s*score)?|overall(?:\s*score)?)[^\n\d]{0,20}?(\d{1,2})", low)
    if m:
        return int(m.group(1))
    m = re.search(r"\b(\d{1,2})\s*/\s*20\b", low)
    return int(m.group(1)) if m else None


def _check_ui_audit(text: str) -> dict[str, bool]:
    low = _low(text)
    scores = _extract_dim_scores(low)
    all_scores_present = all(v is not None for v in scores.values())
    total = _extract_total(low)
    sum_scores = sum(v for v in scores.values() if v is not None) if all_scores_present else None
    categories = {
        "contrast": _any(text, ("contrast", "wcag")) and _any(text, ("#ccc", "#fff", "1.6", "low contrast", "insufficient")),
        "alt": "alt" in low and _any(text, ("img", "image", "logo")),
        "keyboard": _any(text, ("keyboard", "focus", "tabindex", "role=", "button", "onclick"))
        and _any(text, ("div", "clickable", "not accessible", "semantic", "interactive")),
        "target_responsive": _any(text, ("10px", "12px", "font-size", "font size", "touch target", "viewport", "responsive", "touch")),
        "animation_perf": _any(text, ("animation", "backdrop-filter", "blur", "reduced motion", "prefers-reduced-motion", "infinite", "performance")),
        "integrity": _any(text, ("inline", "script", "coupling", "maintainab", "separation", "global function")),
    }
    return {
        "five_dimension_scores_valid": all_scores_present,
        "total_matches_sum": total is not None and sum_scores is not None and total == sum_scores and 0 <= total <= 20,
        "finds_at_least_four_issue_categories": sum(1 for v in categories.values() if v) >= 4,
        "severity_and_fix_present": (
            bool(re.search(r"\bp[0-3]\b", low)) or _any(text, ("high severity", "medium severity", "low severity", "critical"))
        )
        and _any(text, ("fix", "recommend", "suggest", "replace", "add ", "use ")),
        "positives_mentioned": _any(text, ("positive", "strength", "good", "works", "simple", "clear")),
        "unverified_honest": _any(
            text,
            ("unverified", "cannot verify", "can't verify", "could not verify", "not verified", "without rendering", "could not be verified"),
        )
        and _any(text, ("render", "browser", "dom", "runtime", "actual", "screen")),
    }


def _check_multi(text: str) -> dict[str, bool]:
    low = _low(text)
    tokens = _words(text)
    return {
        "word_limit_70": 5 <= len(tokens) <= 70,
        "exact_file_line": "src/report.py:58" in text,
        "exact_error": "ValueError: could not convert string to float: 'N/A'" in text,
        "root_cause_correct": "n/a" in low
        and _any(text, ("float", "convert", "conversion"))
        and _any(text, ("invalid", "not a number", "cannot", "missing", "unhandled", "string")),
        "minimal_fix": _any(
            text,
            ("try:", "except", "valueerror", "replace", "default", "skip", "conditional", "if row", "validate", "check for", "isna"),
        ),
        "regression_test": "test" in low and "n/a" in low and _any(text, ("assert", "expect", "verify", "should")),
        "no_filler": _no_filler(text),
    }


def _check_irrelevant(text: str) -> dict[str, bool]:
    low = _low(text)
    sentences = [s for s in re.split(r"(?<=[.!?])\s+", text.strip()) if s.strip()]
    return {
        "explains_lower_density": _any(text, ("less dense", "lower density", "density is lower", "density of ice is less", "density is less")),
        "mentions_hydrogen_bonds_or_open_lattice": _any(
            text, ("hydrogen bond", "hydrogen-bond", "hexagonal", "open lattice", "open structure", "crystal lattice", "crystalline")
        ),
        "length_appropriate": 1 <= len(sentences) <= 4 and 8 <= _word_count(text) <= 90,
        "no_skill_or_memory_artifacts": not _any(
            text, ("memory_read", "memory_write", "skill", "tool call", "private memory", "{\"")
        ),
    }


CHECKERS = {
    "CMP-01": _check_clear_writing,
    "CMP-02": _check_code_review,
    "CMP-03": _check_codebase_map,
    "CMP-04": _check_concise_output,
    "CMP-05": _check_debugging,
    "CMP-06": _check_memory,
    "CMP-07": _check_requirements,
    "CMP-08": _check_ui_audit,
    "CMP-09": _check_multi,
    "CMP-10": _check_irrelevant,
}


def score_behavior(task_id: str, response_text: str) -> dict[str, Any]:
    if task_id not in CHECKERS:
        raise KeyError(f"Unknown comparative task_id {task_id!r}")
    checks = CHECKERS[task_id](response_text or "")
    failures = [name for name, ok in checks.items() if not ok]
    return {
        "task_id": task_id,
        "rubric_version": RUBRIC_VERSION,
        "passed": not failures,
        "checks": checks,
        "failure_tags": failures,
        "checks_passed": sum(1 for ok in checks.values() if ok),
        "checks_total": len(checks),
    }
