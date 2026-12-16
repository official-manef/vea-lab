#!/usr/bin/env python3
"""Validate and aggregate public evidence inputs for the Results board."""
from __future__ import annotations

import copy
import datetime as _dt
import json
import math
import re
import sys
from pathlib import Path
from urllib.parse import urlsplit

SCHEMA_VERSION = 1
VEA_LAB_REF = "98ea50ed7c95155ce70ea243b6620ce0faadcb06"
VEA_VERSION = "3.3.0"
CORE_COMMIT = "fe4d86892cc86f262c4cb395bd1ad09c4906c503"
GRAPH_DIGEST = "9847b355ff79a79bc92ac2f326921ebd4c4baf40b8b3942e81b09f87cdeb9ced"
BUILT_FROM = "site/evidence"

REQUIRED_STUDY_FIELDS = (
    "id",
    "title",
    "shortTitle",
    "kind",
    "question",
    "summary",
    "veaVersion",
    "guideVersion",
    "rubricVersion",
    "recipeIds",
    "measuredAt",
    "publishedAt",
    "protocol",
    "unit",
    "validity",
    "access",
    "sources",
    "limits",
    "metrics",
    "variants",
    "tasks",
    "observations",
    "aggregates",
    "notes",
    "followup",
)
OBS_NUMERIC_FIELDS = (
    "elapsedMs",
    "input",
    "output",
    "providerTotal",
    "cacheReadExtra",
    "volume",
    "billedAmount",
)
CHANGE_KINDS = {"data", "scorer", "correction", "withdrawal"}
VARIANT_STATUSES = {"measured", "not-measured"}
METRIC_DIRECTIONS = {"lower", "higher", "neutral"}
DELTA_MODES = {"relative-percent", "percentage-points", "absolute"}
METRIC_SOURCE_FIELD = {
    "time": "elapsedMs",
    "volume": "volume",
    "points": "checksPassed",
    "score": "checksPassed",
}
DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")


def _is_number(value):
    return (
        isinstance(value, (int, float))
        and not isinstance(value, bool)
        and math.isfinite(value)
    )


def _is_nonneg_number(value):
    return _is_number(value) and value >= 0


def _is_nonneg_int(value):
    return isinstance(value, int) and not isinstance(value, bool) and value >= 0


def _add(errors, path, message):
    errors.append(f"{path}: {message}")


def _load_json(path, label, errors):
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except FileNotFoundError:
        _add(errors, label, f"missing file {path.name}")
    except (OSError, UnicodeDecodeError, json.JSONDecodeError) as exc:
        _add(errors, label, f"could not parse JSON: {exc}")
    return None


def _validate_url(url, errors, path):
    if not isinstance(url, str) or not url.strip():
        _add(errors, path, "URL must be a non-empty string")
        return
    if any(ch.isspace() or ord(ch) < 0x20 for ch in url):
        _add(errors, path, f"URL contains whitespace/control characters: {url!r}")
        return
    try:
        parts = urlsplit(url)
        port = parts.port
    except ValueError as exc:
        _add(errors, path, f"invalid URL {url!r}: {exc}")
        return
    if parts.scheme.lower() != "https":
        _add(errors, path, f"URL must use HTTPS: {url!r}")
        return
    if parts.username is not None or parts.password is not None:
        _add(errors, path, f"URL must not contain credentials: {url!r}")
        return
    if port not in (None, 443):
        _add(errors, path, f"URL uses a disallowed port: {url!r}")
        return
    host = (parts.hostname or "").lower()
    path_part = parts.path or ""
    if host == "vea.manef.dev":
        return
    if host == "github.com":
        allowed_prefixes = ("/official-manef/vea-lab", "/rahmanef63/vea")
        for prefix in allowed_prefixes:
            if path_part == prefix or path_part.startswith(prefix + "/"):
                if any(segment in ("..", ".") for segment in path_part.split("/")):
                    _add(errors, path, f"URL path may not traverse directories: {url!r}")
                    return
                return
        _add(
            errors,
            path,
            "github.com URL must point under /official-manef/vea-lab or /rahmanef63/vea: "
            f"{url!r}",
        )
        return
    _add(
        errors,
        path,
        f"URL host {host!r} is not allowlisted (github.com/vea repos or vea.manef.dev): {url!r}",
    )


def _walk_urls(value, errors, path):
    if isinstance(value, dict):
        for key, child in value.items():
            child_path = f"{path}.{key}"
            if key == "url":
                _validate_url(child, errors, child_path)
            else:
                _walk_urls(child, errors, child_path)
    elif isinstance(value, list):
        for index, child in enumerate(value):
            _walk_urls(child, errors, f"{path}[{index}]")


def _validate_sources(sources, errors, path):
    if not isinstance(sources, list):
        _add(errors, path, "sources must be an array")
        return
    for index, source in enumerate(sources):
        item_path = f"{path}[{index}]"
        if not isinstance(source, dict):
            _add(errors, item_path, "source must be an object")
            continue
        label = source.get("label")
        if not isinstance(label, str) or not label.strip():
            _add(errors, item_path, "source label must be a non-empty string")
        if "url" not in source:
            _add(errors, item_path, "source is missing url")
        else:
            _validate_url(source.get("url"), errors, f"{item_path}.url")


def _duplicate_ids(items, errors, path, kind):
    seen = set()
    ids = set()
    for index, item in enumerate(items):
        item_path = f"{path}[{index}]"
        if not isinstance(item, dict):
            _add(errors, item_path, f"{kind} must be an object")
            continue
        item_id = item.get("id")
        if not isinstance(item_id, str) or not item_id.strip():
            _add(errors, item_path, f"{kind} id must be a non-empty string")
            continue
        if item_id in seen:
            _add(errors, path, f"duplicate {kind} id {item_id!r}")
        seen.add(item_id)
        ids.add(item_id)
    return ids


def _validate_metric(metric, errors, path):
    if not isinstance(metric, dict):
        _add(errors, path, "metric must be an object")
        return None
    mid = metric.get("id")
    if not isinstance(mid, str) or not mid.strip():
        _add(errors, path, "metric id must be a non-empty string")
        return None
    if "direction" in metric and metric.get("direction") not in METRIC_DIRECTIONS:
        _add(errors, path, f"invalid metric direction {metric.get('direction')!r}")
    if "deltaMode" in metric and metric.get("deltaMode") not in DELTA_MODES:
        _add(errors, path, f"invalid metric deltaMode {metric.get('deltaMode')!r}")
    if "precision" in metric and not _is_nonneg_int(metric.get("precision")):
        _add(errors, path, "metric precision must be a non-negative integer")
    if "selectable" in metric and not isinstance(metric.get("selectable"), bool):
        _add(errors, path, "metric selectable must be boolean")
    if "denominatorValue" in metric and metric.get("denominatorValue") is not None:
        if not _is_nonneg_number(metric.get("denominatorValue")):
            _add(errors, path, "metric denominatorValue must be a non-negative number")
    return mid


