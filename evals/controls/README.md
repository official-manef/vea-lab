# Exploratory studies

## Separate search benchmark

Use a Python build that provides SQLite FTS5. Missing FTS5 stops this comparison. No package installation or model endpoint is required. Use [Core 62c1e9a](https://github.com/rahmanef63/vea/tree/62c1e9ac3f6abcb9c2b65c82680826c7d9690f8e) at `../vea-search` for these two commands. It includes the bilingual query fixtures missing from the Field 1.1 reference checkout. See the [two-checkout instructions](../FIELD-STUDY.md#code-checks-for-a-reviewed-build).

```sh
python3 evals/controls/test_retrieval.py ../vea-search
python3 evals/controls/retrieval.py ../vea-search ../retrieval.json
```

The benchmark compares Python lookup order with SQLite BM25 over the same public guide IDs, aliases, tags, descriptions and cue words. Exclude Memory. BM25 uses unweighted text, Unicode word matching with OR, and skill ID to break ties. The VEA search path can also use direct identifiers, weights and contextual rules. Inspect the returned IDs and missed targets as well as first-place and first-eight counts.

Report each language and split separately. The regression split contains 60 known short queries from development. Another 30 paraphrases were written against the same task list, one per task and 15 per language. They are also public development examples. The preselected target can be one of several valid choices. For instance, a request for narration and sound effects has two valid guides. These numbers cannot establish a general lead, completed-task quality or performance on private user briefs.

## Workflow studies

The two workflow studies reuse the 30 public briefs and criteria. Each has its own protocol and private files. Keep both out of the Field 1 manifest, report and leaderboard. The commands below only process local files. They never submit requests, run an external workflow or authorize spending. Use Python 3.10+ from the Lab root with an existing private output directory and fresh filenames.

## 1. Does guide order matter?

```sh
python -B evals/controls/controls.py order ../vea ../private/order.json --language en
```

Use a trusted VEA 3.3.0 checkout. Select `en` or `idn` per experiment. The generator calls the Field 1 task planner, including custom routes. It flattens each plan, then repeatedly takes the last currently legal guide in the original order. If more than one choice is available this changes the order. A unique topological order goes into `skipped` with its reason. Every pair retains the planner's dependencies and contains identical verified guides with identical delimiters and task text. Both prompts omit stage labels.

Freeze the generated file before collection. Randomize task and repeat blocks and randomize the order of the two arms within each block. Use a single independent text request per prompt with the same model revision, provider, sampling, context and output limits, no tools and no shared history. Send only the value under `prompts.planned` or `prompts.alternate`. Do not truncate. Record actual tokens since tokenization can depend on adjacent text. Review the three criteria blinded and report paired counts, technical failures and the list of excluded tasks. This tests one alternative ordering on eligible tasks. It cannot establish the effect of stage labels or parallel execution.

## 2. Independent workflow comparison

Choose one independent method and freeze both implementations and the common conditions before either run. Use fresh outputs for both workflows. Repeat the study separately for another language or model. The independent method can select its own instructions. Give it the identical brief, tool allowlist, model revision, sampling policy and per-attempt limits. Record all calls and overhead, including retries. An external workflow requiring additional models or tools is outside this comparison.

```sh
python -B evals/controls/controls.py freeze ../private/conditions.json ../private/protocol.json
python -B evals/controls/controls.py compare ../private/protocol.json ../private/vea.json ../private/external.json ../private/comparison.json
```

The private conditions file is a JSON object. Include every field below.

| Fields | Meaning |
| --- | --- |
| `study`, `provider`, `model`, `language` | Unique study ID, provider, exact model revision, en or idn |
| `external_method`, `external_revision`, `vea_revision` | Method name and pinned implementation versions |
| `tools`, `settings` | Sorted unique tool IDs, or an empty list. Use a nonempty settings object covering sampling, reasoning, cache, tool versions and harness rules. |
| `repeats`, `max_calls`, `max_input_tokens`, `max_output_tokens`, `timeout_seconds` | Positive integers. Token and call limits apply to the whole attempt. |
| `max_usd` | Nonnegative USD limit per attempt. Separately enforce a study-wide spending cap before starting. |

Preserve the frozen protocol and its digest independently. Randomize the order of methods within every task and repeat. Keep private provider logs, run identifiers, prices and timestamps. Give reviewers only the brief, criteria and anonymized output. Reconcile disagreements before import.

Each workflow supplies one JSON object containing `batch` and `conditions` copied unchanged from the protocol, `method` (`vea` or the external name), its `revision` and a `rows` array. Include exactly one row per task and repeat, even for failures. Each row contains these fields.

- `task`, `repeat`, `brief_digest` identify the task ID, one-based repeat and its value from `brief_digests`. The digest covers both the frozen brief and criteria.
- `status` is `ok` or `failed`. Include the original `output` string. Successful deliveries require nonempty output and `checks` containing three reviewed booleans in rubric order. Technical failures take null checks and may have empty output.
- `calls`, `input_tokens`, `output_tokens`, `seconds`, `usd` record cumulative usage including failed calls. Calls and tokens are nonnegative integers. Unknown USD is null. Keep missing usage unresolved until documented. A budget violation invalidates the comparison. Never silently drop an attempt.

The importer requires matching conditions and a complete paired grid. Each technical failure or failed criterion is a nonpass. The report retains each matched decision, one-sided passes, ties, counts of technical failures and cost coverage. Any unknown charge leaves that method's total unknown. The checks cannot authenticate provider logs, enforce runtime caps or verify an unknown charge. Report such gaps and audit them separately before drawing conclusions. The result is exploratory and applies only to these workflows under these conditions.

The optional contract suite uses synthetic inputs in temporary storage and reads the trusted checkout for route checks. Run it explicitly with `python -B evals/controls/test_controls.py ../vea`.
