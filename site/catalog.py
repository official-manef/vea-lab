"""Read examples and prompts from the pinned core, and check them against the published evidence."""
import json
from pathlib import Path
import sys

import public_views

ROOT = Path(__file__).resolve().parent.parent


def load(vea, engine, cases):
    graph = vea.graph()
    results = json.loads((ROOT / 'evals/v3_3/results.json').read_text(encoding='utf8'))
    published = public_views.evidence_graph(graph, engine, results['graph'])
    for key, item in cases.items():
        plan = engine.plan(graph, key, **item.get('options', {}))
        archived = engine.plan(published, key, **item.get('options', {}))
        assert archived['plan_id'] == results['cases'][key]['plan_id']
        assert archived['stages'] == plan['stages'], 'Review changed stages for ' + key
    sys.path.insert(0, str(ROOT / 'evals/field_v1'))
    import bench
    assert bench.GRAPH == engine.digest(published)
    prompts = bench.tasks()
    assert all(p['recipe'] in cases and {p['manual'], p['extra']} <= set(graph) - {'memory'} for p in prompts)
    return graph, [dict(p, route=bench.describe(engine, published, p)) for p in prompts]