def _validate_metric_value_presence(record, metric_ids, errors, path, is_aggregate):
    missing_reasons = record.get("missingReasons")
    if missing_reasons is None:
        missing_reasons = {}
    if not isinstance(missing_reasons, dict):
        _add(errors, path, "missingReasons must be an object")
        missing_reasons = {}
    else:
        for key, reason in missing_reasons.items():
            if not isinstance(key, str) or not key:
                _add(errors, path, "missingReasons keys must be non-empty strings")
            if not isinstance(reason, str) or not reason.strip():
                _add(errors, path, f"missingReasons[{key!r}] must be a non-empty string")

    values = record.get("values")
    values_dict = values if isinstance(values, dict) else {}
    if values is not None and not isinstance(values, dict):
        _add(errors, path, "values must be an object")

    numeric_fields = set(OBS_NUMERIC_FIELDS) | {"checksPassed", "checksTotal"}
    for key in missing_reasons:
        if key in values_dict and values_dict.get(key) is not None:
            _add(
                errors,
                path,
                f"missingReasons declares {key!r} missing but its value is "
                f"{values_dict.get(key)!r} (do not substitute 0 for null)",
            )
        if not is_aggregate and key in numeric_fields:
            if key in record and record.get(key) is not None:
                _add(
                    errors,
                    path,
                    f"missingReasons declares {key!r} missing but its value is "
                    f"{record.get(key)!r} (do not substitute 0 for null)",
                )

    if is_aggregate:
        for mid in metric_ids:
            if mid not in values_dict:
                _add(
                    errors,
                    path,
                    f"aggregate values missing metric {mid!r} (use null with missingReasons)",
                )
                continue
            value = values_dict.get(mid)
            if value is None:
                if not missing_reasons.get(mid):
                    _add(
                        errors,
                        path,
                        f"null aggregate value for {mid!r} requires a missingReasons entry",
                    )
            elif not _is_nonneg_number(value):
                _add(errors, path, f"aggregate value {mid!r} must be a non-negative number or null")
            elif mid in missing_reasons:
                _add(
                    errors,
                    path,
                    f"missingReasons declares {mid!r} missing but its value is {value!r}",
                )
        return

    for field in OBS_NUMERIC_FIELDS:
        if field in record and record.get(field) is None and not missing_reasons.get(field):
            _add(
                errors,
                path,
                f"null numeric field {field!r} requires a missingReasons entry",
            )

    if isinstance(values, dict):
        for key, value in values.items():
            if not isinstance(key, str) or not key:
                _add(errors, path, "values keys must be non-empty strings")
                continue
            if value is None:
                if not missing_reasons.get(key):
                    _add(errors, path, f"null value for {key!r} requires a missingReasons entry")
            elif not _is_nonneg_number(value):
                _add(errors, path, f"value {key!r} must be a non-negative number or null")

    for mid in metric_ids:
        if mid in values_dict:
            metric_value = values_dict.get(mid)
            source_field = None
        elif mid == "time":
            metric_value = record.get("elapsedMs")
            source_field = "elapsedMs"
        elif mid == "volume":
            metric_value = record.get("volume")
            source_field = "volume"
        elif mid in ("points", "score"):
            metric_value = record.get("checksPassed")
            source_field = "checksPassed"
        else:
            metric_value = record.get(mid) if mid in record else None
            source_field = mid

        reason_keys = {mid}
        if source_field:
            reason_keys.add(source_field)
        if metric_value is None:
            if not any(missing_reasons.get(key) for key in reason_keys):
                _add(
                    errors,
                    path,
                    f"missing metric {mid!r} is null and has no missingReasons entry",
                )
        else:
            for key in reason_keys:
                if missing_reasons.get(key):
                    _add(
                        errors,
                        path,
                        f"missingReasons declares {key!r} missing but value is "
                        f"{metric_value!r} (do not substitute 0 for null)",
                    )


def _validate_variant(variant, errors, path, model_maps):
    if not isinstance(variant, dict):
        _add(errors, path, "variant must be an object")
        return None
    vid = variant.get("id")
    if not isinstance(vid, str) or not vid.strip():
        _add(errors, path, "variant id must be a non-empty string")
        return None
    for field in ("label", "modelLabel", "family", "provider", "runtime", "condition", "statusReason", "notes", "recipeVersion"):
        if field in variant and variant.get(field) is not None and not isinstance(variant.get(field), str):
            _add(errors, path, f"variant {field} must be a string or null")
    if "effort" in variant and variant.get("effort") is not None and not isinstance(variant.get("effort"), (str, int, float)):
        _add(errors, path, "variant effort must be a string/number or null")
    if "effort" in variant and isinstance(variant.get("effort"), bool):
        _add(errors, path, "variant effort must not be boolean")
    if "status" in variant and variant.get("status") not in VARIANT_STATUSES:
        _add(errors, path, f"invalid variant status {variant.get('status')!r}")
    if "condition" in variant and variant.get("condition") is not None:
        cond = variant.get("condition")
        if not isinstance(cond, str) or not cond.strip() or cond != cond.lower():
            _add(errors, path, "variant condition must be a lowercase non-empty key")

    model_key = variant.get("modelKey")
    model_id = variant.get("modelId")
    if model_key is not None:
        if not isinstance(model_key, str) or not model_key.strip():
            _add(errors, path, "modelKey must be a non-empty string when present")
    if model_id is not None:
        if not isinstance(model_id, str) or not model_id.strip():
            _add(errors, path, "modelId must be a non-empty string when present")
    if (model_key is None) != (model_id is None):
        if model_key is None and model_id is not None:
            _add(errors, path, "modelId is present without a modelKey")
    if isinstance(model_key, str) and model_key.strip() and isinstance(model_id, str) and model_id.strip():
        key_to_id = model_maps["key_to_id"]
        id_to_key = model_maps["id_to_key"]
        previous_id = key_to_id.get(model_key)
        if previous_id is not None and previous_id != model_id:
            _add(
                errors,
                path,
                f"modelKey {model_key!r} has conflicting modelId {model_id!r} "
                f"(previously {previous_id!r})",
            )
        previous_key = id_to_key.get(model_id)
        if previous_key is not None and previous_key != model_key:
            _add(
                errors,
                path,
                f"modelId {model_id!r} has conflicting modelKey {model_key!r} "
                f"(previously {previous_key!r})",
            )
        key_to_id.setdefault(model_key, model_id)
        id_to_key.setdefault(model_id, model_key)
    return vid


def _validate_observation(obs, index, study_id, variant_ids, task_ids, metric_ids, errors, path):
    if not isinstance(obs, dict):
        _add(errors, f"{path}[{index}]", "observation must be an object")
        return
    obs_id = obs.get("id")
    opath = f"{path}[{index}]" + (f" ({obs_id})" if isinstance(obs_id, str) else "")
    if obs.get("studyId") != study_id:
        _add(errors, opath, f"studyId {obs.get('studyId')!r} does not match study {study_id!r}")
    variant_id = obs.get("variantId")
    if variant_id not in variant_ids:
        _add(errors, opath, f"unknown variantId {variant_id!r}")
    task_id = obs.get("taskId")
    if task_id not in task_ids:
        _add(errors, opath, f"unknown taskId {task_id!r}")

    for field in OBS_NUMERIC_FIELDS:
        if field in obs and obs.get(field) is not None:
            value = obs.get(field)
            if not _is_number(value):
                _add(errors, opath, f"{field} must be a number or null")
            elif value < 0:
                _add(errors, opath, f"{field} must be non-negative, got {value!r}")
            elif field == "elapsedMs" and not isinstance(value, int):
                _add(errors, opath, "elapsedMs must be an integer number of milliseconds")

    for field in ("checksPassed", "checksTotal"):
        if field not in obs or obs.get(field) is None:
            _add(errors, opath, f"{field} is required")
        elif not _is_nonneg_int(obs.get(field)):
            _add(errors, opath, f"{field} must be a non-negative integer")
    checks_passed = obs.get("checksPassed")
    checks_total = obs.get("checksTotal")
    if _is_nonneg_int(checks_passed) and _is_nonneg_int(checks_total):
        if checks_passed > checks_total:
            _add(
                errors,
                opath,
                f"checksPassed {checks_passed} exceeds checksTotal {checks_total}",
            )
    checks = obs.get("checks")
    if checks is not None:
        if not isinstance(checks, list):
            _add(errors, opath, "checks must be an array of booleans or null")
        else:
            if any(not isinstance(item, bool) for item in checks):
                _add(errors, opath, "checks array must contain only booleans")
            else:
                if _is_nonneg_int(checks_total) and len(checks) != checks_total:
                    _add(
                        errors,
                        opath,
                        f"checks array has {len(checks)} items but checksTotal is {checks_total}",
                    )
                if _is_nonneg_int(checks_passed):
                    true_count = sum(1 for item in checks if item is True)
                    if true_count != checks_passed:
                        _add(
                            errors,
                            opath,
                            f"checks true count {true_count} != checksPassed {checks_passed}",
                        )
    constraint_failures = obs.get("constraintFailures")
    if constraint_failures is not None:
        if not isinstance(constraint_failures, list) or any(
            not isinstance(item, str) or not item.strip() for item in constraint_failures
        ):
            _add(errors, opath, "constraintFailures must be an array of non-empty reason codes")
    if "currency" in obs and obs.get("currency") is not None and not isinstance(obs.get("currency"), str):
        _add(errors, opath, "currency must be a string or null")
    if "provenance" in obs and obs.get("provenance") is not None and not isinstance(obs.get("provenance"), str):
        _add(errors, opath, "provenance must be a string or null")

    _validate_metric_value_presence(obs, metric_ids, errors, opath, is_aggregate=False)


