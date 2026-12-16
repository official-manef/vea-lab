# VEA 3.2 measurements

## Guide diagnostic

| Runtime | No guide | 3.1 | 3.2 |
|---|---:|---:|---:|
| DeepSeek V4.1 Flash 1017 | 44 | 48 | 40 |
| DeepSeek V4.1 Flash 1214 | 47 | 48 | 48 |
| Gemini 4 Neon High | 48 | 48 | 48 |

Each column has 48 possible points per runtime. The [protocol and cases](https://github.com/official-manef/vea-lab/tree/f2322880d5f19b416b033e00e3a17a0c446ca40d/evals/v3_2) were frozen before testing. [Raw answer strings](observations.json) and [per-skill misses](scores.txt) retain the malformed 1017 batch. Six points were lost for internal spaces and two more for lesson planning and SEO. No rescoring. No evidence here that 3.2 improves on 3.1.

These are 72 real model requests across two model families, eight batches of six synthetic questions per condition. The runtime names were ollama-cloud/deepseek-v4.1-flash:1017 and :1214 via OpenCode, and gemini-4-neon-high via agy. Each request used a separate no-tools run with included access. No temperature control, independent human labels or test of finished work. Batching couples errors, the same author prepared guides and questions, and the near-perfect baseline leaves little room to measure improvement. Generation can vary. Runtime token counters include variable cached context and are excluded.

The prior [3.1 checkout](https://github.com/rahmanef63/vea/tree/dd83eafdd7e305b88d7455f1f16af8484edd79a3) and [candidate guide snapshot](https://github.com/rahmanef63/vea/tree/2d835cc49c6afa2a2d6090f70bc7f8ea68a9a6f9) supply only SKILL.md bodies. The final release has the same candidate prompt array. Model-specific addenda and host instructions were outside this test. Use fixture.py as committed, including its literal separators. SHA-256 values of the JSON prompt arrays follow.

~~~text
none f8c745e6c615227b04530c597a21788443b1039102e15c28b56e0976d5fc8254
v31  fd4349c4854fa420014840c11cb4c1abd379cb5b6fe717a53b83978b44d0e96b
v32  1e032a11b1ac174410fc387cb9bb57a8b11b321680358f189bcaf52d12964638
~~~

## Planner

[Calibration](calibration.json) uses frozen [guide token counts](o200k.json). We split UTF-8 text with the [o200k_base pattern](https://github.com/openai/tiktoken/blob/main/tiktoken_ext/openai_public.py) and merged the lowest-ranked adjacent byte pairs, leftmost first, using [ranks](https://openaipublic.blob.core.windows.net/encodings/o200k_base.tiktoken) with SHA-256 446a9538cb6c348e3516120d7c08b09f57c36495e2acfffe59a5bf8b0cfb1a2d. Counts are an offline reference, not observed provider billing. Use the frozen counts to replay the fit without tokenizer dependencies.

Reserve zero-based indices divisible by four in sorted workflow order. Fit the smallest integer rate per thousand bytes covering the other 36 counts plus 2%. The 218 rate reduces mean absolute error from 241.42 to 42.25 on the twelve reserved guides. These English workflows share formatting. Other languages, models and future versions may exceed estimates. Supplementary files retain the previous estimate.

[Budget sweep](budget-results.json) applies both estimators to identical new bodies under 29 budgets per recipe. Of 377 configurations, 329 are feasible when the planner uses measured lengths. The fitted proxy matches the reference skill set in 300, up from 188, and rejects seven feasible plans, down from 47. Neither overshoots in this sweep. This is a sensitivity check on the same catalog, including training examples. It does not validate priorities, probability of success, or plan quality.

[Wire test](wire.json) counts serialized request and response bodies using Python json.dumps defaults and constant request ID 1. Each arm starts with a known example, gets the same stages and reads exactly the same bodies. The compact arm reuses plan_id after the first stage. HTTP framing, retries and provider wrappers are excluded. Full runs save 22 calls and 806 bytes in aggregate. No measured latency or token saving is inferred.

## Replay from this folder

Set PRODUCT to the VEA 3.2 checkout and PREVIOUS to the prior checkout.

~~~sh
python3 fixture.py none "$PRODUCT" | sha256sum
python3 fixture.py prior "$PREVIOUS" | sha256sum
python3 fixture.py prior "$PRODUCT" | sha256sum
python3 fixture.py score observations.json
python3 calibrate.py "$PRODUCT"
python3 budgets.py "$PRODUCT"
python3 check.py "$PRODUCT"
python3 measure.py "$PRODUCT"
~~~

## Separate 1017 follow-up

After the first failure we ran 24 additional requests, rotating the order of 3.1, 3.2 and 3.2 with a guard left by the batch index modulo three. [Answers](followup.json) and [same frozen scoring](followup.txt) show 42/48, 44/48 and 48/48. Add one newline at the end of each 3.2 prompt and then the following sentence sequence to reproduce the guard arm.

> For a batch, check each answer against its item number before sending. Verify the required count and exact output format, including separators. Return only the requested output.

This is a post hoc diagnostic using the same questions, with one sample per batch. The first run still stands. The local 1017 profile carries the reminder once per load. Hosts combining multiple loads should keep one copy at the end. No model switch is triggered.
