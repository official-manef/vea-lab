# VEA Results Evidence Board — Independent Audit (W12, revision 1)

- **Worker ID:** W12 (independent reviewer/auditor)
- **Branch:** `feat/vea-evidence-boards`
- **Briefed integrated commit:** `3e58dd62136f3cb9529e737e77e5a22e4fb560d3`
- **HEAD at end of audit:** `b23a369b88dd28abb522ea5d8fe1d0254477a81d` (`Harden script bundling against missing semicolons and document Playwright env`)
- **Date:** 2026-12-17
- **Scope:** reviewed `AGENTS.md`, `README.md`, `site/evidence/CONTRACT.md`, `docs/evidence-ui-contract.md`, diff vs `98ea50e`, all study JSONs, `site/build_evidence.py`, all `site/results*.js`, `site/results.css`, `site/app.js`, `site/render.py`, `site/template.html`, `site/package.py`, `site/api/mcp.py`, and tests/browser QA. Read-only: W12 created only this report.
- **No live inference, paid API, external network, or secrets were used.**

## Important audit condition: HEAD moved during the audit

The worktree was at the briefed commit `3e58dd6` with uncommitted edits when W12 started. While W12 was auditing, another actor committed `9b4078e`, `00185d5`, `f5b11b8`, `0dfe50b`, and `b23a369` into the same worktree. This report therefore gives:

1. the briefed-commit result for `3e58dd6` (snapshot-tested), including two blockers that were later fixed; and
2. the end-of-audit result for clean HEAD `b23a369`, where all mandatory commands and browser QA were re-run by W12.

At the end of the audit, `git status --short` was clean before this report was added (this report is the only untracked file).

## Verdict

- **Briefed commit `3e58dd6`: FAIL.** Results did not bootstrap (`"use strict" is not a function`) and the RONA/other board filter drawer was always rendered as a full-screen overlay. Both were fixed in `9b4078e`.
- **Current HEAD `b23a369`: FAIL on R2/R3 due to 2 remaining major user-facing defects; R1/R4/R5 PASS.** All mandatory automated checks and the full offline browser QA pass, but:
  - **F3 (major):** the MCP recipe filter is completely non-functional and its `recipe` URL parameter is silently dropped from permanent/copy links and export scope.
  - **F4 (major):** the Results overview publicly states **“11 models”** when only **3 models** exist (the 3 MCP transports and 5 routing approaches are counted as models).

## R1–R5 table

Scope mapping: R1 = evidence data contract (`site/evidence/CONTRACT.md`, builder/SSOT/validation); R2 = router/URL/state/permanent-link/copy/export contract; R3 = evidence UI views, boards, comparisons, profile, study sheet, methodology, changes, accessibility/responsive/offline/XSS; R4 = tests and verification coverage; R5 = build/render/package/export/docs/integration cleanliness.

| Req | 3e58dd6 (briefed) | b23a369 (current HEAD) | Evidence summary |
|---|---|---|---|
| **R1** Evidence data / SSOT | **PASS** | **PASS** (caveat F4 models map) | All 6 study JSONs match primary sources: RONA values/cache split; Three files 18 observations/bits/totals; Guides primary/followup; Planner cases; MCP 39 per-recipe rows/totals; Routing aggregates/null exact matches. Builder validation & deterministic output pass. No raw restricted HTML/answer text/secrets found. |
| **R2** Routes / URL state / links / exports | **FAIL** | **FAIL** | `#results*` did not bootstrap at `3e58dd6`. At `b23a369` all route/legacy/back-forward/copy/CSV/JSON browser checks pass, **but** MCP `recipe` parameter is not allowed/normalized (`results_io.js:18,106-180`) so recipe filter, permanent link, copy link and recipe-scoped export are broken (F3). |
| **R3** Evidence UI / accuracy / a11y / responsive / offline | **FAIL** | **FAIL** | At `3e58dd6` Results router failed (main showed planner) and filter drawer lacked `hidden`/`.drawer-panel` wrapper. At `b23a369` all boards/views render, exact required facts verified, browser QA 43/43 pass (320px no overflow, 2-col mobile compare, drawer focus/Esc/scroll lock, reduced motion, offline guard, XSS probe), **but** MCP recipe filter is unusable (F3) and overview shows “11 models” (F4). |
| **R4** Tests / verification | **FAIL** | **PASS** (coverage gaps F6) | `3e58dd6`: Python/Node/HTTP/export passed but browser QA failed on Results bootstrap. `b23a369`: 16/16 Python builder, 11/11 core, 15/15 io, 43/43 browser, HTTP/export all pass. Fixture/coverage gaps remained (F6), which is why F3/F4 were not caught. |
| **R5** Build / render / package / docs / integration | **PASS** | **PASS** | Render deterministic and matches committed `index.html` hash at both commits; package export has exactly 12 expected files, no cache/private files; `test_http.py`/`test_export.py` pass; template/SSOT order intact; `app.js` planner/skills/setup preserved; final git status clean except this report. Worktree drift during audit noted above. |

