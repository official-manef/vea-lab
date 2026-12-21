"""Compile the explorer snapshots from the same catalog used by the HTTP service."""
import json,re,sys
from pathlib import Path

root=Path(sys.argv[1]).resolve()
site=Path(__file__).resolve().parent
sys.path.insert(0,str(root))
sys.path.insert(0,str(site))
import vea, vea_engine as e, vea_cases
import build_evidence
import discovery
import identity
import chat
import public_views

graph=vea.graph()
results=json.loads((site.parent/'evals/v3_3/results.json').read_text())
assert vea.VERSION=='3.3.0',vea.VERSION
published=public_views.evidence_graph(graph,e,results['graph'])
cases={}
for key,item in vea_cases.CASES.items():
    plan=e.plan(graph,key,**item.get('options',{}))
    archived=e.plan(published,key,**item.get('options',{}))
    assert archived['plan_id']==results['cases'][key]['plan_id']
    assert archived['stages']==plan['stages'], 'Review changed stages for '+key
    optional=[e.resolve(graph,k) for k in e.RECIPES[key][1] if e.resolve(graph,k) not in plan['excluded']]
    cases[key]=dict(item,optional=optional,plan={k:plan[k] for k in ('stages','dependencies','reasons','estimated_tokens')})
catalog={k:{key:r[key] for key in ('id','description','tags','output','aliases','packs','cost')} for k,r in graph.items()}
stats={k:results[k] for k in ('version','replays','blocked','skills')}

# Validate and aggregate before touching the existing build output.
evidence=build_evidence.build(site)
sys.path.insert(0, str(site.parent/'evals/field_v1'))
import bench
prompts=bench.tasks()
assert bench.GRAPH == e.digest(published)
assert len(prompts)==len({p['id'] for p in prompts})==30
assert all(p['recipe'] in cases and {p['manual'],p['extra']}<=set(catalog)-{'memory'} for p in prompts)
field_digest=bench.digest(prompts)
prompts=[dict(t,route=bench.describe(e,published,t)) for t in prompts]
data=dict(currentGraph=e.digest(graph),chat=chat.build(vea,graph),cases=cases,skills=catalog,stats=stats,evidence=evidence,prompts=prompts,fieldDigest=field_digest)
js=json.dumps(data,ensure_ascii=False,separators=(',',':'),sort_keys=True)
js=js.replace('<',r'\u003c').replace('>',r'\u003e').replace('&',r'\u0026').replace('\u2028',r'\u2028').replace('\u2029',r'\u2029')

def read(name):
    return (site/name).read_text(encoding='utf8')

def script(name):
    text=read(name).replace('</script',r'<\/script')
    if re.search(r'''['"]use strict['"]\s*(?:\r?\n)+\s*\(\s*function''',text):
        raise ValueError(name+': missing semicolon after use strict directive')
    if re.search(r'''\}\)\(\)\s*(?:\r?\n)+\s*\(\s*function''',text):
        raise ValueError(name+': consecutive IIFEs need a semicolon separator')
    stripped=text.rstrip()
    if stripped and not stripped.endswith(';'):
        text=stripped+';\n'
    return text

html=read('template.html')
for key,value in {
    '%%HEAD%%':discovery.head(''),
    '%%SYMBOL%%':identity.SYMBOL,
    '%%LOADING%%':identity.loading('Loading planner…'),
    '%%INTRO%%':discovery.intro(),
    '%%NCASES%%':str(len(cases)),
    '%%NSKILLS%%':str(len(catalog)),
    '%%BYLINE%%':discovery.BYLINE,
    '%%SUPPORT%%':discovery.support_link(),
    '%%CSS%%':read('style.css'),
    '%%RESULTS_CSS%%':read('results.css'),
    '%%LAB_CSS%%':read('lab.css')+'\n'+read('studio.css'),
    '%%STRIP%%':public_views.source_script(root),
    '%%LAB%%':script('lab.js'),
    '%%STUDIO%%':script('studio.js'),
    '%%APP%%':script('app.js'),
    '%%RESULTS_CORE%%':script('results_core.js'),
    '%%RESULTS_IO%%':script('results_io.js'),
    '%%RESULTS_OVERVIEW%%':script('results_overview.js'),
    '%%RESULTS_BOARD%%':script('results_board.js'),
    '%%RESULTS_COMPARE%%':script('results_compare.js'),
    '%%RESULTS_META%%':script('results_meta.js'),
    '%%RANKINGS%%':script('rankings.js'),
    '%%RANKINGS_CSS%%':read('rankings.css'),
    '%%RESULTS%%':script('results.js'),
    '%%DATA%%':js,
}.items():
    html=html.replace(key,value)
assert '%%' not in html, 'unreplaced template placeholder'
views=public_views.compile_views(root,vea,evidence)
views['index.html']=html
for filename,content in views.items():
    (site/filename).write_text(content,encoding='utf8')