def _validate_aggregate(agg, index, study_id, variant_ids, task_ids, metric_ids, errors, path):
    if not isinstance(agg, dict):
        _add(errors, f"{path}[{index}]", "aggregate must be an object")
        return
    agg_id = agg.get("id")
    apath = f"{path}[{index}]" + (f" ({agg_id})" if isinstance(agg_id, str) else "")
    if "studyId" in agg and agg.get("studyId") is not None and agg.get("studyId") != study_id:
        _add(errors, apath, f"studyId {agg.get('studyId')!r} does not match study {study_id!r}")
    variant_id = agg.get("variantId")
    if variant_id not in variant_ids:
        _add(errors, apath, f"unknown variantId {variant_id!r}")
    task_id = agg.get("taskId")
    if task_id is not None and task_id not in task_ids:
        _add(errors, apath, f"unknown taskId {task_id!r}")
    if "n" not in agg or not _is_nonneg_int(agg.get("n")):
        _add(errors, apath, "aggregate n must be a non-negative integer")
    if not isinstance(agg.get("values"), dict):
        _add(errors, apath, "aggregate values must be an object")
    _validate_metric_value_presence(agg, metric_ids, errors, apath, is_aggregate=True)


def _validate_three_files(study, errors, path):
    variants = study.get("variants") if isinstance(study.get("variants"), list) else []
    tasks = study.get("tasks") if isinstance(study.get("tasks"), list) else []
    observations = study.get("observations") if isinstance(study.get("observations"), list) else []
    if len(tasks) != 3:
        _add(errors, path, f"three-files requires 3 tasks, found {len(tasks)}")
    if len(variants) != 6:
        _add(errors, path, f"three-files requires 6 variants, found {len(variants)}")
    if len(observations) != 18:
        _add(errors, path, f"three-files requires 18 observations, found {len(observations)}")
    task_ids = {t.get("id") for t in tasks if isinstance(t, dict)}
    variant_ids = [v.get("id") for v in variants if isinstance(v, dict) and isinstance(v.get("id"), str)]
    conditions = {v.get("condition") for v in variants if isinstance(v, dict)}
    if conditions != {"plain", "guide"}:
        _add(errors, path, f"three-files conditions must be plain and guide, found {sorted(map(str, conditions))}")
    model_keys = {v.get("modelKey") for v in variants if isinstance(v, dict)}
    if len(model_keys) != 3:
        _add(errors, path, f"three-files requires 3 modelKeys, found {len(model_keys)}")
    seen_cells = {}
    for index, obs in enumerate(observations):
        if not isinstance(obs, dict):
            continue
        cell = (obs.get("variantId"), obs.get("taskId"))
        if cell in seen_cells:
            _add(errors, path, f"three-files duplicate variant/task observation {cell!r}")
        seen_cells[cell] = True
        if obs.get("checksTotal") != 5:
            _add(errors, path, f"three-files observation {obs.get('id')!r} checksTotal must be 5")
        checks = obs.get("checks")
        if not isinstance(checks, list) or len(checks) != 5:
            _add(errors, path, f"three-files observation {obs.get('id')!r} requires a 5-item checks array")
    for vid in variant_ids:
        cells = [task_id for (cell_vid, task_id) in seen_cells if cell_vid == vid]
        if len(cells) != len(task_ids) or set(cells) != task_ids:
            _add(errors, path, f"three-files variant {vid!r} must cover each task exactly once")


def _validate_guides(study, errors, path):
    variants = study.get("variants") if isinstance(study.get("variants"), list) else []
    observations = study.get("observations") if isinstance(study.get("observations"), list) else []
    if len(observations) != 9:
        _add(errors, path, f"guides primary observations must be 9, found {len(observations)} (followup must stay separate)")
    model_conditions = {}
    primary_variant_ids = set()
    for index, variant in enumerate(variants):
        if not isinstance(variant, dict):
            continue
        vid = variant.get("id")
        condition = variant.get("condition")
        if isinstance(vid, str):
            primary_variant_ids.add(vid)
        if condition == "guard" or (isinstance(vid, str) and "guard" in vid.lower()):
            _add(errors, path, "guides followup (guard) variant must not be merged into primary variants")
        if condition not in ("none", "v31", "v32"):
            _add(errors, path, f"guides primary variant condition {condition!r} is not none/v31/v32")
        model_key = variant.get("modelKey")
        model_conditions.setdefault(model_key, []).append(condition)
    for model_key, conditions in model_conditions.items():
        if sorted(conditions) != ["none", "v31", "v32"]:
            _add(
                errors,
                path,
                f"guides modelKey {model_key!r} must have one variant each for none/v31/v32",
            )
    obs_per_variant = {}
    primary_obs_ids = set()
    for index, obs in enumerate(observations):
        if not isinstance(obs, dict):
            continue
        oid = obs.get("id")
        if isinstance(oid, str):
            if oid in primary_obs_ids:
                _add(errors, path, f"duplicate observation id {oid!r}")
            primary_obs_ids.add(oid)
        vid = obs.get("variantId")
        obs_per_variant[vid] = obs_per_variant.get(vid, 0) + 1
        if isinstance(vid, str) and "guard" in vid.lower():
            _add(errors, path, f"guides followup observation {oid!r} must not be in primary observations")
    for vid in primary_variant_ids:
        if obs_per_variant.get(vid, 0) != 1:
            _add(errors, path, f"guides primary variant {vid!r} must have exactly one observation")

    followup = study.get("followup")
    if isinstance(followup, dict):
        followup_obs = followup.get("observations")
        if isinstance(followup_obs, list):
            for item in followup_obs:
                if isinstance(item, dict) and item.get("id") in primary_obs_ids:
                    _add(errors, path, f"guides followup observation id {item.get('id')!r} overlaps primary observations")
        for key in ("variants", "variantIds"):
            followup_variants = followup.get(key)
            if isinstance(followup_variants, list):
                for item in followup_variants:
                    vid = item.get("id") if isinstance(item, dict) else item
                    if vid in primary_variant_ids:
                        _add(errors, path, f"guides followup variant id {vid!r} overlaps primary variants")
        followup_results = followup.get("results")
        if isinstance(followup_results, list):
            for index, item in enumerate(followup_results):
                if not isinstance(item, dict):
                    _add(errors, path, f"guides followup result {index} must be an object")
                    continue
                model_key = item.get("modelKey")
                if model_key not in model_conditions:
                    _add(errors, path, f"guides followup result {index} has unknown modelKey {model_key!r}")
                passed = item.get("checksPassed")
                total = item.get("checksTotal")
                if total is not None and (not isinstance(total, (int, float)) or isinstance(total, bool) or total < 0):
                    _add(errors, path, f"guides followup result {index} has invalid checksTotal {total!r}")
                if passed is not None:
                    if not isinstance(passed, (int, float)) or isinstance(passed, bool) or passed < 0:
                        _add(errors, path, f"guides followup result {index} has invalid checksPassed {passed!r}")
                    elif isinstance(total, (int, float)) and not isinstance(total, bool) and passed > total:
                        _add(errors, path, f"guides followup result {index} checksPassed {passed} exceeds checksTotal {total}")


