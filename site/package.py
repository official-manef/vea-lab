"""Build a public Vercel directory from an audited local VEA 3 checkout."""
import sys
from pathlib import Path
import shutil

root=Path(sys.argv[1]).resolve()
out=Path(sys.argv[2]).resolve()
site=Path(__file__).resolve().parent
sys.path.insert(0,str(root))
import vea

graph=vea.graph()
assert vea.VERSION=='3.3.0'
texts={k:vea.read_verified(r) for k,r in vea.catalog().items() if k!='memory'}
(out/'api').mkdir(parents=True,exist_ok=True)
lib=out/'_vea'
lib.mkdir(exist_ok=True)
(lib/'__init__.py').write_text('')
(lib/'data.py').write_text('GRAPH = '+repr(graph)+'\nTEXTS = '+repr(texts)+'\n',encoding='utf8')
for name in ['vea_rank.py','vea_engine.py','vea_mcp.py','vea_cases.py']:
    shutil.copyfile(root/name,lib/name)
shutil.copyfile(site/'api/mcp.py',out/'api/mcp.py')
shutil.copyfile(site/'index.html',out/'index.html')
for name in ('LICENSE','NOTICE','LICENSE-APACHE-2.0'):
    shutil.copyfile(root/name,out/(name+'.txt'))
transport=(site/'api/mcp.py').read_text()
assert transport.count('compact=False')==1
(out/'api/compact.py').write_text(transport.replace('compact=False','compact=True'))
