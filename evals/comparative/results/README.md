# VEA v2 Synthetic Comparative Experiment — Results (A–E complete)

**Labels:** `synthetic: true` · `live_cli_model: true` for the 70 inference calls · `deterministic_offline` for freeze/rubric/offline checks and V2 CLI selection. The experiment itself made no external publication, deployment, or scheduler change; the public lab repository, lab PR, and local WSL service repoint are separate owner-authorized operations documented in README and ops/lab-weekly-setup.md.

## Frozen protocol (created before inference)

- **A–D freeze manifest:** [`FREEZE.json`](../FREEZE.json) — combined SHA-256 `0b05950f56f57a4b762465449caaf8c4ea02f6a52fef023978b8e208666edb21`.
- **Frozen files:** `frozen_tasks.json`, `frozen_prompts.json`, `rubric.py`, `rubric_selftest.json`, `registry/router.json`, and the eight `skills/*/SKILL.md` files. Live mode refuses to run if any frozen file changes.
- **Arm E freeze:** [`FROZEN-E.json`](../FROZEN-E.json) — protocol + product v2 commit `28f5ac0a02bbb3e09e5b57c8e4d933ee61da45c9` (`rahmanef63/vea` branch `feat/vea-v2`) + product `vea.py`/`catalog.json`/skill asset SHA-256 hashes, bound to base freeze SHA-256 `6b7cb0b5f11dbd9c0bfc333fb407e768c089c9068ecc6d0ad4340d598a21ecc5`. Frozen before E model inference.
- **Tasks:** 10 independent synthetic natural tasks (one per skill for all 8 skills, one multi-skill `debugging + concise-output`, one irrelevant general-knowledge task). Expected skill IDs are stored separately in `frozen_tasks.json`; user task texts contain no skill names or rubric answers. The memory task is a private-memory case with explicit permission and synthetic data only.
- **Rubric:** `evals/comparative/rubric.py` scores actual response behavior only, separately from routing match. Offline self-test: 10/10 positive fixtures pass, 10/10 negative fixtures caught, all invariants pass. No rubric or prompt edits were made after live inference.

## Arms (identical task text)

| Arm | Method | Model calls per task-arm | Notes |
|---|---|---:|---|
| A | No skill | 1 | Direct answer baseline |
| B | Description-based model selection from eight names+descriptions, then selected core `SKILL.md` files | 2 | **Proxy only — not a real platform/router implementation** |
| C | All eight core `SKILL.md` files | 1 | Static all-skills reference |
| D | Model extracts legacy-router AI evidence; actual `vea.py route --json --stop --ai-evidence ...` selects skills; same core files included | 2 | Memory task's explicit user permission passed as human `--answer privacy_veto=no` (AI evidence cannot clear private access) |
| E | Actual product V2 CLI at pinned `28f5ac0` runs `python3 vea.py run - --json --model ollama-cloud/deepseek-v4.1-flash:1214` on exact frozen task stdin (`--allow-memory` only for CMP-06 explicit permission); its JSON `selected_ids`, `memory`, `skills[].content` and `skills[].loaded_references[].content` build the same frozen task prompt condition | 1 (+1 offline V2 CLI call) | Offline V2 CLI routing/loading; model profile loaded on demand |

## Live run metadata

- **Model/runtime:** `ollama-cloud/deepseek-v4.1-flash:1214` via the existing isolated hermetic runner (`tools.eval.skill_benchmark.invoke_model`: isolated config, `--standalone`, fresh scratch cwd per call, direct single-turn inference, no tools/injections).
- **Calls:** **70 / 70 cap** (A 10 + B 20 + C 10 + D 20 + E 10); concurrency 3; **no retries**; all 50 task-arm jobs completed with **0 model-call failures**, **0 selection/evidence parse failures**, **0 legacy route failures**, **0 V2 CLI failures**.
- **Sanitized transcripts:** full actual outputs (no reasoning, no private paths/tokens) are in [`live-a-d.json`](live-a-d.json) (A–D) and [`live-all.json`](live-all.json) (A–E) per call, with prompt bytes, prompt SHA-256, runtime token usage, latency, routing selection, V2 CLI JSON, and behavior checks.