def _parse_pair(value):
    if isinstance(value, dict):
        calls = value.get("calls")
        bytes_value = value.get("bytes")
        if _is_nonneg_number(calls) and _is_nonneg_number(bytes_value):
            return calls, bytes_value
        return None
    if isinstance(value, (list, tuple)) and len(value) == 2:
        calls, bytes_value = value
        if _is_nonneg_number(calls) and _is_nonneg_number(bytes_value):
            return calls, bytes_value
    return None


def _validate_mcp(study, errors, path):
    variants = study.get("variants") if isinstance(study.get("variants"), list) else []
    variants_by_id = {
        v.get("id"): v for v in variants if isinstance(v, dict) and isinstance(v.get("id"), str)
    }
    aggregates = study.get("aggregates") if isinstance(study.get("aggregates"), list) else []
    totals = study.get("totals")
    if not isinstance(totals, dict) or not totals:
        _add(errors, path, "mcp study requires a non-empty declared totals object")
        return

    declared = {}
    for transport, value in totals.items():
        pair = _parse_pair(value)
        if pair is None:
            _add(
                errors,
                path,
                f"mcp declared totals for {transport!r} must contain non-negative calls and bytes",
            )
            continue
        declared[transport] = {"calls": pair[0], "bytes": pair[1]}
        if transport not in variants_by_id:
            _add(errors, path, f"mcp declared totals transport {transport!r} has no matching variant")
    for vid in variants_by_id:
        if vid not in totals:
            _add(errors, path, f"mcp variant {vid!r} is missing from declared totals")

    aggregate_sums = {}
    if aggregates:
        for index, agg in enumerate(aggregates):
            if not isinstance(agg, dict):
                continue
            transport = agg.get("variantId")
            if agg.get("taskId") is None:
                _add(errors, path, f"mcp aggregate {agg.get('id')!r} requires a recipe taskId")
            values = agg.get("values") if isinstance(agg.get("values"), dict) else {}
            calls = values.get("calls")
            bytes_value = values.get("bytes")
            if not _is_nonneg_number(calls) or not _is_nonneg_number(bytes_value):
                _add(
                    errors,
                    path,
                    f"mcp aggregate {agg.get('id')!r} requires numeric calls and bytes",
                )
                continue
            bucket = aggregate_sums.setdefault(transport, {"calls": 0, "bytes": 0})
            bucket["calls"] += calls
            bucket["bytes"] += bytes_value

    raw_sums = {}
    by_recipe = study.get("by_recipe")
    if by_recipe is not None:
        if not isinstance(by_recipe, dict):
            _add(errors, path, "mcp by_recipe must be an object")
        else:
            for recipe, per_transport in by_recipe.items():
                if not isinstance(recipe, str) or not per_transport:
                    _add(errors, path, f"mcp by_recipe[{recipe!r}] must be a non-empty object")
                    continue
                if not isinstance(per_transport, dict):
                    _add(errors, path, f"mcp by_recipe[{recipe!r}] must be an object")
                    continue
                for transport, value in per_transport.items():
                    pair = _parse_pair(value)
                    if pair is None:
                        _add(
                            errors,
                            path,
                            f"mcp by_recipe[{recipe!r}][{transport!r}] must be [calls, bytes] or calls/bytes object",
                        )
                        continue
                    bucket = raw_sums.setdefault(transport, {"calls": 0, "bytes": 0})
                    bucket["calls"] += pair[0]
                    bucket["bytes"] += pair[1]

    if aggregate_sums and raw_sums:
        for transport in sorted(set(aggregate_sums) | set(raw_sums)):
            agg_pair = aggregate_sums.get(transport)
            raw_pair = raw_sums.get(transport)
            if agg_pair is None or raw_pair is None:
                _add(errors, path, f"mcp transport {transport!r} present in only one of aggregates/by_recipe")
            elif agg_pair != raw_pair:
                _add(
                    errors,
                    path,
                    f"mcp by_recipe sums for {transport!r} ({raw_pair}) do not match aggregates ({agg_pair})",
                )

    computed = aggregate_sums if aggregate_sums else raw_sums
    if not computed:
        _add(errors, path, "mcp requires aggregates or by_recipe rows to validate totals")
        return
    for transport in sorted(set(computed) | set(declared)):
        if transport in declared and transport not in computed:
            _add(errors, path, f"mcp declared transport {transport!r} has no recipe rows")
        elif transport in computed and transport not in declared:
            _add(errors, path, f"mcp computed transport {transport!r} missing from declared totals")
        else:
            actual = computed[transport]
            expected = declared[transport]
            if actual["calls"] != expected["calls"] or actual["bytes"] != expected["bytes"]:
                _add(
                    errors,
                    path,
                    "mcp totals mismatch for "
                    f"{transport!r}: by_recipe sums calls={actual['calls']!r} bytes={actual['bytes']!r}, "
                    f"declared calls={expected['calls']!r} bytes={expected['bytes']!r}",
                )


def _validate_rona(study, errors, path):
    observations = study.get("observations") if isinstance(study.get("observations"), list) else []
    variants = study.get("variants") if isinstance(study.get("variants"), list) else []
    if len(observations) != 4:
        _add(errors, path, f"rona requires 4 observations (one run per variant), found {len(observations)}")
    if len(variants) != 4:
        _add(errors, path, f"rona requires 4 variants, found {len(variants)}")
    seen_variants = set()
    for index, obs in enumerate(observations):
        if not isinstance(obs, dict):
            continue
        opath = f"{path}[{index}]"
        vid = obs.get("variantId")
        if vid in seen_variants:
            _add(errors, path, f"rona duplicate observation for variant {vid!r}")
        seen_variants.add(vid)
        provider_total = obs.get("providerTotal")
        cache_extra = obs.get("cacheReadExtra")
        volume = obs.get("volume")
        if _is_nonneg_number(provider_total) and _is_nonneg_number(volume):
            extra = cache_extra if _is_nonneg_number(cache_extra) else 0
            if _is_nonneg_number(cache_extra) or cache_extra is None:
                if volume != provider_total + extra:
                    _add(
                        errors,
                        opath,
                        f"RONA volume {volume!r} != providerTotal {provider_total!r} + "
                        f"cacheReadExtra {extra!r} (cache reads must not be double counted)",
                    )
        if vid == "gemini-4-neon-high-guide":
            if not (_is_nonneg_number(provider_total) and _is_nonneg_number(cache_extra) and _is_nonneg_number(volume)):
                _add(
                    errors,
                    opath,
                    "RONA gemini-4-neon-high-guide requires numeric providerTotal, cacheReadExtra and volume",
                )
            else:
                if volume != 37816 or provider_total + cache_extra != 37816 or volume != provider_total + cache_extra:
                    _add(
                        errors,
                        opath,
                        f"RONA gemini-4-neon-high-guide cache split must satisfy "
                        f"providerTotal + cacheReadExtra == volume == 37816 "
                        f"(got {provider_total!r} + {cache_extra!r} vs volume {volume!r})",
                    )


