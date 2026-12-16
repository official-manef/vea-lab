# VEA Publication Checklist (Historical Pre-Publication Snapshot)

> **Historical note:** This checklist is preserved as a sanitized v1 pre-publication audit draft. Subsequent v1 milestones added active MIT licensing in [`LICENSE`](../LICENSE) and [`NOTICE`](../NOTICE). VEA LAB is a fresh local-only snapshot with no remote configured and makes no public-release claim; no push, PR, deployment, or publication is performed here.

**Status (historical snapshot):** Local-only prototype. Nothing is published or scheduled in this lab.
**Authorization rule:** Every gate below requires **separate explicit approval from the maintainer** before the corresponding action. Completing one gate does not authorize the next. Do not publish, attach a remote, push, open a PR, or activate a scheduler without that approval.

This checklist complements `LICENSE-NOTICE.md`, `registry/config.json`, `docs/evidence-report.md`, `ops/attribution-inventory.md`, and `ops/pr-draft-local.md`.

## Gate 1 — Project License Choice (Requires Maintainer Approval)

- [ ] The maintainer has explicitly chosen the repository's public license and recorded the decision.
- [ ] `LICENSE-NOTICE.md` reflects the approved license status.
- [ ] No license identifier is guessed, implied, or attached before approval.
- [ ] Third-party notice obligations are compatible with the chosen license (see `ops/attribution-inventory.md`).

**Current state:** Active **MIT License** in `LICENSE` and `LICENSE-NOTICE.md` for original work; upstream notices remain in `NOTICE` and per-skill files. No publication is authorized by this historical checklist.

## Gate 2 — Repository Remote and Git Author/Email Verification (Requires Maintainer Approval)

Planned repository name: `{{APPROVED_REPO_OWNER}}/vea` (placeholder; no remote is configured in LAB).

- [ ] The maintainer has explicitly approved the target repository remote (owner/name and URL).
- [ ] The maintainer has explicitly approved the repository-local Git author name and email to use before any push.
- [ ] Set the approved identity locally only after approval, for example:

```bash
git config --local user.name "{{APPROVED_GIT_NAME}}"
git config --local user.email "{{APPROVED_GIT_EMAIL}}"
git config --local --list | grep -E '^user\.'
git remote -v
```

- [ ] Verify the remote and branch before any push:

```bash
git status --short
git branch --show-current
git remote -v
git config --local user.name
git config --local user.email
```

**Never substitute** unrelated personal or organizational accounts as a remote, owner, or author identity. Do not create or attach a guessed remote. If no approved remote exists, stop at this gate.

## Gate 3 — Strip Internal `refs/t3/*` Refs Before Pushing (Requires Maintainer Approval)

Local orchestration checkpoints, if any exist in a working repository, live under internal `refs/t3/*` refs. They must never be published. (LAB has fresh history and no such refs.)

- [ ] Inspect internal refs, if present:

```bash
git for-each-ref --format='%(refname)' refs/t3/
```

- [ ] Never push with `--mirror` or `--all`; push only explicit branch refspecs that the maintainer approved (for example, the approved feature branch and/or `main`).
- [ ] Confirm the push is a dry run first, after remote approval:

```bash
git push --dry-run "{{APPROVED_REMOTE}}" feat/vea-memory:feat/vea-memory
```

- [ ] After the maintainer confirms the remote contains no `refs/t3/*` refs, optionally remove local internal refs (destructive; **do not run without separate authorization**):

```bash
git for-each-ref --format='delete %(refname)' refs/t3/ | git update-ref --stdin
```

- [ ] Verify the remote refs do not include `refs/t3/*`.

**Current state:** LAB has no remote and no `refs/t3/*` refs. This gate is **NOT PASSED** for any future push.

## Gate 4 — Attribution Bundle Verification (Requires Maintainer Approval)

- [ ] `ops/attribution-inventory.md` matches all 14 sources in `registry/locks/memory.lock.json` (`attribution_notices` and adopted techniques).
- [ ] Recall Loom Apache-2.0 NOTICE text is reproduced in the attribution bundle, with the Apache-2.0 license copy and a change statement.
- [ ] `operator-memory-aerovato` BSD-3-Clause copyright notice, conditions, and disclaimer are preserved without implying endorsement.
- [ ] MIT sources retain their copyright and permission notices; CC BY 4.0 papers retain author/title/version/URL credit, license link, and change indication.
- [ ] Reference-only citations (including all-rights-reserved Anthropic documentation) contain no copied or adapted upstream text.
- [ ] All excluded/blocked sources (`blocked_unclear_rights` and `blocked_restrictive`) are absent from `skills/memory/`, any built archive, and any proposed publication bundle.
- [ ] Verification commands pass:

```bash
./bin/vea validate --field memory
python3 -m unittest discover -s tools/package/tests -t . -v
```

**Current state:** Inventory prepared in `ops/attribution-inventory.md`; publication remains **NOT APPROVED**.

## Gate 5 — Evaluation Calibration and Critical-Failure Gate (Requires Maintainer Approval)

Per `registry/config.json:eval_gate`:

- [ ] **2 completed calibration cycles** (`calibration_cycles_required = 2`) with live behavioral model runs, clearly distinguished from deterministic/replay tests.
- [ ] **Zero critical failures** in the candidate arm (`critical_failures_max = 0`).
- [ ] **Zero regressions** (`regressions_max = 0`).
- [ ] Median token reduction of at least **15.0%** (`min_median_token_reduction_pct = 15.0`).
- [ ] Unexplained cost or latency increase no greater than **10.0%** (`max_unexplained_cost_or_latency_increase_pct = 10.0`).
- [ ] Evaluation gate returns `PASS` with explicit live behavioral metadata; never treat a test double or omitted metadata as a live run.

