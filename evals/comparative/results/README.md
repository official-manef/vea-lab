# VEA v2 Synthetic Comparative Experiment — Results (A–D; E pending)

**Labels:** `synthetic: true` · `live_cli_model: true` for the 60 inference calls · `deterministic_offline` for freeze/rubric/offline checks. No external publication, deployment, PR, or scheduler change was performed.

## Frozen protocol (created before inference)

- **Freeze manifest:** [`FREEZE.json`](../FREEZE.json) — combined SHA-256 `0b05950f56f57a4b762465449caaf8c4ea02f6a52fef023978b8e208666edb21`.
- **Frozen files:** `frozen_tasks.json`, `frozen_prompts.json`, `rubric.py`, `rubric_selftest.json`, `registry/router.json`, and the eight `skills/*/SKILL.md` files. Live mode refuses to run if any frozen file changes.
- **Tasks:** 10 independent synthetic natural tasks (one per skill for all 8 skills, one multi-skill `debugging + concise-output`, one irrelevant general-knowledge task). Expected skill IDs are stored separately in `frozen_tasks.json`; user task texts contain no skill names or rubric answers. The memory task is a private-memory case with explicit permission and synthetic data only.
- **Rubric:** `evals/comparative/rubric.py` scores actual response behavior only, separately from routing match. Offline self-test: 10/10 positive fixtures pass, 10/10 negative fixtures caught, all invariants pass. No rubric or prompt edits were made after live inference.

## Arms (identical task text)

| Arm | Method | Model calls per task-arm | Notes |
|---|---|---:|---|
| A | No skill | 1 | Direct answer baseline |
| B | Description-based model selection from eight names+descriptions, then selected core `SKILL.md` files | 2 | **Proxy only — not a real platform/router implementation** |
| C | All eight core `SKILL.md` files | 1 | Static all-skills reference |
| D | Model extracts legacy-router AI evidence; actual `vea.py route --json --stop --ai-evidence ...` selects skills; same core files included | 2 | Memory task's explicit user permission passed as human `--answer privacy_veto=no` (AI evidence cannot clear private access) |
| E | Parent V2 CLI with same eight skills and on-demand model profile | 1 planned | **PENDING** — V2 CLI not yet delivered; no E calls made; 10-call headroom reserved |

## Live run metadata

- **Model/runtime:** `ollama-cloud/deepseek-v4.1-flash:1214` via the existing isolated hermetic runner (`tools.eval.skill_benchmark.invoke_model`: isolated config, `--standalone`, fresh scratch cwd per call, direct single-turn inference, no tools/injections).
- **Calls:** **60 / 70 cap** (A 10 + B 20 + C 10 + D 20); concurrency 3; **no retries**; all 40 task-arm jobs completed with **0 model-call failures**, **0 selection/evidence parse failures**, **0 legacy route failures**.
- **Sanitized transcripts:** full actual outputs (no reasoning, no private paths/tokens) are in [`live-a-d.json`](live-a-d.json) per call, with prompt bytes, prompt SHA-256, runtime token usage, latency, routing selection, and behavior checks.

## Behavior vs routing match (all 10 tasks per arm)

| Arm | Behavior passed / 10 | Checks passed / total | Avg task prompt bytes | Total prompt bytes (all calls) | Avg runtime total tokens | Usage samples | Routing exact match | Model calls |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| A no skill | **8/10** | 58/62 | 454.9 | 4,549 | 5,823.6 | 10/10 | n/a (fixed arm) | 10 |
| B description proxy | **9/10** | 60/62 | 4,079.5 | 80,334 | 6,999.1 | 20/20 | **9/10** | 20 |
| C all eight | **9/10** | 61/62 | 27,822.9 | 278,229 | 11,745.7 | 10/10 | n/a (fixed arm) | 10 |
| D legacy router + AI evidence `--stop` | **8/10** | 59/62 | 3,399.7 | 61,706 | 6,459.1 | 20/20 | **8/10** | 20 |

Runtime usage was available for **60/60 calls** (input + output + reasoning reported as 0 by runtime + total). Token counts are runtime usage only, not a billing or quality claim.

## Per-task behavior matrix

