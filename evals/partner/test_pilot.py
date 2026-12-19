"""Synthetic local contract tests. No partner data or provider calls."""
from datetime import date, timedelta
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

import pilot


def save(path, value):
    path.write_text(json.dumps(value), encoding="utf-8")


class PilotTest(unittest.TestCase):
    def setUp(self):
        self.temp = TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.run = Path(self.temp.name) / "synthetic"
        pilot.init(self.run)
        self.plan = {"private_holdout_confirmed": True, "brief": "Synthetic private canary.",
                     "checks": ["Has title?", "Has date?", "Has unit?"],
                     "shared_settings": "Synthetic settings", "guides": dict.fromkeys(pilot.METHODS[1:], "fixture"),
                     "delete_by": str(date.today() + timedelta(days=2))}
        save(self.run / "plan.json", self.plan)

    def intake(self):
        pilot.freeze(self.run)
        path = self.run / "frozen/intake.json"
        raw = pilot.read(path)
        for i, m in enumerate(("plain", "vea")):
            raw[m].update(status="ok", output=f"Fixture {i}", seconds=10, actual_usd=0)
        raw["manual"].update(status="failed", seconds=12)
        raw["bundle"].update(status="missing")
        save(path, raw)
        return path, raw

    def prepare_reviews(self):
        self.intake()
        pilot.blind(self.run)
        key = pilot.read(self.run / "blind/private-key.json")
        packet = pilot.read(self.run / "blind/packet.json")
        self.assertEqual(set(packet), {"brief", "checks", "outputs", "packet_id"})
        self.assertEqual(len(packet["outputs"]), 2)
        self.assertEqual(set(e["method"] for e in key.values()), set(pilot.METHODS))
        for role in ("a", "b"):
            path = self.run / f"blind/review-{role}.json"
            review = pilot.read(path)
            for label in review["ratings"]:
                is_vea = key[label]["method"] == "vea"
                review["ratings"][label] = {"checks": [True, True, role == "b" or not is_vea],
                                            "revision_minutes": 1 if is_vea else None}
            save(path, review)

    def test_full_flow_and_separate_consent(self):
        self.prepare_reviews()
        pilot.compare(self.run)
        path = self.run / "reconcile/decisions.json"
        disputes = pilot.read(path)
        self.assertEqual(len(disputes), 1)
        with self.assertRaises(ValueError):
            pilot.report(self.run)
        self.assertFalse((self.run / "private").exists())
        entry = next(iter(disputes.values()))
        entry.update(final=entry["review_a"], reason="Synthetic reason")
        save(path, disputes)
        pilot.report(self.run)
        score = pilot.read(self.run / "private/scorecard.json")
        self.assertEqual((score["scheduled"], score["delivered"], score["failed"], score["missing"]), (4, 2, 1, 1))
        self.assertEqual((score["checks_agreed_before_resolution"], score["checks_double_reviewed"]), (5, 6))
        self.assertEqual((score["unknown_costs"], score["unknown_correction_times"]), (2, 1))
        self.assertIs(score["methods"]["manual"]["first_pass"], False)
        self.assertIsNone(score["methods"]["bundle"]["first_pass"])
        with self.assertRaises(ValueError):
            pilot.release(self.run, "public")
        consent_path = self.run / "consent.json"
        consent = pilot.read(consent_path)
        for audience in ("sponsor", "public"):
            consent[audience] = {"approved": True, "approved_on": str(date.today()),
                                 "private_record_ref": "SYNTHETIC-REFERENCE"}
            save(consent_path, consent)
            pilot.release(self.run, audience)
            summary = pilot.read(self.run / audience / "summary.json")
            self.assertEqual(summary["audience"], audience)
            self.assertEqual(set(summary), {"scope", "audience", "scheduled", "methods"})
            for method in pilot.METHODS:
                self.assertEqual(set(summary["methods"][method]), {"status", "first_pass"})
            if audience == "sponsor":
                with self.assertRaises(ValueError):
                    pilot.release(self.run, "public")
                self.assertFalse((self.run / "public").exists())

    def test_invalid_or_changed_checks(self):
        path = self.run / "plan.json"
        for checks in (["A", "a", "c"], ["a", "b"]):
            save(path, dict(self.plan, checks=checks))
            with self.assertRaises(ValueError):
                pilot.freeze(self.run)
        save(path, self.plan)
        pilot.freeze(self.run)
        with self.assertRaises(ValueError):
            pilot.freeze(self.run)
        save(self.run / "frozen/protocol.json", dict(self.plan, checks=["a", "b", "c"]))
        with self.assertRaisesRegex(ValueError, "Frozen protocol changed"):
            pilot.blind(self.run)

    def test_invalid_status_observations_and_unknowns(self):
        path, raw = self.intake()
        base = raw["plain"].copy()
        for change in ({"status": None}, {"status": "ok", "output": ""}, {"seconds": True},
                       {"actual_usd": -1}, {"seconds": None}, {"status": "failed"}):
            raw["plain"] = dict(base, **change)
            save(path, raw)
            with self.assertRaises(ValueError):
                pilot.blind(self.run)
            self.assertFalse((self.run / "blind").exists())

    def test_wrong_or_incomplete_reviews(self):
        self.prepare_reviews()
        path = self.run / "blind/review-b.json"
        review = pilot.read(path)
        for bad in (dict(review, packet_id="other"), dict(review, ratings={})):
            save(path, bad)
            with self.assertRaises(ValueError):
                pilot.compare(self.run)
        next(iter(review["ratings"].values()))["checks"] = [True, 1, True]
        save(path, review)
        with self.assertRaises(ValueError):
            pilot.compare(self.run)

    def test_empty_review_packet_and_release_field_validation(self):
        path, raw = self.intake()
        for entry in raw.values():
            entry.update(status="missing", output="", seconds=None, actual_usd=None)
        save(path, raw)
        pilot.blind(self.run)
        pilot.compare(self.run)
        pilot.report(self.run)
        path = self.run / "private/scorecard.json"
        score = pilot.read(path)
        self.assertEqual((score["delivered"], score["missing"], score["checks_double_reviewed"]), (0, 4, 0))
        score["methods"]["plain"]["status"] = "private canary"
        save(path, score)
        save(self.run / "consent.json", {"public": {"approved": True, "approved_on": str(date.today()),
                                                   "private_record_ref": "SYNTHETIC"}})
        with self.assertRaisesRegex(ValueError, "Invalid summary field"):
            pilot.release(self.run, "public")
        self.assertFalse((self.run / "public").exists())


if __name__ == "__main__":
    unittest.main()
