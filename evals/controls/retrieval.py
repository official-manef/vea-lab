"""Compare VEA discovery with SQLite FTS5 BM25 on public, seen examples only."""
import argparse
from contextlib import closing
import hashlib
from pathlib import Path
import re
import sqlite3
import sys
import unicodedata

from controls import bench, load, require

HERE = Path(__file__).resolve().parent


def query_words(text):
    return list(dict.fromkeys(re.findall(r"[^\W_]+", unicodedata.normalize("NFKC", text).casefold())))


def bm25(db, text):
    # Only quoted tokens enter the parameterized MATCH expression.
    tokens = query_words(text)
    if not tokens:
        return []
    expression = " OR ".join('"' + token + '"' for token in tokens)
    sql = "SELECT skill FROM catalog WHERE catalog MATCH ? ORDER BY bm25(catalog), skill LIMIT 8"
    return [row[0] for row in db.execute(sql, (expression,))]


def run(core):
    core = core.resolve()
    sys.path.insert(0, str(core))
    import vea
    import vea_engine as engine
    import vea_rank as ranker
    require(all(Path(m.__file__).resolve().parent == core for m in (vea, engine, ranker)), "Wrong checkout")
    graph = vea.graph()
    require(vea.VERSION == "3.3.0" and engine.digest(graph) == bench.GRAPH, "Wrong release or graph")
    cases = load(core / "tests/search_queries.json")
    extra = load(HERE / "extra_queries.json")
    require(set(cases) == set(extra) == {t["id"] for t in bench.tasks()}, "Missing retrieval target")
    queries = []
    for task, case in sorted(cases.items()):
        target = case["skill"]
        require(target in graph and target != "memory", "Unknown or local-only target")
        for lang in ("en", "id"):
            queries.append(("regression", task, lang, case[lang], target))
        lang, query = extra[task]
        require(lang in ("en", "id") and query.strip(), "Invalid paraphrase")
        queries.append(("paraphrase", task, lang, query, target))
    require(len({q[3].casefold() for q in queries}) == 90, "Duplicate query")

    docs = []
    for skill, meta in sorted(graph.items()):
        if skill == "memory":
            continue
        cues = ranker.CUES.get(skill.removeprefix("vea-"), "").replace("|", " ")
        docs.append((skill, " ".join([skill, *meta["aliases"], *meta["tags"], meta["description"], cues])))
    rows = []
    with closing(sqlite3.connect(":memory:")) as db:
        db.execute("CREATE VIRTUAL TABLE catalog USING fts5(skill UNINDEXED, text, tokenize='unicode61')")
        db.executemany("INSERT INTO catalog(skill, text) VALUES(?, ?)", docs)
        for split, task, language, query, target in queries:
            output = dict(split=split, task=task, language=language, query=query, target=target)
            for method, page in (("vea", engine.lookup(graph, query)[:8]), ("bm25", bm25(db, query))):
                require("memory" not in page and len(page) == len(set(page)), "Invalid results")
                output[method] = dict(ids=page, position=page.index(target)+1 if target in page else None)
            rows.append(output)
    counts = []
    for split in ("regression", "paraphrase"):
        for language in ("en", "id"):
            group = [r for r in rows if r["split"] == split and r["language"] == language]
            require(len(group) == (30 if split == "regression" else 15), "Unequal language coverage")
            for method in ("vea", "bm25"):
                counts.append(dict(split=split, language=language, method=method, total=len(group),
                                   top1=sum(r[method]["position"] == 1 for r in group),
                                   top8=sum(r[method]["position"] is not None for r in group)))
    return dict(version="vea-retrieval-1", graph=bench.GRAPH, core=vea.VERSION,
                sqlite=sqlite3.sqlite_version, python=sys.version.split()[0], catalog_size=len(docs),
                inputs=bench.digest(queries), catalog=bench.digest(docs), counts=counts, rows=rows,
                source={p.name: hashlib.sha256(p.read_bytes()).hexdigest() for p in (
                    Path(__file__), core/"vea_engine.py", core/"vea_rank.py")},
                limits="Known queries and author-written paraphrases. Measures retrieval only.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("core", type=Path)
    parser.add_argument("destination", type=Path)
    args = parser.parse_args()
    try:
        bench.write(args.destination, run(args.core))
    except (ValueError, OSError, ImportError, sqlite3.Error) as error:
        parser.error(str(error))