| Task | Kind | Expected IDs | A | B | C | D |
|---|---|---|:---:|:---:|:---:|:---:|
| CMP-01 clear-writing | single | `clear-writing` | PASS | PASS | PASS | PASS |
| CMP-02 code-review | single | `code-review` | PASS | PASS | PASS | PASS |
| CMP-03 codebase-map | single | `codebase-map` | PASS | PASS | PASS | PASS |
| CMP-04 concise-output | single | `concise-output` | FAIL | FAIL | FAIL | FAIL |
| CMP-05 debugging | single | `debugging` | PASS | PASS | PASS | PASS |
| CMP-06 memory (explicit synthetic permission) | single | `memory` | PASS | PASS | PASS | FAIL |
| CMP-07 requirements | single | `requirements` | FAIL | PASS | PASS | PASS |
| CMP-08 ui-audit | single | `ui-audit` | PASS | PASS | PASS | PASS |
| CMP-09 multi | multi | `debugging`, `concise-output` | PASS | PASS | PASS | PASS |
| CMP-10 irrelevant | irrelevant | `[]` | PASS | PASS | PASS | PASS |

### Separate failure details (no post-hoc scoring changes)

- **Behavior failures:** `CMP-04` failed all four arms because the rubric requires preserving the exact error string `TimeoutError: healthcheck /readyz exceeded 10s`; models paraphrased or omitted it (A also missed exact commit and strict negation wording; B/D missed exact commit and error; C missed exact error). `CMP-06` D failed `scope_project` (the response omitted `proj-lantern`; D's router had selected `[]`, so no skill content was loaded). `CMP-07` A failed `user_story_present` (no "As a … I want … so that …" story).
- **Routing failures (reported separately from behavior):**
  - B: `CMP-07` expected `["requirements"]`, selected `["requirements", "clear-writing"]` (description proxy added an extra skill); all other 9 exact.
  - D: `CMP-06` expected `["memory"]`, selected `[]` (legacy router scores from AI evidence stayed below threshold despite explicit permission clearance); `CMP-07` expected `["requirements"]`, selected `["clear-writing", "requirements"]`; all other 8 exact.
- **Selection/evidence failures:** none (0/20 parse errors; 0/10 legacy route errors).
- **Call failures / turns:** 0 failed model calls; turns per task-arm were 1 for A/C and 2 for B/D (selection/evidence + task); E planned 1.

## Offline checks rerun (deterministic; zero model calls)

Saved in [`offline-checks.json`](offline-checks.json):

- **Legacy 3-skill router vs direct yes+privacy baseline on both frozen holdouts** (`evals/router/synthetic-benchmark.json` holdout 90 cases + `synthetic-benchmark-blind.json` holdout 90 cases):
  - Main holdout: old router baseline (previous formula, threshold 0.65) precision `69.0%`, recall `90.7%`, F1 `0.784`, Brier `0.1374`, FP `35`, FN `8`; direct yes+privacy baseline precision `69.0%`, recall `90.7%`, F1 `0.784`, FP `35`, FN `8`, exact-case rate `60.0%`.
  - Blind holdout: old router baseline precision `70.6%`, recall `88.9%`, F1 `0.787`, Brier `0.1287`, FP `30`, FN `9`; direct yes+privacy baseline identical precision/recall/F1/FP/FN (exact-case rate `66.7%`).
  - This is a deterministic synthetic baseline comparison; it does not measure real-user accuracy.
- **All eight skill audits:** all 8 registered skills validate, all disk/catalog/loader SHA-256 hashes match, memory remains private-required; see `skill_audits` in `offline-checks.json`.
- **Test suites:** `tools` 202/202 OK (includes router 43 tests, eval 40 tests, docs drift, packaging, watch, review), `evals/memory/tests` 27/27 OK, `qa/tests` 23/23 OK, `tools.eval.skill_benchmark --mode deterministic` 11 positive + 11 negative OK, `vea.py validate --field memory` ok, `vea.py demo` OK, `tools/docs/render_docs.py --check` OK.

## E (pending) and honest limitations

- **E pending:** The parent-provided V2 CLI is not yet available. No E model calls were made. The remaining budget is 10 calls (total cap 70); the task prompt template for E is already frozen and uses the same eight skill files with model profile loaded on demand when the actual CLI is supplied.
- **Small synthetic suite:** 10 tasks, one run per task-arm, one model profile (`deepseek-v4.1-flash:1214`), synthetic data only; directional evidence, not general model quality or production accuracy.
- **B proxy:** Arm B is a description-based model selection proxy, not a real product/platform routing implementation.
- **Legacy vs live vs synthetic:** Legacy router/calibration benchmarks and 8-skill audits are deterministic offline checks; A–D are live DeepSeek 1214 single-turn inference calls; all tasks/data/expected IDs are synthetic. QA is an internal same-project self-audit, not independent third-party review.
- **No scheduler/publication:** Scheduler templates remain disabled; no scheduler changes, push, deployment, or external publication occurred.
