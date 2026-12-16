# Results evidence UI contract (R2/R3)

Parent owns `site/results.js`, `site/template.html`, `site/render.py`, `site/package.py`,
`site/app.js`, `site/index.html`, README and final integration. Workers own only their listed files.
All modules are classic browser scripts loaded in this order after `DATA` is defined:

1. `site/results_core.js` — `window.VEAR.core` (pure logic; W04)
2. `site/results_io.js` — `window.VEAR.io` (URL, state, copy, export; W10)
3. `site/results_overview.js` — overview + directory view (W05)
4. `site/results_board.js` — board + visualization view (W06)
5. `site/results_compare.js` — compare + model profile view (W07)
6. `site/results_meta.js` — study sheet + methodology + changes view (W08)
7. `site/results.js` — router/shell/context (parent)
8. `site/app.js` — existing planner/skills/setup, delegates `#results*` to `VEAR`

Each module wraps an IIFE and starts with `const V = window.VEAR = window.VEAR || {};`.
No ES modules, no build step, no external dependencies, no network calls. Use `ctx.esc` for every
dynamic string (data is untrusted upstream text), never `innerHTML` with unescaped data.

## Routes (hash)

Hash router splits path and query after `#`. Query keys/values are normalized, encoded and sorted
deterministically. Briefs/private content never go in the URL. No external requests.

| Hash | View / owner | Notes |
|---|---|---|
| `#results` | `overview` (W05) | Overview; default question “Which model worked best with VEA?” + selector for work/goal/version. No overall champion. |
| `#results/all` | `directory` (W05) | Directory of all 6 studies, grouped by kind, search by model/recipe/study; show size/version/status. No 48 empty boards. |
| `#results/board/rona?metric=time&arm=guide` | `board` (W06) | RONA board; metric `time`/`volume`; `arm` = `both` (default), `plain`, `guide`; rows 4 when both; paired delta; filters model/effort/condition; chips; reset; filter count; sort. |
| `#results/board/three-files` | `board` (W06) | Per-artifact detail, 5-item checklist, point deltas, HTML format note, call-order note, scorer link. |
| `#results/board/guides` | `board` (W06) | Separate multiple-choice checks, versions; 3.2 vs 3.1, followup separate; unit 48. |
| `#results/board/planner` | `board` (W06) | Offline determinism, 130 replays, 13 examples, 6 rejects, 48 skills; table of examples; links. |
| `#results/board/mcp` | `board` (W06) | Transport replay only; totals for 13 recipes separate from website; recipe filter; calls/bytes units. |
| `#results/board/routing` | `board` (W06) | Old Study 01 five approaches; keep separate from model ranking; exact match N/A for fixed methods. |
| `#results/model/<modelKey>` | `model` (W07) | Profile: model version, runtime, effort known/null, studies, case counts, passes/failures/deltas; choose study for detail; links to compare. |
| `#results/compare?study=rona&models=deepseek-1214,gemini-4-neon-high` | `compare` (W07) | Select 2–4 models when available; equivalent conditions; units, denominator, base, result, delta; max 2 visible columns side by side on phone. Disable unsupported metrics/controls. |
| `#results/study/<studyId>` | `study` (W08) | Evidence sheet: measured date if verified else “not verified”, version, protocol, valid/failed cases, sources, limits, matrix, access; mark raw restricted. |
| `#results/methodology` | `methodology` (W08) | Definitions, calculation examples, statistical unit, sample selection, failure handling, cache/volume, cost not inferred, recommendation rules, no composite/Elo. |
| `#results/changes` | `changes` (W08) | Data release/scorer/correction history from `data.changes`; non-comparable version changes break trend lines. |

Legacy shortcuts mapped by `V.io.parseHash`: `#results/rona` -> board/rona; `#results/three-files` ->
board/three-files; `#results/tool-calls` or `#results/mcp` -> board/mcp; `#results/guides` -> board/guides;
`#results/planner` -> board/planner; `#results/model-study` or `#results/study` or `#results/routing` ->
board/routing. Unknown/malformed routes fall back to overview with a clear banner (`route.error`).

## `window.VEAR.core` (W04, pure, testable in Node)

UMD-style: `(function(root){ ... if (typeof module!=='undefined' && module.exports) module.exports=api;
root.VEAR=root.VEAR||{}; root.VEAR.core=api; })(typeof window!=='undefined'?window:globalThis);`

Required exports (names are a contract; views call these):