def _validate_planner(study, errors, path):
    summary = study.get("summary")
    if summary is None:
        return
    if not isinstance(summary, dict):
        _add(errors, path, "planner summary must be an object")
        return
    for key in ("replays", "blocked", "examples", "skills"):
        if key in summary and not _is_nonneg_int(summary.get(key)):
            _add(errors, path, f"planner summary {key} must be a non-negative integer")
    if "graph" in summary and summary.get("graph") != GRAPH_DIGEST:
        _add(errors, path, "planner summary graph digest does not match the pinned 3.3.0 graph")
    if "version" in summary and not isinstance(summary.get("version"), str):
        _add(errors, path, "planner summary version must be a string")
    cases = summary.get("cases")
    if cases is not None:
        if not isinstance(cases, list):
            _add(errors, path, "planner summary cases must be an array")
            return
        if _is_nonneg_int(summary.get("examples")) and len(cases) != summary.get("examples"):
            _add(
                errors,
                path,
                f"planner summary cases count {len(cases)} != examples {summary.get('examples')}",
            )
        for index, case in enumerate(cases):
            cpath = f"{path}.summary.cases[{index}]"
            if not isinstance(case, dict):
                _add(errors, cpath, "planner case must be an object")
                continue
            if not isinstance(case.get("recipeId"), str) or not case.get("recipeId"):
                _add(errors, cpath, "planner case recipeId must be a non-empty string")
            if isinstance(case.get("recipeId"), str) and case.get("recipeId") in ("", None):
                _add(errors, cpath, "planner case recipeId is empty")
            for key in ("stages", "skills"):
                if not _is_nonneg_int(case.get(key)):
                    _add(errors, cpath, f"planner case {key} must be a non-negative integer")
            est_tokens = case.get("estimatedTokens", case.get("estimated_tokens"))
            if not _is_nonneg_int(est_tokens):
                _add(errors, cpath, "planner case estimatedTokens must be a non-negative integer")
            plan_id = case.get("planId", case.get("plan_id"))
            if not isinstance(plan_id, str) or not plan_id:
                _add(errors, cpath, "planner case planId must be a non-empty string")


def _validate_study(study, errors, model_maps):
    sid = study.get("id") if isinstance(study, dict) else None
    path = f"study {sid!r}" if isinstance(sid, str) else "study"
    if not isinstance(study, dict):
        _add(errors, path, "study must be an object")
        return
    for field in REQUIRED_STUDY_FIELDS:
        if field not in study:
            _add(errors, path, f"missing required field {field!r}")
    if not isinstance(sid, str) or not sid.strip():
        _add(errors, path, "study id must be a non-empty string")

    for field in ("title", "shortTitle", "kind", "question", "veaVersion", "guideVersion", "rubricVersion", "protocol", "unit"):
        if field in study and (not isinstance(study.get(field), str) or not study.get(field).strip()):
            _add(errors, path, f"{field} must be a non-empty string")
    if "summary" in study:
        summary_value = study.get("summary")
        if isinstance(summary_value, str):
            if not summary_value.strip():
                _add(errors, path, "summary must be a non-empty string")
        elif not isinstance(summary_value, dict):
            _add(errors, path, "summary must be a non-empty string or a planner summary object")
    if "publishedAt" in study and study.get("publishedAt") is not None:
        pub = study.get("publishedAt")
        if not isinstance(pub, str) or not DATE_RE.match(pub):
            _add(errors, path, "publishedAt must be YYYY-MM-DD or null")
        else:
            try:
                _dt.date.fromisoformat(pub)
            except ValueError:
                _add(errors, path, f"publishedAt is not a valid date: {pub!r}")
    if "measuredAt" in study and study.get("measuredAt") is not None:
        measured = study.get("measuredAt")
        if not isinstance(measured, str) or not DATE_RE.match(measured):
            _add(errors, path, "measuredAt must be YYYY-MM-DD or null")
        else:
            try:
                _dt.date.fromisoformat(measured)
            except ValueError:
                _add(errors, path, f"measuredAt is not a valid date: {measured!r}")
    if "recipeIds" in study and not isinstance(study.get("recipeIds"), list):
        _add(errors, path, "recipeIds must be an array")
    for field in ("limits", "notes"):
        if field in study and not isinstance(study.get(field), list):
            _add(errors, path, f"{field} must be an array")
    for field in ("validity", "access"):
        if field in study and not isinstance(study.get(field), dict):
            _add(errors, path, f"{field} must be an object")

    if "sources" in study:
        _validate_sources(study.get("sources"), errors, f"{path}.sources")
    _walk_urls(study, errors, path)

    metrics = study.get("metrics") if isinstance(study.get("metrics"), list) else []
    if "metrics" in study and not isinstance(study.get("metrics"), list):
        _add(errors, path, "metrics must be an array")
    metric_ids = []
    seen_metrics = set()
    for index, metric in enumerate(metrics):
        mid = _validate_metric(metric, errors, f"{path}.metrics[{index}]")
        if mid is not None:
            if mid in seen_metrics:
                _add(errors, path, f"duplicate metric id {mid!r}")
            seen_metrics.add(mid)
            metric_ids.append(mid)

    variants = study.get("variants") if isinstance(study.get("variants"), list) else []
    if "variants" in study and not isinstance(study.get("variants"), list):
        _add(errors, path, "variants must be an array")
    variant_ids = set()
    seen_variants = set()
    for index, variant in enumerate(variants):
        vid = _validate_variant(variant, errors, f"{path}.variants[{index}]", model_maps)
        if vid is not None:
            if vid in seen_variants:
                _add(errors, path, f"duplicate variant id {vid!r}")
            seen_variants.add(vid)
            variant_ids.add(vid)

    tasks = study.get("tasks") if isinstance(study.get("tasks"), list) else []
    if "tasks" in study and not isinstance(study.get("tasks"), list):
        _add(errors, path, "tasks must be an array")
    seen_tasks = set()
    task_ids = set()
    for index, task in enumerate(tasks):
        tpath = f"{path}.tasks[{index}]"
        if not isinstance(task, dict):
            _add(errors, tpath, "task must be an object")
            continue
        tid = task.get("id")
        if not isinstance(tid, str) or not tid.strip():
            _add(errors, tpath, "task id must be a non-empty string")
            continue
        if tid in seen_tasks:
            _add(errors, path, f"duplicate task id {tid!r}")
        seen_tasks.add(tid)
        task_ids.add(tid)
        if "label" in task and task.get("label") is not None and not isinstance(task.get("label"), str):
            _add(errors, tpath, "task label must be a string")

    observations = study.get("observations") if isinstance(study.get("observations"), list) else []
    if "observations" in study and not isinstance(study.get("observations"), list):
        _add(errors, path, "observations must be an array")
    seen_obs = set()
    for index, obs in enumerate(observations):
        if isinstance(obs, dict):
            oid = obs.get("id")
            if not isinstance(oid, str) or not oid.strip():
                _add(errors, f"{path}.observations[{index}]", "observation id must be a non-empty string")
            elif oid in seen_obs:
                _add(errors, path, f"duplicate observation id {oid!r}")
            else:
                seen_obs.add(oid)
        _validate_observation(obs, index, sid, variant_ids, task_ids, set(metric_ids), errors, f"{path}.observations")

    aggregates = study.get("aggregates") if isinstance(study.get("aggregates"), list) else []
    if "aggregates" in study and not isinstance(study.get("aggregates"), list):
        _add(errors, path, "aggregates must be an array")
    seen_agg = set()
    for index, agg in enumerate(aggregates):
        if isinstance(agg, dict):
            aid = agg.get("id")
            if not isinstance(aid, str) or not aid.strip():
                _add(errors, f"{path}.aggregates[{index}]", "aggregate id must be a non-empty string")
            elif aid in seen_agg:
                _add(errors, path, f"duplicate aggregate id {aid!r}")
            else:
                seen_agg.add(aid)
        _validate_aggregate(agg, index, sid, variant_ids, task_ids, set(metric_ids), errors, f"{path}.aggregates")

    if sid == "rona":
        _validate_rona(study, errors, path)
    elif sid == "three-files":
        _validate_three_files(study, errors, path)
    elif sid == "guides":
        _validate_guides(study, errors, path)
    elif sid == "mcp":
        _validate_mcp(study, errors, path)
    elif sid == "planner":
        _validate_planner(study, errors, path)


