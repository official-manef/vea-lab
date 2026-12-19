"""Offline accounting contract. Fixture costs and token counts have no evidentiary value."""
import json
import sys
import tempfile
import unittest
from pathlib import Path

import calibrate as c

CORE = Path(sys.argv.pop(1)).resolve() if len(sys.argv) > 1 and not sys.argv[1].startswith("-") else None


class CalibrationTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.folder = Path(self.tmp.name) / "packet"

    def prepare(self, count=1, cap="5", reserve="0.1", language="en"):
        data = c.prepare(self.folder, CORE, [f"fixture-{i}" for i in range(count)], cap, reserve, language)
        self.db = c.open_packet(self.folder)
        self.addCleanup(self.db.close)
        return data

    def issue(self):
        with self.db:
            return c.issue(self.db)

    def record(self, req, **changes):
        row = {k:v for k,v in req.items() if k != "prompt"}
        row.update(status="ok", provider_ref=req["id"], input_tokens=100, output_tokens=10,
                   seconds=2.5, usd="0.015")
        row.update(changes)
        with self.db:
            return c.record(self.db, row)

    def test_full_packet_and_forecast(self):
        data = self.prepare(5, language="idn")
        jobs = data["runs"]
        self.assertEqual(len({(j["task"], j["arm"], j["model"]) for j in jobs}), 100)
        self.assertNotIn("memory", data["library"])
        for task in c.samples():
            sets = {arm:data["templates"][task["id"] + "/" + arm] for arm in c.bench.ARMS}
            self.assertTrue(all(t["brief"] == task["idn"] for t in sets.values()))
            self.assertEqual(sets["plain"]["stages"], [])
            self.assertEqual(sets["manual"]["stages"], [[task["manual"]]])
            expected = {s for stage in sets["vea"]["stages"] for s in stage} | {task["manual"], task["extra"]}
            self.assertEqual(sets["bundle"]["stages"], [sorted(expected)])
        target_counts = {}
        for job in jobs:
            req = self.issue()
            self.assertEqual(req["id"], job["id"])
            self.assertEqual(req["prompt"].startswith("Task\n"), job["arm"] == "plain")
            key = job["model"], job["arm"]
            n = target_counts.get(key, 0)
            target_counts[key] = n + 1
            self.record(req, usd="0.03" if n == 0 else "0.01",
                        status="failed" if n == 0 else "ok", note="synthetic fixture")
        result = c.forecast(self.db)
        self.assertEqual(len(result["cells"]), 20)
        self.assertEqual(result["field_3000_peak_budget_usd"], "90")
        for cell in result["cells"]:
            self.assertEqual((cell["projected_usd"], cell["sample_peak_budget_usd"]), ("2.1", "4.5"))
            self.assertEqual((cell["failed_attempts"], cell["projected_input_tokens"]), (1, 15000))
        with self.assertRaisesRegex(ValueError, "Stop calibration"):
            self.issue()

    def test_caps_pending_and_receipts(self):
        self.prepare(cap="0.11")
        req = self.issue()
        with self.assertRaisesRegex(ValueError, "outstanding"):
            self.issue()
        for patch in ({"id":"c999"}, {"model":"wrong"}, {"batch":"bad"}, {"prompt_digest":"bad"},
                      {"output_tokens":True}, {"usd":"-1"}, {"seconds":float("nan")}, {"input_tokens":None}):
            with self.assertRaises(ValueError):
                self.record(req, **patch)
        with self.assertRaises(KeyError):
            with self.db:
                c.record(self.db, {"id":req["id"]})
        status = self.record(req)
        self.assertTrue(any("budget" in r for r in status["stop_reasons"]))
        with self.assertRaises(ValueError):
            self.record(req)
        with self.assertRaisesRegex(ValueError, "budget"):
            self.issue()
        with self.assertRaisesRegex(ValueError, "Incomplete"):
            c.forecast(self.db)

    def test_unknown_charge_retained_and_stops(self):
        self.prepare()
        req = self.issue()
        status = self.record(req, usd=None, input_tokens=None, status="failed", note="No billing or usage receipt")
        self.assertEqual(status["recorded"], 1)
        with self.assertRaisesRegex(ValueError, "unknown"):
            self.issue()

    def test_partial_model_coverage_never_extrapolates(self):
        self.prepare()
        for i in range(20):
            req = self.issue()
            if i == 19:
                self.record(req, usd=None, output_tokens=None, note="usage unavailable")
            else:
                self.record(req)
        report = c.forecast(self.db)
        self.assertIsNone(report["field_3000_peak_budget_usd"])
        self.assertIsNone(report["covered_peak_budget_usd"])
        self.assertEqual(sum(cell["projected_output_tokens"] is None for cell in report["cells"]), 1)

    def test_overrun_reference_reuse_manifest_and_bounds(self):
        for models in ([], ["v1"]*2, list("abcdef"), ["vendor/model:latest"]):
            with self.assertRaises(ValueError):
                c.prepare(self.folder, CORE, models, "5", "0.1")
        self.prepare()
        first = self.issue()
        self.record(first)
        second = self.issue()
        with self.assertRaises(c.sqlite3.IntegrityError):
            self.record(second, provider_ref=first["id"])
        self.record(second, usd="0.2")
        with self.assertRaisesRegex(ValueError, "maximum"):
            self.issue()
        with self.db:
            data = c.verified(self.db)
            data["runs"].pop()
            self.db.execute("UPDATE manifest SET data=?", (json.dumps(data),))
        with self.assertRaisesRegex(ValueError, "changed"):
            self.issue()


if __name__ == "__main__":
    if not CORE:
        sys.exit("Usage: python test_calibrate.py PATH_TO_VEA_3_3_0")
    unittest.main()
