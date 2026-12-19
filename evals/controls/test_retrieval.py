"""The smoke check verifies the measurement. It imposes no winning method."""
import sys
from pathlib import Path

from retrieval import query_words, run


def check(core):
    assert query_words('A/B "foo" + a') == ["a", "b", "foo"]
    report = run(core)
    assert len(report["rows"]) == 90 and len(report["counts"]) == 8
    for row in report["rows"]:
        for method in ("vea", "bm25"):
            page = row[method]["ids"]
            assert len(page) <= 8 and "memory" not in page
            assert row[method]["position"] == (page.index(row["target"]) + 1 if row["target"] in page else None)
    for summary in report["counts"]:
        selected = [r for r in report["rows"] if r["language"] == summary["language"]
                    and r["split"] == summary["split"]]
        assert len(selected) == summary["total"]
        assert summary["top1"] == sum(r[summary["method"]]["ids"][:1] == [r["target"]] for r in selected)
        assert summary["top8"] == sum(r["target"] in r[summary["method"]]["ids"] for r in selected)
    print("Retrieval accounting complete. No quality threshold inferred.")


if __name__ == "__main__":
    check(Path(sys.argv[1]))
