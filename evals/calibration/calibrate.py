"""Prepare and account for independent, unscored text requests offline."""
import argparse
import json
import random
import re
import sqlite3
import sys
import uuid
from contextlib import closing
from decimal import Decimal
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.dont_write_bytecode = True
sys.path.insert(0, str(HERE.parent / "field_v1"))
import bench

VERSION = "vea-calibration-1"
MONEY_SCALE = 10**9


def money(value):
    """Integer nanodollars; reject rounding, nonfinite inputs and exponents."""
    text = str(value)
    bench.require(re.fullmatch(r"(0|[1-9][0-9]{0,8})(\.[0-9]{1,9})?", text), "Invalid USD amount")
    return int(Decimal(text) * MONEY_SCALE)


def usd(amount):
    return None if amount is None else format(Decimal(amount) / MONEY_SCALE, "f")


def samples():
    rows, field = bench.load(HERE / "samples.json"), bench.tasks()
    bench.require(len(rows) == len({t["id"] for t in rows}) == 5, "Expected five separate samples")
    bench.require({t["id"] for t in rows}.isdisjoint(t["id"] for t in field), "Field ID reused")
    for lang in ("en", "idn"):
        briefs = {t[lang].strip().casefold() for t in rows}
        bench.require(len(briefs) == 5 and "" not in briefs and
                      briefs.isdisjoint(t[lang].strip().casefold() for t in field), "Repeated or missing brief")
    return rows


def prepare(folder, core, models, cap_usd, max_request_usd, language="en", seed=1901):
    rows = samples()
    bench.require(1 <= len(models) == len(set(models)) <= 5, "Choose one to five distinct model revisions")
    bench.require(all(re.fullmatch(r"[\w./:@+-]{1,120}", m) and
                      not re.search(r"(^|[./:@_-])latest($|[./:@_-])", m, re.I) for m in models),
                  "Supply exact provider-qualified model revisions")
    budget, reserve = money(cap_usd), money(max_request_usd)
    bench.require(reserve <= budget, "Per-request maximum exceeds the calibration cap")
    bench.require(language in ("en", "idn"), "Unknown language")
    core = core.resolve()
    sys.path.insert(0, str(core))
    import vea
    bench.require(Path(vea.__file__).resolve().parent == core and
                  Path(vea.engine.__file__).resolve().parent == core, "Unexpected core path")
    graph, catalog = vea.graph(), vea.catalog()
    bench.require(vea.VERSION == "3.3.0" and vea.engine.digest(graph) == bench.GRAPH, "Unexpected VEA graph")
    library, templates, groups = {}, {}, []
    rng = random.Random(seed)
    for task in rows:
        plan = vea.engine.plan(graph, task["recipe"])
        planned = [s for stage in plan["stages"] for s in stage]
        pool = sorted(set(planned + [task["manual"], task["extra"]]))
        bench.require("memory" not in pool, "Local-only skill")
        for key in pool:
            if key not in library:
                library[key] = vea.read_verified(catalog[key])
        stages = {"plain": [], "manual": [[task["manual"]]], "bundle": [pool], "vea": plan["stages"]}
        for method in bench.ARMS:
            templates[task["id"] + "/" + method] = dict(brief=task[language], stages=stages[method])
        for model in models:
            order = list(bench.ARMS)
            rng.shuffle(order)
            groups.append([dict(model=model, arm=a, task=task["id"]) for a in order])
    rng.shuffle(groups)
    runs = [job for group in groups for job in group]
    for i, job in enumerate(runs, 1):
        job["id"] = f"c{i:03}"
    data = dict(version=VERSION, nonce=uuid.uuid4().hex, graph=bench.GRAPH, language=language, seed=seed,
                models=models, samples=bench.digest(rows), field=bench.digest(bench.tasks()), budget=budget,
                reserve=reserve, runs=runs, templates=templates, library=library)
    data["batch"] = bench.digest(data)
    folder.mkdir(parents=True, exist_ok=False)
    with closing(sqlite3.connect(folder / "packet.sqlite3")) as db, db:
        db.execute("CREATE TABLE manifest (data TEXT NOT NULL)")
        db.execute("CREATE TABLE ledger (id TEXT PRIMARY KEY, receipt TEXT, provider_ref TEXT UNIQUE)")
        db.execute("INSERT INTO manifest VALUES (?)", (json.dumps(data),))
    return data


