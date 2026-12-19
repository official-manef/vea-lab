"""Offline evaluation packets and matched scoring. Python 3.10+, standard library."""
import argparse
import hashlib
import json
import math
import random
import re
import secrets
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
VERSION = "vea-field-1"
GRAPH = "9847b355ff79a79bc92ac2f326921ebd4c4baf40b8b3942e81b09f87cdeb9ced"
ARMS = ("plain", "manual", "bundle", "vea")
REPEATS = 5


def require(ok, msg):
    if not ok:
        raise ValueError(msg)


def load(path):
    return json.loads(Path(path).read_text(encoding="utf8"))


def write(path, data):
    with Path(path).open("x", encoding="utf8") as fp:
        json.dump(data, fp, ensure_ascii=False, sort_keys=True, allow_nan=False)
        fp.write("\n")


def digest(data):
    return hashlib.sha256(json.dumps(data, sort_keys=True, ensure_ascii=False).encode()).hexdigest()


def tasks():
    rows = load(HERE / "tasks.json")
    require(len(rows) == len({x["id"] for x in rows}) == 30, "Expected 30 unique tasks")
    for x in rows:
        require(len(x["checks"]) == 3 and all(x["checks"]) and x["en"] and x["idn"], x["id"])
    return rows


def prepare(core, folder, models, language="en", seed=1901):
    require(len(models) == len(set(models)) == 5, "Supply five distinct model IDs")
    require(all(re.fullmatch(r"[\w./:@+-]{1,120}", m) for m in models), "Invalid model ID")
    require(language in ("en", "idn"), "Choose en or idn")
    sys.path.insert(0, str(core.resolve()))
    import vea
    import vea_engine as engine
    require(Path(vea.__file__).resolve().parent == core.resolve(), "Unexpected checkout")
    graph = vea.graph()
    require(vea.VERSION == "3.3.0" and engine.digest(graph) == GRAPH, "Wrong core graph")
    catalog = vea.catalog()
    library, templates, schedule = {}, {}, []
    rng = random.Random(seed)
    rows = tasks()
    for task in rows:
        plan = engine.plan(graph, task["recipe"])
        ordered = [s for stage in plan["stages"] for s in stage]
        pool = sorted(set(ordered + [task["manual"], task["extra"]]))
        require("memory" not in pool, "Local-only skill")
        for key in pool:
            if key not in library:
                library[key] = vea.read_verified(catalog[key])
        variants = {"plain": [], "manual": [[task["manual"]]], "bundle": [pool], "vea": plan["stages"]}
        for method, stages in variants.items():
            ref = task["id"] + "/" + method
            templates[ref] = dict(brief=task[language], stages=stages,
                                  plan_id=plan["plan_id"] if method == "vea" else None)
        for model in models:
            for repeat in range(REPEATS):
                order = list(ARMS)
                rng.shuffle(order)
                schedule.append([dict(task=task["id"], model=model, repeat=repeat+1, arm=a)
                                 for a in order])
    rng.shuffle(schedule)
    runs = [j for group in schedule for j in group]
    for i, row in enumerate(runs):
        row["id"] = f"r{i+1:04}"
    data = dict(version=VERSION, graph=GRAPH, tasks=digest(rows), models=models,
                language=language, seed=seed, library=library, templates=templates, runs=runs)
    data["batch"] = digest(data)
    folder.mkdir(parents=True, exist_ok=False)
    write(folder / "manifest.json", data)
    write(folder / "jobs.json", [dict(id=r["id"], model=r["model"], batch=data["batch"]) for r in runs])
    return data


def verified(folder):
    data = load(folder / "manifest.json")
    batch = data.pop("batch")
    require(batch == digest(data) and data["version"] == VERSION and data["tasks"] == digest(tasks())
            and data["graph"] == GRAPH, "Batch or task set changed")
    data["batch"] = batch
    return data


def request(data, job):
    template = data["templates"][job["task"] + "/" + job["arm"]]
    chunks = []
    for i, group in enumerate(template["stages"]):
        chunks.append("Stage " + str(i + 1) if job["arm"] == "vea" else "Reference guides")
        chunks.extend(data["library"][k] for k in group)
    chunks.append("Task\n" + template["brief"])
    return dict(model=job["model"], id=job["id"], batch=data["batch"], prompt="\n\n".join(chunks))


def index(rows, keys):
    require(isinstance(rows, list) and len(rows) == len(keys), "Incomplete batch or duplicate rows")
    result = {x["id"]: x for x in rows}
    require(set(result) == set(keys), "Missing, duplicate or unknown IDs")
    return result


def number(v):
    return type(v) in (int, float) and math.isfinite(v) and v >= 0


