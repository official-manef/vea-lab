# VEA Lab

[Skill library](https://vea.manef.dev/) · [Leaderboard](https://vea.manef.dev/leaderboard) · [Studio](https://vea.manef.dev/planner#studio) · [Prompt library](https://vea.manef.dev/planner#prompts/Video) · [Workflow optimizer](https://vea.manef.dev/planner#optimize) · [Partner with us](https://vea.manef.dev/pilot)

Compare matched pilot results by task, switch between charts and tables or export a CSV. Each task has its own scale. Choose from 30 English and Indonesian briefs in 10 fields. Copy a brief with its suggested skill IDs or inspect the underlying recipe.

[Field 1](evals/field_v1) is a proposed evaluation with 3,000 trials per language. No Field 1 scores have been measured. The optimizer can read a private report in the current tab. The leaderboard shows published pilot results only. Switch between individual checks and files that passed every check.

Follow the [study guide](evals/FIELD-STUDY.md) for the [calibration budget](evals/calibration), [file checks](evals/field_v1/VERIFIERS.md), [paired comparisons](evals/field_v1/COMPARISONS.md), [control studies](evals/controls) and [private partner sessions](evals/partner).

[Use the planner](https://vea.manef.dev/#planner) · [Combine skills](https://vea.manef.dev/#skills) · [Inspect results](https://vea.manef.dev/#results) · [Set up VEA](https://vea.manef.dev/#setup)

VEA 3.3 includes 48 workflows and 13 example briefs in English and Indonesian. The public planner takes skill IDs and settings. Memory stays local. The [current checks](evals/v3_3) compare CLI and MCP plans, replay 13 examples ten times each and verify six invalid requests. See the [3.0 checks](evals/v3) for the earlier release.

## Study 01 · Eight workflows

Compare how agents choose and use skills. The [interactive results](https://vea.manef.dev/) cover ten synthetic tasks across eight workflows, one model and five approaches. To install skills, see [VEA](https://github.com/rahmanef63/vea).

## What changed after testing

The phrase-based prototype selected the intended set on 4/10 tasks. The description proxy matched 9/10 but required an extra model call. VEA now favors native discovery or explicit skill IDs. Scores for the prototype describe the pinned experiment, not the final CLI or a native client.

| Method | Tasks passed | Exact routing | Mean total tokens per task |
|---|---:|---:|---:|
| No skill | 8/10 | — | 5,824 |
| Description proxy | 9/10 | 9/10 | 13,998 |
| All eight | 9/10 | — | 11,746 |
| Legacy router | 8/10 | 8/10 | 12,918 |
| Phrase prototype | 7/10 | 4/10 | 7,413 |

Totals here sum all runtime calls per task, including selection. The [original table](evals/comparative/results/README.md) averages per call. This sample cannot establish a general winner or cross-model parity.

[Task prompts](evals/comparative/frozen_tasks.json) · [Scoring rules](evals/comparative/rubric.py) · [Sanitized outputs](evals/comparative/results/live-all.json) · [Offline audit](evals/comparative/results/offline-checks.json)

## Results evidence boards

[Results](https://vea.manef.dev/#results) is the entry point for model comparisons. It is built from one
structured source per study in `site/evidence/`, validated and aggregated by `site/build_evidence.py` and
embedded into the standalone `site/index.html` by `site/render.py`. The UI never keeps a second copy of a
published number in markup.

- Overview `#results` answers the supported questions (RONA website time, Three files static checks and
  guide effects, 48 guide checks) and states which answers are not available yet (cost, design quality,
  a cross-task winner).
- Directory `#results/all` lists all six evidence sets: `#results/board/rona`, `three-files`, `guides`,
  `planner`, `mcp`, `routing`. Filters, sort state, search and comparisons are URL-addressable, and the
  board supports copy-link, CSV and JSON export of public filtered fields.
- Profiles and evidence: `#results/model/deepseek-1214`, `#results/study/rona`,
  `#results/compare?study=rona&models=deepseek-1214,gemini-4-neon-high`,
  `#results/methodology`, `#results/changes`.
- Legacy Results anchors (`#results/rona`, `#results/three-files`, `#results/tool-calls`,
  `#results/guides`, `#results/planner`, `#results/model-study`) resolve to the matching board.
- The RONA pilot is one run per variant (n=1): all four pages passed 4/4 functional checks and exceeded
  the 14,000-character limit. Raw pages and logs remain restricted; only the public summary is evidence.
  Three files guide effects, guide multiple-choice checks, planner determinism, MCP transport bytes and
  the older five-approach routing study stay separate and are never combined into a composite score.

### Icons and link previews

All nine HTML pages expose Open Graph, X/Twitter and JSON-LD metadata in the initial response. The planner, leaderboard and prompt studio remain unindexed. Only the URL path selects a card. Fragment navigation shares the parent page preview.

Edit the mark in `site/vea.svg` or the bilingual card titles in `site/brand/captions.json`. To refresh artwork, run `node site/brand/render.cjs` with local Playwright, Chromium and ImageMagick available. Then regenerate the HTML with `site/render.py`. The normal build uses the committed PNGs and standard-library packaging. It derives card URLs from their content and keeps `/vea-lab.png` for earlier readers. Update the editorial modification date in `site/discovery.py` when revising the shared templates.

Build and test evidence/Results offline (Python 3.10+ standard library; Node 18+ only for the JS unit
checks and the optional browser QA):

```sh
python3 site/build_evidence.py site
PYTHONDONTWRITEBYTECODE=1 python3 site/test_evidence.py
node site/test_results_core.mjs
node site/test_results_io.mjs
node site/test_lab.mjs
node site/test_rankings.mjs
node site/test_studio.mjs
python3 site/render.py /path/to/vea-5f6b685
node --check site/app.js
python3 site/package.py /path/to/vea-5f6b685 /tmp/vea-export
PYTHONDONTWRITEBYTECODE=1 python3 site/test_http.py /tmp/vea-export
PYTHONDONTWRITEBYTECODE=1 python3 site/test_export.py /tmp/vea-export
PYTHONDONTWRITEBYTECODE=1 python3 site/test_discovery.py /tmp/vea-export
```

Build with [VEA core 5f6b685](https://github.com/rahmanef63/vea/tree/5f6b685ab19dacf6c80f81760d9cc23b4e5bd40e). The interactive planner and chat guides use this revision. The Field 1 protocol and published evidence stay on the original guide hashes and costs in `site/published-guides.json`. Rendering checks the full historical graph digest, the new graph digest and the original plan IDs. No model results are regenerated by this build.

The public root opens the skill library. The planner from `site/index.html` is served at
`/planner`. Legacy HTML URLs redirect permanently. Shared links such as `/#results/board/rona` and
`/#planner/website` retain their filters and open that application. Serve the complete export
for QA and production. Serving the repository or the source `site/` directory directly shows
the development entry point and omits the generated API library.

The export includes crawlable English and Indonesian guides, benchmarks, a partner pilot page, a social image,
robots.txt, sitemap.xml and llms.txt. Edit discovery.py for shared metadata and guides.
The planner and its introductory HTML share one template. Only the six public HTML URLs
belong in the sitemap. The API and hash-based views are excluded.

`/buat` shows the file-making skills in Indonesian. `site/make_page.py` runs each example in the pinned core, so the files, totals and requests on the page are real output. Indonesian copy is in `site/make/skills.json`. The build stops if a check has no translation or a preview does not match its example. Refresh previews with `python3 -B site/make/previews.py /path/to/vea`. `MAKE_URL` is the address of the file-making MCP. Leave it empty to show only the local setup.

`/api/make` is that MCP. It runs the `maker` package of the pinned core and stores nothing. The same description always makes the same file, so each link carries its description after the `#`, compressed. The page `/file` sends it to `/api/file`, which makes the file again. Browsers leave the part after the `#` out of page requests, and neither function logs request bodies. Anyone who has a link can open the file. Never change `WORDS` in `site/api/make.py`: existing links depend on it. A core update that changes a rule or a layout also changes the file an old link makes.

Two standalone tools are linked from the Lab sidebar. **Overview** opens `/leaderboard` with six archived studies. **Prompt Studio** opens `/prompt-studio` with 47 public guides and 13 host profiles plus the portable default. Both views are marked noindex and kept out of the sitemap. Open the exported files through a local HTTP server that applies the rewrites and redirects in `vercel.json` for browser QA.

The leaderboard, Overview and Prompt Studio use `site/source-strip.js`. The two moving rows share one searchable list built from both reviewed registers, including sources that were excluded from adaptation. All 94 links remain available with reduced motion. Tests cover the pause control, keyboard focus, filters, guide identities and original results.

[Sources and GitHub profiles](https://vea.manef.dev/#sources) keeps related projects separate
from the reviewed register. Skill credits link to each repository and the revision used by
VEA. Forks also link to their original project. The community Karpathy guide is maintained by
multica-ai. The profile links do not indicate endorsement or adoption.

`site/owner_avatars.json` contains the public GitHub thumbnails for these account names.
Each record includes a numeric GitHub account ID, requested pixel size and the unmodified
base64-encoded image from GitHub's avatar service. Verify the public repository owner before
refreshing a thumbnail. The website loads these images locally without contacting GitHub.

Browser QA uses an external Playwright environment (Node) against a local preview of the exported
directory: `python3 site/browser_check.py "$PREVIEW_URL"`. Set `PLAYWRIGHT_NODE_PATH` (or `NODE_PATH`) to a
`node_modules` directory that contains Playwright; no machine-specific paths are embedded in the repo.
See `docs/evidence-ui-contract.md` and `site/evidence/CONTRACT.md` for the module and data contracts.

## Production builds

Use the existing Vercel project `vea-lab` for `vea.manef.dev`. A Git deployment requires
that project to be connected to `official-manef/vea-lab` with production branch `main`
and the repository root as its root directory. The build configuration alone cannot grant
the Vercel GitHub App access or establish the connection.

Run `python3 -B site/vercel_build.py` in a fresh checkout with Git, Python 3.12 and Node.
It fetches the exact public core revision above, renders the site and runs the evidence,
JavaScript, HTTP, export and discovery checks. The 15 static files land in `public/`.
Only the API handlers use the generated `_vea/` library. A dedicated dependency-free uv
workspace under `api/` keeps Python function builds separate from the historical CLI.
Never use the source tree itself as the public output directory.

After a release, verify the production alias, the moving sources at `/`, the original
`/#planner/website` link, and both read-only endpoints. GET returns 405 with
`Allow: POST`. A JSON-RPC `tools/list` request returns five tools on `/api/mcp`
and two on `/api/compact`.

## Reproduce offline checks

Python 3.10+ with the standard library. Run from the repo root.

```sh
python3 evals/comparative/run_comparative.py --mode deterministic
python3 -m unittest discover -s tools -t .
python3 -m unittest discover -s evals/memory/tests -t .
python3 -m unittest discover -s qa/tests -t .
python3 tools/docs/render_docs.py --check
```

The [experiment runner](evals/comparative/) uses separate live and offline modes. Live inference requires the specified runtime. The historical fifth approach requires [product snapshot 28f5ac0](https://github.com/rahmanef63/vea/tree/28f5ac0a02bbb3e09e5b57c8e4d933ee61da45c9). A rerun can yield different answers.

## Source monitoring

The [registry](registry/sources.json) tracks 71 sources, including 35 linked to Memory. A change opens a separate local review for each affected workflow. [Weekly setup](ops/lab-weekly-setup.md) runs locally and only reports changes. Review licensing, test evidence and scope before adopting any change. No scheduled publication or model calls.

The legacy CLI, bundle fixtures and [v1 documentation](docs/guide.md) are retained for comparison. [site/index.html](site/index.html) is compiled from the site sources and a pinned product checkout. [License](LICENSE) · [Attribution](NOTICE)

### Historical v1 artifacts

[Resource list](docs/resources.md) · [Changelog](CHANGELOG.md) · [Legacy test bundle](vea.skill). For new installs use [the current product](https://github.com/rahmanef63/vea).


## Studio

Open /#studio to compose a prompt with one public guide. The chat export contains 47 verified guides and license notices. The interactive prompt omits worked examples by default. JSON and SRT checks validate syntax and layout only. The deterministic planner remains separate.

Copy, download and format checks run in the browser. Online mode uses the visitor's single-use OpenRouter key after an explicit click and a zero-price check. Prompt text is sent to OpenRouter and its selected provider. Free availability, privacy and rate limits can change. Device mode starts a worker on demand and downloads a checksum-pinned WebLLM runtime plus model resources. It needs WebGPU, network access for the initial load and sufficient device memory. Model files may be cached by the browser. No deployment key is required.
