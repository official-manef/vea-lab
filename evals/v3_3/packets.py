"""Compare three transports on identical balanced plans and instruction bodies."""
import json,sys
from pathlib import Path
sys.path.insert(0,str(Path(sys.argv[1]).resolve()))
import vea,vea_cases,vea_mcp as m

g=vea.graph()
index=vea.catalog()
def load(k):
    assert k!='memory'
    return vea.read_verified(index[k])

def call(name,**args):
    q=dict(id=1,jsonrpc='2.0',method='tools/call',params=dict(name=name,arguments=args))
    response=m.rpc(q,g,load,name=='execute')
    assert not response['result']['isError'],(args,response)
    return sum(len(json.dumps(x).encode()) for x in [q,response]),response['result']['content'][0]['text']

def read(key,plan,expected,window):
    stage=1
    data={}
    order=[]
    calls=total=0
    while stage:
        opts=dict(recipe=key,stage=stage,example=True)
        if window:
            opts['window']=window
        if calls:
            opts['plan_id']=plan['plan_id']
        size,out=call('execute',**opts)
        r=json.loads(out)
        assert r['plan_id']==plan['plan_id'] and not data.keys()&r['instructions'].keys()
        if window:
            assert r['packet_tokens']<=window
            order+=r['order']
        else:
            order+=[plan['stages'][stage-1]]
        data.update(r['instructions'])
        stage=r['next_stage']
        calls+=1
        total+=size
    assert data==expected and order==plan['stages']
    return [calls,total]

def measure(key,example):
    size,raw=call('vea_plan',recipe=key,**example.get('options',{}))
    plan=json.loads(raw)
    data={}
    for group in plan['stages']:
        for k in group:
            n,data[k]=call('vea_load',skill=k)
            size+=n
    return {'classic':[1+len(data),size], 'single':read(key,plan,data,None),
            'window2400':read(key,plan,data,2400)}

rows={k:measure(k,c) for k,c in vea_cases.CASES.items()}
sums={k:[sum(r[k][i] for r in rows.values()) for i in range(2)] for k in next(iter(rows.values()))}
print(json.dumps(dict(units=['calls','bytes'],totals=sums,by_recipe=rows),indent=2))
