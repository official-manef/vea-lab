"""Compile the explorer snapshots from the same catalog used by the HTTP service."""
import json,sys
from pathlib import Path

root=Path(sys.argv[1]).resolve()
site=Path(__file__).resolve().parent
sys.path.insert(0,str(root))
import vea, vea_engine as e, vea_cases
graph=vea.graph()
results=json.loads((site.parent/'evals/v3_3/results.json').read_text())
assert results['graph']==e.digest(graph)
cases={}
for key,item in vea_cases.CASES.items():
    plan=e.plan(graph,key,**item.get('options',{}))
    assert plan['plan_id']==results['cases'][key]['plan_id']
    optional=[e.resolve(graph,k) for k in e.RECIPES[key][1] if e.resolve(graph,k) not in plan['excluded']]
    cases[key]=dict(item,optional=optional,plan={k:plan[k] for k in ('stages','dependencies','reasons','estimated_tokens')})
catalog={k:{key:r[key] for key in ('id','description','tags','output','aliases','packs','cost')} for k,r in graph.items()}
stats={k:results[k] for k in ('version','replays','blocked','skills')}
data=dict(cases=cases,skills=catalog,stats=stats,study=json.loads((site/'study.json').read_text()))
js=json.dumps(data,ensure_ascii=False,separators=(',',':')).replace('<',r'\u003c')
html=(site/'template.html').read_text().replace('%%CSS%%',(site/'style.css').read_text()).replace('%%APP%%',(site/'app.js').read_text()).replace('%%DATA%%',js)
(site/'index.html').write_text(html)
