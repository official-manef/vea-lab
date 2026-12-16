# VEA LAB — v2 experiment workspace

Local-only lab sibling of the public v1 VEA tree. It was created from `git archive` of v1 `main` (`7e659b3`) as a fresh local repository with **no inherited history, no `.vea-state`, no remote, no push, no deployments, and no scheduler changes**.

The lab keeps v1 research, ops, tools, legacy router/calibration, benchmarks, the 39-source weekly watcher, and attribution for reproducibility. Public documentation is sanitized: no personal host details, private paths, operator/worker instance identifiers, stale repository-visibility claims, or misleading "independent QA" assertions. The QA suite in `qa/` is an internal same-project self-audit, not an independent third-party review.

## What is here

- v1 skills, router, loader, feedback/calibration, watcher, review, eval, packaging, and sanitized docs: [Guide](docs/guide.md) · [Resources](docs/resources.md) · [Changelog](CHANGELOG.md)
- Synthetic v2 comparative experiment: [evals/comparative/](evals/comparative/) — frozen 10-task suite (8 skills + multi + irrelevant); live arms A–D use only the approved DeepSeek 1214 runtime; arm E awaits the parent V2 CLI.
- [`vea.skill`](vea.skill) is retained only because legacy packaging tests require it; the lab does not publish or rebuild public binaries.
- `skills/`, `registry/`, `evals/`, `tools/`, `research/`, `ops/` remain available offline for legacy tests and reproducibility.
- WSL weekly service preservation/repoint checklist: [ops/lab-weekly-setup.md](ops/lab-weekly-setup.md) (single read-only timer, same state directory, no auto-publish, rollback backup).

## Simple usage

Python 3.10+ standard library only; run from the repository root.

```bash
# Validate registry, frozen cases, and skills
python3 vea.py validate --field memory

# Legacy router and verified on-demand skill load
python3 vea.py route --json --stop --answer needs_code_review=yes --answer needs_writing_polish=no
python3 vea.py load --skill code-review

# Offline end-to-end demo
python3 vea.py demo
```

## Comparative experiment (synthetic, frozen)

```bash
# Verify freeze + rubric self-test (no model calls)
python3 evals/comparative/run_comparative.py --mode deterministic

# Show planned calls (A–D = 60 calls; E = 10 calls pending V2 CLI)
python3 evals/comparative/run_comparative.py --mode plan

# Live A–D run (frozen DeepSeek 1214 only, isolated runner, no retries, cap 70)
python3 evals/comparative/run_comparative.py --mode live --arms A,B,C,D --max-calls 70 --concurrency 3
```

See [evals/comparative/results/README.md](evals/comparative/results/README.md) for arm definitions, frozen hashes, and honest limitations.

## Tests

```bash
python3 -m unittest discover -s tools -t . -p "test_*.py"
python3 -m unittest discover -s evals/memory/tests -t .
python3 -m unittest discover -s qa/tests -t .
python3 tools/docs/render_docs.py --check
```

## Boundaries

No secrets, live logs, private data, personal host details, external publication, deployment, or PR creation are included. All evaluation data is synthetic.
