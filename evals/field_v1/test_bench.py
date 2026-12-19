"""Offline contract tests. Synthetic packets never enter a published board."""
import sys
import tempfile
from pathlib import Path
import bench

def rejected(fn):
    try:
        fn()
    except ValueError:
        return
    raise AssertionError("Expected invalid input rejection")


with tempfile.TemporaryDirectory() as tmp:
    root = Path(tmp)
    core = Path(sys.argv[1])
    folder = root / "draft"
    models = [f"fixture-{n}" for n in range(5)]
    data = bench.prepare(core, folder, models)
    assert len(data["runs"]) == 3000 and "memory" not in data["library"]
    assert data == bench.prepare(core, root/"repeat", models)
    assert len({(x["model"],x["arm"],x["task"],x["repeat"]) for x in data["runs"]}) == 3000
    for task in bench.tasks():
        refs = [data["templates"][task["id"]+"/"+a] for a in bench.ARMS]
        assert all(r["brief"] == task["en"] for r in refs)
        assert not refs[0]["stages"] and len(refs[1]["stages"][0]) == 1
        assert refs[3]["plan_id"] and refs[3]["stages"]
        assert set(sum(refs[3]["stages"], [])) <= set(refs[2]["stages"][0])
    for j in data["runs"][:60]:
        req = bench.request(data, j)
        assert req["model"] == j["model"] and "arm" not in req
        assert req["prompt"].startswith("Task\n") == (j["arm"] == "plain")
    raw = [dict(id=x["id"], model=x["model"], batch=data["batch"], output="test only",
                status="failed" if x["arm"]=="bundle" else "ok", usd=None, seconds=1) for x in data["runs"]]
    rejected(lambda: bench.outcomes(data, raw[:-1]))
    rejected(lambda: bench.outcomes(data, raw[1:]+raw[1:2]))
    rejected(lambda: bench.outcomes(data, [dict(raw[0], usd=-1)] + raw[1:]))
    reviews = bench.blind(folder, raw)
    assert len(reviews) == 2250 and all(not set(r) & {"arm","model","task"} for r in reviews)
    rejected(lambda: bench.summarize(folder, raw, reviews))
    for row in reviews:
        row.update(checks=[True,True,True], revision_minutes=0)
    report = bench.summarize(folder, raw, reviews)
    assert all(c["passed"] == (0 if c["arm"]=="bundle" else 5) and c["usd_per_pass"] is None for c in report["cells"])
    assert all(c["failed"] == (5 if c["arm"]=="bundle" else 0) for c in report["cells"])
    rejected(lambda: bench.summarize(folder, raw, reviews[1:]))
    rejected(lambda: bench.summarize(folder, raw[::-1], reviews))
    print("OK: 3000 unique scheduled cells, matched scoring, failures, blind review and tamper checks")
