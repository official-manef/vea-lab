"""Compare UTF-8 JSON-RPC bodies for the same ordered public guide retrieval."""
import sys,json
from pathlib import Path
sys.path.insert(0,str(Path(sys.argv[1]).resolve()))
import vea,vea_mcp as m,vea_cases
g=vea.graph()
assets=vea.catalog()
def load(k):
    assert k!='memory'
    return vea.read_verified(assets[k])
def wire(compact,name=None,**args):
    req=dict(jsonrpc='2.0',id=1,method='tools/list')
    if name:
        req.update(method='tools/call',params=dict(name=name,arguments=args))
    msg=m.rpc(req,g,load,compact)
    res=msg['result']
    assert not res.get('isError')
    return sum(len(json.dumps(o).encode()) for o in (req,msg)),res['content'][0]['text'] if name else None
def one(recipe,opts):
    a,out=wire(False,'vea_plan',recipe=recipe,**opts)
    plan=json.loads(out)
    b=calls=0
    for i,stage in enumerate(plan['stages'],1):
        batch={}
        for k in stage:
            size,batch[k]=wire(False,'vea_load',skill=k)
            calls+=1
            a+=size
        size,out=wire(True,'execute',recipe=recipe,example=True,stage=i,
                      **({'plan_id':plan['plan_id']} if i>1 else {}))
        b+=size
        r=json.loads(out)
        assert r['plan_id']==plan['plan_id'] and r['instructions']==batch
        if i==1:
            first=[a,b]
    return dict(calls=[calls+1,i],first_stage_bytes=first,all_bytes=[a,b])
rows={k:one(k,c.get('options',{})) for k,c in vea_cases.CASES.items()}
sums={k:[sum(r[k][i] for r in rows.values()) for i in range(2)] for k in next(iter(rows.values()))}
print(json.dumps(dict(order=['classic','compact'],discovery_bytes=[wire(mode)[0] for mode in (False,True)],totals=sums,recipes=rows),indent=2))