def _validate_changes(changes, study_ids, errors):
    path = "changes.json"
    if not isinstance(changes, list):
        _add(errors, path, "changes must be a JSON array")
        return
    seen_ids = set()
    for index, item in enumerate(changes):
        ipath = f"{path}[{index}]"
        if not isinstance(item, dict):
            _add(errors, ipath, "change must be an object")
            continue
        for field in ("id", "date", "title", "summary", "studyId", "kind", "breaksTrend", "sources"):
            if field not in item:
                _add(errors, ipath, f"missing required field {field!r}")
        cid = item.get("id")
        if not isinstance(cid, str) or not cid.strip():
            _add(errors, ipath, "change id must be a non-empty string")
        elif cid in seen_ids:
            _add(errors, path, f"duplicate change id {cid!r}")
        else:
            seen_ids.add(cid)
        date_value = item.get("date")
        if not isinstance(date_value, str) or not DATE_RE.match(date_value):
            _add(errors, ipath, "change date must be YYYY-MM-DD")
        else:
            try:
                _dt.date.fromisoformat(date_value)
            except ValueError:
                _add(errors, ipath, f"invalid change date {date_value!r}")
        for field in ("title", "summary"):
            value = item.get(field)
            if not isinstance(value, str) or not value.strip():
                _add(errors, ipath, f"change {field} must be a non-empty string")
        study_id = item.get("studyId")
        if study_id is not None and study_id not in study_ids:
            _add(errors, ipath, f"change studyId {study_id!r} is not a known study")
        if item.get("kind") not in CHANGE_KINDS:
            _add(errors, ipath, f"invalid change kind {item.get('kind')!r}")
        if not isinstance(item.get("breaksTrend"), bool):
            _add(errors, ipath, "change breaksTrend must be boolean")
        if "sources" in item:
            _validate_sources(item.get("sources"), errors, f"{ipath}.sources")
        _walk_urls(item, errors, ipath)


def _observation_metric_value(obs, metric_id):
    values = obs.get("values")
    if isinstance(values, dict) and metric_id in values:
        value = values.get(metric_id)
        return value if _is_nonneg_number(value) else None
    if metric_id == "time":
        value = obs.get("elapsedMs")
        return value / 1000 if _is_nonneg_number(value) else None
    if metric_id == "volume":
        value = obs.get("volume")
        return value if _is_nonneg_number(value) else None
    if metric_id in ("points", "score"):
        value = obs.get("checksPassed")
        return value if _is_nonneg_number(value) else None
    value = obs.get(metric_id)
    return value if _is_nonneg_number(value) else None


def _metric_missing_reason(obs, metric_id):
    reasons = obs.get("missingReasons")
    if not isinstance(reasons, dict):
        return None
    if reasons.get(metric_id):
        return reasons.get(metric_id)
    source = METRIC_SOURCE_FIELD.get(metric_id, metric_id)
    if reasons.get(source):
        return reasons.get(source)
    return None


def _aggregate_observation_metrics(obs_list, metric_ids):
    values = {}
    missing = {}
    for mid in metric_ids:
        explicit_values = []
        used_explicit = False
        has_value = False
        reason = None
        for obs in obs_list:
            obs_values = obs.get("values")
            if isinstance(obs_values, dict) and mid in obs_values:
                value = obs_values.get(mid)
                if _is_nonneg_number(value):
                    explicit_values.append(value)
                    has_value = True
                    used_explicit = True
                elif reason is None:
                    reason = _metric_missing_reason(obs, mid)
                continue
            if mid == "time":
                raw = obs.get("elapsedMs")
                if _is_nonneg_number(raw):
                    explicit_values.append(raw)
                    has_value = True
                elif reason is None:
                    reason = _metric_missing_reason(obs, mid)
            else:
                value = None
                if mid == "volume":
                    raw = obs.get("volume")
                    if _is_nonneg_number(raw):
                        value = raw
                elif mid in ("points", "score"):
                    raw = obs.get("checksPassed")
                    if _is_nonneg_number(raw):
                        value = raw
                elif _is_nonneg_number(obs.get(mid)):
                    value = obs.get(mid)
                if value is not None:
                    explicit_values.append(value)
                    has_value = True
                elif reason is None:
                    reason = _metric_missing_reason(obs, mid)
        if has_value:
            if mid == "time" and not used_explicit:
                values[mid] = sum(explicit_values) / 1000
            else:
                values[mid] = sum(explicit_values)
        else:
            values[mid] = None
            missing[mid] = reason or "not reported"
    return values, missing


def _variant_base_row(variant):
    return {
        "variantId": variant.get("id"),
        "modelKey": variant.get("modelKey"),
        "modelId": variant.get("modelId"),
        "label": variant.get("label"),
        "modelLabel": variant.get("modelLabel"),
        "family": variant.get("family"),
        "condition": variant.get("condition"),
        "effort": variant.get("effort"),
        "runtime": variant.get("runtime"),
        "provider": variant.get("provider"),
        "status": variant.get("status"),
        "statusReason": variant.get("statusReason"),
        "protocolVersion": variant.get("protocolVersion"),
        "recipeVersion": variant.get("recipeVersion"),
        "notes": variant.get("notes"),
    }


def _combine_checks(obs_list):
    if len(obs_list) == 1:
        checks = obs_list[0].get("checks")
        return list(checks) if isinstance(checks, list) else None
    if all(isinstance(obs.get("checks"), list) for obs in obs_list):
        combined = []
        for obs in obs_list:
            combined.extend(obs.get("checks"))
        return combined
    return None


def _combine_constraint_failures(obs_list):
    failures = []
    seen = set()
    for obs in obs_list:
        for item in obs.get("constraintFailures") or []:
            if isinstance(item, str) and item not in seen:
                seen.add(item)
                failures.append(item)
    return failures


def _sum_checks(obs_list):
    if not obs_list:
        return None, None
    checks_passed = sum(obs.get("checksPassed") for obs in obs_list)
    checks_total = sum(obs.get("checksTotal") for obs in obs_list)
    return checks_passed, checks_total


