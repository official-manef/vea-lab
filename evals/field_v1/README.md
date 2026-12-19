# Field 1 · Which AI workflow should we retest?

**Status** — Study design and offline tools. No Field 1 model runs or scores are included. The [published pilot studies](https://vea.manef.dev/benchmarks.html) used other protocols. Never combine them with this study in a single ranking.

## Study design

Thirty paired briefs in English and Indonesian cover ten fields. The six video briefs test storyboards, editing decisions, motion plans, captions and sound instructions. They do not measure a rendered video. Select one language per experiment. Rubrics and the underlying skill texts are in English. Run a fresh batch to study a second language.

A batch has five distinct, versioned model IDs × 30 tasks × four arms × five repeats. That gives 3,000 attempts, 750 randomized blocks and 600 summary cells. The task, model and repeat define a block. Randomize the block order and the four methods within each block. Each attempt is **one independent text request**.

| Arm | Content before the same task |
| --- | --- |
| plain | No guide |
| manual | One skill selected in advance for the task by the study designer |
| bundle | Alphabetical union of the recipe skills, manual pick and extra reference in one block |
| vea | Verified guides in the stage order of the preselected VEA recipe |

The treatment changes both ordering and context. Each route is selected in advance. This experiment does not test automatic intent detection, multi-turn execution, or the isolated effect of ordering. A manual expert workflow could outperform the single manual skill. [Separate controls](../controls) compare identical guides in two dependency-safe orders where possible.

Protocol `field-1.1` freezes the 30 tasks, bilingual briefs, rubrics and five explicit route corrections. Each route includes its manual reference as a design constraint. That overlap cannot be used as evidence of search quality. The site and the packet use the same planner and store the protocol, reason, stages, plan ID and estimated guide tokens. Changes to tasks require a new digest and protocol review. Keep reports from other task sets separate.

## Freeze the protocol before use

1. Review the public task set and the three checks per task. Resolve ambiguities before freezing. Record both repository SHAs, model revision, provider, sampling settings, reasoning mode, token limits, cache policy, wall timeout, concurrency, tools, seed, language and approved spend cap. Do not change them between arms. Use fresh sessions without tools or shared history.
2. If sponsored, calibrate separately on five representative non-scored examples × five model slots × four methods, one request each. Use actual usage and rates to approve a separate hard cap. Keep calibration and partner examples out of the 3,000. Never send secrets, personal information or partner material to the public kit.
3. Keep the manifest, outputs and review packets outside the repository. Provide reviewers only with review.json. Require all three checks for a first-pass success. Do not treat a provider error as a missing observation or replace it with a retry.
4. Pre-register VEA versus manual as the primary contrast. Show plain and bundle comparisons separately. For each model, report the mean of the 30 task-level differences in first-pass rate. Show the underlying counts, ties, losses and failures. The [comparison tool](COMPARISONS.md) resamples paired tasks with a fixed seed and reports multiplicity-adjusted intervals for the primary contrast. Five repeats are exploratory.
5. Keep independent partner tasks held out. A second reviewer should check disputed cases and a pre-agreed random subset. Reconcile while blinded and document agreement separately. Reviewers can infer an arm from the text. Remove identity clues only under a documented policy.

## Run offline

Use Python 3.10+ and a trusted, reviewed VEA 3.3.0 checkout. The reference core is [d631daa9](https://github.com/rahmanef63/vea/tree/d631daa9f0f5d4dc1aaa4885b62f990d4edef2f1). The runner checks its graph and skill contents. No third-party dependencies, network clients or credentials are required. From the Lab root, replace the five example labels with exact model versions. Use a new private directory.

```sh
python3 evals/field_v1/test_bench.py ../vea
python3 evals/field_v1/bench.py prepare ../field-run ../vea M1 M2 M3 M4 M5 --language en --seed 1901
python3 evals/field_v1/bench.py request ../field-run r0001
```

The contract test uses synthetic fixtures in a temporary directory. Prepare writes manifest.json and jobs.json. For Indonesian use `--language idn`. Request prints one payload. Send only its prompt as the user message via a separately approved adapter, in jobs.json order. This kit never calls a model or authorizes spending. Keep model, batch and job ID as local metadata.

For each job, collect one object in a UTF-8 raw.json array. Use `id`, `model` and `batch` from jobs.json. Add `status` ("ok" or "failed"), `output` (string, nonempty when successful), `seconds` (nonnegative number including preparation and waiting), `usd` (actual nonnegative USD cost including failed charges, or null if unknown). Keep provider usage, cache and token details in a separate private log. Never guess a price. Do not silently truncate a prompt, skip a timeout or substitute a different model. An interrupted, incomplete experiment cannot produce a complete report.

```sh
python3 evals/field_v1/bench.py blind ../field-run ../field-run/raw.json
# Give only review.json to reviewers. Save reconciled decisions in reviewed.json.
python3 evals/field_v1/bench.py score ../field-run ../field-run/raw.json ../field-run/reviewed.json
python3 evals/field_v1/compare.py ../field-run/report.json ../field-run/analysis
python3 evals/field_v1/review_failures.py ../field-run ../field-run/raw.json ../field-run/reviewed.json ../field-run/failures.json
```

Keep private.json with the coordinator. Fill the three booleans in `checks` in the same order as criteria. Record measured `revision_minutes` to correct the submitted work, zero when no correction was needed, or null when unknown. Keep IDs, outputs and task definitions unchanged. Scoring checks the raw batch and output matches. Digests detect accidental mismatches and do not authenticate a provider or reviewer.

## Interpret the report

The replay tool reads the same validated packet and produces a private audit file. It counts failed deliveries separately from rejected drafts. Each case records a model slot, run ID, task, arm, repeat, elapsed seconds, recorded revision minutes and missed criteria numbered 1–3 in rubric order. Inspect those IDs privately. The file omits the submitted text, reviewer comments and model names. It still contains linkable IDs and must stay private.

The [four local checks](VERIFIERS.md) supply diagnostic evidence. Inspect any `checker_error` and any human pass with a machine failure. A diagnostic cannot reverse a decision. For a repeat audit, keep the original inputs, rerun with a fresh destination and compare the resulting JSON, including input and tool digests. No new model request is needed.

Open only report.json in the [optimizer](https://vea.manef.dev/#optimize). It stays in that tab. Clear it after use. The public leaderboard is independent of private imports.

- First-pass count is the number with three true checks out of five scheduled attempts. A technical failure counts as a non-pass. Error counts are shown separately.
- Mean seconds includes all five attempts. Mean correction minutes includes only delivered outputs and is unknown if any required measurement is missing.
- USD per pass is the total known cost of all attempts divided by first passes. No passes or incomplete cost data yields null.
- Compare pass counts first. Use the selected secondary measure to break ties only with complete coverage among passing options. Retain ties otherwise. A shortlist is a hypothesis for a new task, never an automatic provider switch.
- A permissioned public report should include the frozen protocol, de-identified counts, exclusions and limitations. No sponsor gets a ranking guarantee or a publication veto. Do not publish private packets.
