# Lab WSL Weekly Service Setup (single read-only timer)

This lab preserves the existing WSL user-level weekly monitor instead of creating a second scheduler or changing its state directory. Host-specific absolute paths live only in the local systemd user unit, never in repository files.

## Existing service contract (preserved)

- **Single timer:** `vea-weekly.timer` triggers `vea-weekly.service`; no cron entry and no duplicate timer.
- **Same state:** `VEA_STATE_DIR=%h/.local/state/vea` (existing `watch-cache.json`, `review-state.json`, reports, and lock remain in place).
- **Read-only upstream checks:** `bin/vea weekly --live --state-dir %h/.local/state/vea` only writes local Markdown/JSON reports and review state outside Git.
- **No auto-publish:** never pushes, opens PRs, publishes packages, adopts upstream changes, or mutates skills.
- **Schedule:** Monday `07:00 Asia/Jakarta` with `Persistent=true` (one catch-up run), timezone `Asia/Jakarta`.
- **Lab checkout:** the timer runs `bin/vea` from the verified Lab `main` checkout (`{{VEA_REPO_ROOT}}`), same arguments and same state directory as before.

## Local user unit (host-specific values; do not commit personal paths)

```ini
# ~/.config/systemd/user/vea-weekly.service
[Unit]
Description=VEA weekly read-only upstream monitor (local reports only, no auto-publish)
After=network-online.target

[Service]
Type=oneshot
WorkingDirectory={{VEA_REPO_ROOT}}
Environment=TZ=Asia/Jakarta
Environment=VEA_STATE_DIR=%h/.local/state/vea
ExecStart={{VEA_REPO_ROOT}}/bin/vea weekly --live --state-dir %h/.local/state/vea
NoNewPrivileges=true
PrivateTmp=true
StandardOutput=journal
StandardError=journal

# ~/.config/systemd/user/vea-weekly.timer
[Unit]
Description=VEA weekly monitor timer (Monday 07:00 Asia/Jakarta, one missed-run catch-up)

[Timer]
OnCalendar=Mon *-*-* 07:00:00 Asia/Jakarta
Persistent=true
AccuracySec=1min
Unit=vea-weekly.service

[Install]
WantedBy=timers.target
```

## Repoint checklist (after Lab `main` is verified)

1. Back up the current local unit to the preserved rollback directory outside Git: `~/.local/state/vea/unit-rollback/`.
2. Replace only the checkout path in `WorkingDirectory=` and `ExecStart=` with the verified Lab `main` checkout; keep the same state directory, timer, and schedule.
3. Reload and verify: `systemctl --user daemon-reload`; `systemctl --user cat vea-weekly.service`; `systemctl --user show vea-weekly.service -p WorkingDirectory,ExecStart,Environment`; `systemctl --user list-timers --all vea-weekly.timer`; confirm only one `vea-weekly.timer`/`.service` pair is enabled.
4. Verify a read-only weekly invocation from the Lab checkout using the existing state directory behavior; confirm reports remain local and `published: false` / `last_adopted: null` are unchanged.
5. Rollback: restore the backed-up unit file from `~/.local/state/vea/unit-rollback/`, run `systemctl --user daemon-reload`, and confirm the timer is active waiting with the previous checkout path.

## Repository scheduler examples

The inactive examples in `ops/systemd/*.disabled` and `ops/cron/*.disabled` remain placeholders for fresh clones and are not enabled by this lab. Do not install a second cron or systemd timer.