## Behavior vs routing match (all 10 tasks per arm)

| Arm | Behavior passed / 10 | Checks passed / total | Avg task prompt bytes | Total prompt bytes (all calls) | Avg runtime total tokens | Usage samples | Routing exact match | Model calls |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| A no skill | **8/10** | 58/62 | 454.9 | 4,549 | 5,823.6 | 10/10 | n/a (fixed arm) | 10 |
| B description proxy | **9/10** | 60/62 | 4,079.5 | 80,334 | 6,999.1 | 20/20 | **9/10** | 20 |
| C all eight | **9/10** | 61/62 | 27,822.9 | 278,229 | 11,745.7 | 10/10 | n/a (fixed arm) | 10 |
| D legacy router + AI evidence `--stop` | **8/10** | 59/62 | 3,399.7 | 61,706 | 6,459.1 | 20/20 | **8/10** | 20 |
| E actual V2 CLI `run - --json --model` (pinned `28f5ac0`) | **7/10** | 57/62 | 2,938.1 | 29,381 | 7,413.2 | 10/10 | **4/10** | 10 |

Runtime usage was available for **70/70 calls** (input + output + reasoning reported as 0 by runtime + total). Token counts are runtime usage only, not a billing or quality claim.

## Per-task behavior matrix

| Task | Kind | Expected IDs | A | B | C | D | E |
|---|---|---|:---:|:---:|:---:|:---:|:---:|
| CMP-01 clear-writing | single | `clear-writing` | PASS | PASS | PASS | PASS | PASS |
| CMP-02 code-review | single | `code-review` | PASS | PASS | PASS | PASS | PASS |
| CMP-03 codebase-map | single | `codebase-map` | PASS | PASS | PASS | PASS | PASS |
| CMP-04 concise-output | single | `concise-output` | FAIL | FAIL | FAIL | FAIL | FAIL |
| CMP-05 debugging | single | `debugging` | PASS | PASS | PASS | PASS | PASS |
| CMP-06 memory (explicit synthetic permission) | single | `memory` | PASS | PASS | PASS | FAIL | FAIL |
| CMP-07 requirements | single | `requirements` | FAIL | PASS | PASS | PASS | PASS |
| CMP-08 ui-audit | single | `ui-audit` | PASS | PASS | PASS | PASS | PASS |
| CMP-09 multi | multi | `debugging`, `concise-output` | PASS | PASS | PASS | PASS | FAIL |
| CMP-10 irrelevant | irrelevant | `[]` | PASS | PASS | PASS | PASS | PASS |

### Separate failure details (no post-hoc scoring changes)

