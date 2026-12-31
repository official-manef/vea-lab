# Evidence data contract (R1)

Single source of truth for every public number on Results. Public inputs live in `site/evidence/*.json`.
`site/build_evidence.py` validates and aggregates them; `public_views.leaderboard()` embeds the returned
object in `/leaderboard`. Do not add another source of numbers to the page scripts.

## Files

- `registry.json` — ordered study list. Each entry: `{"id": "<id>", "file": "<file>.json"}`.
- `<study>.json` — one study per file (`rona.json`, `three-files.json`, `guides.json`, `planner.json`,
  `mcp.json`, `routing.json`).
- `changes.json` — release/data/scorer changes, newest first. It is a JSON array of objects:
  `{"id", "date" (YYYY-MM-DD), "title", "summary", "studyId" (id or null), "kind" ("data"|"scorer"|"correction"|"withdrawal"), "breaksTrend" (bool), "sources" ([{"label","url"}])}`.
- Public URLs only: HTTPS, host `github.com` with path under `/official-manef/vea-lab` or
  `/rahmanef63/vea`, or host `vea.manef.dev`. No raw logs, raw HTML, private URLs or user data.
- Reference repo commit: `98ea50ed7c95155ce70ea243b6620ce0faadcb06`; pinned core read-only checkout:
  VEA 3.3.0 `fe4d86892cc86f262c4cb395bd1ad09c4906c503`, graph digest
  `9847b355ff79a79bc92ac2f326921ebd4c4baf40b8b3942e81b09f87cdeb9ced`.

## Study object (required fields)

```json
{
  "id": "rona",
  "title": "RONA website",
  "shortTitle": "RONA",
  "kind": "pilot",
  "question": "One sentence question the study answers.",
  "summary": "Short honest summary; mention sample/limits when relevant.",
  "veaVersion": "3.3.0",
  "guideVersion": "3.3.0",
  "rubricVersion": "stable string",
  "recipeIds": ["website"],
  "measuredAt": null,
  "publishedAt": "2026-12-17",
  "protocol": "String describing design and controls.",
  "unit": "String; unit of observation and aggregation.",
  "validity": {"label": "Pilot", "requires": ["..."], "passed": false, "note": "..."},
  "access": {"level": "public-summary", "raw": "restricted", "note": "..."},
  "sources": [{"label": "Protocol and files", "url": "https://github.com/official-manef/vea-lab/tree/main/evals/v3_3"}],
  "limits": ["..."],
  "metrics": [Metric],
  "variants": [Variant],
  "tasks": [{"id": "task-id", "label": "Task label"}],
  "observations": [Observation],
  "aggregates": [Aggregate],
  "notes": ["..."],
  "followup": null
}
```

- Unknown date = `null`; never invent a measurement date. Use `publishedAt` from repo history when clear.
- `measuredAt` may be `null` when not verified. Do not assume.
- Every observation needs a real `variantId` and `taskId` from the same study. Do not synthesize an
  observation from an aggregate and do not turn missing into zero. Missing numeric fields are `null`
  and have an entry in `missingReasons`; never `0` unless the measured value is zero.
- `checksPassed` must be `0..checksTotal`; `constraintFailures` is an array of short reason codes or `[]`.
- `checks` (optional) is an array of booleans whose true count equals `checksPassed`.
- `aggregates` is for published aggregate rows only (for example MCP traffic or Study 01); each item:
  `{"id", "variantId", "taskId" (or null), "n", "values": {"metricId": number|null}, "missingReasons": {}}`.
- Optional `summary` object carries system-level checks for planner (keys `replays`, `blocked`, `examples`,
  `skills`, `version`, `graph`, `cases`). `cases` may be an array of `{recipeId, stages, skills, estimatedTokens, planId}`.
- Optional `totals` object is used for consistency checks (MCP: `{"classic": {"calls": 80, "bytes": 163694}, ...}`).

### Metric

```json
{"id": "time", "label": "Time", "unit": "s", "direction": "lower", "precision": 2,
 "selectable": true, "deltaMode": "relative-percent", "denominator": "1 run per condition",
 "aggregation": "single run per condition (descriptive pilot)", "missing": "N/A",
 "comparability": "same brief, rubric, VEA version, tools and timing policy; within-model guide effect requires same model, effort and runtime",
 "basis": "observed"}
```

