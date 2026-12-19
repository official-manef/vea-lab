# Offline checks for four Field 1 tasks

Run from the Lab root with Python 3.10+ and a private UTF-8 file containing one raw answer. Use the language of the brief. Both languages share the same facts and required field names.

```sh
python -B evals/field_v1/test_verify_output.py
python -B evals/field_v1/verify_output.py captions ../private/answer.srt --language idn
python -B evals/field_v1/verify_output.py form ../private/signup.html --language en
python -B evals/field_v1/verify_output.py funnel ../private/answer.json --language en
python -B evals/field_v1/verify_output.py refunds ../private/ledger.txt --language idn
```

The CLI prints the JSON returned by `verify(task_id, output, language="en")`. Each check has a name, kind and status. A failed format or content check takes precedence. Signals only report static evidence. Read `limitations` even when individual checks pass.

| Exit | Status | Meaning |
| --- | --- | --- |
| 0 | pass | All required facts are machine-checkable and match. Only funnel can reach this state. |
| 1 | fail | Empty answer, malformed required format or a detected contradiction. |
| 2 | CLI error | Invalid arguments or unreadable input. No answer decision. |
| 3 | review | A person must resolve remaining criteria or ambiguous parsing. |

## Scope and manual checks

- **Captions** expects two numbered four-line SRT blocks separated by a blank line. The intervals are 0–2.5 s and 3–5 s with exact comma timestamps. English comes first, allowing terminal punctuation. A distinct second line with letters still requires an Indonesian speaker to check the translation. UTF-8 BOM and common line endings are normalized.
- **Form** uses only Python's HTML parser. It detects surrounding prose, repeated document roots and common linked resources. A required email field with associated label markup is a signal. Check that the name is meaningful and the field actually validates. Review every request path, including CSS, inline scripts and navigation. Test only in a suitable isolated environment with network disabled. Verify keyboard use, focus and layout at 320 CSS pixels, invalid submissions and exactly one local success message after repeated valid submissions. The checker never renders the page or runs its scripts.
- **Funnel** requires a single JSON object with four unique keys and finite numeric values. The checker intersects entrants A–F, eligible A–D and payers A, C, E, Z. Only A and C convert. It compares the exact counts and the decimal fraction 2/4 with `Decimal`. Extra fields, duplicate keys, booleans, strings and percentages fail.
- **Refunds** recomputes the dollar ledger from unique paid and refunded event IDs, skipping pending events. It checks simple lines or table rows starting with P1, P2, R1 or a net label such as “Net receipts” or “Hasil bersih”. Expected signed dollars are +80, +50, −20 and 110. A named refund can show an unsigned magnitude. Decimal point and comma are supported. Review other layouts, currency and sign conventions, R1’s link to P1, repeated rows, the explanation excluding duplicate P1 and pending P3, and agreement between the whole ledger and net. A matching total alone cannot pass.

Keep these diagnostics separate from the three blinded rubric decisions. They never populate review packets, change benchmark scores, invoke a provider or authorize spend. The test strings are synthetic regression fixtures. Recheck the assumptions if the task wording changes.
