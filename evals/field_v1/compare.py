"""Compare one private Field 1 report offline. Requires Python 3.10+."""
import argparse
import json
import math
import random
import re
from pathlib import Path

if __package__:
    from . import bench
else:
    import bench


SEED = 1901
DRAWS = 20_000
MODELS = 5
BASELINES = ("manual", "plain", "bundle")
META = ("version", "graph", "tasks", "language", "batch")
NOTICE = ("Exploratory only. Independence, reviewer quality and held-out replication "
          "cannot be verified from a score report. Shared briefs and related tasks "
          "can make intervals too narrow.")


def unique_object(pairs):
    obj = {}
    for key, value in pairs:
        bench.require(key not in obj, "Duplicate JSON key")
        obj[key] = value
    return obj


def validate_cell(cell, label):
    check = bench.require
    for field in ("n", "passed", "failed"):
        check(type(cell.get(field)) is int and cell[field] >= 0, f"{label} invalid {field}")
    n, passed, failed = cell["n"], cell["passed"], cell["failed"]
    check(n == bench.REPEATS and passed + failed <= n, f"{label} impossible counts")
    check(bench.number(cell.get("mean_seconds")), f"{label} invalid mean_seconds")
    for field in ("mean_revision_minutes", "usd_per_pass", "total_usd"):
        if field == "total_usd" and field not in cell:
            continue
        check(field in cell and (cell[field] is None or bench.number(cell[field])),
              f"{label} invalid or missing {field}")
    check(failed < n or cell["mean_revision_minutes"] is None,
          f"{label} correction time without deliveries")
    ratio = cell["usd_per_pass"]
    check(passed > 0 or ratio is None, f"{label} cost per pass without passes")
    if "total_usd" in cell and passed:
        total = cell["total_usd"]
        check((total is None and ratio is None) or
              (total is not None and ratio is not None and math.isclose(total / passed, ratio)),
              f"{label} inconsistent costs")


def validate(report):
    check = bench.require
    tasks = bench.tasks()
    ids = [item["id"] for item in tasks]
    check(isinstance(report, dict), "Expected one report object")
    for key, value in (("version", bench.VERSION), ("graph", bench.GRAPH),
                       ("tasks", bench.digest(tasks))):
        check(report.get(key) == value, f"Mismatched {key}")
    check(report.get("language") in ("en", "idn"), "Invalid language")
    if "protocol" in report:
        protocol = report["protocol"]
        check(protocol == bench.PROTOCOL, "Invalid protocol")
    check(isinstance(report.get("batch"), str) and re.fullmatch("[a-f0-9]{64}", report["batch"]),
          "Invalid batch digest")
    cells = report.get("cells")
    check(isinstance(cells, list) and len(cells) == MODELS * len(ids) * len(bench.ARMS),
          "Expected 600 cells")
    models, index = set(), {}
    for pos, cell in enumerate(cells, 1):
        check(isinstance(cell, dict), f"Invalid cell {pos}")
        model, task, arm = (cell.get(k) for k in ("model", "task", "arm"))
        check(isinstance(model, str) and re.fullmatch(r"[\w./:@+-]{1,120}", model),
              f"Invalid model in cell {pos}")
        check(task in ids and arm in bench.ARMS, f"Unknown task or arm in cell {pos}")
        key = model, task, arm
        check(key not in index, f"Duplicate cell {key}")
        for field in (*META, "protocol"):
            check(field not in cell or (field in report and cell[field] == report[field]),
                  f"Mismatched {field} in {key}")
        validate_cell(cell, key)
        models.add(model)
        index[key] = cell
    check(len(models) == MODELS, "Expected five distinct models")
    if "models" in report:
        declared = report["models"]
        check(isinstance(declared, list) and len(declared) == MODELS
              and all(isinstance(m, str) for m in declared) and set(declared) == models,
              "Mismatched model list")
    check(set(index) == {(m, t, a) for m in models for t in ids for a in bench.ARMS},
          "Incomplete task matching")
    return sorted(models), ids, index