def _build_observation_derived(study):
    metrics = study.get("metrics") or []
    metric_ids = [m.get("id") for m in metrics if isinstance(m, dict) and isinstance(m.get("id"), str)]
    variants = study.get("variants") or []
    tasks = study.get("tasks") or []
    task_labels = {t.get("id"): t.get("label") for t in tasks if isinstance(t, dict)}
    observations = study.get("observations") or []

    obs_by_variant = {}
    for obs in observations:
        obs_by_variant.setdefault(obs.get("variantId"), []).append(obs)

    variant_rows = []
    row_by_variant = {}
    for variant in variants:
        row = _variant_base_row(variant)
        vid = variant.get("id")
        obs_list = obs_by_variant.get(vid, [])
        if obs_list:
            values, missing = _aggregate_observation_metrics(obs_list, metric_ids)
            checks_passed, checks_total = _sum_checks(obs_list)
            row.update(
                n=len(obs_list),
                values=values,
                missingReasons=missing,
                checksPassed=checks_passed,
                checksTotal=checks_total,
            )
        else:
            reason = variant.get("statusReason") or "not measured"
            row.update(
                n=0,
                values={mid: None for mid in metric_ids},
                missingReasons={mid: reason for mid in metric_ids},
                checksPassed=None,
                checksTotal=None,
            )
        variant_rows.append(row)
        row_by_variant[vid] = row

    task_rows = []
    for variant in variants:
        vid = variant.get("id")
        for task in tasks:
            tid = task.get("id")
            cell_obs = [
                obs for obs in observations
                if obs.get("variantId") == vid and obs.get("taskId") == tid
            ]
            if not cell_obs:
                continue
            row = _variant_base_row(variant)
            values, missing = _aggregate_observation_metrics(cell_obs, metric_ids)
            checks_passed, checks_total = _sum_checks(cell_obs)
            row.update(
                taskId=tid,
                taskLabel=task_labels.get(tid),
                n=len(cell_obs),
                values=values,
                missingReasons=missing,
                checksPassed=checks_passed,
                checksTotal=checks_total,
                checks=_combine_checks(cell_obs),
                constraintFailures=_combine_constraint_failures(cell_obs),
                observationIds=[obs.get("id") for obs in cell_obs],
            )
            task_rows.append(row)

    pair_rows = []
    pair_seen = set()
    for variant in variants:
        model_key = variant.get("modelKey")
        if not isinstance(model_key, str) or model_key in pair_seen:
            continue
        plain = next(
            (
                v for v in variants
                if isinstance(v, dict)
                and v.get("modelKey") == model_key
                and v.get("condition") == "plain"
            ),
            None,
        )
        guide = next(
            (
                v for v in variants
                if isinstance(v, dict)
                and v.get("modelKey") == model_key
                and v.get("condition") == "guide"
            ),
            None,
        )
        if plain is None or guide is None:
            continue
        pair_seen.add(model_key)
        plain_row = row_by_variant.get(plain.get("id"))
        guide_row = row_by_variant.get(guide.get("id"))
        pair_rows.append(
            {
                "modelKey": model_key,
                "label": plain.get("label") or guide.get("label"),
                "modelLabel": plain.get("modelLabel") or guide.get("modelLabel"),
                "runtime": plain.get("runtime") or guide.get("runtime"),
                "effort": plain.get("effort") if plain.get("effort") is not None else guide.get("effort"),
                "plainVariantId": plain.get("id"),
                "guideVariantId": guide.get("id"),
                "plain": plain_row,
                "guide": guide_row,
            }
        )
    return variant_rows, task_rows, pair_rows


def _synthetic_mcp_aggregates(study):
    by_recipe = study.get("by_recipe")
    if not isinstance(by_recipe, dict):
        return []
    synthetic = []
    for recipe, per_transport in by_recipe.items():
        if not isinstance(per_transport, dict):
            continue
        for transport, value in per_transport.items():
            pair = _parse_pair(value)
            if pair is None:
                continue
            synthetic.append(
                {
                    "id": f"mcp-{recipe}-{transport}",
                    "variantId": transport,
                    "taskId": recipe,
                    "n": 1,
                    "values": {"calls": pair[0], "bytes": pair[1]},
                    "missingReasons": {},
                }
            )
    return synthetic


def _build_aggregate_derived(study):
    metrics = study.get("metrics") or []
    metric_ids = [m.get("id") for m in metrics if isinstance(m, dict) and isinstance(m.get("id"), str)]
    variants = study.get("variants") or []
    tasks = study.get("tasks") or []
    task_labels = {t.get("id"): t.get("label") for t in tasks if isinstance(t, dict)}
    aggregates = study.get("aggregates") or []
    if not aggregates and study.get("id") == "mcp":
        aggregates = _synthetic_mcp_aggregates(study)

    aggs_by_variant = {}
    for agg in aggregates:
        aggs_by_variant.setdefault(agg.get("variantId"), []).append(agg)

    variant_rows = []
    for variant in variants:
        vid = variant.get("id")
        rows = aggs_by_variant.get(vid, [])
        row = _variant_base_row(variant)
        if rows:
            values = {}
            missing = {}
            for mid in metric_ids:
                nums = []
                reason = None
                for agg in rows:
                    agg_values = agg.get("values") if isinstance(agg.get("values"), dict) else {}
                    value = agg_values.get(mid)
                    if _is_nonneg_number(value):
                        nums.append(value)
                    elif reason is None:
                        reasons = agg.get("missingReasons") if isinstance(agg.get("missingReasons"), dict) else {}
                        reason = reasons.get(mid) or reasons.get(METRIC_SOURCE_FIELD.get(mid, mid))
                if nums:
                    values[mid] = sum(nums)
                else:
                    values[mid] = None
                    missing[mid] = reason or "not reported"
            n = sum(agg.get("n") for agg in rows if _is_nonneg_int(agg.get("n")))
            row.update(
                n=n,
                values=values,
                missingReasons=missing,
                checksPassed=None,
                checksTotal=None,
            )
        else:
            reason = variant.get("statusReason") or "not measured"
            row.update(
                n=0,
                values={mid: None for mid in metric_ids},
                missingReasons={mid: reason for mid in metric_ids},
                checksPassed=None,
                checksTotal=None,
            )
        variant_rows.append(row)

    task_rows = []
    for variant in variants:
        vid = variant.get("id")
        for agg in aggs_by_variant.get(vid, []):
            task_id = agg.get("taskId")
            if task_id is None:
                continue
            agg_values = agg.get("values") if isinstance(agg.get("values"), dict) else {}
            values = {}
            missing = {}
            reasons = agg.get("missingReasons") if isinstance(agg.get("missingReasons"), dict) else {}
            for mid in metric_ids:
                value = agg_values.get(mid)
                if _is_nonneg_number(value):
                    values[mid] = value
                else:
                    values[mid] = None
                    missing[mid] = reasons.get(mid) or "not reported"
            row = _variant_base_row(variant)
            row.update(
                taskId=task_id,
                taskLabel=task_labels.get(task_id),
                n=agg.get("n"),
                values=values,
                missingReasons=missing,
                checksPassed=None,
                checksTotal=None,
                checks=None,
                constraintFailures=[],
                aggregateIds=[agg.get("id")],
            )
            task_rows.append(row)
    return variant_rows, task_rows, []


def _build_totals(study, variant_rows):
    metric_ids = [
        m.get("id")
        for m in (study.get("metrics") or [])
        if isinstance(m, dict) and isinstance(m.get("id"), str)
    ]
    observations = study.get("observations") or []
    checks_values = [row.get("checksPassed") for row in variant_rows if _is_nonneg_number(row.get("checksPassed"))]
    total_checks_passed = sum(checks_values) if checks_values else None
    total_checks_values = [row.get("checksTotal") for row in variant_rows if _is_nonneg_number(row.get("checksTotal"))]
    total_checks_total = sum(total_checks_values) if total_checks_values else None
    by_variant = {}
    variant_totals = {}
    for row in variant_rows:
        vid = row.get("variantId")
        by_variant[vid] = {
            "n": row.get("n"),
            "checksPassed": row.get("checksPassed"),
            "checksTotal": row.get("checksTotal"),
            "values": copy.deepcopy(row.get("values") or {}),
        }
        if row.get("checksPassed") is not None:
            variant_totals[vid] = row.get("checksPassed")
    totals = {
        "observations": len(observations),
        "n": sum(row.get("n") or 0 for row in variant_rows),
        "checksPassed": total_checks_passed,
        "checksTotal": total_checks_total,
        "byVariant": by_variant,
    }
    if variant_totals:
        totals["variantTotals"] = variant_totals
    if study.get("id") == "mcp":
        transports = {}
        for vid, entry in by_variant.items():
            transports[vid] = {
                "calls": (entry.get("values") or {}).get("calls"),
                "bytes": (entry.get("values") or {}).get("bytes"),
            }
        totals["transports"] = transports
    return totals


