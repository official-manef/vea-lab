# VEA 3.1 planner evaluation

Use Python 3.10+ in the Lab root. The [product revision](https://github.com/rahmanef63/vea/tree/dd83eafdd7e305b88d7455f1f16af8484edd79a3) supplies the graph, cases, code and public instructions. Inspect the checkout first.

~~~sh
git clone https://github.com/rahmanef63/vea.git ../vea
git -C ../vea checkout dd83eafdd7e305b88d7455f1f16af8484edd79a3
python3 evals/v3_1/check.py ../vea > /tmp/vea31-results.json
diff -u evals/v3_1/results.json /tmp/vea31-results.json
python3 site/render.py ../vea
git diff --exit-code -- site/index.html
python3 site/package.py ../vea /tmp/vea31
python3 -B site/test_http.py /tmp/vea31
~~~

Deploy the generated directory as a Vercel project. The page ships with offline examples. Only recomputing a plan requires a connection. It sends skill IDs, recipe names and constraints. The public adapter excludes Memory instructions, model calls, arbitrary paths and user state. Keep scheduled research local.

## Scope

We ran the documented CLI command for each of 13 synthetic cases, compared the result to the MCP adapter, checked required skills, dependencies, parallel limits and the silent video exclusions. We replayed each case ten times while alternating graph order. The same engine serves both transports. This tests parity and reproducibility. It cannot establish how much a workflow improves a model answer.

Six invalid cases test Memory, a false consent argument, an unsupported recipe, insufficient budget, a conflict and a missing prerequisite. Each skill also gets an individual planning check. Counts and estimated instruction volume are in [results.json](results.json). No new live model scores, user logs or independent assessments are included.

## UI verification

The optional [browser suite](../../site/browser_check.py) uses Chromium in a disposable Playwright environment. Pass the file URL of the compiled page or the public site as the only argument. It does not add dependencies to VEA or the deployed site.

The original mobile planner section began 1,928 CSS pixels down the page at 375 px width. The new task picker begins around 292 CSS pixels down at the same width. One is a section position and the other a control position. This is a layout observation, not a usability study.

| Concern | Before | Change and check |
|---|---|---|
| First task | An earlier study occupied the first screens | Default to task selection. Keep the study on Results. |
| Mobile controls | Preset buttons were 36 px tall | Use a 44 px minimum control height and a native task selector. |
| Navigation | Expanding steps pushed their explanation offscreen | Put details beside the step and test keyboard activation. |
| Catalog | A grid of source links offered no way to combine skills | Search by exact aliases or fields. Build a plan from checked IDs. |
| Failure | The planner had only precomputed examples | Preserve the example if a recalculation fails and allow retry. |
| Themes | A single palette used repeated raw values | Shared role tokens, a user-controlled dark theme and no looping motion. |

The emulated widths were 320, 375, 768, 820, 1024 and 1366 CSS pixels. These checks do not cover physical devices, every screen reader or field performance.