def open_packet(folder):
    path = (folder / "packet.sqlite3").resolve()
    return sqlite3.connect(path.as_uri() + "?mode=rw", uri=True)


def verified(db):
    data = json.loads(db.execute("SELECT data FROM manifest").fetchone()[0])
    batch = data.pop("batch")
    bench.require(batch == bench.digest(data) and data["version"] == VERSION and
                  data["graph"] == bench.GRAPH and data["samples"] == bench.digest(samples()) and
                  data["field"] == bench.digest(bench.tasks()), "Packet, graph or briefs changed")
    data["batch"] = batch
    return data


def payload(data, job):
    result = bench.request(data, job)
    result["prompt_digest"] = bench.digest(result["prompt"])
    return result


def validate_receipt(data, job, row):
    expected = payload(data, job)
    for key in ("model", "batch", "id", "prompt_digest"):
        bench.require(row[key] == expected[key], f"Mismatched {key}")
    bench.require(row["status"] in ("ok", "failed"), "Unknown status")
    bench.require(isinstance(row["provider_ref"], str) and row["provider_ref"].strip(), "Missing receipt reference")
    bench.require(bench.number(row["seconds"]), "Invalid measured seconds")
    for key in ("input_tokens", "output_tokens"):
        v = row[key]
        bench.require(v is None or type(v) is int and v >= 0, f"Invalid {key}")
    if row["usd"] is not None:
        money(row["usd"])
    if row["status"] == "failed" or any(row[k] is None for k in ("input_tokens", "output_tokens", "usd")):
        bench.require(isinstance(row.get("note"), str) and row["note"].strip(), "Explain failed or unknown usage")


def state(db, data):
    jobs = {j["id"]: j for j in data["runs"]}
    receipts, pending = {}, []
    for jid, text, ref in db.execute("SELECT id, receipt, provider_ref FROM ledger ORDER BY id"):
        bench.require(jid in jobs, "Unknown ledger ID")
        if text is None:
            bench.require(ref is None, "Invalid pending item")
            pending.append(jid)
        else:
            row = json.loads(text)
            validate_receipt(data, jobs[jid], row)
            bench.require(ref == row["provider_ref"], "Receipt reference mismatch")
            receipts[jid] = row
    bench.require(list(jobs)[:len(receipts)] == list(receipts) and
                  (not pending or pending == list(jobs)[len(receipts):len(receipts)+1]), "Invalid issuance order")
    charges = [money(r["usd"]) if r["usd"] is not None else None for r in receipts.values()]
    known = sum(c for c in charges if c is not None)
    reasons = []
    if pending:
        reasons.append("Await the outstanding receipt. Never resubmit.")
    if None in charges:
        reasons.append("Actual spend unknown. Stop issuance.")
    if any(c is not None and c > data["reserve"] for c in charges):
        reasons.append("A charge exceeded the per-request maximum. Stop issuance.")
    if len(receipts) == len(jobs):
        reasons.append("All planned attempts recorded. Stop calibration.")
    elif known + data["reserve"] > data["budget"]:
        reasons.append("Remaining budget cannot cover another request. Stop issuance.")
    return receipts, dict(batch=data["batch"], planned=len(jobs), recorded=len(receipts), pending=pending,
                          known_usd=usd(known), stop_reasons=reasons)