- `getStudy(data, id)`, `getModel(data, key)`, `studyIds(data)`.
- `selectableMetrics(study)` (metrics with `selectable !== false`), `metric(study, id)`, `defaultMetric(study)`.
- `conditionLabel(study, condition)` — human label from variant metadata or title-case key.
- `filterRows(study, options)` -> `{rows, totalCount, filteredCount, filterCount, activeFilters, unknownMetric}`.
  `rows` are `study.derived.variantRows` joined with variant metadata: `variantId, modelKey, modelId, label,
  modelLabel, family, provider, runtime, effort, protocolVersion, condition, status, statusReason, n,
  values, missingReasons, checksPassed, checksTotal, taskId, taskLabel, notes`.
  `options = {metric, arm, condition, model, effort, version, q, sort, dir}`.
  - `arm`: `both`/`all` (default), `plain` only, `guide` only (for plain/guide studies; ignored otherwise).
  - `condition`: exact condition key filter (`""`/undefined = all).
  - `model`: exact modelKey (`""` = all). `effort`: exact value, or `"unreported"` for null.
  - `version`: exact `protocolVersion` (for guides `3.1`/`3.2`; ignored where absent).
  - `q`: case-insensitive substring over labels, ids, condition, notes.
  - `sort`: metric id, or `"model"`, `"condition"`, or absent = study variant order. `dir`: `asc`/`desc`.
    Missing (`null`) metric values sort last regardless of direction. Stable tie-break on variantId.
  - `activeFilters`: `[{key, value, label}]` for non-default filters (for chips with clear action).
  - Do not treat missing as zero; never mutate the study data.
- `pairedEffects(study, metricId, options)` -> per modelKey with plain+guide variants:
  `[{modelKey,label,modelLabel,runtime,effort,metricId,plainVariantId,guideVariantId,base,guided,
  delta,deltaPct,deltaPoints,direction,deltaMode,denominatorValue,plainChecks,plainChecksTotal,
  guideChecks,guideChecksTotal,missingReason}]`. Compute from unrounded values. `deltaPct = 100*(guided-base)/base`
  or `null` when base is `null`/0. `deltaPoints` only for `percentage-points` metrics:
  `100*(guided-base)/denominatorValue` (15 total; per-artifact callers pass denominator 5 via helper).
  Include negative/regressions; a tie has delta 0 (not a win).
- `formatDelta(deltaInfo, metric, opts)` -> signed text using U+2212 for negative, e.g. `−23.7%`, `+7.5%`,
  `+3 checks (+20 pp)`, or `N/A`; never `Infinity`.
- `topVariant(study, metricId, filter)` -> best row for `{condition}` etc. using metric direction, ignoring
  nulls; returns row or null. For RONA fastest guide = DeepSeek 1214 guide 82.674 s.
- `overviewHighlights(data)` -> computed facts used by W05 (derive from `data`, never hardcode):
  `{fastestRonaGuide, largestRonaTimeDrop, topThreeFilesGuide, largestThreeFilesGain,
  threeFilesRegression, guidesPerfect, unavailable}`. Include `modelKey,label,variantId,base,guided,
  value,delta,deltaPct,deltaPoints,deltaText,checks...` as relevant. `unavailable` includes cost,
  visual quality and cross-task winner with reasons (cost not measured; no valid design quality rubric;
  different tasks/rubrics not comparable). No fake winner.
- `compareRows(study, modelKeys, options)` -> `{studyId, metricId, models, warnings}` where each model
  has `{modelKey,label,modelLabel,runtime,effort,provider,variants:[{variantId,condition,label,status,
  values,checksPassed,checksTotal,missingReasons}]}` and `warnings` notes runtime/effort differences or
  unsupported comparisons. `options={metric,version}`. Handles rona/three-files/guides/routing/mcp;
  planner returns warning `"compare-not-supported"` with empty models.
- `compatibleModels(study)` -> available modelKeys/variant keys for compare selector.
- `searchStudies(data, query, kind)` -> ordered study ids matching query (title, id, question, recipeIds,
  model labels/ids) and optional kind; empty query returns all by kind order.
- `studyModels(study)` -> unique modelKeys in study.

## `window.VEAR.io` (W10, pure helpers + browser actions)

- `parseHash(hash, data)` -> `{name, id, params, canonicalHash, error}`. Valid names: `overview`,
  `directory`, `board`, `model`, `compare`, `study`, `methodology`, `changes`. Validates study/model
  existence when `data` given; unknown study -> overview fallback with error message. Normalizes values
  (trim, lowercase ids, allowed params only, `models` comma list deduped+sorted, `arm` `all`->`both`),
  maps legacy shortcuts, rejects unsafe params. `params` keys sorted.
