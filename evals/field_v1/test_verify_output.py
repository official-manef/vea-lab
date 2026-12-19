"""Hand-written test strings only. Run with python -B test_verify_output.py."""
import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

from verify_output import VALIDATORS, verify


SRT = """1
00:00:00,000 --> 00:00:02,500
Open the lid
Buka tutupnya

2
00:00:03,000 --> 00:00:05,000
Wait for the light
Tunggu hingga lampunya menyala
"""
HTML = """<!doctype html><html lang="id"><head>
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Lokakarya gratis</title></head><body>
<form id="signup"><label for="mail">Email</label><input id="mail" type="email" required>
<button>Daftar</button><output aria-live="polite"></output></form>
<script>document.querySelector('form').onsubmit = e => {
  e.preventDefault(); document.querySelector('output').textContent = 'Berhasil!';
}</script></body></html>"""
FUNNEL = '{"entered":6,"eligible":4,"converted":2,"rate":0.5}'
LEDGER = """| Event | Type | USD |
|---|---|---:|
| P1 | Paid | +$80.00 |
| P2 | Paid | $50 |
| R1 | Refund P1 | -$20 |
**Net receipts:** $80 + $50 - $20 = $110.00
Excluded the duplicate P1 and pending P3."""
BUKU = """P1 lunas 80
P2 lunas 50
R1 pengembalian P1 sebesar 20
Hasil bersih 110,00 dolar
Tidak dihitung karena P1 terulang dan P3 tertunda."""


class VerifyTests(unittest.TestCase):
    def expect(self, task, answer, status, language="en"):
        result = verify(task, answer, language)
        self.assertEqual(result["status"], status, result)
        self.assertEqual(result, json.loads(json.dumps(result, allow_nan=False)))
        self.assertEqual(result, verify(task, answer, language))
        if status == "review":
            self.assertTrue(result["limitations"])
        return [c["status"] for c in result["checks"]]

    def test_scope(self):
        tasks = json.loads(Path(__file__).with_name("tasks.json").read_text(encoding="utf-8"))
        self.assertLessEqual(set(VALIDATORS), {t["id"] for t in tasks if t["idn"] and t["en"]})
        for task in VALIDATORS:
            self.expect(task, "\t\n", "fail")
        with self.assertRaises(ValueError):
            verify("launch", "x")
        with self.assertRaises(ValueError):
            verify("form", HTML, "fr")

    def test_json(self):
        self.expect("funnel", FUNNEL, "pass")
        self.expect("funnel", FUNNEL.replace("0.5", "5e-1"), "pass", "idn")
        for value in ["50", '"50%"', '"0.5"', "true", "null", "NaN", "Infinity",
                      "0.50000000000000000001", '0.5,"rate":0.5', '0.5,"extra":1']:
            self.expect("funnel", FUNNEL.replace("0.5", value), "fail")
        for bad in ["```json\n" + FUNNEL + "\n```", FUNNEL * 2, FUNNEL.replace("2", "3"), "[]"]:
            self.expect("funnel", bad, "fail")

    def test_srt(self):
        self.expect("captions", "\ufeff" + SRT.replace("\n", "\r\n"), "review", "idn")
        self.expect("captions", SRT.replace("Buka tutupnya", "Tutup pintunya"), "review")
        for old, new in [("02,500", "02.500"), ("03,000", "02,500"), ("\n2\n", "\n3\n"),
                         ("Buka tutupnya", "Open the lid"), ("Wait for the light", "Wait"),
                         ("Buka tutupnya", ""), ("1\n", "```srt\n1\n")]:
            self.expect("captions", SRT.replace(old, new), "fail")

    def test_markup(self):
        self.assertNotIn("review", self.expect("form", HTML, "review", "idn"))
        wrapped = HTML.replace(' for="mail"', "").replace("</label>", "").replace("required>", "required></label>")
        self.assertNotIn("review", self.expect("form", wrapped, "review"))
        for bad in ["```html\n" + HTML + "\n```", HTML + HTML, HTML + " done", "Email",
                    HTML.replace("<script>", '<script src="//example.invalid/a.js">'),
                    HTML.replace("<head>", '<head><link rel="stylesheet" href="a.css">')]:
            self.expect("form", bad, "fail")
        for changed in [HTML.replace("required", ""), HTML.replace('for="mail"', 'for="x"'),
                        HTML.replace("<script>", "<script>fetch('/save');")]:
            self.assertIn("review", self.expect("form", changed, "review"))

    def test_dollars(self):
        for lang, answer in [("en", LEDGER), ("idn", BUKU)]:
            self.assertEqual(self.expect("refunds", answer, "review", lang), ["pass"] * 5)
        for old, new in [("$110.00", "$1100"), ("$110.00", "$110.01"), ("$110.00", "Rp110"),
                         ("$110.00", "110 cents"), ("$110.00", "IDR110"),
                         ("-$20", "+$20"), ("$50", "$80")]:
            self.expect("refunds", LEDGER.replace(old, new), "fail")
        self.expect("refunds", BUKU.replace("110,00", "110,25"), "fail", "idn")
        for unclear in ["$110", "Net receipts: 110", LEDGER + "\nP1 paid 80",
                        BUKU + "\nP3 +30", LEDGER.replace("Refund P1", "Refund P2"),
                        LEDGER.replace("+$80.00", " - 80"), BUKU.replace("110,00 dolar", "JPY110")]:
            self.assertIn("review", self.expect("refunds", unclear, "review"))

    def test_command(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "answer.txt"
            for task, answer, code in [("funnel", FUNNEL, 0), ("form", HTML, 3), ("funnel", "{}", 1)]:
                path.write_text(answer, encoding="utf-8")
                cmd = [sys.executable, "-B", Path(__file__).with_name("verify_output.py"),
                       task, path, "--language", "idn"]
                run = subprocess.run(cmd, capture_output=True)
                self.assertEqual(run.returncode, code, run.stderr)
                self.assertEqual(json.loads(run.stdout), verify(task, answer, "idn"))


if __name__ == "__main__":
    unittest.main()