def issue(db):
    db.execute("BEGIN IMMEDIATE")
    data = verified(db)
    receipts, status = state(db, data)
    bench.require(not status["stop_reasons"], " ".join(status["stop_reasons"]))
    job = data["runs"][len(receipts)]
    req = payload(data, job)
    db.execute("INSERT INTO ledger (id) VALUES (?)", (job["id"],))
    return req


def record(db, row):
    db.execute("BEGIN IMMEDIATE")
    data = verified(db)
    _, status = state(db, data)
    bench.require(status["pending"] == [row["id"]], "Expected exactly the issued request")
    job = data["runs"][status["recorded"]]
    validate_receipt(data, job, row)
    db.execute("UPDATE ledger SET receipt=?, provider_ref=? WHERE id=?",
               (json.dumps(row, allow_nan=False), row["provider_ref"], job["id"]))
    return state(db, data)[1]


def forecast(db):
    data = verified(db)
    receipts, status = state(db, data)
    bench.require(len(receipts) == len(data["runs"]), "Incomplete calibration. No forecast.")
    target = len(bench.tasks()) * bench.REPEATS
    cells, peaks = [], []
    for model in data["models"]:
        for arm in bench.ARMS:
            rows = [receipts[j["id"]] for j in data["runs"] if j["model"] == model and j["arm"] == arm]
            bench.require(len(rows) == 5, "Incomplete model/method cell")
            costs = [money(r["usd"]) for r in rows if r["usd"] is not None]
            typical = sum(costs) * target // 5 if len(costs) == 5 else None
            peak = max(costs) * target if len(costs) == 5 else None
            peaks.append(peak)
            cell = dict(model=model, method=arm, samples=5, failed_attempts=sum(r["status"]=="failed" for r in rows),
                        known_charges=len(costs), field_attempts=target, projected_usd=usd(typical),
                        sample_peak_budget_usd=usd(peak))
            for key in ("input_tokens", "output_tokens"):
                counts = [r[key] for r in rows if r[key] is not None]
                cell["projected_" + key] = sum(counts) * target // 5 if len(counts) == 5 else None
            cells.append(cell)
    covered = sum(peaks) if None not in peaks else None
    return dict(version=VERSION, batch=data["batch"], language=data["language"],
                purpose="Unscored resource planning only", cells=cells, covered_models=len(data["models"]),
                covered_peak_budget_usd=usd(covered), field_3000_peak_budget_usd=usd(covered)
                if len(data["models"]) == 5 else None, calibration_status=status,
                decision="Stop. A separate Field 1 budget and model approvals are required.")


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    subs = cli.add_subparsers(dest="command", required=True)
    for name in ("prepare", "request", "record", "status", "forecast"):
        p = subs.add_parser(name)
        p.add_argument("folder", type=Path)
        if name == "prepare":
            p.add_argument("core", type=Path)
            p.add_argument("models", nargs="+")
            p.add_argument("--cap-usd", required=True)
            p.add_argument("--max-request-usd", required=True)
            p.add_argument("--language", choices=["en", "idn"], default="en")
            p.add_argument("--seed", type=int, default=1901)
        if name == "record":
            p.add_argument("receipt", type=Path)
    a = cli.parse_args()
    if a.command == "prepare":
        data = prepare(a.folder, a.core, a.models, a.cap_usd, a.max_request_usd, a.language, a.seed)
        result = dict(planned=len(data["runs"]), submitted=0, batch=data["batch"])
    else:
        with closing(open_packet(a.folder)) as db, db:
            if a.command == "request":
                result = issue(db)
            elif a.command == "record":
                result = record(db, json.loads(a.receipt.read_text(encoding="utf-8-sig")))
            elif a.command == "status":
                result = state(db, verified(db))[1]
            else:
                result = forecast(db)
    print(json.dumps(result, ensure_ascii=True, allow_nan=False))


if __name__ == "__main__":
    try:
        main()
    except (ValueError, KeyError, TypeError, OSError, sqlite3.Error) as error:
        sys.exit(f"Stopped: {error}")