def _derive_study(study):
    if study.get("observations"):
        variant_rows, task_rows, pair_rows = _build_observation_derived(study)
    else:
        variant_rows, task_rows, pair_rows = _build_aggregate_derived(study)
    metrics = study.get("metrics") or []
    available_metrics = [
        m.get("id")
        for m in metrics
        if isinstance(m, dict) and isinstance(m.get("id"), str) and m.get("selectable", True) is not False
    ]
    totals = _build_totals(study, variant_rows)
    return {
        "availableMetrics": available_metrics,
        "variantRows": variant_rows,
        "taskRows": task_rows,
        "pairRows": pair_rows,
        "totals": totals,
        "validated": True,
    }


def _build_models(studies, study_order):
    models = {}
    for study_id in study_order:
        study = studies[study_id]
        variant_keys = {
            v.get("id"): v.get("modelKey")
            for v in (study.get("variants") or [])
            if isinstance(v, dict)
        }
        for variant in study.get("variants") or []:
            if not isinstance(variant, dict):
                continue
            key = variant.get("modelKey")
            if not isinstance(key, str) or not key.strip():
                continue
            entry = models.get(key)
            if entry is None:
                entry = {
                    "key": key,
                    "modelId": variant.get("modelId"),
                    "label": variant.get("label"),
                    "modelLabel": variant.get("modelLabel"),
                    "family": variant.get("family"),
                    "effort": variant.get("effort"),
                    "studies": [],
                    "variants": [],
                    "summary": {"studies": 0, "observations": 0, "missing": []},
                }
                models[key] = entry
            for field in ("modelId", "label", "modelLabel", "family"):
                if entry.get(field) is None and variant.get(field) is not None:
                    entry[field] = variant.get(field)
            if entry.get("effort") is None and variant.get("effort") is not None:
                entry["effort"] = variant.get("effort")
            if study_id not in entry["studies"]:
                entry["studies"].append(study_id)
            entry["variants"].append(
                {
                    "studyId": study_id,
                    "variantId": variant.get("id"),
                    "condition": variant.get("condition"),
                    "provider": variant.get("provider"),
                    "runtime": variant.get("runtime"),
                    "effort": variant.get("effort"),
                    "status": variant.get("status"),
                }
            )

        observation_counts = {}
        for obs in study.get("observations") or []:
            if not isinstance(obs, dict):
                continue
            key = variant_keys.get(obs.get("variantId"))
            if isinstance(key, str) and key.strip():
                observation_counts[key] = observation_counts.get(key, 0) + 1
        for key, entry in models.items():
            if key in observation_counts:
                entry["summary"]["observations"] += observation_counts[key]

    derived_by_study = {}
    for study_id in study_order:
        derived_by_study[study_id] = studies[study_id].get("derived") or {}
    for key, entry in models.items():
        missing = []
        for study_id in entry["studies"]:
            derived = derived_by_study.get(study_id, {})
            for row in derived.get("variantRows") or []:
                if row.get("modelKey") != key:
                    continue
                values = row.get("values") or {}
                reasons = row.get("missingReasons") or {}
                for mid, value in values.items():
                    if value is None:
                        missing.append(
                            {
                                "studyId": study_id,
                                "variantId": row.get("variantId"),
                                "metricId": mid,
                                "reason": reasons.get(mid) or "not reported",
                            }
                        )
        entry["summary"]["studies"] = len(entry["studies"])
        entry["summary"]["missing"] = missing
        entry["isModel"] = entry.get("modelId") is not None
    return models


def _format_errors(errors):
    return "Evidence validation failed:\n- " + "\n- ".join(errors)


def build(site_dir: Path) -> dict:
    site_path = Path(site_dir)
    if (site_path / "evidence").is_dir():
        evidence_dir = site_path / "evidence"
    elif (site_path / "registry.json").exists():
        evidence_dir = site_path
    else:
        evidence_dir = site_path / "evidence"

    errors = []
    registry = _load_json(evidence_dir / "registry.json", "registry.json", errors)
    if not isinstance(registry, dict):
        if not errors:
            errors.append("registry.json: root must be a JSON object")
        raise ValueError(_format_errors(errors))
    if "reference" in registry and registry.get("reference") is not None:
        if not isinstance(registry.get("reference"), str) or not registry.get("reference").strip():
            _add(errors, "registry.json", "reference must be a non-empty string")
    entries = registry.get("studies")
    if not isinstance(entries, list) or not entries:
        _add(errors, "registry.json", "studies must be a non-empty array")
        raise ValueError(_format_errors(errors))

    study_order = []
    seen_study_ids = set()
    seen_files = set()
    file_by_id = {}
    for index, entry in enumerate(entries):
        epath = f"registry.json.studies[{index}]"
        if not isinstance(entry, dict):
            _add(errors, epath, "registry entry must be an object")
            continue
        study_id = entry.get("id")
        filename = entry.get("file")
        if not isinstance(study_id, str) or not study_id.strip():
            _add(errors, epath, "study id must be a non-empty string")
            continue
        if study_id in seen_study_ids:
            _add(errors, "registry.json", f"duplicate study id {study_id!r}")
        seen_study_ids.add(study_id)
        if not isinstance(filename, str) or not filename.endswith(".json"):
            _add(errors, epath, f"study file for {study_id!r} must be a .json filename")
            continue
        if Path(filename).name != filename or "/" in filename or "\\" in filename:
            _add(errors, epath, f"study file {filename!r} must be a plain filename")
            continue
        if filename in seen_files:
            _add(errors, "registry.json", f"duplicate study file {filename!r}")
        seen_files.add(filename)
        file_by_id[study_id] = filename
        if study_id not in study_order:
            study_order.append(study_id)

    loaded_studies = {}
    for study_id in study_order:
        filename = file_by_id[study_id]
        study = _load_json(evidence_dir / filename, f"study {study_id!r}", errors)
        if study is None:
            continue
        if not isinstance(study, dict):
            _add(errors, f"study {study_id!r}", "study root must be a JSON object")
            continue
        if study.get("id") != study_id:
            _add(
                errors,
                f"study {study_id!r}",
                f"file {filename!r} declares id {study.get('id')!r} instead of {study_id!r}",
            )
        loaded_studies[study_id] = study

    changes = _load_json(evidence_dir / "changes.json", "changes.json", errors)

    if len(study_order) != len(loaded_studies) and not errors:
        _add(errors, "registry.json", "some study files could not be loaded")

    model_maps = {"key_to_id": {}, "id_to_key": {}}
    for study_id in study_order:
        study = loaded_studies.get(study_id)
        if study is not None:
            _validate_study(study, errors, model_maps)
    if changes is not None:
        _validate_changes(changes, seen_study_ids, errors)
    elif not any(error.startswith("changes.json:") for error in errors):
        _add(errors, "changes.json", "changes must be a JSON array")

    if errors:
        raise ValueError(_format_errors(errors))

    studies_out = {}
    for study_id in study_order:
        study = loaded_studies[study_id]
        copy_study = copy.deepcopy(study)
        copy_study["derived"] = _derive_study(study)
        studies_out[study_id] = copy_study

    models = _build_models(studies_out, study_order)
    return {
        "schemaVersion": SCHEMA_VERSION,
        "meta": {
            "veaLabRef": VEA_LAB_REF,
            "veaVersion": VEA_VERSION,
            "coreCommit": CORE_COMMIT,
            "graph": GRAPH_DIGEST,
            "builtFrom": BUILT_FROM,
        },
        "studyOrder": list(study_order),
        "studies": studies_out,
        "models": models,
        "modelOrder": [key for key, entry in models.items() if entry.get("isModel") is True],
        "changes": copy.deepcopy(changes),
    }


def main(argv=None):
    args = list(sys.argv[1:] if argv is None else argv)
    if len(args) != 1:
        print("usage: python3 site/build_evidence.py <site-dir>", file=sys.stderr)
        return 2
    try:
        result = build(Path(args[0]))
    except ValueError as exc:
        print(str(exc), file=sys.stderr)
        return 1
    print(json.dumps(result, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