- `buildHash(routeObj)` -> canonical deterministic `#results/...` with sorted query keys and encoded
  values; drops empty/default values and dangerous keys; unknown name -> `#results`.
- `absoluteUrl(hash)` -> current document URL without old hash + canonical hash.
- `readState()`, `saveState(state)` -> sessionStorage key `vea-results-state` (try/catch; only public
  filter/focus/scroll state, never briefs).
- `copyLink(routeObj, opts)` -> builds URL, tries `navigator.clipboard.writeText`, falls back to opening
  `#manual` dialog with textarea selected; `opts.notify` message. Returns Promise<boolean>.
- `toCSV(columns, rows)` and `toJSON(columns, rows)` -> pure strings. Columns `[{key,label}]`; rows plain
  objects with public fields only. CSV: RFC4180 double-quote all cells, double internal quotes, `\r\n`
  rows; protect cells whose string value starts with `= + - @ TAB CR` by prefixing `'`; numbers stay
  numeric. JSON pretty 2-space deterministic.
- `exportFile(format, filename, columns, rows)` -> creates Blob download (CSV or JSON), returns
  `{filename, mime, content}`; works offline; no private fields added.
- `sanitizeFilename(name)` -> safe ASCII filename.

## `ctx` passed to every view by `site/results.js`

```js
{
  data: DATA.evidence, core: V.core, io: V.io, route, // parsed route object
  esc(s), fmtNum(n, precision), fmtSigned(n, precision), link(href,label), copyBtn(text,label),
  notify(msg), go(hash),
  applyRoute(routeObj, {replace=false, rerender=true}={}), // URL update + optional rerender
  copyLink(routeObj), exportFile(format, filename, columns, rows)
}
```

- `route.params` always normalized; views must use `ctx.applyRoute`/`ctx.copyLink`/`ctx.exportFile` and
  never construct raw query strings by hand for permanent links.
- Views own event handlers inside `root` (`#results-view`) and must clean up document-level listeners
  (drawer Esc/scroll lock) on rerender/route change. `results.js` replaces `root` each route.
- Secondary nav (`Results` sections: Overview, Directory, Methodology, Changes) is rendered by
  `results.js`; views render their own `.intro` and content inside `root`.

## DOM & CSS contract (W05–W09)

Preserve masthead, serif editorial `h1`/`h2`, ink colors, blue accent, thin rules, tabular right-aligned
numbers, light/dark themes, 44px controls, visible focus, reduced motion. No card-grid repetition; use
editorial rows and tables. Each chart must have a semantic table equivalent. Do not use color alone:
pair delta signs/text and markers. Use `aria-sort` on sortable headers, `aria-pressed` on toggles,
`aria-live="polite"` for result counts/status. Table scroll regions: `<div class="table-wrap" role="region"
aria-label="..." tabindex="0">` and preserve row context (e.g. sticky first column where needed).

Shared classes the views should emit and `results.css` (W09) will style:

- Layout: `.results-shell`, `.results-subnav`, `.results-tab`, `.results-view`, `.intro`, `.kicker`, `.sub`,
  `.textlink`, `.buttons`, `.outline`, `.solid`, `.quiet`, `.notice`, `.notice-warn`, `.empty-state`,
  `.status-tag`, `.status-tag.pilot`, `.status-tag.public`, `.status-tag.restricted`, `.sr-only`.
- Overview/directory: `.results-overview`, `.results-question`, `.overview-selectors`, `.answer-rows`,
  `.answer-row`, `.answer-main`, `.answer-meta`, `.scope-note`, `.directory`, `.directory-group`,
  `.directory-row`, `.directory-search`, `.directory-empty`.
- Board: `.board`, `.board-head`, `.board-controls`, `.control-field`, `.filter-bar`, `.filter-chips`,
  `.chip`, `.chip-remove`, `.board-summary`, `.board-grid`, `.board-chart`, `.board-table`, `.table-wrap`,
  `.sticky-table`, `.sort-btn`, `.bar-rows`, `.bar-row`, `.bar-label`, `.bar-track`, `.bar-fill`,
  `.bar-value`, `.bar-group`, `.delta`, `.delta-good`, `.delta-bad`, `.delta-neutral`, `.tooltip-btn`,
  `.tooltip-panel`, `.legend`, `.legend-item`, `.drawer-open`, `.filter-drawer`, `.drawer-panel`,
  `.drawer-backdrop`, `.drawer-head`, `.checklist`, `.check-pass`, `.check-fail`, `.matrix-table`,
  `.limited-access`, `.visual-compare`, `.export-actions`, `.board-links`.
