"""Freeze a synthetic schedule and score local observations. Never calls a provider."""
from collections import defaultdict
from hashlib import sha256
from pathlib import Path
from statistics import mean
import json
import math
import random
import sys

from cases import cases
from score import score, unique

ROOT=Path(__file__).resolve().parent
ARMS=('base','guide','adaptive')
SEED=17122026
METRICS=('elapsed_ms','uncached_input','cached_input','output_tokens','billed_usd')
TASKS=cases()


def schedule():
    keys=sorted(TASKS)
    random.Random(SEED).shuffle(keys)
    for i,k in enumerate(keys):
        for repeat in range(3):
            start=(i+repeat)%3
            for arm in ARMS[start:]+ARMS[:start]:
                yield (k,repeat,arm)


def manifest():
    data=dict(seed=SEED,arms=ARMS,slots=list(schedule()),tasks=TASKS,
              files={name:sha256((ROOT/name).read_bytes()).hexdigest()
                     for name in ('cases.py','score.py','suite.py','README.md')})
    return sha256(json.dumps(data,sort_keys=True).encode()).hexdigest()


def check_frozen():
    if manifest()!=(ROOT/'manifest.sha256').read_text().strip():
        raise ValueError('Protocol changed. Use a separately versioned study.')


def metric(rows,name):
    values=[x[name] for x in rows if x.get(name) is not None]
    return dict(n=len(values),mean=mean(values) if values else None)


def paired(group,arm):
    # Cluster by task so three repeats are not counted as three independent prompts.
    diffs=defaultdict(list)
    for (task,r,a),row in group.items():
        base=group.get((task,r,'base'))
        if a==arm and base and 'raw' in base and 'raw' in row:
            diffs[task].append(row['raw']['points']-base['raw']['points'])
    values=[mean(d) for d in diffs.values()]
    ci=None
    if len(values)>1:
        rng=random.Random(SEED)
        samples=sorted(mean(rng.choices(values,k=len(values))) for _ in range(2000))
        ci=[samples[49],samples[1949]]
    return dict(pairs=sum(map(len,diffs.values())),tasks=len(values),
                wins=sum(x>0 for x in values),ties=values.count(0),losses=sum(x<0 for x in values),
                mean_points=mean(values) if values else None,bootstrap95=ci)


def report(records):
    frozen=manifest()
    slots=set(schedule())
    groups=defaultdict(dict)
    for row in records:
        if row['manifest']!=frozen:
            raise ValueError('Wrong manifest')
        model=tuple(row[k] for k in ('model','effort','runtime','revision'))
        if not all(type(x) is str and x.strip() for x in model):
            raise ValueError('Missing identity')
        slot=(row['task'],row['repeat'],row['arm'])
        if type(slot[1])!=int or slot not in slots:
            raise ValueError('Unknown slot')
        task=TASKS[slot[0]]
        group=groups[model+(task['fmt'],)]
        if slot in group:
            raise ValueError('Duplicate slot')
        out={}
        for k in (*METRICS,'retries'):
            value=row.get(k)
            if value is not None and (type(value) not in (int,float) or value<0 or
                    not math.isfinite(value) or (k not in ('elapsed_ms','billed_usd') and type(value)!=int)):
                raise ValueError('Bad metric '+k)
            out[k]=value
        if all(out[k] is not None for k in METRICS[1:4]):
            out['tokens_including_cache']=sum(out[k] for k in METRICS[1:4])
        if row['status']=='ok':
            if type(row['raw'])!=str:
                raise ValueError('Missing raw output')
            out['raw']=score(task,row['raw'])
            if 'repaired' in row:
                if slot[2]!='adaptive' or type(row['repaired'])!=str:
                    raise ValueError('Unexpected repair')
                out['repaired']=score(task,row['repaired'])
        elif row['status']!='transport' or 'raw' in row or 'repaired' in row:
            raise ValueError('Invalid transport record')
        group[slot]=out
    reports=[]
    for identity,group in sorted(groups.items()):
        arms={}
        for arm in ARMS:
            rows=[v for (k,r,a),v in group.items() if a==arm]
            valid=[v['raw'] for v in rows if 'raw' in v]
            repaired=[v['repaired'] for v in rows if 'repaired' in v]
            arms[arm]=dict(missing=90-len(rows),transport=len(rows)-len(valid),valid=len(valid),
                passed=sum(v['passed'] for v in valid),mean_points=mean(v['points'] for v in valid) if valid else None,
                repaired=len(repaired),repair_pass=sum(v['passed'] for v in repaired),
                metrics={k:metric(rows,k) for k in (*METRICS,'retries','tokens_including_cache')})
        reports.append(dict(identity=identity,arms=arms,vs_base={a:paired(group,a) for a in ARMS[1:]}))
    return reports


if __name__=='__main__':
    check_frozen()
    if sys.argv[1:]==['dry-run']:
        print(json.dumps(dict(manifest=manifest(),cases=len(TASKS),slots=len(list(schedule())),model_runs=0)))
    elif sys.argv[1:]==['schedule']:
        for k,r,a in schedule():
            print(json.dumps(dict(manifest=manifest(),task=k,repeat=r,arm=a,prompt=TASKS[k]['prompt'])))
    elif len(sys.argv)==3 and sys.argv[1]=='score':
        with open(sys.argv[2],encoding='utf-8') as f:
            print(json.dumps(report(json.loads(line,object_pairs_hook=unique) for line in f),indent=2))
    else:
        raise SystemExit("Use dry-run, schedule or score FILE.jsonl")
