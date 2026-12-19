"""Offline four-method partner holdout. Each stage is committed as a directory."""
import argparse
import datetime as dt
import hashlib
import json
import math
from pathlib import Path
import secrets
import tempfile
import uuid


METHODS = ("plain", "manual", "bundle", "vea")


def require(condition, message):
    if not condition:
        raise ValueError(message)


def filled(value):
    return isinstance(value, str) and bool(value.strip())


def number(value):
    return type(value) in (int, float) and math.isfinite(value) and value >= 0


def read(path):
    return json.loads(path.read_text(encoding="utf-8-sig"))


def digest(body):
    payload = json.dumps(body, sort_keys=True, ensure_ascii=False).encode("utf-8")
    return hashlib.sha256(payload).hexdigest()


def stage(path, files):
    require(not path.exists(), f"{path.name} already exists")
    with tempfile.TemporaryDirectory(dir=path.parent) as temp:
        ready = Path(temp) / "ready"
        ready.mkdir()
        for name, body in files.items():
            (ready / name).write_text(json.dumps(body, indent=2, ensure_ascii=False,
                                                 allow_nan=False) + "\n", encoding="utf-8")
        ready.rename(path)


def init(run):
    run.parent.mkdir(parents=True, exist_ok=True)
    plan = {"private_holdout_confirmed": False, "brief": "", "checks": ["", "", ""],
            "shared_settings": "", "guides": {"manual": "", "bundle": "", "vea": ""},
            "delete_by": ""}
    permission = {"approved": False, "approved_on": "", "private_record_ref": ""}
    stage(run, {"plan.json": plan, "consent.json": {"public": permission, "sponsor": permission}})


def freeze(run):
    plan = read(run / "plan.json")
    require(plan["private_holdout_confirmed"] is True, "Confirm independent holdout first")
    require(filled(plan["brief"]) and filled(plan["shared_settings"]), "Complete brief and settings")
    require(set(plan["guides"]) == set(METHODS[1:]) and all(map(filled, plan["guides"].values())),
            "Record the manual pick, bundle and ordered VEA guides")
    checks = plan["checks"]
    require(isinstance(checks, list) and len(checks) == 3 and all(map(filled, checks))
            and len({s.strip().casefold() for s in checks}) == 3, "Specify three distinct checks")
    require(dt.date.fromisoformat(plan["delete_by"]) >= dt.date.today(), "Set a current retention deadline")
    order = list(METHODS)
    secrets.SystemRandom().shuffle(order)
    raw = {m: {"status": None, "output": "", "seconds": None, "actual_usd": None} for m in order}
    stage(run / "frozen", {"protocol.json": plan, "intake.json": raw,
                           "schedule.json": {"order": order, "protocol_digest": digest(plan)}})


def blind(run):
    plan = read(run / "frozen/protocol.json")
    require(digest(plan) == read(run / "frozen/schedule.json")["protocol_digest"],
            "Frozen protocol changed; start a fresh session")
    raw = read(run / "frozen/intake.json")
    require(set(raw) == set(METHODS), "Supply exactly four method records")
    order = list(METHODS)
    secrets.SystemRandom().shuffle(order)
    packet = {"brief": plan["brief"], "checks": plan["checks"], "outputs": {}}
    key = {}
    ratings = {}
    for method in order:
        item = raw[method]
        status, output = item["status"], item["output"]
        require(status in ("ok", "failed", "missing"), f"{method}: choose ok, failed or missing")
        require(isinstance(output, str) and (filled(output) if status == "ok" else output == ""),
                f"{method}: provide output only for a delivered attempt")
        require(number(item["seconds"]) or (status == "missing" and item["seconds"] is None),
                f"{method}: record elapsed seconds for observed attempts")
        require(item["actual_usd"] is None or number(item["actual_usd"]), f"{method}: invalid actual USD")
        label = uuid.uuid4().hex[:16]
        key[label] = {"method": method, "status": status, "seconds": item["seconds"],
                      "actual_usd": item["actual_usd"]}
        if status == "ok":
            packet["outputs"][label] = output
            ratings[label] = {"checks": [None] * 3, "revision_minutes": None}
    packet["packet_id"] = uuid.uuid4().hex
    template = {"packet_id": packet["packet_id"], "ratings": ratings}
    stage(run / "blind", {"packet.json": packet, "private-key.json": key,
                          "receipt.json": {"packet": digest(packet), "key": digest(key)},
                          "review-a.json": template, "review-b.json": template})


