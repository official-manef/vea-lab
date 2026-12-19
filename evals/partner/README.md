# Private partner holdout

One independent team tests one recurring, nonpublic brief under four methods. The first-pass rule requires all three frozen checks on the original output. This kit ships blank. Keep every session outside the Lab, Field 1, version control and synchronized folders. Never add these records to the 30 public tasks, a Field 1 report or the public leaderboard.

**Start here.** Use Python 3.10+ and an access-controlled local workspace. From this toolkit directory, set `$run` to a fresh private directory on the coordinator's device. Open JSON files with a local editor. All commands run offline. The toolkit neither invokes models nor sends reports.

```powershell
python -B -m unittest discover -s . -p test_pilot.py
$run = Read-Host "Absolute path of a new private session directory"
python pilot.py init "$run"
# Complete plan.json, then freeze before producing any output.
python pilot.py freeze "$run"
# Follow frozen/schedule.json and fill frozen/intake.json.
python pilot.py blind "$run"
# Return independent, completed review-a.json and review-b.json to blind/.
python pilot.py compare "$run"
# Complete disputed entries in reconcile/decisions.json while blinded.
python pilot.py report "$run"
```

| Method | What the operator supplies before the shared brief |
| --- | --- |
| plain | No guide |
| manual | One relevant skill selected and pinned before the run |
| bundle | The fixed, alphabetically ordered union of the recipe skills, manual pick and extra reference |
| vea | Pinned recipe guides in their prescribed stage order |

Use the **session sheet** to freeze method contents and shared conditions. Record each result in its existing method row in `frozen/intake.json`. Enter `ok` with the original de-identified text, `failed` for an observed timeout or error with an empty output, or `missing` for an unobserved outcome with an empty output. No retries. Record measured elapsed seconds, including preparation and waiting, for every observed attempt. Record actual USD if known, including charged failures. JSON `null` means unknown, and zero means measured zero.

Give each reviewer a read-only copy of `blind/packet.json` and their own rating template alone. For every delivered output, record three JSON booleans on the original, then measure active correction minutes on a disposable copy. Use zero if already acceptable and `null` if unmeasured. Return only the rating file. The coordinator collects the two originals independently. In `reconcile/decisions.json`, the blinded reviewers retain both initial ratings, fill each disputed final rating, and briefly explain the decision. For two valid correction measurements, use their arithmetic mean. If only one was measured, use that value and explain its coverage. If neither was measured, use `null`. Only then should the coordinator run `report`.

`private/scorecard.json` reports per-method checks, first pass, elapsed seconds, correction minutes and actual cost. It shows initial check agreement as a numerator and denominator, plus missing results, missing cost and unmeasured correction counts. A failed attempt counts as a non-pass, a missing attempt has unknown pass status, and every report retains four scheduled attempts. Do not infer a winner from one task.

The [consent and retention sheet](CONSENT.md) describes the separate optional `release` command. The [session sheet](SESSION.md) is a private worksheet. Existing stage directories are write-once through the CLI. If a frozen protocol or completed stage is wrong, retain the original according to its retention policy and document the correction in a new private session. Do not count a replacement as independent evidence.

**Petunjuk singkat.** Koordinator menyiapkan satu tugas rutin privat, membekukan tiga kriteria sebelum menjalankan empat metode, dan mencatat hasil sesuai urutan acak. Dua penilai menerima paket anonim secara terpisah. Selesaikan perbedaan saat identitas metode masih dirahasiakan. Hasil awal hanya untuk tim. Ekspor publik dan sponsor masing-masing memerlukan izin tertulis khusus.