- `direction`: `"lower"` or `"higher"` (use `"neutral"` only for counts that are not optimized).
- `deltaMode`: `"relative-percent"` (time, volume) or `"percentage-points"` (score/rate; include
  `denominatorValue`, e.g. 15 for Three files total or 5 per artifact) or `"absolute"`.
- Field-level metric values are derived by the builder unless already in `values`:
  `time` -> `elapsedMs / 1000`; `volume` -> `volume`; `points` -> `checksPassed`;
  `score` -> `checksPassed`; aggregate metrics come from `aggregates[].values`.

### Variant

```json
{"id": "deepseek-1214-plain", "modelKey": "deepseek-1214",
 "modelId": "ollama-cloud/deepseek-v4.1-flash:1214",
 "label": "DeepSeek 1214", "modelLabel": "DeepSeek V4.1 Flash 1214", "family": "DeepSeek",
 "provider": "Ollama API", "runtime": "Ollama API", "effort": null,
 "condition": "plain", "status": "measured", "statusReason": null,
 "recipeVersion": "3.3.0", "notes": "..."}
```

- `modelKey` is the URL/profile key (`deepseek-1214`, `deepseek-1017`, `gemini-4-neon-high`).
- `modelId` is the exact runtime identifier when known; `effort` is `null` unless explicitly reported
  (do not assume DeepSeek Max or identify Gemini High with xHigh).
- `condition` is a stable lowercase key: `plain`/`guide` for RONA and Three files, `none`/`v31`/`v32`
  for guide checks, transport names for MCP, approach keys for routing.
- `status`: `"measured"` or `"not-measured"`; `statusReason` explains a missing variant, never a fake number.

### Observation (canonical fields)

```json
{"id": "obs-1", "studyId": "rona", "variantId": "deepseek-1214-plain",
 "taskId": "rona-booking", "repeatId": "1", "pairId": "deepseek-1214-pair",
 "elapsedMs": 108284, "input": null, "output": null, "providerTotal": 32945,
 "cacheReadExtra": null, "volume": 32945,
 "checksPassed": 4, "checksTotal": 4, "constraintFailures": ["length_limit_14000"],
 "checks": null, "billedAmount": null, "currency": null,
 "missingReasons": {"input": "not reported publicly", "billedAmount": "provider billing not measured"},
 "provenance": "public summary migrated from site/app.js @ 98ea50e"}
```

- `pairId` is optional/null. For RONA use pair ids `deepseek-1214-pair` and `gemini-4-neon-high-pair`.
- Preserve exact precision in raw values (ms, tokens, seconds); format only in the UI.

## Known RONA inputs (migrate from old `site/app.js` @ 98ea50e)

| Variant id | Model key | Condition | Volume incl. cache | elapsedMs | providerTotal | cacheReadExtra | checks |
|---|---|---|---:|---:|---:|---:|---|
| `deepseek-1214-plain` | `deepseek-1214` | plain | 32945 | 108284 | 32945 | null | 4/4, length failure |
| `deepseek-1214-guide` | `deepseek-1214` | guide | 30829 | 82674 | 30829 | null | 4/4, length failure |
| `gemini-4-neon-high-plain` | `gemini-4-neon-high` | plain | 35179 | 118246 | 35179 | null | 4/4, length failure |
| `gemini-4-neon-high-guide` | `gemini-4-neon-high` | guide | 37816 | 108763 | 20631 | 17185 | 4/4, length failure |

- One brief `rona-booking`, one run per variant (`repeatId: "1"`), all four pages passed 4/4 functional
  checks and exceeded 14,000 characters. Nine website guides + model-specific instructions for guide arm.
- Time includes network latency and excludes guide preparation. Volume = API total + separately reported
  cache reads; only Gemini guide reported cache separately (20631 + 17185 = 37816). Do not double count.
- Runtime/provider: DeepSeek `Ollama API`; Gemini `agy CLI`; effort `null` (not reported). Model ids:
  `ollama-cloud/deepseek-v4.1-flash:1214`; `gemini-4-neon-high`.