## Findings

### F1 — BLOCKER (briefed commit `3e58dd6`; fixed in `9b4078e`): Results router failed to bootstrap

- **File:** `site/results.js:1` at `3e58dd6` (and `site/render.py` prior to `b23a369` had no protection).
- **Evidence:** line 1 was `'use strict'` with no semicolon, immediately followed by `(function(){...})()`. It parsed as calling the string as a function. Browser probe on a clean `3e58dd6` render reported `PAGEERROR "use strict" is not a function`; `window.VEAR.route` stayed undefined; `#results/board/rona` fell through `app.js` to the planner (`<h1>Plan a workflow</h1>`), and every `#results/*` browser test timed out waiting for `#results-view` to become visible.
- **Fix observed:** `9b4078e` changed line 1 to `'use strict';`; `b23a369` also hardens `site/render.py` against missing semicolons before writing `site/index.html`.
- **Verified:** on `b23a369` all 43 browser checks pass.

### F2 — BLOCKER (briefed commit `3e58dd6`; fixed in `9b4078e`): Filter drawer always visible / no panel wrapper

- **Files:** `site/results_board.js` `controlsHtml()` (`3e58dd6` lines 289–294) and `site/results.css:305-319`.
- **Evidence:** `3e58dd6` markup rendered `<aside class="filter-drawer" ...>` with no `hidden` attribute and no `.drawer-panel` wrapper, while CSS gave `.filter-drawer { position:fixed; inset:0; z-index:30; display:flex }` and hid only `[hidden]`. The drawer was visible from first paint and covered the viewport; the close handler also relied on class state that could not hide it.
- **Fix observed:** `9b4078e` renders `<aside class="filter-drawer" ... hidden>` containing `.drawer-backdrop` + `.drawer-panel`, and updates open/close state + focus trap. Browser QA drawer tests pass on `b23a369` at 320/375/390/768/820px.

### F3 — MAJOR (current HEAD `b23a369`): MCP recipe filter/URL parameter is dropped

- **Files:**
  - `site/results_io.js:15-24` — `ALLOWED.board` lacks `recipe`.
  - `site/results_io.js:106-181` — `normalizeParam()` has no `recipe` branch; default returns `undefined`.
  - `site/results_board.js:1189` reads `params.recipe`; `:1357` emits `paramsOut.recipe`; `:1367` builds the recipe chip; `:1793` handles the recipe control; all are unreachable through the router.
- **Reproduced (Node, against built `b23a369` data):**
  - `parseHash('#results/board/mcp?recipe=website', data)` → `{name:'board', id:'mcp', params:{}, canonicalHash:'#results/board/mcp', error:null}`.
  - `buildHash({name:'board', id:'mcp', params:{recipe:'website'}})` → `#results/board/mcp`.
- **Reproduced (Playwright on exported `b23a369`, port 4191):**
  - Loading `#results/board/mcp?recipe=website` immediately canonicalizes to `#results/board/mcp`, route params `{}`, `.recipe-subset` count `0`.
  - Selecting `Website` in the `Recipe / filter` select leaves `location.hash` at `#results/board/mcp`, route params `{}`, subset count `0`, and the select resets to “All 13 recipes”.
  - Consequently the recipe subset table, active recipe chip, clean-tab permanent/copy link for a recipe, and recipe-filtered CSV/JSON export cannot work. The contract requires “recipe filter; calls/bytes units”, website kept separate, and URL-addressable filters.
