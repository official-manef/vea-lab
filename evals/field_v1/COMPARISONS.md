# Field 1 paired comparisons

Use one complete, private [Field 1](README.md) score report. The comparison runs offline
with Python 3.10+ and the standard library. It needs neither a VEA checkout nor provider
access. Run from the Lab root and choose a new private output directory.

```sh
python evals/field_v1/test_compare.py
python evals/field_v1/compare.py ../field-run/report.json ../field-run/analysis
```

Read `comparisons.md` for pass counts, differences, uncertainty, error counts, spend,
correction time and individual task results. Use `comparisons.json` for analysis.
The files contain model IDs and task-level results. Keep both with the private run.
The tests create synthetic data only in memory and temporary directories.

## Input checks

The runner checks the version, graph, task digest, language and batch digest format.
It checks the protocol and model list when supplied. Each of five distinct models
must have all 30 tasks and four named methods with five attempts each. Missing or
duplicate cells, duplicate JSON keys, invalid counts, conflicting metadata, and
inconsistent costs stop the comparison. The report digest uses the same JSON
serialization as the scorer. Keep the manifest, raw outcomes and review records
for audit. A report alone cannot authenticate model identities, reconstruct the
batch digest or establish that attempts were independent.

## Interpretation

- `models[model].vea_minus[baseline]` gives the contrast for that model.
  Each task contributes 100 times the difference in passes divided by five,
  in percentage points. Positive values favor VEA. The mean weights tasks equally.
  A win, loss or tie compares first-pass counts on one task. Errors count as
  non-passes. The separate `failed` count measures technical failures only.
- `interval_95_pp` is a pointwise paired percentile bootstrap interval.
  Each of 20,000 draws samples 30 task indices with replacement in the frozen
  task order, keeping both methods and all five repeats together. The sampler
  resets Python's random seed to 1901 for every contrast so all use the same
  indices. Lower and upper order statistics round outward.
- Manual is the primary baseline. For its five model comparisons,
  `bonferroni_99_pp` uses 0.5% and 99.5% tails for nominal 95% family coverage.
  Plain and bundle are exploratory secondary baselines with pointwise intervals
  only. Additional batches, languages or selected subgroups require a separate
  analysis plan.
- These intervals describe sensitivity to sampling tasks from this small set.
  Related tasks can make them too narrow. Identical observed differences yield
  a zero-width interval even when future outcomes are uncertain. Do not infer
  a general winner, a causal effect of ordering alone, or rendered video quality.
  Replicate on independent, held-out tasks before changing a workflow.

## Cost, errors and time

Each `models[model].arms[method]` has 150 scheduled attempts. Mean seconds and
total USD include unsuccessful attempts. Divide total spend by all first passes
for USD per pass. A zero-pass task still contributes its full charge when known.
For legacy cells without `total_usd`, recover spend only when the scorer supplied
a per-pass cost and a positive pass count. The JSON lists those task IDs in
`recovered_cost_tasks`. Any unrecoverable task makes aggregate spend and cost
per pass unknown. Zero passes across the arm makes cost per pass undefined.

Mean correction minutes weights cell means by delivered outputs, including those
that missed the rubric. With no deliveries this mean is undefined. A missing
measurement on any delivered task makes the entire mean unknown.
`missing_cost_tasks` and `missing_revision_tasks` identify incomplete cells.
Markdown distinguishes unknown values from undefined denominators (N/A).
JSON represents both as null and records counts and missing task IDs to explain why.