- Raw pages/logs restricted; only public summary is evidence. `measuredAt` is not verified -> `null`.

## Other studies (source facts)

- **Three files (`three-files`, alias board id `three-files`)**: VEA 3.3.0, `evals/v3_3/scores.txt`, `protocol.md`,
  `README.md`, `score.py`. 3 models (`deepseek-1017`, `deepseek-1214`, `gemini-4-neon-high`) × 2 conditions
  (`plain`, `guide`) × 3 tasks (`form`, `funnel`, `captions`) × 5 checks = 18 observations.
  Scores from `scores.txt` (bits after model/condition/task): 1017 guide/funnel 5 `11111`, guide/form 4
  `01111`, guide/captions 5 `11111`; none/form 5 `11111`, none/funnel 1 `00100`, none/captions 5 `11111`.
  1214 guide/form 4 `01111`, others 5; none all 5. Gemini all 5 both arms.
  Notes: guide fixed 1017 funnel count; Markdown fence on HTML cost 1 point for 1017 guide? (`01111` =
  first check false: clean doctype/start/lang/h1/title; README says a Markdown fence cost one point on HTML)
  and 1214 guide form also fenced. Post-hoc follow-up (`followup.json`) is separate and must not change
  primary n=1 per condition: 1214 guard form 5/5, 1017 guard `INVALID_TOOL` (transport failure, not a
  model answer). Metric `points` = checks passed out of 15 total (deltaMode `percentage-points`,
  denominatorValue 15; per task denominator 5). Do not include raw HTML.
- **Guides (`guides`)**: `evals/v3_2/README.md`, `scores.txt`, `observations.json`, `followup.json`,
  `followup.txt`. 48 multiple-choice items (one per workflow), 3 models, versions `none`,`v31`,`v32`.
  Primary scores from README table and `scores.txt`: 1017 none 44, v31 48, v32 40; 1214 none 47,
  v31 48, v32 48; gemini none 48, v31 48, v32 48. Followup is separate and not merged into primary:
  1017 v31 42, v32 44, guard 48/48. 1017 v32 invalid 6 (one malformed
  batch) and misses 8; raw observations are public but do not include raw answer text in evidence UI,
  only counts/misses. `measuredAt` unknown -> null. Unit = points out of 48; metric `score`.
- **Planner (`planner`)**: `evals/v3_3/results.json` + README. VEA 3.3.0, graph digest above,
  13 examples, 130 deterministic replays, 6 invalid requests blocked, 48 skills. Cases from
  `results.json['cases']`: recipeId, skills, stages, estimated_tokens, plan_id. Offline deterministic, not model quality.
  `/leaderboard#board/planner` shows the stages of the 13 examples. The old `#results/planner` link lands here.
- **MCP (`mcp`)**: `evals/v3_3/traffic.json`. 13 recipes, 3 transports: `classic` (5 tools), `single`
  (compact one stage), `window2400` (compact window 2,400 estimated guide tokens). Totals [calls, bytes]:
  classic [80, 163694], single [58, 161457], window2400 [16, 143591]. Per-recipe values in
  `traffic.json['by_recipe']` (website classic/single/window2400 = [10, 23938], [6, 23588], [2, 21961]).
  Metrics: `calls` (calls, lower), `bytes` (bytes, lower). Validate each transport sum across 13 recipes
  equals declared totals. All transports delivered identical instructions; no provider/token/speed/cost
  savings inferred. Keep website and all-recipe totals separate.
- **Routing (`routing`, Study 01 old model study)**: migrate `site/study.json` + README "What changed after
  testing". 5 approaches (`no-skill`, `description-proxy`, `all-eight`, `original-router`,
  `phrase-prototype`), 10 synthetic tasks, aggregates:
  No skill 8 passed, prompt bytes 454.9, exact matches null, total tokens/task 5823.6;
  Description proxy 9, 4079.5, 9, 13998.3; All eight skills 9, 27822.9, null, 11745.7;
  Original router 8, 3399.7, 8, 12918.3; Phrase prototype 7, 2938.1, 4, 7413.2.
  Metrics: `tasksPassed` (tasks, higher, /10), `promptBytes` (bytes, lower), `exactMatches` (tasks, higher,
  /10, fixed methods missing -> N/A), `totalTokens` (tokens, lower). Average prompt bytes over the ten
  final task calls only. Average tokens per task over all calls, including selection and evidence gathering.
  Compare these means against `evals/comparative/results/live-all.json`. Keep the board aggregate-only.
  The original token table averages per call. The sample cannot establish a general winner or cross-model parity.
