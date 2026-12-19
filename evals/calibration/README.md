# Field 1 cost calibration

Use this offline pilot to decide what a separately approved Field 1 run could cost. Five fictional, public briefs cover video planning, web implementation, analytics, education and copy. Each has English and Indonesian versions. Choose one language per packet. The public calibration tasks carry no rubrics, scores or rankings. Keep their outputs outside the Field 1 dataset.

## Packet design

Each exact model revision receives five briefs × four methods × one attempt, for 20 to 100 independent text requests across one to five revisions. Every arm uses the same brief. Plain adds no guide, manual adds a preselected guide, bundle adds the sorted union of recipe guides and two preselected references, and VEA adds the guides in planned stages. The packet uses the Field 1 renderer and the [same pinned VEA graph and verified materials](../field_v1/README.md). Block and arm order are randomized with a reproducible seed. A unique batch ID distinguishes separate packets.

## Operate locally

Use Python 3.10+ and a trusted VEA 3.3.0 checkout. From the Lab root run the following commands. Substitute an unused private directory, your approved immutable provider/model revision IDs, the approved calibration cap in USD and a conservative maximum charge for **one** request including all billable tokens. Only approve a zero maximum for a genuinely zero-charge configuration. Fix the provider, account, exact revision, reasoning, sampling, limits, cache policy, tools and timeout for each slot before any external execution. Use the same settings in every arm and in the corresponding Field 1 forecast. A provider alias needs an immutable revision before use.

```sh
python evals/calibration/test_calibrate.py ../vea
python evals/calibration/calibrate.py prepare ../private-cal ../vea MODEL_REVISION --cap-usd CAP --max-request-usd MAX
python evals/calibration/calibrate.py status ../private-cal
python evals/calibration/calibrate.py request ../private-cal > next.json
```

Set `--language idn` for Indonesian. Prepare writes a private `packet.sqlite3` and submits zero requests. Request reserves the next slot and emits one JSON object to stdout. For a separately authorized manual execution, send only its `prompt` in a fresh session. Keep the emitted file until recording succeeds. The process has no provider client, credentials, retry path or way to enforce an external service's price or token limit. Configure the external spending limits before any such execution.

Collect these fields in a UTF-8 `receipt.json` object. Use genuine provider usage and billed totals, including cached and reasoning charges where applicable. Each provider attempt has one receipt. Keep original billing/usage evidence privately. Avoid saving prompts, outputs or secrets in receipts.

| Field | Source |
| --- | --- |
| `id`, `batch`, `prompt_digest` | Copy from the specific emitted request. |
| `model` | Exact provider-confirmed revision for the attempt, matching the slot. For a pre-response failure, verify the pinned revision from the original dispatch record. |
| `provider_ref` | Unique private reference to this provider request or to the original dispatch log for an error before a provider ID was returned. |
| `status` | `ok` for a delivered response, `failed` for a terminal failure. |
| `input_tokens`, `output_tokens` | Provider-reported nonnegative integer totals or explicit JSON `null` when unavailable. Keep token categories consistent across attempts. |
| `seconds` | Measured nonnegative wall-clock seconds. |
| `usd` | Actual USD charge as a decimal string with up to nine fractional places, or JSON `null` when unknown. Zero requires evidence. |
| `note` | Explain a failure or any unknown counts or charge. |

```sh
python evals/calibration/calibrate.py record ../private-cal receipt.json
python evals/calibration/calibrate.py status ../private-cal
python evals/calibration/calibrate.py forecast ../private-cal > calibration-forecast.json
```

After each record, inspect `stop_reasons` before requesting the next slot. One outstanding attempt blocks all further issuance. If interrupted, reconcile the emitted request and its original receipt before proceeding. An uncertain dispatch must stay pending. An unknown charge or a charge above the reserved maximum stops further issuance. A remaining budget below the per-request maximum also stops issuance. Duplicate, out-of-order or mismatched receipts are rejected. Never replace a failure with another attempt or use an old packet as a new approval.

## Read the forecast

Forecast requires every planned attempt, including failures. Each model/method cell shows five observations, the technical failure count, expected Field 1 tokens and the cost of 150 attempts (30 scored briefs × five repeats). The projected USD uses the sample mean charge. The planning budget uses the largest observed charge in that cell multiplied by 150. A missing charge makes both cost estimates for the affected cell and the aggregate budget unknown. Missing token counts propagate independently. Only five complete model slots with known charges yield a 3,000-attempt budget. With fewer slots, read the subtotal for the calibrated models.

Five examples cover only part of the Field 1 task mix. Longer prompts and responses, changed pricing, cache behavior and failed calls can raise the bill above the sample-peak estimate. Examine failure counts and sensitivity before setting an enforceable provider cap. Stop after calibration. Field 1 needs separate authorization. The tests use synthetic receipts solely to check accounting behavior.