def validate_rating(rating):
    checks = rating["checks"]
    require(isinstance(checks, list) and len(checks) == 3 and all(type(x) is bool for x in checks),
            "Each delivered output needs three true/false decisions")
    require(rating["revision_minutes"] is None or number(rating["revision_minutes"]),
            "Invalid measured correction minutes")
    return {"checks": checks, "revision_minutes": rating["revision_minutes"]}


def compare(run):
    packet = read(run / "blind/packet.json")
    require(digest(packet) == read(run / "blind/receipt.json")["packet"], "Blinded packet changed")
    reviews = []
    for role in ("a", "b"):
        review = read(run / f"blind/review-{role}.json")
        require(review["packet_id"] == packet["packet_id"] and set(review["ratings"]) == set(packet["outputs"]),
                "Review belongs to another packet or has missing/extra output IDs")
        reviews.append({label: validate_rating(rating) for label, rating in review["ratings"].items()})
    a, b = reviews
    disputes = {label: {"review_a": a[label], "review_b": b[label],
                        "final": {"checks": [None] * 3, "revision_minutes": None}, "reason": ""}
                for label in a if a[label] != b[label]}
    stage(run / "reconcile", {"originals.json": {"a": a, "b": b}, "decisions.json": disputes})


def report(run):
    originals = read(run / "reconcile/originals.json")
    a, b = originals["a"], originals["b"]
    decisions = read(run / "reconcile/decisions.json")
    require(set(decisions) == {k for k in a if a[k] != b[k]}, "Disagreement list changed")
    rows = {}
    key = read(run / "blind/private-key.json")
    require(digest(key) == read(run / "blind/receipt.json")["key"], "Method key changed")
    for label, entry in key.items():
        row = dict(entry)
        method = row.pop("method")
        if row["status"] == "ok":
            rating = a[label]
            if label in decisions:
                d = decisions[label]
                require(d["review_a"] == a[label] and d["review_b"] == b[label] and filled(d["reason"]),
                        "Document the resolution and preserve both original ratings")
                rating = validate_rating(d["final"])
            row.update(rating)
            row["first_pass"] = all(rating["checks"])
        else:
            row["first_pass"] = False if row["status"] == "failed" else None
        rows[method] = row
    scorecard = {"study": "private partner holdout", "scheduled": 4, "delivered": len(a),
                 "failed": sum(r["status"] == "failed" for r in rows.values()),
                 "missing": sum(r["status"] == "missing" for r in rows.values()),
                 "checks_agreed_before_resolution": sum(x == y for k in a for x, y in zip(a[k]["checks"], b[k]["checks"])),
                 "checks_double_reviewed": 3 * len(a), "outputs_reconciled": len(decisions),
                 "unknown_correction_times": sum(r.get("revision_minutes") is None for r in rows.values() if r["status"] == "ok"),
                 "unknown_costs": sum(r["actual_usd"] is None for r in rows.values()), "methods": rows}
    stage(run / "private", {"scorecard.json": scorecard})


def release(run, audience):
    require(audience in ("public", "sponsor"), "Select public or sponsor")
    approval = read(run / "consent.json")[audience]
    require(approval["approved"] is True and filled(approval["private_record_ref"]),
            f"Explicit documented {audience} consent required")
    require(dt.date.fromisoformat(approval["approved_on"]) <= dt.date.today(), "Invalid approval date")
    scorecard = read(run / "private/scorecard.json")
    methods = {}
    for method in METHODS:
        row = scorecard["methods"][method]
        status, passed = row["status"], row["first_pass"]
        require((status == "ok" and type(passed) is bool) or
                (status == "failed" and passed is False) or
                (status == "missing" and passed is None), "Invalid summary field in scorecard")
        methods[method] = {"status": status, "first_pass": passed}
    summary = {"scope": "One private holdout, one scheduled attempt per method; descriptive only.",
               "audience": audience, "scheduled": 4, "methods": methods}
    stage(run / audience, {"summary.json": summary})


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("command", choices=("init", "freeze", "blind", "compare", "report", "release"))
    parser.add_argument("directory", type=Path)
    parser.add_argument("--audience", choices=("public", "sponsor"))
    args = parser.parse_args()
    run = args.directory.resolve()
    try:
        here = Path(__file__).resolve().parent
        if here.parent.name == "evals":
            require(not run.is_relative_to(here.parent.parent), "Use a private directory outside the Lab")
        if args.command == "release":
            release(run, args.audience)
        else:
            require(args.audience is None, "--audience applies to release only")
            {"init": init, "freeze": freeze, "blind": blind, "compare": compare, "report": report}[args.command](run)
    except (KeyError, TypeError, OSError, ValueError) as error:
        parser.exit(1, f"Stopped: {error}\n")


if __name__ == "__main__":
    main()