- Compare/profile/evidence: `.compare`, `.compare-controls`, `.compare-grid`, `.compare-card`,
  `.compare-table`, `.compare-note`, `.profile`, `.profile-head`, `.profile-grid`, `.profile-studies`,
  `.study-sheet`, `.evidence-matrix`, `.methodology`, `.method-section`, `.calc-example`, `.changes-list`,
  `.change-row`, `.trend-break`.

Responsive behavior: desktop wide may show chart left + table right only when both readable; narrow
(<900px) table first, chart after; no body horizontal overflow at 320px; compare max 2 model columns
side by side on phones (`grid-template-columns: repeat(2,minmax(0,1fr))` for >=2 selected, 1 column under
~340px if needed); filter drawer locks background scroll, traps/returns focus, Esc closes, does not reset
position; print/reduced-motion safe; light/dark via existing CSS variables (`--paper`, `--ink`, `--muted`,
`--line`, `--accent`, `--wash`, `--soft`, `--white`, `--inverse`, `--plot`, `--plotLine`).

## Required UX details

- Overview: starts with “Which model worked best with VEA?” and selectors for work/goal/version; no overall
  champion. Show compact clickable study summaries first and table next; do not bury in tall hero/stats.
  Include all facts from masterplan §02 as supported answers and unavailable cost/visual/cross-task with
  reasons. Selecting a recommendation never changes active planner model (planner unchanged).
- Board RONA: default `arm=both` shows 4 rows; `arm=guide` shows 2; metric time/volume; sort headers with
  `aria-sort`; chips removable; reset; filter count; paired table columns Plain/Guide/change; exact
  strings preserved: `32,945`, `108.28 s`, `−6.4%`, `82.67 s`, `−23.7%`, `35,179`, `118.25 s`, `37,816`,
  `+7.5%`, `108.76 s`, `−8.0%`; method details include `20,631 + 17,185 = 37,816`; `#rona` id can remain
  on RONA board section for old shortcut/tests. All four passed 4/4, exceeded 14,000 chars, no design
  quality claim, restricted raw note.
- Three files: 18 observations; totals 1017 11→14, 1214 15→14, Gemini 15→15; per-artifact checklist 5
  items; delta in checks + percentage points (11/15→14/15 = +3 checks or +20 pp, not +20%); Markdown
  fence note; call order/initial transport failures separated; followup separate, 1017 guard INVALID_TOOL
  not a valid answer; scorer link; no raw HTML.
- Guides: unit 48, versions; primary 1017 44→48→40, 1214 47→48→48, Gemini 48/48/48; followup 1017
  42/44/48 separate; do not merge into primary n; no raw answer text.
- Planner: 130 replays, 13 examples, 6 rejects, 48 skills, plan_id table; offline not quality.
- MCP: totals 80/163,694; 58/161,457; 16/143,591; website 10/6/2 calls; recipe filter; byte units;
  no provider/cost claims; 13 recipes sum validated.
- Routing: 5 approaches, 4 metrics, N/A exact matches for fixed methods, note original table averages
  per call vs README totals; no general winner/cross-model parity claim.
- Model profile: shows version, runtime, effort only when known (else “Not reported”), studies and counts,
  failures/regressions, study selector, compare link. No invented intervals.
- Compare: 2–4 models, equivalent conditions, units/denominator/base/result/delta; disable unsupported
  metrics/controls; no comparison if study not comparable; selecting models never changes planner.
- Study sheet: all metadata, sources, limits, matrix, access; raw restricted tag; “measured date not
  verified” if null; link methodology/board/compare.
- Methodology: definitions, examples (time delta, volume cache sum, 11/15→14/15 = +3 checks/+20 pp,
  zero baseline N/A), unit, selection, failure handling, cache, cost not inferred, recommendation rules,
  no Elo/Bradley–Terry/composite/percentiles/CI when n=1.
- Changes: release history, corrections, trend breaks for incompatible versions; sources.
- Permanent link/copy: clean tab opens same filters/state; clipboard fallback uses `#manual` dialog.
- Exports: filtered rows only, public fields only, CSV formula guard + quoting, JSON pretty.
- Visual compare: show limited-access note, no disabled/dead button; contract text for future approved
  artifacts only; no archive/raw HTML/private URL/session identity in bundle/fixture/PR; no voting.