def outcomes(data, raw):
    out = index(raw, [j["id"] for j in data["runs"]])
    for j in data["runs"]:
        r = out[j["id"]]
        require(r["batch"] == data["batch"] and r["model"] == j["model"], "Mismatched model or batch")
        require(r["status"] in ("ok", "failed") and isinstance(r["output"], str), "Bad outcome")
        require(r["status"] == "failed" or r["output"].strip(), "Missing output")
        require(number(r["seconds"]) and (r["usd"] is None or number(r["usd"])), "Bad time or cost")
    return out


def blind(folder, raw):
    data = verified(folder)
    result = outcomes(data, raw)
    by_task = {t["id"]: t for t in tasks()}
    mapping, packet = {}, []
    for j in data["runs"]:
        item = result[j["id"]]
        if item["status"] == "failed":
            continue
        key = secrets.token_hex(12)
        mapping[key] = j["id"]
        t = by_task[j["task"]]
        packet.append(dict(id=key, brief=t[data["language"]], output=item["output"],
                           criteria=t["checks"], checks=[None]*3, revision_minutes=None))
    random.SystemRandom().shuffle(packet)
    write(folder / "private.json", dict(raw=digest(raw), batch=data["batch"], mapping=mapping))
    write(folder / "review.json", packet)
    return packet


def summarize(folder, raw, reviews):
    data, private = verified(folder), load(folder / "private.json")
    require(private["batch"] == data["batch"] and private["raw"] == digest(raw), "Inputs changed after blinding")
    out = outcomes(data, raw)
    review = index(reviews, private["mapping"].keys())
    judged = {}
    for key, rid in private["mapping"].items():
        row = review[key]
        require(row["output"] == out[rid]["output"], "Review output mismatch")
        require(len(row["checks"]) == 3 and all(type(c) is bool for c in row["checks"]), "Check all three criteria")
        require(row["revision_minutes"] is None or number(row["revision_minutes"]), "Bad revision minutes")
        judged[rid] = row
    require(set(judged) == {k for k, r in out.items() if r["status"] == "ok"}, "Missing review")
    grouped = {}
    for job in data["runs"]:
        k = job["model"], job["task"], job["arm"]
        r = out[job["id"]]
        judge = judged.get(job["id"])
        cell = grouped.setdefault(k, [])
        cell.append((bool(judge and all(judge["checks"])), r, judge))
    cells = []
    for (model, task, arm), group in sorted(grouped.items()):
        require(len(group) == REPEATS, "Unbalanced repetitions")
        wins = sum(x[0] for x in group)
        usd = [x[1]["usd"] for x in group]
        minutes = [x[2]["revision_minutes"] for x in group if x[2]]
        cells.append(dict(model=model, task=task, arm=arm, n=REPEATS, passed=wins,
                          failed=sum(x[2] is None for x in group),
                          mean_seconds=sum(x[1]["seconds"] for x in group)/REPEATS,
                          usd_per_pass=sum(usd)/wins if wins and None not in usd else None,
                          mean_revision_minutes=sum(minutes)/len(minutes) if minutes and None not in minutes else None))
    require(len(cells) == 600, "Incomplete report")
    return dict(version=VERSION, batch=data["batch"], language=data["language"],
                tasks=data["tasks"], graph=GRAPH, cells=cells)


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    sub = cli.add_subparsers(dest="cmd", required=True)
    for name in ("prepare", "request", "blind", "score"):
        p = sub.add_parser(name)
        p.add_argument("folder", type=Path)
        if name == "prepare":
            p.add_argument("core", type=Path)
            p.add_argument("models", nargs=5)
            p.add_argument("--language", choices=["en","idn"], default="en")
            p.add_argument("--seed", type=int, default=1901)
        if name == "request":
            p.add_argument("id")
        if name in ("blind", "score"):
            p.add_argument("raw", type=Path)
        if name == "score":
            p.add_argument("reviews", type=Path)
    a = cli.parse_args()
    if a.cmd == "prepare":
        data = prepare(a.core, a.folder, a.models, a.language, a.seed)
        print(len(data["runs"]), "planned requests, 0 submitted", data["batch"])
    elif a.cmd == "request":
        data = verified(a.folder)
        job = next((j for j in data["runs"] if j["id"] == a.id), None)
        require(job is not None, "Unknown job")
        print(json.dumps(request(data, job), ensure_ascii=False))
    elif a.cmd == "blind":
        print(len(blind(a.folder, load(a.raw))), "outputs for review")
    else:
        report = summarize(a.folder, load(a.raw), load(a.reviews))
        write(a.folder / "report.json", report)
        print(len(report["cells"]), "matched cells")


if __name__ == "__main__":
    main()