def arm_summary(cells):
    attempts = sum(c["n"] for c in cells)
    passed = sum(c["passed"] for c in cells)
    failed = sum(c["failed"] for c in cells)
    delivered = attempts - failed
    charges, recovered, missing_cost, minutes, missing_time = [], [], [], [], []
    for cell in cells:
        if "total_usd" in cell:
            charge = cell["total_usd"]
        elif cell["usd_per_pass"] is not None:
            charge = cell["usd_per_pass"] * cell["passed"]
            recovered.append(cell["task"])
        else:
            charge = None
        if charge is None:
            missing_cost.append(cell["task"])
        else:
            charges.append(charge)
        count = cell["n"] - cell["failed"]
        if count and cell["mean_revision_minutes"] is None:
            missing_time.append(cell["task"])
        elif count:
            minutes.append(cell["mean_revision_minutes"] * count)
    cost = None if missing_cost else math.fsum(charges)
    return dict(attempts=attempts, passed=passed, failed=failed, delivered=delivered,
                pass_rate=passed / attempts,
                mean_seconds=math.fsum(c["mean_seconds"] * c["n"] for c in cells) / attempts,
                total_usd=cost, usd_per_pass=cost / passed if passed and cost is not None else None,
                missing_cost_tasks=missing_cost, recovered_cost_tasks=recovered,
                mean_revision_minutes=math.fsum(minutes) / delivered if delivered and not missing_time else None,
                missing_revision_tasks=missing_time)


def bootstrap(differences, primary):
    # Reset to pair the same task draws across all models and contrasts.
    rng = random.Random(SEED)
    size = len(differences)
    totals = sorted(sum(rng.choices(differences, k=size)) for _ in range(DRAWS))

    def interval(family):
        # Equal-tailed empirical percentile bounds, rounded out to order statistics.
        offset = (DRAWS - 1) // (40 * family)
        return [totals[offset] / size, totals[-1 - offset] / size]

    return interval(1), interval(MODELS) if primary else None


def compare(report):
    models, ids, cells = validate(report)
    result = {k: report[k] for k in META}
    if "protocol" in report:
        result["protocol"] = report["protocol"]
    result.update(schema="vea-field-comparison-1", report_digest=bench.digest(report),
                  limitations=NOTICE, models={}, repeats=bench.REPEATS,
                  bootstrap=dict(unit="paired task", method="percentile", draws=DRAWS, seed=SEED,
                                 primary="vea - manual", family_size=MODELS,
                                 adjustment="Bonferroni, 99% per primary contrast"))
    for model in models:
        arms = {arm: arm_summary([cells[model, task, arm] for task in ids]) for arm in bench.ARMS}
        counts = {task: {a: cells[model, task, a]["passed"] for a in bench.ARMS} for task in ids}
        contrasts = {}
        for baseline in BASELINES:
            primary = baseline == "manual"
            deltas = {t: (c["vea"] - c[baseline]) * 100 / bench.REPEATS for t, c in counts.items()}
            values = list(deltas.values())
            ci, adjusted = bootstrap(values, primary)
            contrasts[baseline] = dict(
                primary=primary, task_deltas_pp=deltas, mean_delta_pp=sum(values) / len(values),
                wins=sum(x > 0 for x in values),
                losses=sum(x < 0 for x in values), ties=values.count(0),
                interval_95_pp=ci, bonferroni_99_pp=adjusted)
        result["models"][model] = dict(arms=arms, task_passes=counts, vea_minus=contrasts)
    return result


