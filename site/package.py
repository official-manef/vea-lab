"""Build a public Vercel directory from an audited local VEA 3 checkout."""
import sys
from pathlib import Path
import shutil
import discovery
import library_build
import build_evidence
import public_views
import json

root=Path(sys.argv[1]).resolve()
out=Path(sys.argv[2]).resolve()
site=Path(__file__).resolve().parent
sys.path.insert(0,str(root))
import vea, vea_engine

graph=vea.graph()
assert vea.VERSION=='3.3.0'
index=(site/'index.html').read_text(encoding='utf8')
snapshot=json.JSONDecoder().raw_decode(index.split('const DATA=',1)[1])[0]
assert snapshot['currentGraph']==vea_engine.digest(graph)==public_views.PUBLIC_CORE_GRAPH
evidence=build_evidence.build(site)
assert snapshot['evidence']==evidence
assert public_views.source_script(root) in index
texts={k:vea.read_verified(r) for k,r in vea.catalog().items() if k!='memory'}
(out/'api').mkdir(parents=True,exist_ok=True)
lib=out/'_vea'
lib.mkdir(exist_ok=True)
(lib/'__init__.py').write_text('')
(lib/'data.py').write_text('GRAPH = '+repr(graph)+'\nTEXTS = '+repr(texts)+'\n',encoding='utf8')
for name in ['vea_rank.py','vea_engine.py','vea_mcp.py','vea_cases.py']:
    shutil.copyfile(root/name,lib/name)
shutil.copyfile(site/'api/mcp.py',out/'api/mcp.py')
# The standalone planner remains the source for historical links and exports.
planner_head = discovery.ICON + f'<link rel="canonical" href="{discovery.BASE}planner">\n<title>VEA Lab – Workflow planner</title>\n<meta name="robots" content="noindex,follow">'
assert discovery.head('') in index
(out/'planner.html').write_text(index.replace(discovery.head(''), planner_head), encoding='utf8')
library_files = library_build.write(out, root, graph, vea_engine, texts, vea.VERSION)
shutil.copyfile(site/'vea-lab.png',out/'vea-lab.png')
discovery.write_public(out,vea.VERSION,evidence['studies'])
for name,html in public_views.compile_views(root,vea,evidence).items():
    assert (site/name).read_text(encoding='utf8')==html, 'Run site/render.py before packaging'
    shutil.copyfile(site/name,out/name)
for name in ('LICENSE','NOTICE','LICENSE-APACHE-2.0'):
    shutil.copyfile(root/name,out/(name+'.txt'))
transport=(site/'api/mcp.py').read_text()
assert transport.count('compact=False')==1
(out/'api/compact.py').write_text(transport.replace('compact=False','compact=True'))
expected=library_files | {
    'planner.html', 'leaderboard.html', 'prompt-studio.html', 'benchmarks.html', 'pilot.html', 'guide.html', 'panduan.html', 'sitemap.xml', 'robots.txt', 'llms.txt', 'vea-lab.png',
    'index.html','LICENSE.txt','NOTICE.txt','LICENSE-APACHE-2.0.txt',
    'api/mcp.py','api/compact.py',
    '_vea/__init__.py','_vea/data.py','_vea/vea_rank.py','_vea/vea_engine.py',
    '_vea/vea_mcp.py','_vea/vea_cases.py',
}
actual={p.relative_to(out).as_posix() for p in out.rglob('*') if p.is_file()}
extra=actual-expected
assert not extra, 'unexpected files in export: '+', '.join(sorted(extra))
assert expected<=actual, 'missing files in export: '+', '.join(sorted(expected-actual))
assert not any('__pycache__' in p.parts or p.suffix in ('.pyc','.env') or p.name.startswith('.') for p in out.rglob('*')), 'cache/private file in export'
