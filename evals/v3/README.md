# VEA 3 planner checks

Pin the [product](https://github.com/rahmanef63/vea/tree/bf616dcfdb2046022181065ce3b98ad6c53f1e8c). From the Lab root run the following with Python 3.10+.

~~~sh
git clone https://github.com/rahmanef63/vea.git ../vea
git -C ../vea checkout bf616dcfdb2046022181065ce3b98ad6c53f1e8c
python3 evals/v3/check.py ../vea > /tmp/vea-results.json
diff -u evals/v3/results.json /tmp/vea-results.json
python3 site/package.py ../vea /tmp/vea-lab
python3 -B site/test_http.py /tmp/vea-lab
~~~

Nine structured synthetic cases specify minimum outcomes and forbidden skills. Each was compared against ten replays, alternating catalog order. Four rejection checks cover Memory, budget, conflict and missing prerequisites. Product tests separately cover process hash seeds, archive integrity, aliases, state reuse and selective repair. These are maintainer checks with no independent adjudication.

| Request | Skills | Instruction bytes |
|---|---:|---:|
| All public workflows | 31 | 39,520 |
| Website | 11 | 15,901 |
| Launch video using code | 16 | 15,312 |
| Shorts | 5 | 3,958 |
| PR review | 1 | 2,506 |

Bytes count the selected SKILL.md bodies once. No references, user input, planning overhead, model calls, costs, quality scores or wall-clock comparisons are included. Loading every workflow is a size reference only. This does not establish a benefit over native discovery. We have no new cross-model evidence from this run. Avoid comparing these numbers with the earlier model study.

The site contains five read-only plan snapshots. The deployment packager takes the planner and stdio adapter from the pinned product and exposes the same functions over HTTP. The generated directory includes license files and public instructions only. Deploy that directory using the project's existing Vercel settings. Weekly reports remain local and never publish changes.