**Current state:** Historical v1 evidence is recorded in `docs/evidence-report.md` (Cycle 3 remains `INCOMPLETE_EXPERIMENTAL`). LAB adds no new memory calibration claims and no publication claim. Package remains `channel: experimental`, `published: false`, `last_adopted: null`.

## Gate 6 — Separate Committable Files from Local State and Build Artifacts

- [ ] Committable files are tracked source, docs, tests, registry, research, QA, and ops files approved by the maintainer.
- [ ] `.vea-state/` is **not** staged or committed (private runtime state, reports, eval traces, and checkpoints).
- [ ] `dist/` is **not** staged or committed (local build outputs).
- [ ] Stage files explicitly and review the staged set before any commit:

```bash
git status --short
git diff --stat
git ls-files --others --exclude-standard
```

- [ ] Confirm `git diff --cached --name-only` contains no `.vea-state/`, no `dist/`, no `.env*`, no credentials, and no raw trial logs.

## Gate 7 — Pre-Publication Verification Summary

- [ ] Static validation passes: `./bin/vea validate --field memory`.
- [ ] Package, installer, and ops tests pass: `python3 -m unittest discover -s tools/package/tests -t . -v`.
- [ ] Full tool and QA suites pass as applicable, with results linked in `docs/evidence-report.md` and the local PR draft `ops/pr-draft-local.md`.
- [ ] Secret/path hygiene scan confirms zero credentials, zero personal host details, and zero workstation-specific home paths in committable files.
- [ ] The maintainer has reviewed the sanitized local PR draft and given explicit approval for any push or PR creation.

---

## Scheduler Activation and Disable/Rollback Commands

**INACTIVE / DO NOT RUN WITHOUT AUTHORIZATION**

All scheduler examples under `ops/systemd/` and `ops/cron/` remain `.disabled`, and `registry/config.json:watch.schedule_active` is `false`. LAB makes no scheduler changes. The commands below are documented only for a future **explicitly authorized, single-host** activation in some repository checkout. Choose **one host** and **one mechanism** (systemd user timer **or** cron), never both and never multiple hosts. Do not run any command in this section without the maintainer's explicit authorization.

### Option A — systemd User Timer (Monday `07:00 Asia/Jakarta`, `Persistent=true`)

**INACTIVE / DO NOT RUN WITHOUT AUTHORIZATION**

Replace `{{VEA_REPO_ROOT}}` and `{{VEA_STATE_DIR}}` with approved concrete values for the chosen host before running. The timer uses `OnCalendar=Mon *-*-* 07:00:00 Asia/Jakarta` and `Persistent=true` (at most one catch-up run).

Activation (authorized single host only):

```bash
mkdir -p "{{VEA_STATE_DIR}}/logs" ~/.config/systemd/user
sed -e "s|{{VEA_REPO_ROOT}}|$VEA_REPO_ROOT|g" -e "s|{{VEA_STATE_DIR}}|$VEA_STATE_DIR|g" ops/systemd/vea-weekly.service.disabled > ~/.config/systemd/user/vea-weekly.service
sed -e "s|{{VEA_REPO_ROOT}}|$VEA_REPO_ROOT|g" -e "s|{{VEA_STATE_DIR}}|$VEA_STATE_DIR|g" ops/systemd/vea-weekly.timer.disabled > ~/.config/systemd/user/vea-weekly.timer
systemctl --user daemon-reload
systemctl --user enable --now vea-weekly.timer
systemctl --user list-timers --all vea-weekly.timer
systemctl --user show vea-weekly.timer --property=NextElapseUSecRealtime,TimersCalendar
```

Disable and rollback:

```bash
systemctl --user disable --now vea-weekly.timer
systemctl --user daemon-reload
rm -f ~/.config/systemd/user/vea-weekly.timer ~/.config/systemd/user/vea-weekly.service
systemctl --user reset-failed vea-weekly.service 2>/dev/null || true
systemctl --user list-timers --all vea-weekly.timer
```

### Option B — User Crontab (Monday `07:00 Asia/Jakarta`, `0 7 * * 1`)

**INACTIVE / DO NOT RUN WITHOUT AUTHORIZATION**

Cron does not replay missed runs while a host is offline. If a Monday run was missed, perform at most one manual catch-up run using `ops/weekly-runbook.md`.

Activation (authorized single host only; back up the existing user crontab first):

```bash
mkdir -p "{{VEA_STATE_DIR}}/logs"
crontab -l > ~/vea-crontab.backup 2>/dev/null || true
sed -e "s|{{VEA_REPO_ROOT}}|$VEA_REPO_ROOT|g" -e "s|{{VEA_STATE_DIR}}|$VEA_STATE_DIR|g" -e 's/^# CRON_TZ=/CRON_TZ=/' -e 's/^# \(0 7 \* \* 1 \)/\1/' ops/cron/vea-weekly.cron.disabled | grep -E '^(CRON_TZ=|0 7 \* \* 1 )' > "{{VEA_STATE_DIR}}/vea-weekly.cron"
(cat ~/vea-crontab.backup "$VEA_STATE_DIR/vea-weekly.cron") | crontab -
crontab -l
```

Disable and rollback (restore the pre-activation crontab backup):

```bash
crontab ~/vea-crontab.backup
crontab -l
```

### Post-Activation Bookkeeping (Only After Authorized Enable or Disable)

- [ ] After an authorized activation, update `registry/config.json:watch.schedule_active` to `true` only as part of that approved change and record the authorization and chosen host.
- [ ] After an authorized disable/rollback, set `registry/config.json:watch.schedule_active` back to `false` and record the rollback.
- [ ] Confirm only one host and one scheduler mechanism are active.
