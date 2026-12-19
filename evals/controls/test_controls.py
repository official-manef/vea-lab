"""Offline contract tests. Synthetic packets stay in a temporary directory."""
import copy
import sys
import tempfile
import unittest
from pathlib import Path

import controls as ctl


CORE = Path(sys.argv.pop(1)) if __name__ == "__main__" and len(sys.argv) > 1 else None


class Controls(unittest.TestCase):
    def test_unique_and_branching(self):
        self.assertIsNone(ctl.alternate(["a", "b"], {"a": [], "b": ["a"]}))
        self.assertEqual(ctl.alternate(["a", "b", "c"], {"a": [], "b": [], "c": ["a"]}),
                         ["b", "a", "c"])
        with self.assertRaises(ValueError):
            ctl.alternate(["a", "b"], {"a": ["b"], "b": ["a"]})

    def test_real_routes(self):
        self.assertIsNotNone(CORE, "Pass the trusted VEA checkout as the first argument")
        tasks = {t["id"]: t for t in ctl.bench.tasks()}
        for language in ("idn", "en"):
            data = ctl.orders(CORE, language)
            import vea
            catalog = vea.catalog()
            self.assertCountEqual(tasks, [x["task"] for x in data["pairs"] + data["skipped"]])
            for pair in data["pairs"]:
                self.assertNotEqual(pair["planned"], pair["alternate"])
                self.assertCountEqual(pair["planned"], pair["alternate"])
                for arm in ("planned", "alternate"):
                    chunks = []
                    for i, k in enumerate(pair[arm]):
                        self.assertLessEqual(set(pair["dependencies"][k]), set(pair[arm][:i]))
                        chunks.append("Guide\n" + vea.read_verified(catalog[k]))
                    chunks.append("Task\n" + tasks[pair["task"]][language])
                    self.assertEqual("\n\n".join(chunks), pair["prompts"][arm])

    def setUp(self):
        conditions = dict(study="test", language="idn", provider="fixture", model="test-1",
                          tools=[], settings={"purpose": "fixture"}, external_method="test-workflow",
                          external_revision="test-e", vea_revision="test-v", repeats=2, max_calls=1,
                          timeout_seconds=2, max_input_tokens=20, max_output_tokens=10, max_usd=1)
        self.protocol = ctl.freeze(conditions)
        rows = [dict(task=t, repeat=n, brief_digest=d, status="ok", output="synthetic",
                     checks=[True] * 3, calls=1, seconds=1, input_tokens=10, output_tokens=2, usd=0)
                for t, d in self.protocol["brief_digests"].items() for n in (1, 2)]
        self.base = dict(conditions=conditions, batch=self.protocol["batch"], rows=rows,
                         method="vea", revision="test-v")
        self.other = dict(copy.deepcopy(self.base), method="test-workflow", revision="test-e")

    def test_alignment(self):
        self.base["rows"][0].update(status="failed", checks=None, output="", usd=None)
        self.other["rows"][1]["checks"][0] = False
        self.other["rows"].reverse()
        with tempfile.TemporaryDirectory() as td:
            inputs = []
            for name, packet in zip(("protocol", "baseline", "other"), (self.protocol, self.base, self.other)):
                path = Path(td) / (name + ".json")
                ctl.bench.write(path, packet)
                inputs.append(ctl.load(path))
            result = ctl.compare(*inputs)
            self.assertTrue(result["exploratory"])
            self.assertEqual((result["vea_only"], result["external_only"], result["ties"]), (1, 1, 58))
            self.assertEqual(result["vea"]["technical_failures"], 1)
            self.assertIsNone(result["vea"]["total_usd"])
            self.assertEqual(result["external"]["total_usd"], 0)

    def test_reject_mismatches(self):
        for change in ({"model": "different"}, {"tools": ["browser"]}, {"max_calls": 2}):
            packet = copy.deepcopy(self.other)
            packet["conditions"].update(change)
            with self.assertRaises(ValueError):
                ctl.compare(self.protocol, self.base, packet)
        for change in ({"usd": 2}, {"seconds": True}, {"calls": 2}, {"checks": [1, 1, 1]},
                       {"output": ""}, {"repeat": True}, {"repeat": 2}, {"brief_digest": "wrong"}):
            packet = copy.deepcopy(self.other)
            packet["rows"][0].update(change)
            with self.assertRaises(ValueError):
                ctl.compare(self.protocol, self.base, packet)
        self.other["rows"].pop()
        with self.assertRaises(ValueError):
            ctl.compare(self.protocol, self.base, self.other)


if __name__ == "__main__":
    unittest.main()
