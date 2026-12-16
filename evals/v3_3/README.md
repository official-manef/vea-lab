# VEA 3.3 · Delivered files and tool calls

## What the models returned

We [froze the prompts and scorer](https://github.com/official-manef/vea-lab/tree/9e3d0a16dd9c692735e6c24bb3244b1fdd79d3fb/evals/v3_3) before any inference. Each model returned a short HTML form, a JSON funnel calculation and timed subtitles once per condition. Each output earned up to five points.

| Model | Plain | Guide | Change |
|---|---:|---:|---|
| DeepSeek V4.1 Flash 1017 | 11 | 14 | The guide fixed cohort counts. A Markdown fence cost one point on HTML. |
| DeepSeek V4.1 Flash 1214 | 15 | 14 | HTML was fenced in the guide arm. |
| Gemini 4 Neon High | 15 | 15 | All static checks passed both times. |

[Protocol](protocol.md) · [Briefs](tasks.json) · [Raw answers](outputs.json) · [Individual checks](scores.txt) · [Scorer](score.py)

In the funnel case only six identities entered. Four had a full observation window, two of those purchased, two exited and two more had incomplete windows. DeepSeek 1017 initially included a person who had never entered. A format check alone cannot detect that mistake.

OpenCode parsed the leading front matter delimiter as a CLI option in the first six DeepSeek guide invocations. They failed before inference. The [initial log](initial.json) retains empty placeholders. We supplied the same bytes after the end-of-options delimiter and filled only those missing rows. That moved the actual DeepSeek guide calls after their baselines. This differs from the planned order. No malformed model output was replaced. We used the named OpenCode and agy runtimes with tools disabled. No generated file was executed.

A [separate post hoc test](followup.json) repeated the two guided form requests with a newline and the following suffix.

> When a standalone file is requested, return its raw contents only. Do not wrap the file in Markdown fences or add commentary. Check the first and last lines against the requested file format.

Flash 1214 returned plain HTML and passed 5/5. Flash 1017 returned INVALID_TOOL and no usable document. VEA adds this experimental reminder only to the 1214 frontend profile. No causal claim is justified from these two observations.

Only the three named guide bodies were tested. They are unchanged from the pinned release. This does not measure automatic selection or full agent workflows. Static parsing covers some syntax and values. It does not evaluate rendering, aesthetics, keyboard behavior or user outcomes. One synthetic example per format is insufficient to rank models.

## Identical plans across transports

[Full replay](traffic.json) uses 13 known recipes, balanced settings, uncached guides, no discovery and constant request ID 1. The test requires equal plan IDs, ordered stages and exact guide text. Size counts UTF-8 json.dumps request and response bodies. It excludes HTTP framing and client wrappers.

| Method | Calls | Bytes |
|---|---:|---:|
| Classic MCP | 80 | 163,694 |
| Compact, one stage | 58 | 161,457 |
| Compact, 2,400 estimated guide tokens per call | 16 | 143,591 |

This window fits the largest stage in the sample (2,139). Smaller windows can fail on unsplittable stages. Larger reads trade early retrieval for fewer calls. Savings apply to full runs. No provider token, speed or cost saving is assumed.

[Structural replay](results.json) covers the CLI, MCP, 48 workflow IDs, 13 examples and 130 deterministic reruns. Routing formulas and their limitations are in [VEA](https://github.com/rahmanef63/vea/blob/main/docs/logic.md).

## Reproduce from this directory

Use a matching VEA 3.3 checkout for PRODUCT. The scoring step uses saved answers and makes no network calls.

~~~sh
python3 score.py outputs.json
python3 check.py "$PRODUCT"
python3 packets.py "$PRODUCT"
~~~