def markdown(result):
    def interval(bounds):
        return "—" if bounds is None else f"[{bounds[0]:+.2f}, {bounds[1]:+.2f}]"

    def fmt(value):
        return "unknown" if value is None else f"{value:.6g}"

    lines = [
        "# Field 1 paired comparisons", "", NOTICE, "",
        f"Protocol `{result.get('protocol', 'unspecified')}`. "
        f"Batch `{result['batch']}` in `{result['language']}`. "
        f"Source report digest `{result['report_digest']}`.", "",
        "## First-pass rate by model", "",
        "Each difference is VEA minus the baseline in percentage points (pp). "
        "Wins, losses and ties count tasks. Technical errors count as non-passes.", "",
        f"Paired percentile bootstrap over 30 tasks, {DRAWS:,} draws, seed {SEED}. "
        "The five primary comparisons use 99% Bonferroni intervals for a nominal 95% family. "
        "Secondary comparisons are unadjusted.", "",
        "| Model | Baseline | VEA passes | Baseline passes | Mean pp | W / L / T | 95% pp | 99% primary pp |",
        "|---|---|---:|---:|---:|---:|---:|---:|"]
    for model, data in result["models"].items():
        arms = data["arms"]
        for base, row in data["vea_minus"].items():
            kind = "primary" if row["primary"] else "secondary"
            lines.append(f"| `{model}` | {base} ({kind}) | {arms['vea']['passed']}/150 | "
                         f"{arms[base]['passed']}/150 | {row['mean_delta_pp']:+.2f} | "
                         f"{row['wins']} / {row['losses']} / {row['ties']} | "
                         f"{interval(row['interval_95_pp'])} | {interval(row['bonferroni_99_pp'])} |")
    lines.extend(["", "## Work and cost per model", "",
                  "Time and spend include all 150 attempts per method. Revision time averages "
                  "delivered outputs only. Missing counts are tasks with incomplete costs or revision "
                  "times. Recovered counts are tasks with spend reconstructed from USD per pass. "
                  "N/A means zero passes or zero deliveries for the relevant denominator.", "",
                  "| Model | Method | Errors | Delivered | Mean s | Total USD | USD/pass | "
                  "Mean revision min | Missing cost / revision | Recovered |",
                  "|---|---|---:|---:|---:|---:|---:|---:|---:|---:|"])
    for model, data in result["models"].items():
        for arm, row in data["arms"].items():
            cost = fmt(row["usd_per_pass"]) if row["passed"] else "N/A"
            revision = fmt(row["mean_revision_minutes"]) if row["delivered"] else "N/A"
            lines.append(f"| `{model}` | {arm} | {row['failed']} | {row['delivered']} | "
                         f"{fmt(row['mean_seconds'])} | {fmt(row['total_usd'])} | {cost} | {revision} | "
                         f"{len(row['missing_cost_tasks'])} / {len(row['missing_revision_tasks'])} | "
                         f"{len(row['recovered_cost_tasks'])} |")
    lines.extend(["", "## Task details", "",
                  "Each method shows passes out of five. Differences are VEA minus each baseline in pp."])
    for model, data in result["models"].items():
        lines.extend(["", f"### `{model}`", "",
                      "| Task | VEA | Manual | Plain | Bundle | vs manual | vs plain | vs bundle |",
                      "|---|---:|---:|---:|---:|---:|---:|---:|"])
        for task, counts in data["task_passes"].items():
            values = [str(counts[a]) for a in ("vea", *BASELINES)]
            values.extend(f"{data['vea_minus'][a]['task_deltas_pp'][task]:+.0f}" for a in BASELINES)
            lines.append(f"| {task} | " + " | ".join(values) + " |")
    return "\n".join(lines) + "\n"


def run(source, target):
    if target.exists():
        raise FileExistsError("Choose a new output directory")
    report = json.loads(source.read_text(encoding="utf8"), object_pairs_hook=unique_object)
    summary = compare(report)
    payload = json.dumps(summary, ensure_ascii=False, sort_keys=True, indent=2, allow_nan=False)
    document = markdown(summary)
    target.mkdir(parents=True, exist_ok=False)
    (target / "comparisons.json").write_text(payload + "\n", encoding="utf8")
    (target / "comparisons.md").write_text(document, encoding="utf8")


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("report", type=Path)
    cli.add_argument("outdir", type=Path, help="New private directory")
    args = cli.parse_args()
    try:
        run(args.report, args.outdir)
    except (OSError, ValueError, OverflowError) as error:
        cli.error(str(error))
    print("Wrote exploratory comparisons.json and comparisons.md")