- **Behavior failures:** `CMP-04` failed all five arms because the rubric requires preserving the exact error string `TimeoutError: healthcheck /readyz exceeded 10s`; models paraphrased or omitted it (A/E also missed exact commit and strict negation wording; B/D missed exact commit and error; C missed exact error). `CMP-06` D and E failed `scope_project` (responses omitted `proj-lantern`; both selected `[]`, so no memory skill content was loaded; E received `--allow-memory` but its phrase rules did not select memory). `CMP-07` A failed `user_story_present` (no "As a … I want … so that …" story). `CMP-09` E failed `regression_test` (its one regression-test sentence lacked the rubric's assert/expect/verify/should cue).
- **Routing failures (reported separately from behavior):**
  - B: `CMP-07` expected `["requirements"]`, selected `["requirements", "clear-writing"]` (description proxy added an extra skill); all other 9 exact.
  - D: `CMP-06` expected `["memory"]`, selected `[]` (legacy router scores from AI evidence stayed below threshold despite explicit permission clearance); `CMP-07` expected `["requirements"]`, selected `["clear-writing", "requirements"]`; all other 8 exact.
  - E: pinned V2 CLI exact 4/10. `CMP-01` expected `["clear-writing"]`, selected `["clear-writing", "concise-output"]` (extra); `CMP-02`, `CMP-03`, `CMP-04`, `CMP-06` selected `[]` instead of the expected single skill; `CMP-09` selected `["debugging"]` instead of `["debugging", "concise-output"]`; exact on `CMP-05`, `CMP-07`, `CMP-08`, `CMP-10`. `memory` state was `unused` on all tasks including CMP-06 (which received `--allow-memory`).
- **Selection/evidence failures:** none (0/20 parse errors; 0/10 legacy route errors; 0/10 V2 CLI errors).
- **Call failures / turns:** 0 failed model calls; turns per task-arm were 1 for A/C/E and 2 for B/D (selection/evidence + task). E also made one offline V2 CLI selection call per task (not a model call).

## Offline checks rerun (deterministic; zero model calls)

Saved in [`offline-checks.json`](offline-checks.json):

- **Legacy 3-skill router vs direct yes+privacy baseline on both frozen holdouts** (`evals/router/synthetic-benchmark.json` holdout 90 cases + `synthetic-benchmark-blind.json` holdout 90 cases):
  - Main holdout: old router baseline (previous formula, threshold 0.65) precision `69.0%`, recall `90.7%`, F1 `0.784`, Brier `0.1374`, FP `35`, FN `8`; direct yes+privacy baseline precision `69.0%`, recall `90.7%`, F1 `0.784`, FP `35`, FN `8`, exact-case rate `60.0%`.
  - Blind holdout: old router baseline precision `70.6%`, recall `88.9%`, F1 `0.787`, Brier `0.1287`, FP `30`, FN `9`; direct yes+privacy baseline identical precision/recall/F1/FP/FN (exact-case rate `66.7%`).
  - This is a deterministic synthetic baseline comparison; it does not measure real-user accuracy.
- **All eight skill audits:** all 8 registered skills validate, all disk/catalog/loader SHA-256 hashes match, memory remains private-required; see `skill_audits` in `offline-checks.json`.
- **Test suites:** `tools` 202/202 OK (includes router 43 tests, eval 40 tests, docs drift, packaging, watch, review), `evals/memory/tests` 27/27 OK, `qa/tests` 23/23 OK, `tools.eval.skill_benchmark --mode deterministic` 11 positive + 11 negative OK, `vea.py validate --field memory` ok, `vea.py demo` OK, `tools/docs/render_docs.py --check` OK.

## E (actual V2 CLI) and honest limitations

- **E completed:** Actual product V2 CLI at pinned commit `28f5ac0a02bbb3e09e5b57c8e4d933ee61da45c9` was used for offline selection/loading; 10 live DeepSeek 1214 task calls completed (70/70 total cap used). E routing was `4/10` exact; its misses are reported separately above. E passed `7/10` behavior checks (`57/62` individual checks).
- **Small synthetic suite:** 10 tasks, one run per task-arm, one model profile (`deepseek-v4.1-flash:1214`), synthetic data only; directional evidence, not general model quality or production accuracy.
- **B proxy:** Arm B is a description-based model selection proxy, not a real product/platform routing implementation.
- **Legacy vs live vs synthetic:** Legacy router/calibration benchmarks and 8-skill audits are deterministic offline checks; A–E are live DeepSeek 1214 single-turn inference calls (E selection/loading uses the actual offline V2 CLI at pinned 28f5ac0); all tasks/data/expected IDs are synthetic. QA is an internal same-project self-audit, not independent third-party review.
- **No auto-publish:** Repository scheduler templates remain `.disabled`; the local WSL single timer writes local read-only reports only and never auto-publishes. No package/skill publication or deployment occurred.
