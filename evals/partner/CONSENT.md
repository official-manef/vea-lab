# Internal use, disclosure and deletion

Copy this sheet to the private session folder. Use role labels and an opaque local permission reference. Keep identity, contact details and any signed records in the team's approved system, separate from the pilot data. No contact details belong in source control or packets.

| Decision | Private record |
| --- | --- |
| Data owner allows this private comparison and the specific operator, reviewers and tool environment | Scope, restriction and local record reference: ______ |
| Storage and retention | Access-controlled location: ______. Deletion owner role: ______. Deadline covering coordinator files, reviewer copies, downloads and backups under team control: ______. |
| Funding or support | Record material support or conflicts privately. Agree on accurate disclosure wording before any release: ______. |
| Public summary | Default **no**. Owner reviewed the permitted fields and explicitly opted in for public release: ______. Date and reference: ______. |
| Sponsor-only summary | Default **no**. Owner authorized a specified sponsor and purpose privately: ______. Date, scope, disclosure, permitted recipients and reference: ______. |

The audience sees the four method labels, four scheduled attempts, each delivery status and each first-pass outcome, plus the one-task limitation. A recipient familiar with the trial may recognize the outcome pattern. Confirm the owner accepts that disclosure. The export excludes task text, checks, outputs, notes, reviewer IDs, costs, times, and permission references. Sponsor access to identifiable records, private packets or a favorable ranking is outside these permissions.

For each authorized audience only, set its entry in `consent.json` to `"approved": true`, its actual `approved_on` date (`YYYY-MM-DD`) and the `private_record_ref` for that specific written permission. An unresolved funding disclosure or de-identification concern pauses release. Run just the authorized command:

```powershell
python pilot.py release "$run" --audience public
python pilot.py release "$run" --audience sponsor
```

Each command generates a local `summary.json` under the chosen audience directory. It does not deliver anything. Before authorized sharing, attach the agreed funding disclosure as appropriate and confirm recipient and permission still match. If permission is declined or withdrawn, record the decision, set approval to false, remove local export copies and stop further distribution. Document any previously shared copy and request deletion where possible. At the deadline the deletion owner removes private records and reviewer copies under the agreed policy and records completion in the team's separate retention log.

**Ringkas.** Hasil privat menjadi pilihan awal. Izin publik dan izin sponsor berdiri sendiri. Simpan bukti izin di tempat terpisah, periksa risiko identifikasi ulang, lalu hapus salinan sesuai tenggat.