- **Changes (`changes.json`)**: derive only from actual repo history (PR #5-#8, commits `98ea50e`,
  `577e1b1`, `3bc8d1e`, `0e492eb`, `9e3d0a1`, `ae3c960`, `b6fd2d4`, `f232288`, `fbdfe4b`, etc.) and
  README facts. Include: RONA summary published 2026-12-17 (PR #8), VEA 3.3 artifact + traffic results
  (PR #7), guide checks 3.2 (PR #6) with followup correction, planner 3.1 (PR #5). Mark version
  changes that are not comparable as `breaksTrend: true` (3.1 vs 3.2 guide prompt changes; 3.2 vs 3.3
  artifact/scorer sets differ). No invented dates; use git commit dates.

## Builder output (`site/build_evidence.py`)

Export `build(site_dir: pathlib.Path) -> dict` and CLI (`python3 site/build_evidence.py site`) that prints
the JSON or exits nonzero on validation failure. Do not write files in `build`.

Output shape:
```json
{
  "schemaVersion": 1,
  "meta": {"veaLabRef": "98ea50e...", "veaVersion": "3.3.0", "coreCommit": "fe4d868...",
           "graph": "9847...", "builtFrom": "site/evidence"},
  "studyOrder": ["rona", "three-files", "guides", "planner", "mcp", "routing"],
  "studies": {
    "rona": { "...study fields...", "derived": {
      "availableMetrics": ["time", "volume"],
      "variantRows": [{"variantId", "modelKey", "label", "modelLabel", "condition", "effort", "runtime",
                       "provider", "status", "n", "values": {"time": 108.284, "volume": 32945},
                       "missingReasons": {}, "checksPassed": 4, "checksTotal": 4}],
      "taskRows": [...],
      "pairRows": [{"modelKey", "plainVariantId", "guideVariantId", "plain": {...}, "guide": {...}}],
      "totals": {...}, "validated": true
    }}
  },
  "models": {
    "deepseek-1214": {"key": "deepseek-1214", "modelId": "ollama-cloud/deepseek-v4.1-flash:1214",
      "label": "DeepSeek 1214", "modelLabel": "DeepSeek V4.1 Flash 1214", "family": "DeepSeek",
      "effort": null, "studies": ["rona", "three-files", "guides"],
      "variants": [{"studyId", "variantId", "condition", "provider", "runtime", "effort", "status"}],
      "summary": {"studies": 3, "observations": 0, "missing": []}}
  },
  "changes": [...]
}
```

- `derived.variantRows` for observation studies are aggregated from observations (sum checks, count n;
  single-run metrics are direct observed values). For aggregate studies they come from `aggregates`.
  Include `taskRows` for per-task/recipe rows, including three-files per-artifact checks and mcp per-recipe.
- `models[key].summary.observations` is total observation rows across studies where the model appears.
- Validation errors raise `ValueError` with a clear list of messages (duplicate ids, unknown references,
  negative values, checks out of bounds, unsafe/non-HTTPS/not-allowed URLs, MCP total mismatch, etc.).
  Invalid data must stop `package.py` before it writes the pages.

## Tests (R4 / W03/W04)

- `site/test_evidence.py` (stdlib unittest) covers valid build, duplicate ids, unknown variant/task refs,
  negative values, checks out of range, non-HTTPS/disallowed URL, MCP total mismatch, RONA precision and
  cache split (37816 = 20631+17185, not double counted), missing vs zero (null stays null), Three files
  18 observations and 15-check total, guide followup not merged into primary, routing nulls preserved.
- Build twice from same inputs must produce identical canonical JSON (`json.dumps(sort_keys=True)`).