- **Why tests missed it:** `site/test_results_io.mjs` has no `recipe` case; `site/browser_check.mjs:1249-1268` only checks the all-recipes table contains a website row; it never exercises the recipe filter route/control.
- **Suggested fix:** add `'recipe'` to `ALLOWED.board`, add `case 'recipe': return v.toLowerCase()` (optionally validate against the board study's `tasks` when `study` is given), and add Node roundtrip + browser interaction/export tests.

### F4 — MAJOR (current HEAD `b23a369`): Overview reports “11 models” instead of 3

- **Files:**
  - `site/results_overview.js:542-549,560-564` — if `data.models` exists, scope note replaces the study-derived model-key set with **all** `Object.keys(data.models)` and renders `N models`.
  - `site/build_evidence.py:1426-1460` (`_build_models`) creates a model entry for every variant `modelKey`, including MCP transports and routing approaches.
  - `site/evidence/mcp.json:98` (`"modelKey": "classic"`) and `site/evidence/routing.json:116` (`"modelKey": "no-skill"`) supply those keys; actual `data.models` has 11 entries: 3 real models (`deepseek-1017`, `deepseek-1214`, `gemini-4-neon-high`) + 3 MCP transports (`classic`, `single`, `window2400`) + 5 routing approaches (`no-skill`, `description-proxy`, `all-eight`, `original-router`, `phrase-prototype`).
- **Reproduced (Playwright on exported `b23a369`):** `#results` scope note renders:
  `Scope and coverage: 6 studies · 11 models · 4 evidence types · 31 observation rows · 44 aggregate rows · 2 of 6 studies passed validity checks...`
- **Impact:** public evidence overview makes a false model-count claim; also makes `#results/model/classic` etc. valid “Model profile” routes for non-models. The contract/fixture intent is 3 model keys (`site/test_evidence.py:833`), and README says “See what three models delivered”.
- **Suggested fix:** count actual model profiles (e.g. dedupe `modelKey` only from model studies `rona`/`three-files`/`guides`, or mark model vs method entries in the builder and exclude methods from the “models” count), and label/keep compare keys for MCP/routing separately.

### F5 — MINOR (current HEAD `b23a369`): Profile headline mixes incompatible check units across studies

- **Files:** `site/results_compare.js:1348-1361,1406` (`modelView` accumulates `info.checksPassed`/`info.checksTotal` over every study into a single “Checks passed / total” figure).
- **Evidence:** `#results/model/deepseek-1214` displays `Checks passed / total 180 / 182 (2 failed)` (RONA 4-check functional checks + Three files 5-check static checks + Guides 48-item multiple-choice items summed). Per-study rows in the same profile correctly show separate denominators.
- **Impact:** risks reading as a composite score, while methodology says no composite score/index (`site/results_meta.js:1083,1088`). Raw sum is arithmetically correct, so classify as minor interpretation/UX issue.
- **Suggested fix:** show per-study checks only, or explicitly label the headline as raw check outcomes across mixed units and exclude it from any ranking interpretation.

### F6 — MINOR (current HEAD `b23a369`): Test fixtures diverge from actual evidence and miss F3/F4

- **Files:**
  - `site/test_evidence.py:422-432` fixture defines `followup: {scores: [...]}` while actual `site/evidence/guides.json` uses `followup: {results: [...]}` (rendered by `site/results_meta.js:687-727`); `_validate_guides` (`site/build_evidence.py:576-589`) only checks `observations`/`variants` overlap, not `results`. The builder test asserting `guides["followup"]["scores"][0]["score"]` therefore does not validate the actual followup schema/values.
  - `site/test_evidence.py:496,551` fixture MCP/routing variants pass `model_key=None`, so `site/test_evidence.py:833` asserts `set(models) == {3 real models}` on the fixture while actual `site/evidence/*.json` yields 11 `models` entries — masking F4.
  - `site/test_results_io.mjs` has no `recipe` param roundtrip; `site/browser_check.mjs:1249-1268` does not click/URL-test the MCP recipe filter — masking F3.
- **Suggested fix:** align fixtures with actual evidence schema and add assertions on actual build `models`/guides followup; add recipe route/control/export tests.

### F7 — NIT (current HEAD `b23a369`): Study sheet followup labels use raw model keys; duplicate followup notice

- **Files:** `site/results_meta.js:703-706` uses `vmap[result.modelKey]` where `vmap` is keyed by variant id (`deepseek-1214-guide`, etc.), so rendered followup rows show `deepseek-1214` / `deepseek-1017` instead of `DeepSeek 1214` / `DeepSeek 1017` (confirmed in `#results/study/three-files` and `#results/study/guides` tables). The board resolves labels correctly via its variant loop.
- **Also:** `site/results_board.js:1009` hardcodes `1017 follow-up: 42/44/48 →` immediately before the dynamically derived sequence, producing `1017 follow-up: 42/44/48 → 42/48 → 44/48 → 48/48`.
- Cosmetic only.

## Checks actually run and outputs

### Current HEAD `b23a369` (clean git-archive snapshot in a temporary directory)

| Command | Result |
|---|---|
| `python3 site/build_evidence.py site > <tmp>/w12-final2-build.json` | rc=0 |
| second build + `cmp` | `build deterministic OK` |
| `PYTHONDONTWRITEBYTECODE=1 python3 site/test_evidence.py` | `Ran 16 tests in 0.176s` / `OK` / rc=0 |
| `node site/test_results_core.mjs` | `tests 11 / pass 11 / fail 0` / rc=0 |
| `node site/test_results_io.mjs` | `results_io checks passed: 15` / rc=0 |
| `PYTHONDONTWRITEBYTECODE=1 python3 site/render.py <pinned-vea-core>` (snapshot copy) | rc=0; `sha256 9dec657ff1336399918d15fd406e7ea1195f2a6c3baa5b322b505afd80fe9eee` equals `git show HEAD:site/index.html`; `render deterministic matches HEAD index.html` |
| `python3 site/package.py <pinned-vea-core> <tmp>/w12-final2-export` | rc=0; exactly 12 files (index.html, 3 license/notice, api/mcp.py, api/compact.py, `_vea/{__init__,data,vea_rank,vea_engine,vea_mcp,vea_cases}.py`) |
| `PYTHONDONTWRITEBYTECODE=1 python3 site/test_http.py <tmp>/w12-final2-export` | `HTTP checks passed` / `Compact HTTP checks passed` / rc=0 |
| `PYTHONDONTWRITEBYTECODE=1 python3 site/test_export.py <tmp>/w12-final2-export` | `Export checks passed: 12 files, standalone index.html` / rc=0 |
| `PLAYWRIGHT_NODE_PATH=<playwright-node-modules> python3 site/browser_check.py http://127.0.0.1:4191` (serving export) | `43 passed, 0 failed` / `All browser checks passed` / browser rc=0 |

Additional independent checks on `b23a369`:

- **Source-data cross-check script:** Three files bits/totals vs `evals/v3_3/scores.txt` → 0 mismatches; Guides primary 44/48/40, 47/48/48, 48/48/48 and misses/invalid vs `evals/v3_2/scores.txt` → 0 mismatches; MCP 39 per-recipe values vs `evals/v3_3/traffic.json` → 0 mismatches, derived totals `{classic 80/163694, single 58/161457, window2400 16/143591}`; Planner 13 cases vs `evals/v3_3/results.json` → 0 mismatches, replays 130/blocked 6/skills 48; Routing 5 approaches vs `site/study.json` → 0 mismatches with `exactMatches: null` for no-skill/all-eight; RONA values 32945/108.284/30829/82.674/35179/118.246/20631/17185/108.763 found in `98ea50e:site/app.js`; changes dates match git log (10 entries, 6 `breaksTrend`).
- **Raw/private/secret scan:** build payload and evidence JSON contain no `<!doctype html`, `<html`, `<form`, `<input`, `<script`, `<iframe`, `BEGIN PRIVATE KEY`, `OLLAMA_API_KEY`, `GITHUB_TOKEN`, `api_key`, `session_token`, home paths; guides raw answer batches leak 0; three-files raw output snippets leak 0; all source URLs on allowlist; `site/evidence` contains no secret patterns.
- **Offline/network:** `grep -nE "fetch\(|XMLHttpRequest|WebSocket|EventSource|sendBeacon|import\(" site/results*.js` → no matches; `results.css` has no `url()`/`@import`; browser QA offline guard passed (0 external requests).
- **Playwright targeted fact probe on exported `b23a369`:** RONA exact strings all present (`32,945`, `108.28 s`, `−6.4%`, `82.67 s`, `−23.7%`, `35,179`, `118.25 s`, `37,816`, `+7.5%`, `108.76 s`, `−8.0%`), 4 rows; Three files all totals/`+3 checks (+20 pp)`/`Markdown fence`/`INVALID_TOOL`/`−1 check (−6.7 pp)`/`0 checks (0 pp)` present, no raw HTML elements; Guides primary sequences `44/48→48/48→40/48`, `47/48→48/48→48/48`, `48/48→48/48→48/48`, followup 42/44/48 present, unit 48; Planner 130/13/6/48 + `plan_id` + 13 rows; Routing 5 approaches and N/A fixed methods; Compare shows both models, `−23.7%`, `−8.0%`, denominator, delta; Compare at 390px cards at x=16 and x=201 (two columns side by side), scrollWidth=390; Profile effort `Not reported`; Study sheet RONA has measured date not verified/raw restricted/sources/matrix; Methodology has `20,631 + 17,185 = 37,816`, `+3 checks or +20 percentage points`, `N/A (not Infinity)`, `No Elo`; Changes 10 entries/6 trend breaks; XSS probe injecting `<img src=x onerror=...>` into `DATA.evidence` rendered as text (`xss:0`, `img:0`), no pageerrors.
- **Reproduction probes for F3/F4** are recorded above (MCP recipe route/URL/UI no-op; overview “11 models”).
- **Git:** `git status --short` clean at `b23a369` immediately before this report; `.gitignore:6` ignores pre-existing `site/__pycache__/...pyc`; export directory contains no cache/private files.

### Briefed commit `3e58dd6` (clean archive snapshot in a temporary directory and worktree checks before later commits)

| Check | Result |
|---|---|
| `python3 site/build_evidence.py site` (worktree at start) | rc=0, 257,743 bytes output; second build byte-identical |
| `PYTHONDONTWRITEBYTECODE=1 python3 site/test_evidence.py` | `Ran 16 tests in 0.233s` / `OK` |
| `node site/test_results_core.mjs` | 11 passed, 0 failed |
| `node site/test_results_io.mjs` | 15 checks passed |
| `render.py` in clean `3e58dd6` snapshot | matched committed `site/index.html` sha256 `31c382a00ab99e6176eb02b242ae18399a366fd325842ecfb88e4903d14373d2` |
| `package.py` + `test_http.py` + `test_export.py` | rc=0; 12 files; HTTP/compact/export checks passed |
| Browser QA on clean `3e58dd6` snapshot served on 4189 | **FAIL** — every Results test timed out on `#results-view` (8000ms) because of F1 (`PAGEERROR "use strict" is not a function`); run was stopped after repeated timeouts (exit 143) |
| Drawer inspection on `3e58dd6` | **FAIL** — no `hidden`, no `.drawer-panel` wrapper vs fixed full-screen `.filter-drawer` CSS (F2) |
| Worktree cleanliness at audit start | dirty (`M site/browser_check.mjs`, then `M site/results_board.js`; later commits changed HEAD) — see audit condition note |

## Residuals / untested

- **No live model inference or network evaluation** was run or re-verified; all evidence values were checked against published public source files in this repo (`evals/`, `site/study.json`, old `site/app.js`), not recomputed from restricted raw pages/logs.
- **Browser QA is Chromium-only** (Playwright headless shell). Firefox/WebKit, real mobile devices, screen readers, and print stylesheet rendering were not executed; print CSS and semantic markup were inspected statically only.
- **Briefed commit is superseded:** W12 did not audit intermediate commits `00185d5`/`f5b11b8`/`0dfe50b` beyond diffs; the end-of-audit clean HEAD `b23a369` was fully re-tested. Any later commits after `b23a369` are outside this report.
- **F3/F4 remain open at `b23a369`** and are not caught by the automated suite (F6).
- **F5 mixed-unit profile aggregate** and **F7 followup label duplication/cosmetic wording** are non-blocking but should be triaged.
- `qa/evidence/*.png` (12 screenshots added in `00185d5`) were generated by the browser suite from public pages by the project itself; W12 did not manually content-audit every pixel for sensitive/private information, though export/token scans and offline network guard passed.
- No app/data/tests/contracts were edited by W12; only this `qa/evidence/independent-audit.md` file was added.


## Koreksi akhir setelah audit (HEAD `648f62ad7de334a0104d7fd858c52454c068e50d`)

Audit di atas adalah snapshot `b23a369`; temuan F3–F7 sudah ditangani di commit `648f62a` dan diverifikasi ulang pada branch yang sama. Path absolut lokal dan detail lingkungan privat di laporan ini sudah diganti dengan path relatif/placeholder.

| Temuan | Status di `648f62a` | Perubahan dan bukti |
|---|---|---|
| F3 — MCP recipe filter/URL/export | **FIXED** | `site/results_io.js` mengizinkan dan menormalkan parameter `recipe` (validasi terhadap `study.tasks`), `buildHash`/`parseHash` mempertahankannya; select recipe, subset, chip, permanent link, dan CSV scoped export bekerja. Regresi: `site/test_results_io.mjs` (17 cek) dan browser test `board MCP recipe filter: URL param, control, subset, chip and recipe-scoped export`. |
| F4 — overview “11 models” | **FIXED** | `site/build_evidence.py` menandai entri model asli (`isModel`) dan mengeluarkan `modelOrder` berisi 3 model; overview memakai `modelOrder`/filter model asli sehingga scope menyebut `3 models`; `results_io.js` menolak profil untuk method key (`isModel: false`). Regresi: `site/test_evidence.py` (modelOrder, isModel), `site/test_results_io.mjs` (non-model profile fallback), browser overview `3 models`/tidak `11 models`. |
| F5 — profil mencampur unit cek | **FIXED** | Header `.profile-grid` tidak lagi menjumlahkan `Checks passed / total` lintas unit; rincian per studi tetap terpisah (`8 / 8`, `29 / 30`, `143 / 144` dengan denominator masing-masing). Regresi: browser test `model profile`. |
| F6 — fixture/coverage drift | **FIXED** | Fixture `site/test_evidence.py` memakai skema follow-up aktual (`results`), builder memvalidasi `followup.results` (modelKey dikenal, batas cek), test data aktual memeriksa `modelOrder`, `isModel`, dan nilai follow-up; test IO/browser menutup recipe dan model count. |
| F7 — label follow-up & duplikasi | **FIXED** | `site/results_meta.js` menampilkan label model (`DeepSeek 1214`/`DeepSeek 1017`) dari `data.models`; notice board Guides tidak lagi mengulang `42/44/48 → …`. Regresi: browser test `study sheet follow-up labels use model labels, not raw variant/model keys`. |

### Verifikasi akhir `648f62a`

- `python3 site/render.py <pinned-vea-core>` dua kali: identik, sha256 `2526bc1c837a5c18c1b3e8508bd9fafb22834fff2b026454cbd0fc35a0dc5015`; cocok dengan `site/index.html` yang di-commit.
- `PYTHONDONTWRITEBYTECODE=1 python3 site/test_evidence.py`: 16 tests OK.
- `node site/test_results_core.mjs`: 11 pass, 0 fail.
- `node site/test_results_io.mjs`: 17 checks passed.
- `python3 site/package.py <pinned-vea-core> <tmp>/export`, `test_http.py`, `test_export.py`: PASS (12 files; classic MCP 5 tools, compact 2 tools).
- `PLAYWRIGHT_NODE_PATH=<playwright-node-modules> python3 site/browser_check.py <preview>`: **45 passed, 0 failed**, 12 screenshot di `qa/evidence/`.
- Pemeriksaan tambahan: 8 lebar (320–1440) `#results` tanpa pageerror/overflow; `#results/all` 320px `scrollWidth=320`; scan repo tanpa path absolut lokal di file ter-track.
