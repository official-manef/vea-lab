# VEA Lab

[Use the planner](https://vea.manef.dev/#planner) · [Combine skills](https://vea.manef.dev/#skills) · [Inspect results](https://vea.manef.dev/#results) · [Set up VEA](https://vea.manef.dev/#setup)

VEA 3.2 includes 48 workflows and 13 example briefs in English and Indonesian. The public planner takes skill IDs and settings. Memory stays local. The [current checks](evals/v3_2) compare CLI and MCP plans, replay 13 examples ten times each and verify six invalid requests. See the [3.0 checks](evals/v3) for the earlier release.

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
