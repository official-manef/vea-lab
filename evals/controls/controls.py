"""Offline order controls and a separate matched external workflow import."""
import argparse
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "field_v1"))
import bench
from bench import digest, number, require


def alternate(order, deps):
    """Kahn's algorithm with reversed priority among currently legal choices."""
    require(len(order) == len(set(order)) and set(order) == set(deps), "Wrong skill set")
    for i, key in enumerate(order):
        require(set(deps[key]) <= set(order[:i]), "Invalid planned order")
    result = []
    while len(result) < len(order):
        result.append(next(k for k in reversed(order) if k not in result and set(deps[k]) <= set(result)))
    return result if result != order else None


def orders(core, language):
    require(language in ("en", "idn"), "Invalid language")
    sys.path.insert(0, str(core.resolve()))
    import vea
    import vea_engine as engine
    graph = vea.graph()
    require(all(Path(m.__file__).resolve().parent == core.resolve() for m in (vea, engine))
            and vea.VERSION == "3.3.0" and engine.digest(graph) == bench.GRAPH, "Wrong core")
    catalog, rows, pairs, skipped = vea.catalog(), bench.tasks(), [], []
    for task in rows:
        plan = bench.task_plan(engine, graph, task)
        ordered = [k for stage in plan["stages"] for k in stage]
        other = alternate(ordered, plan["dependencies"])
        if other is None:
            skipped.append(dict(task=task["id"], reason="unique topological order", order=ordered))
            continue
        guides = {k: vea.read_verified(catalog[k]) for k in ordered}
        require(all(catalog[k]["sha256"] == graph[k]["sha256"] for k in guides), "Catalog mismatch")
        prompts = {}
        for arm, keys in (("planned", ordered), ("alternate", other)):
            chunks = ["Guide\n" + guides[k] for k in keys] + ["Task\n" + task[language]]
            prompts[arm] = "\n\n".join(chunks)
        require(prompts["planned"] != prompts["alternate"], "Identical rendered arms")
        pairs.append(dict(task=task["id"], plan=plan["plan_id"], dependencies=plan["dependencies"],
                          planned=ordered, alternate=other, prompts=prompts, criteria=task["checks"]))
    return dict(version="vea-order-1", language=language, tasks=digest(rows), graph=bench.GRAPH,
                pairs=pairs, skipped=skipped)


def freeze(c):
    limits = {"repeats", "max_calls", "max_input_tokens", "max_output_tokens", "timeout_seconds"}
    labels = {"study", "provider", "model", "external_method", "external_revision", "vea_revision"}
    require(isinstance(c, dict) and set(c) == limits | labels | {"language", "tools", "settings", "max_usd"},
            "Invalid condition fields")
    require(all(type(c[k]) is int and c[k] > 0 for k in limits) and number(c["max_usd"]),
            "Invalid budget or repeats")
    require(all(isinstance(c[k], str) and c[k].strip() for k in labels)
            and c["external_method"].strip().lower() != "vea" and c["language"] in ("en", "idn"),
            "Invalid study, method or language")
    require(isinstance(c["tools"], list) and all(isinstance(s, str) and s.strip() for s in c["tools"])
            and sorted(set(c["tools"])) == c["tools"], "Expected sorted unique tool IDs")
    require(isinstance(c["settings"], dict) and c["settings"], "Specify model and harness settings")
    tasks = bench.tasks()
    briefs = {t["id"]: dict(brief=t[c["language"]], criteria=t["checks"]) for t in tasks}
    data = dict(version="vea-external-1", conditions=c, tasks=digest(tasks), briefs=briefs,
                brief_digests={k: digest(v) for k, v in briefs.items()})
    return dict(data, batch=digest(data))


