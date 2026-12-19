"""Synthetic contract tests only. No model, network, or published evidence."""
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

if __package__:
    from . import bench, compare
else:
    import bench
    import compare


def fixture():
    tasks = bench.tasks()
    cells = []
    for m in range(5):
        for i, task in enumerate(tasks):
            for arm in bench.ARMS:
                passes = dict(vea=3, manual=(2, 3, 5)[i % 3], plain=0, bundle=3)[arm]
                errors = 5 if arm == "plain" else 0
                cells.append(dict(model=f"fixture-{m}", task=task["id"], arm=arm,
                                  n=5, passed=passes, failed=errors, total_usd=1,
                                  usd_per_pass=1 / passes if passes else None, mean_seconds=2,
                                  mean_revision_minutes=None if errors else 0))
    return dict(version=bench.VERSION, graph=bench.GRAPH, tasks=bench.digest(tasks),
                batch="e"*64, language="idn", cells=cells, protocol="field-1.1",
                models=[f"fixture-{i}" for i in range(5)])


class ComparisonTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.report = fixture()
        cls.result = compare.compare(cls.report)
        cls.model = cls.result["models"]["fixture-0"]

    def test_paired_rates(self):
        self.assertEqual(len(self.result["models"]), 5)
        self.assertEqual(self.result["protocol"], "field-1.1")
        row = self.model["vea_minus"]["manual"]
        self.assertTrue(row["primary"])
        self.assertAlmostEqual(row["mean_delta_pp"], -20/3)
        self.assertEqual([row[k] for k in ("wins", "losses", "ties")], [10, 10, 10])
        self.assertEqual(list(row["task_deltas_pp"].values()), [20, 0, -40]*10)
        lo, hi = row["interval_95_pp"]
        wide_lo, wide_hi = row["bonferroni_99_pp"]
        self.assertLess(wide_lo, lo)
        self.assertLess(hi, wide_hi)
        self.assertLess(lo, row["mean_delta_pp"])
        self.assertLess(row["mean_delta_pp"], hi)
        for baseline, delta in (("plain", 60), ("bundle", 0)):
            row = self.model["vea_minus"][baseline]
            self.assertFalse(row["primary"])
            self.assertIsNone(row["bonferroni_99_pp"])
            self.assertEqual(row["interval_95_pp"], [delta, delta])
            self.assertEqual(row["ties"], 30 if baseline == "bundle" else 0)

    def test_all_errors_and_no_passes(self):
        row = self.model["arms"]["plain"]
        self.assertEqual((row["failed"], row["delivered"], row["passed"]), (150, 0, 0))
        self.assertEqual(row["total_usd"], 30)
        self.assertEqual(row["mean_seconds"], 2)
        self.assertIsNone(row["usd_per_pass"])
        self.assertIsNone(row["mean_revision_minutes"])
        self.assertEqual(row["missing_revision_tasks"], [])

    def test_aggregation_includes_failed_charges_and_weights_deliveries(self):
        cells = [dict(task="a", passed=2, n=5, failed=3, mean_seconds=1,
                      usd_per_pass=2, mean_revision_minutes=7),
                 dict(task="b", passed=0, n=5, failed=0, mean_seconds=4,
                      usd_per_pass=None, total_usd=3, mean_revision_minutes=0),
                 dict(task="c", passed=0, n=5, failed=5, mean_seconds=10,
                      usd_per_pass=None, total_usd=1, mean_revision_minutes=None)]
        data = compare.arm_summary(cells)
        self.assertEqual(data["mean_seconds"], 5)
        self.assertEqual(data["mean_revision_minutes"], 2)
        self.assertEqual(data["total_usd"], 8)
        self.assertEqual(data["usd_per_pass"], 4)
        self.assertEqual(data["recovered_cost_tasks"], ["a"])
        del cells[1]["total_usd"]
        cells[0]["mean_revision_minutes"] = None
        data = compare.arm_summary(cells)
        self.assertIsNone(data["total_usd"])
        self.assertIsNone(data["usd_per_pass"])
        self.assertIsNone(data["mean_revision_minutes"])
        self.assertEqual(data["missing_cost_tasks"], ["b"])
        self.assertEqual(data["missing_revision_tasks"], ["a"])

    def test_partial_coverage_stays_unknown(self):
        # One known task among 30, then one unknown among 30. Preserve measured zero.
        for missing in (29, 1):
            cells = [dict(task=str(i), n=5, passed=1, failed=4, mean_seconds=0,
                          mean_revision_minutes=None if i < missing else 0,
                          usd_per_pass=None if i < missing else 0) for i in range(30)]
            row = compare.arm_summary(cells)
            self.assertEqual(len(row["missing_cost_tasks"]), missing)
            self.assertEqual(len(row["missing_revision_tasks"]), missing)
            self.assertEqual(len(row["recovered_cost_tasks"]), 30 - missing)
            self.assertIsNone(row["mean_revision_minutes"])
            self.assertIsNone(row["total_usd"])
            self.assertIsNone(row["usd_per_pass"])
            known = compare.arm_summary(cells[missing:])
            self.assertEqual(known["total_usd"], 0)
            self.assertEqual(known["mean_revision_minutes"], 0)

    def test_legacy_report_and_shuffled_rows(self):
        # Older cells may omit total_usd. Match by ID even in a different order.
        legacy = {k: v for k, v in self.report.items() if k not in ("models", "protocol")}
        legacy["cells"] = [{k: v for k, v in c.items() if k != "total_usd"}
                           for c in reversed(self.report["cells"])]
        data = compare.compare(legacy)
        model = data["models"]["fixture-0"]
        self.assertEqual(model["vea_minus"], self.model["vea_minus"])
        self.assertEqual(len(model["arms"]["plain"]["missing_cost_tasks"]), 30)
        self.assertIsNone(model["arms"]["plain"]["total_usd"])
        self.assertEqual(model["arms"]["vea"]["total_usd"], 30)
        self.assertIn("unknown", compare.markdown(data))

    def test_metadata_and_grid(self):
        cells = self.report["cells"]
        for key, bad in (("batch", "fake"), ("language", "fr"), ("version", None), ("protocol", ""),
                         ("tasks", "b"*64), ("graph", "a"*64), ("models", ["x"]*5),
                         ("cells", cells[1:]), ("cells", cells[1:]+[cells[-1]])):
            with self.subTest(key=key), self.assertRaises(ValueError):
                compare.validate({**self.report, key: bad})
        with self.assertRaisesRegex(ValueError, "protocol"):
            compare.validate(dict(self.report, protocol="field-0"))

    def test_invalid_cells(self):
        cells = self.report["cells"]
        for patch in (dict(task="unknown"), dict(arm="other"), dict(model="six"),
                      dict(model="bad|name"), dict(batch="0"*64), dict(tasks=None),
                      dict(n=4), dict(n=5.0), dict(passed=-1), dict(passed=True),
                      dict(passed=1), dict(failed=6), dict(mean_seconds=float("nan")),
                      dict(mean_seconds=None), dict(total_usd=-1), dict(usd_per_pass=0),
                      dict(mean_revision_minutes=1), dict(mean_revision_minutes=float("inf"))):
            with self.subTest(patch=patch), self.assertRaises(ValueError):
                compare.validate(dict(self.report, cells=[dict(cells[0], **patch)] + cells[1:]))
        for patch in (dict(total_usd=None), dict(usd_per_pass=None), dict(total_usd=9),
                      dict(usd_per_pass=True), dict(passed=1.5), dict(mean_revision_minutes=-1)):
            with self.subTest(patch=patch), self.assertRaises(ValueError):
                compare.validate_cell(dict(cells[1], **patch), "manual")
        for missing in ("n", "failed", "passed", "mean_revision_minutes", "usd_per_pass", "mean_seconds"):
            with self.subTest(missing=missing), self.assertRaises(ValueError):
                compare.validate_cell({k: v for k, v in cells[1].items() if k != missing}, "manual")

    def test_cli_reproducible_and_private(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            source, out = root / "report.json", root / "out"
            source.write_text(json.dumps(self.report), encoding="utf8")
            subprocess.run([sys.executable, "-B", compare.__file__, source, out],
                           check=True, capture_output=True)
            self.assertEqual(bench.load(out / "comparisons.json"), self.result)
            doc = (out / "comparisons.md").read_text(encoding="utf8")
            self.assertIn("Exploratory only", doc)
            self.assertIn("Bonferroni", doc)
            self.assertIn("N/A", doc)
            self.assertEqual(set(p.name for p in out.iterdir()), {"comparisons.json", "comparisons.md"})
            self.assertEqual(bench.load(source), self.report)
            with self.assertRaises(FileExistsError):
                compare.run(source, out)
            source.write_text('{"cells": [], "cells": []}', encoding="utf8")
            with self.assertRaisesRegex(ValueError, "Duplicate JSON key"):
                compare.run(source, root / "bad")
            self.assertFalse((root / "bad").exists())


if __name__ == "__main__":
    unittest.main()
