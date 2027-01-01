# VEA Lab

[Skill library](https://vea.manef.dev/) · [Prompts](https://vea.manef.dev/prompts) · [Prompt Studio](https://vea.manef.dev/prompt-studio) · [Make files](https://vea.manef.dev/buat) · [Agents](https://vea.manef.dev/agen) · [Leaderboard](https://vea.manef.dev/leaderboard) · [Partner with us](https://vea.manef.dev/pilot)

Compare matched pilot results by task, switch between charts and tables or export a CSV. Each task has its own scale. Choose from 30 English and Indonesian briefs in 10 fields. Copy a brief with its suggested skill IDs or inspect the underlying recipe.

[Field 1](evals/field_v1) is a proposed evaluation with 3,000 trials per language. No Field 1 scores have been measured. The leaderboard shows published pilot results only. Switch between individual checks and files that passed every check.

Follow the [study guide](evals/FIELD-STUDY.md) for the [calibration budget](evals/calibration), [file checks](evals/field_v1/VERIFIERS.md), [paired comparisons](evals/field_v1/COMPARISONS.md), [control studies](evals/controls) and [private partner sessions](evals/partner).

[Combine skills](https://vea.manef.dev/#workflows) · [Inspect results](https://vea.manef.dev/leaderboard) · [Connect VEA](https://vea.manef.dev/guide#connect)

VEA 3.3 includes 49 workflows and 13 example briefs in English and Indonesian. The public MCP planner takes skill IDs and settings. Memory stays local. The [current checks](evals/v3_3) compare CLI and MCP plans, replay 13 examples ten times each and verify six invalid requests. See the [3.0 checks](evals/v3) for the earlier release.

## Study 01 · Eight workflows

Compare how agents choose and use skills. The [interactive results](https://vea.manef.dev/leaderboard) cover ten synthetic tasks across eight workflows, one model and five approaches. To install skills, see [VEA](https://github.com/rahmanef63/vea).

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

## Results

The [leaderboard](https://vea.manef.dev/leaderboard) is built from one structured source per study in
`site/evidence/`. `site/build_evidence.py` validates and aggregates them, and `public_views.leaderboard()`
embeds the result. The page keeps no second copy of a published number in markup. Each study has its own
board. Boards can be compared and exported as CSV.

The RONA pilot is one run per variant (n=1): all four pages passed 4/4 functional checks and exceeded
the 14,000-character limit. Raw pages and logs remain restricted; only the public summary is evidence.
The studies stay separate and are never combined into a composite score.

## How the site is built

| One source | Used for |
| --- | --- |
| `site/shell.py`, `site/shell.css` | Header, menu, footer, fonts, colours and shared controls on every page |
| `PAGES` in `site/discovery.py` | Paths, menu labels, titles, descriptions, sitemap, llms.txt and the routing test |
| `site/catalog.py` | Skills, 13 workflows and 30 prompts, checked against the published plan IDs |
| `site/library/legacy.js` | Where links shared before the planner was removed now lead |
| `site/evidence/` | Every published result |

To add a page, add it to `PAGES`, to both page patterns in `vercel.json` and to `site/brand/captions.json`, then
write its body with `shell.render()`. The build stops if the lists differ. Counts of skills, prompts, sources and
repositories are computed during the build.

### Icons and link previews

Every page exposes Open Graph, X/Twitter and JSON-LD metadata in the initial response. The leaderboard and Prompt Studio remain unindexed. Only the URL path selects a card. Fragment navigation shares the parent page preview.

Edit the mark in `site/vea.svg` or the bilingual card titles in `site/brand/captions.json`. To refresh artwork, run `node site/brand/render.cjs` with local Playwright, Chromium and ImageMagick available. The normal build uses the committed PNGs and standard-library packaging. It derives card URLs from their content and keeps `/vea-lab.png` for earlier readers. Update the editorial modification date in `site/discovery.py` when revising the shared templates.

Build and test offline (Python 3.10+ standard library, Node 18+ only for the JavaScript checks):

```sh
PYTHONDONTWRITEBYTECODE=1 python3 site/test_evidence.py
python3 site/package.py /path/to/vea-7cba853 /tmp/vea-export
python3 -B site/test_provenance.py /path/to/vea-7cba853 /tmp/vea-export
node site/test_library.mjs /tmp/vea-export
node site/test_links.mjs /tmp/vea-export
for name in http make export discovery; do PYTHONDONTWRITEBYTECODE=1 python3 site/test_$name.py /tmp/vea-export; done
```

Build with [VEA core 7cba853](https://github.com/rahmanef63/vea/tree/7cba8538581c78e5283b7a5fe4150ec9550687b6). The site and chat guides use this revision. The Field 1 protocol and published evidence stay on the original guide hashes and costs in `site/published-guides.json` and the separately frozen full `site/published-graph.json`. The build checks the full historical graph digest, the new graph digest and the original plan IDs. No model results are regenerated by this build.

Search for `cerita-kreatif` or `creative storytelling` in the library. The [story guide](https://vea.manef.dev/skills/vea-write-storytelling.md) links to optional Indonesian scenes. For short social video, combine it with `video-script` and `antislop`. Time the first clear problem or action at a natural pace and aim for under 3 seconds. Keep technical terms for specialist audiences.

The experimental Reincarnation guide includes the 2017–2026 award studies, concept exploration and standalone HTML delivery checks. The public guide and chat ZIP link to the bundled files. Prompt Studio links to the same Core revision on GitHub so copied prompts keep their sources. None of the archived benchmarks measure this guide.

The source review CSV keeps the original registry pin and its license separate from the revision
Core audited. `checked_utc` and `default_head_at_check` describe the earlier observation in
`site/library/sources.csv`. They stay empty without a matching record. `last_review_utc` is the
latest recorded VEA review of that source. Each entry in `public_skill_pins` gives the exact commit,
commit day, review day and license evidence for one guide. A skill-specific review takes precedence
over a later review of another revision. `local_memory` flags shared or local sources without adding
a public Memory guide. This build performs no live upstream source checks.

For motion direction use `vea_load` on `/api/mcp` with an explicit `skill` of `video-motion` or `video-product`. Add `"mode":"creative"` for a short cue or `"mode":"guided"` for one card. Keep the original brief local. Omit the mode for the full guide. Static Markdown and the chat archive include both sections.

The public root opens the skill library. The earlier planner application was removed on 2026-12-23. `/planner`
and `/lab` redirect to the root, and `site/library/legacy.js` sends old links such as `/#results/board/rona`
to the matching page. Serve the complete export for QA and production. The repository holds no compiled HTML.

The export includes crawlable English and Indonesian guides, benchmarks, prompts, a partner pilot page, a social
image, robots.txt, sitemap.xml and llms.txt. The API and hash-based views are not in the sitemap.

`/prompts` shows the 30 frozen Field 1 briefs in English and Indonesian with their skills and checks. The briefs have
been prepared for a study that has not run, so the page reports no scores. `/vea-chat.zip` packages the public guides
and their licenses as a custom skill for Claude. `site/chat.py` builds it.

`/buat` shows the file-making skills in Indonesian. `site/make_page.py` runs each example in the pinned core, so the files, totals and requests on the page are real output. Indonesian copy is in `site/make/skills.json`. The build stops if a check has no translation or a preview does not match its example. Refresh previews with `python3 -B site/make/previews.py /path/to/vea`. `MAKE_URL` is the address of the file-making MCP. Leave it empty to show only the local setup.

`/api/make` is that MCP. It runs the `maker` package of the pinned core and stores nothing. The same description always makes the same file, so each link carries its description after the `#`, compressed. The page `/file` sends it to `/api/file`, which makes the file again. Browsers leave the part after the `#` out of page requests, and neither function logs request bodies. Anyone who has a link can open the file. Never change `WORDS` in `site/api/make.py`: existing links depend on it. A core update that changes a rule or a layout also changes the file an old link makes.

`/agen` offers the shared agents of the pinned core in Indonesian. `site/agents_page.py` exports the same text to `/agents/<id>.md`, and both MCP servers return it through `vea_agent`. Projects point to those links, so a deployment with a new core changes every project that uses a link. Example tasks are in `site/agents/tasks.json`. The build stops if an agent has none.

`/leaderboard` shows six archived studies. `/prompt-studio` holds the public guides, 13 host profiles plus the portable
default, and a JSON and SRT syntax check that runs in the browser. Both are marked noindex and kept out of the sitemap.
For browser QA, open the export through a local HTTP server that applies the routes in `vercel.json`.

The skill library, leaderboard and Prompt Studio use `site/source-strip.js`. The two moving rows share one searchable list built from both reviewed registers, including sources that were excluded from adaptation. All reviewed source links remain available with reduced motion. Tests cover the pause control, keyboard focus, filters, guide identities and original results.

[Sources and GitHub profiles](https://vea.manef.dev/#sources) keeps related projects separate
from the reviewed register. Skill credits link to each repository and the revision used by
VEA. Forks also link to their original project. The community Karpathy guide is maintained by
multica-ai. The profile links do not indicate endorsement or adoption.

`site/owner_avatars.json` contains the public GitHub thumbnails for these account names.
Each available image record includes a numeric GitHub account ID, requested pixel size and the unmodified
base64-encoded image from GitHub's avatar service. Verified accounts whose image could not be fetched are explicitly listed in `site/owner_avatar_pending.json` and use a neutral local fallback, not a fabricated portrait. Verify the public repository owner before
refreshing a thumbnail. The website loads these images locally without contacting GitHub.

See `site/evidence/CONTRACT.md` for the data contract.

## Production builds

Use the existing Vercel project `vea-lab` for `vea.manef.dev`. A Git deployment requires
that project to be connected to `official-manef/vea-lab` with production branch `main`
and the repository root as its root directory. The build configuration alone cannot grant
the Vercel GitHub App access or establish the connection.

Run `python3 -B site/vercel_build.py` in a fresh checkout with Git, Python 3.12 and Node.
It fetches the exact public core revision above, renders the site and runs the evidence,
JavaScript, HTTP, export and discovery checks. The static files land in `public/`.
Only the API handlers use the generated `_vea/` library. A dedicated dependency-free uv
workspace under `api/` keeps Python function builds separate from the historical CLI.
Never use the source tree itself as the public output directory.

After a release, verify the production alias, the moving sources at `/`, the original
`/planner#planner/website` link, and both read-only endpoints. GET returns 405 with
`Allow: POST`. A JSON-RPC `tools/list` request returns six tools on `/api/mcp`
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

The historical [Lab registry](registry/sources.json) retains 71 research records, including 35 linked to Memory. The built public library uses the pinned Core registry directly, not this historical snapshot. A change opens a separate local review for each affected workflow. [Weekly setup](ops/lab-weekly-setup.md) runs locally and only reports changes. Review licensing, test evidence and scope before adopting any change. No scheduled publication or model calls.

The legacy CLI, bundle fixtures and [v1 documentation](docs/guide.md) are retained for comparison. [License](LICENSE) · [Attribution](NOTICE)

### Historical v1 artifacts

[Resource list](docs/resources.md) · [Changelog](CHANGELOG.md) · [Legacy test bundle](vea.skill). For new installs use [the current product](https://github.com/rahmanef63/vea).