def outcomes(protocol, packet, method, revision):
    c = protocol["conditions"]
    require(set(packet) == {"batch", "conditions", "method", "revision", "rows"}
            and packet["batch"] == protocol["batch"] and digest(packet["conditions"]) == digest(c)
            and packet["method"] == method and packet["revision"] == revision, "Unmatched workflow")
    rows = packet["rows"]
    require(isinstance(rows, list) and len(rows) == len(protocol["briefs"]) * c["repeats"],
            "Incomplete packet")
    result = {}
    for r in rows:
        require(isinstance(r, dict) and set(r) == {"task", "repeat", "brief_digest", "status", "output",
                "checks", "usd", "seconds", "calls", "input_tokens", "output_tokens"}, "Bad row fields")
        key = task, rep = r["task"], r["repeat"]
        require(task in protocol["briefs"] and type(rep) is int and 1 <= rep <= c["repeats"]
                and key not in result and r["brief_digest"] == protocol["brief_digests"][task],
                "Unknown, duplicate or changed task/repeat")
        require(all(type(r[k]) is int and 0 <= r[k] <= c["max_" + k]
                    for k in ("calls", "input_tokens", "output_tokens"))
                and number(r["seconds"]) and r["seconds"] <= c["timeout_seconds"]
                and (r["usd"] is None or number(r["usd"]) and r["usd"] <= c["max_usd"]),
                "Invalid usage or budget exceeded")
        failed = r["status"] == "failed"
        check = r["checks"]
        require(isinstance(r["output"], str) and ((failed and check is None)
                or (r["status"] == "ok" and r["output"].strip() and r["calls"] > 0
                    and isinstance(check, list) and len(check) == 3 and all(type(x) is bool for x in check))),
                "Missing outcome evidence")
        result[key] = dict(passed=not failed and all(check), failed=failed, usd=r["usd"])
    return result


def compare(protocol, baseline, external):
    c = protocol["conditions"]
    require(digest(protocol) == digest(freeze(c)), "Protocol changed")
    left = outcomes(protocol, baseline, "vea", c["vea_revision"])
    right = outcomes(protocol, external, c["external_method"], c["external_revision"])
    pairs = [dict(task=t, repeat=n, vea=left[t, n], external=right[t, n]) for t, n in sorted(left)]
    delta = [left[k]["passed"] - right[k]["passed"] for k in left]

    def totals(rows):
        values = list(rows.values())
        costs = [r["usd"] for r in values]
        return dict(attempts=len(rows), passed=sum(r["passed"] for r in values),
                    technical_failures=sum(r["failed"] for r in values),
                    unknown_costs=costs.count(None), total_usd=None if None in costs else sum(costs))

    return dict(version=protocol["version"], exploratory=True, batch=protocol["batch"], conditions=c,
                inputs=[digest(baseline), digest(external)], pairs=pairs, vea=totals(left),
                external=totals(right), vea_only=delta.count(1), external_only=delta.count(-1),
                ties=delta.count(0))


def load(path):
    def unique(pairs):
        require(len(dict(pairs)) == len(pairs), "Duplicate JSON field")
        return dict(pairs)
    data = json.loads(path.read_text(encoding="utf8"), object_pairs_hook=unique)
    json.dumps(data, allow_nan=False)
    return data


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    commands = cli.add_subparsers(dest="action", required=True)
    for name, fields in (("order", ["core"]), ("freeze", ["conditions"]),
                         ("compare", ["protocol", "vea", "external"])):
        sub = commands.add_parser(name)
        for field in fields + ["output"]:
            sub.add_argument(field, type=Path)
        if name == "order":
            sub.add_argument("--language", choices=["en", "idn"], default="en")
    args = cli.parse_args()
    try:
        if args.action == "order":
            data = orders(args.core, args.language)
            print(len(data["pairs"]), "order pairs,", len(data["skipped"]), "skipped, 0 submitted")
        elif args.action == "freeze":
            data = freeze(load(args.conditions))
        else:
            data = compare(load(args.protocol), load(args.vea), load(args.external))
        bench.write(args.output, data)
    except (ValueError, KeyError, TypeError, OSError, OverflowError) as exc:
        cli.error(str(exc))


if __name__ == "__main__":
    main()
