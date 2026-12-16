"""Measure deterministic planning contracts and instruction bytes, without running any model."""
import json
from pathlib import Path
import sys
sys.path.insert(0,str(Path(sys.argv[1]).resolve()))
import vea
import vea_engine as engine

g=vea.graph()
data=vea.catalog()
rows=[]
# Expected must-haves and exclusions supplied independently of the optimizer.
cases=[
    ('website',{},['vea-design-ui','vea-write-copy','vea-code-frontend','ui-audit'],['memory']),
    ('video',{'renderer':'code'},['vea-video-script','vea-code-animation','vea-video-audit'],['vea-video-generate']),
    ('video',{'renderer':'generate'},['vea-video-generate'],['vea-code-animation']),
    ('video',{'exclude':['video-voice','audio-sfx']},['vea-video-edit'],['vea-video-voice','vea-audio-sfx']),
    ('shorts',{},['vea-video-clip','vea-video-caption'],['vea-write-copy']),
    ('copy',{},['vea-write-copy','vea-write-humanize'],['vea-code-frontend']),
    ('review',{},['code-review'],['debugging','memory']),
    ('website',{'budget':4150},['vea-code-frontend','code-review'],['memory']),
    ('custom',{'skills':['vea-code-seo','vea-code-ui']},['vea-growth-seo','vea-design-ui'],['memory']),
]
size={k:len(vea.read_verified(v).encode()) for k,v in data.items()}
for recipe,args,must,ban in cases:
    p=engine.plan(g,recipe,**args)
    ids=set(p['dependencies'])
    assert set(must)<=ids and not ids.intersection(ban+['memory'])
    assert p['estimated_tokens']<=p['cap']
    for i in range(10):
        assert engine.plan(dict(reversed(list(g.items()))) if i%2 else g,recipe,**args)==p
    rows.append(dict(recipe=recipe,options=args,skills=len(ids),stages=len(p['stages']),
                     bytes=sum(size[k] for k in ids),plan_id=p['plan_id']))
denied=[dict(skills=['vea-memory']),dict(recipe='video',budget=200),
        dict(recipe='video',exclude=['video-script']),dict(skills=['video-generate','code-animation'])]
for args in denied:
    try:
        engine.plan(g,**args)
    except ValueError:
        continue
    raise AssertionError(args)
print(json.dumps(dict(version=vea.VERSION,graph=engine.digest(g),all_public_bytes=sum(v for k,v in size.items()
                if k!='memory'),repeat_checks=len(rows)*10,blocked=len(denied),cases=rows),indent=2))
