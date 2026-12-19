"""Offline contract tests. Synthetic packets never enter a published board."""
import sys
import tempfile
from pathlib import Path
import bench
import review_failures
import json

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
    malformed = root / "invalid.json"
    malformed.write_text('{"checks":false,"checks":true}', encoding="utf8")
    rejected(lambda: bench.load(malformed))
    malformed.write_text('{"seconds":NaN}', encoding="utf8")
    rejected(lambda: bench.load(malformed))
    corrupt = root / "repeated"
    corrupt.mkdir()
    bad = {k: v for k, v in data.items() if k != "batch"}
    bad["runs"] = [dict(data["runs"][1], id="r0001")] + data["runs"][1:]
    bench.write(corrupt / "manifest.json", dict(bad, batch=bench.digest(bad)))
    rejected(lambda: bench.verified(corrupt))
    assert len({(x["model"],x["arm"],x["task"],x["repeat"]) for x in data["runs"]}) == 3000
    for task in bench.tasks():
        refs = [data["templates"][task["id"]+"/"+a] for a in bench.ARMS]
        assert all(r["brief"] == task["en"] for r in refs)
        assert not refs[0]["stages"] and len(refs[1]["stages"][0]) == 1
        assert refs[3]["plan_id"] and refs[3]["stages"]
        route = data["routes"][task["id"]]
        assert route["stages"] == refs[3]["stages"] and route["plan_id"] == refs[3]["plan_id"]
        assert route["reason"] and route["estimated_tokens"] > 0
        assert task["manual"] in sum(route["stages"], [])
        assert set(sum(refs[3]["stages"], [])) < set(refs[2]["stages"][0])
    assert {k for k, v in data["routes"].items() if v["recipe"] == "custom"} == {
        "voice", "cutdown", "launch-note", "poster", "evidence"}
    assert {"vea-video-voice", "vea-audio-sfx"} <= set(sum(data["routes"]["voice"]["stages"], []))
    data_id = bench.prepare(core, root/"id", models, "idn")
    assert data_id["batch"] != data["batch"] and data_id["routes"] == data["routes"]
    assert all(data_id["templates"][t["id"]+"/vea"]["brief"] == t["idn"] for t in bench.tasks())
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
    rejected(lambda: bench.summarize(folder, raw, [dict(reviews[0], criteria=["changed"]*3)]+reviews[1:]))
    rejected(lambda: bench.summarize(folder, raw, [dict(reviews[0], brief="changed")]+reviews[1:]))
    report = bench.summarize(folder, raw, reviews)
    assert report["protocol"] == bench.PROTOCOL and not any(c["total_usd"] is not None for c in report["cells"])
    assert all(c["passed"] == (0 if c["arm"]=="bundle" else 5) and c["usd_per_pass"] is None for c in report["cells"])
    assert all(c["failed"] == (5 if c["arm"]=="bundle" else 0) for c in report["cells"])
    rejected(lambda: bench.summarize(folder, raw, reviews[1:]))
    rejected(lambda: bench.summarize(folder, raw[::-1], reviews))
    reviews[0].update(checks=[False, True, False], revision_minutes=2)
    replay = review_failures.replay(folder, raw, reviews)
    assert replay == review_failures.replay(folder, raw, reviews)
    assert replay["outcomes"] == {"pass": 2249, "technical": 750, "rubric": 1}
    assert sum(replay["diagnostics"].values()) == 3000
    assert sum(replay["missed_by_task_and_arm"].values()) == 2
    assert "test only" not in json.dumps(replay) and "fixture-" not in json.dumps(replay)
    misses = [row for row in replay["cases"] if row["outcome"] == "rubric"]
    assert len(misses) == 1 and misses[0]["missed"] == [1, 3] and misses[0]["revision_minutes"] == 2
    rejected(lambda: review_failures.replay(folder, raw, reviews[:-1]))
    rejected(lambda: review_failures.replay(folder, raw, [dict(reviews[0], output="tampered")]+reviews[1:]))
    print("OK: 3000 unique scheduled cells, matched scoring, failures, blind review and tamper checks")
