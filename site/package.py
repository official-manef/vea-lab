"""Build a public Vercel directory from an audited local VEA 3 checkout."""
import sys
from pathlib import Path
import shutil
import discovery
import identity
import catalog
import chat
import library_build
import agents_page
import make_page
import build_evidence
import prompts_page
import public_views

root=Path(sys.argv[1]).resolve()
out=Path(sys.argv[2]).resolve()
site=Path(__file__).resolve().parent
sys.path.insert(0,str(root))
import vea, vea_cases, vea_engine

assert vea.VERSION=='3.3.0'
graph,prompts=catalog.load(vea,vea_engine,vea_cases.CASES)
evidence=build_evidence.build(site)
texts={k:vea.read_verified(r) for k,r in vea.catalog().items() if k!='memory'}
references={k:{name:vea.read_verified(ref) for name,ref in row['references'].items()}
            for k,row in vea.catalog().items() if k in texts}
(out/'api').mkdir(parents=True,exist_ok=True)
lib=out/'_vea'
lib.mkdir(exist_ok=True)
(lib/'__init__.py').write_text('')
(lib/'data.py').write_text('GRAPH = '+repr(graph)+'\nTEXTS = '+repr(texts)+'\n',encoding='utf8')
for name in ['vea_rank.py','vea_engine.py','vea_mcp.py','vea_cases.py','vea_agents.py']:
    shutil.copyfile(root/name,lib/name)
shutil.copyfile(root/'agents.json',lib/'agents.json')
shutil.copyfile(site/'api/mcp.py',out/'api/mcp.py')
# The file-making functions run the maker package of the same pinned core.
maker_files={'_vea/'+p.relative_to(root).as_posix() for p in (root/'maker').rglob('*') if p.suffix in ('.py','.json','.md')}
shutil.copyfile(root/'vea_validate.py',lib/'vea_validate.py')
shutil.copytree(root/'maker',lib/'maker',ignore=shutil.ignore_patterns('__pycache__','example.pdf','example.html','example.pptx'))
shutil.copyfile(site/'api/make.py',lib/'make_transport.py')
for name in ('make.py','file.py'):
    shutil.copyfile(site.parent/'api'/name,out/'api'/name)
library_files, skills, facts = library_build.write(out, root, graph, vea_engine, texts, vea.VERSION, vea_cases.CASES, prompts, references)
prompts_page.write(out, prompts, skills, facts)
make_files = make_page.write(out)
agent_files = agents_page.write(out)
brand_files = identity.write(out)
discovery.write_public(out, vea.VERSION, evidence['studies'], facts)
(out/'prompt-studio.html').write_text(public_views.prompt_studio(root, vea), encoding='utf8')
(out/'leaderboard.html').write_text(public_views.leaderboard(root, evidence), encoding='utf8')
shutil.copytree(out/'agents',lib/'agents')
(out/'vea-chat.zip').write_bytes(chat.build(vea, graph))
for name in ('LICENSE','NOTICE','LICENSE-APACHE-2.0'):
    shutil.copyfile(root/name,out/(name+'.txt'))
transport=(site/'api/mcp.py').read_text()
assert transport.count('compact=False')==1
(out/'api/compact.py').write_text(transport.replace('compact=False','compact=True'))
expected=library_files | make_files | agent_files | {'_vea/'+f for f in agent_files if f.endswith('.md')} | brand_files | maker_files | {(path or 'index')+'.html' for path in discovery.PAGES} | {
    'api/make.py','api/file.py','_vea/make_transport.py','_vea/vea_validate.py',
    'sitemap.xml', 'robots.txt', 'llms.txt', 'vea-chat.zip',
    'LICENSE.txt','NOTICE.txt','LICENSE-APACHE-2.0.txt',
    'api/mcp.py','api/compact.py',
    '_vea/__init__.py','_vea/data.py','_vea/vea_rank.py','_vea/vea_engine.py',
    '_vea/vea_mcp.py','_vea/vea_cases.py','_vea/vea_agents.py','_vea/agents.json',
}
actual={p.relative_to(out).as_posix() for p in out.rglob('*') if p.is_file()}
extra=actual-expected
assert not extra, 'unexpected files in export: '+', '.join(sorted(extra))
assert expected<=actual, 'missing files in export: '+', '.join(sorted(expected-actual))
assert not any('__pycache__' in p.parts or p.suffix in ('.pyc','.env') or p.name.startswith('.') for p in out.rglob('*')), 'cache/private file in export'
