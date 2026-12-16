"""Run independent structural assertions against the local product checkout."""
import json, sys, shlex, subprocess
from pathlib import Path
root=Path(sys.argv[1]).resolve()
sys.path.insert(0,str(root))
import vea, vea_cases, vea_engine as e, vea_mcp as m

g=vea.graph()
must={
    'website':'design-ui write-copy code-frontend ui-audit',
    'video':'write-storytelling video-script video-edit code-animation video-audit',
    'shorts':'video-clip video-caption video-ffmpeg',
    'copy':'write-copy write-humanize',
    'review':'code-review',
    'redesign':'design-tokens code-frontend quality-responsive ui-audit',
    'analytics':'data-quality data-funnel data-chart',
    'lesson':'education-lesson education-assessment',
    'interviews':'research-synthesis requirements',
    'support':'support-triage support-reply',
    'proposal':'sales-discovery sales-proposal',
    'operations':'ops-sop ops-handoff',
    'localize':'localize-interface quality-responsive'
}
rows={}
for recipe,ids in must.items():
    case=vea_cases.CASES[recipe]
    args={'recipe':recipe,**case.get('options',{})}
    p=json.loads(subprocess.check_output([sys.executable,str(root/'vea.py'),*shlex.split(case['command'])[1:]]))
    assert p==m.call('vea_plan',args,g,None)
    assert {e.resolve(g,x) for x in ids.split()}<=p['dependencies'].keys()
    if recipe=='video':
        assert not {'vea-video-voice','vea-audio-sfx','vea-video-generate'}&p['dependencies'].keys()
    seen=set()
    for stage in p['stages']:
        assert len(stage)<=4
        for k in stage:
            assert k not in seen and set(p['dependencies'][k])<=seen
        seen.update(stage)
    assert 'memory' not in seen
    for n in range(10):
        assert p==e.plan(dict(reversed(list(g.items()))) if n%2 else g,**args)
    rows[recipe]=dict(skills=len(seen),stages=len(p['stages']),estimated_tokens=p['estimated_tokens'],plan_id=p['plan_id'])
for k in g:
    for alias in g[k]['aliases']+[g[k]['id']]:
        assert e.lookup(g,alias)==[k]
    assert e.plan(g,skills=[k],allow_memory=(k=='memory'))['stages']
deny=[{'skills':['vea-memory']},{'recipe':'website','budget':1},{'recipe':'video','exclude':['video-script']},
      {'skills':['code-animation','video-generate']},{'skills':['memory'],'allow_memory':True},{'recipe':'invalid'}]
for args in deny:
    try:
        m.call('vea_plan',args,g,None)
    except ValueError:
        continue
    raise AssertionError(args)
print(json.dumps(dict(version=vea.VERSION,graph=e.digest(g),cases=rows,replays=len(rows)*10,blocked=len(deny),skills=len(g)),indent=2))
