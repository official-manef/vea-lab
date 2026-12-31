# VEA field studies

**Status** — Protocol and tools only. No Field 1 results, paid calibration, partner sign-ups or endorsements are implied. The [published pilots](https://vea.manef.dev/benchmarks.html) used different tasks and conditions.

## Which question are you asking?

| Question | Source | Evidence and limit |
| --- | --- | --- |
| Did a search find a particular guide? | Core tests in `tests/search_queries.json` and `tests/test_search_bilingual.py` | 60 short queries on 30 known tasks plus contextual and negative examples. Keep ambiguous targets visible. Regression cases were seen during development. |
| Was a deliverable ready to use? | [Field 1.1](field_v1/README.md) | One primary endpoint per attempt. Pass all three frozen criteria on the original draft. Record revision minutes separately. |
| How did the output fail? | [Format and content checks](field_v1/VERIFIERS.md) and [replay](field_v1/review_failures.py) | Distinguish rejection, failed delivery and diagnostic disagreement. Never turn an unmeasured criterion into a pass. |
| Is a difference consistent across tasks? | [Paired comparison](field_v1/COMPARISONS.md) | Compare VEA with one manual skill within each model. Report losses, uncertainty and costs alongside wins. |
| Can we afford the design? | [Calibration](calibration/README.md) | Five separate sample tasks × four methods × one to five model slots. Keep this outside scored data. |
| Does it generalize to real work? | [Private pilot](partner/README.md) | A new brief per team, hidden method labels and two independent reviewers with timed corrections. Never train on these cases. |
| Does ordering matter with the same guides? How does another method perform? | [Separate controls](controls/README.md) | Dependency-safe alternate orders and a versioned external comparator. Never merge their results with Field 1. |

## Freeze a study

1. Record the reviewed core and Lab commit SHAs. Field 1.1 expects VEA 3.3.0, the graph and the canonical SHA-256 of the 30 task records pinned in [bench.py](field_v1/bench.py). The same route function feeds Lab and the runner. Changes to the task content, graph, routing or criteria require a new review and protocol version.
2. Have task owners check that the deliverable, three binary criteria and preselected guides match. Record objections before looking at any outcome. Keep this manual selection separate from automatic discovery. The five corrected routes are listed below.
3. Record a single language, model revisions, provider, sampling settings, context and output limits, cache policy, timeouts and seed. Do not change these between arms. An Indonesian batch and an English batch are separate experiments.
4. Document review capacity, permissions and an actual spending limit. Calibration can inform a later decision. No tool in this study guide authorizes a provider call. Keep secrets, private packets, receipts and partner data outside the checkout.
5. For the primary study, block by task, model and repeat. The four arms are brief only, one manual skill, a fixed bundle and a planned sequence. Five models × 30 tasks × four methods × five repeats gives 3,000 attempts. No replacement of failed requests. Five repeats of a task are related observations.
6. Seal the raw outcomes, blind the drafts and reconcile reviews before revealing the methods. Score with the [runner](field_v1/README.md). Keep the proposals, calibration, partner cases, controls and measured pilots separate. Report missing times or costs as unknown.
7. Before release, reconcile totals, replay failures and independently review any human pass flagged by the file checker. Inspect a blinded sample of other decisions. Keep the original decision and the reason for any adjudication. Obtain separate consent for each destination.

### Task owner review

| Task | Why the proposed route changed | What the owner should check |
| --- | --- | --- |
| voice | The brief requires a spoken track and timed sounds | Are voice and effects aligned with the script? |
| cutdown | A vertical edit can hide elements | Are the logo and label safe after the crop? |
| launch-note | Teachers need a clear update | Does the note cover filtered CSV exports, excluded private notes and the desktop requirement? |
| poster | The product is a visual layout | Does the hierarchy preserve legibility and contrast? |
| evidence | The source contains numbers and a causal claim | Are calculations correct and inference appropriately limited? |

### Code checks for a reviewed build

Use two clean Core checkouts. [Field 1.1](field_v1/README.md) uses
[`d631daa9`](https://github.com/rahmanef63/vea/tree/d631daa9f0f5d4dc1aaa4885b62f990d4edef2f1)
at `../vea`. The separate [retrieval comparison](controls/README.md) uses
[`62c1e9a`](https://github.com/rahmanef63/vea/tree/62c1e9ac3f6abcb9c2b65c82680826c7d9690f8e)
at `../vea-search`. Both have the frozen graph. Only the second has the bilingual search fixtures.
Later releases can report the same version with a different graph. Keep the digest check in place.
Run from the Lab root. These commands use synthetic fixtures and supply no model scores.

If `../vea` already points at the Field revision and contains the retrieval commit, create the
second checkout once with `git -C ../vea worktree add --detach ../vea-search 62c1e9ac3f6abcb9c2b65c82680826c7d9690f8e`.

```sh
python3 evals/field_v1/test_bench.py ../vea
python3 evals/field_v1/test_verify_output.py
python3 evals/field_v1/test_compare.py
python3 evals/controls/test_controls.py ../vea
python3 evals/controls/test_retrieval.py ../vea-search
python3 evals/calibration/test_calibrate.py ../vea
python3 evals/partner/test_pilot.py
```

## Disclosure template

Use only verified figures for a completed study. Omit the release if consent or reproducibility is unresolved.

| Include | Required detail |
| --- | --- |
| Scope | Date, study type, owner approval, language, sample origin, exclusions and whether tasks were seen during development |
| Versions | Both commit IDs, model revisions, protocol, graph, task and batch digests, settings, order and seed |
| Evidence | Redacted task counts, scheduled attempts, first-pass totals, individual criteria, technical failures, missing data, ties, losses, time coverage and actual costs |
| Analysis | Predeclared primary contrast, uncertainty intervals, multiplicity adjustment, reviewer agreement and disagreements with automated checks |
| Limits | Narrow task mix, preselected routes, ability to infer a method, repeated tasks and unknown transfer to new work. Video prompts test plans and captions only. |
| Funding | Confirmed credits, in-kind access, paid reviews, conflicts and the sponsor's role. No control over findings. |
| Privacy | Approved aggregate destinations, suppression of small identifiable groups, review date and deletion deadline. No raw inputs, outputs, credentials or private identifiers. |

Avoid universal rank claims. A directional difference in a small sample is a reason to replicate on a new task before changing a workflow.
