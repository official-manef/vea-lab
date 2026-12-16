"""Use measured guide length in the same optimizer as an offline reference."""
import sys,json
from pathlib import Path
root=Path(sys.argv[1]).resolve()
sys.path.insert(0,str(root))
import vea,vea_engine as engine,vea_cases
g=vea.graph()
counts=json.loads(Path(__file__).with_name('o200k.json').read_text())
observed={k:dict(r,cost=counts[k]) for k,r in g.items()}
old={k:dict(r,cost=(len((root/'skills'/k/'SKILL.md').read_bytes())+2)//3) for k,r in g.items()}

def choose(graph,recipe,budget,opts):
    try:
        return set(engine.plan(graph,recipe,budget=budget,**opts)['dependencies'])
    except ValueError as err:
        if 'No feasible plan' not in str(err):
            raise
        return None

def measure():
    sums={k:dict(matching_sets=0,over_budget=0,unnecessary_refusals=0)
          for k in ('previous','fitted')}
    n=possible=0
    for name,c in vea_cases.CASES.items():
        for budget in range(500,7501,250):
            n+=1
            args=(name,budget,c.get('options',{}))
            actual=choose(observed,*args)
            if actual is None:
                continue
            possible+=1
            for k,graph in [('previous',old),('fitted',g)]:
                plan=choose(graph,*args)
                sums[k]['matching_sets']+=int(actual==plan)
                sums[k]['unnecessary_refusals']+=int(plan is None)
                sums[k]['over_budget']+=int(sum(counts[x] for x in plan or [])>budget)
    return dict(cases=n,feasible=possible,**sums)
print(json.dumps(measure(),indent=2))
