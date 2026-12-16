"""Re-fit the instruction budget proxy from the frozen token counts."""
import json, sys
from pathlib import Path
root=Path(sys.argv[1])
counts=json.loads(Path(__file__).with_name('o200k.json').read_text())
data=[(len((root/'skills'/k/'SKILL.md').read_bytes()),counts[k]) for k in sorted(counts)]
assert len(data)==48
coef=max((1020*t+b-1)//b for i,(b,t) in enumerate(data) if i%4)
def stats(fn):
    deltas=[fn(b)-t for b,t in data[::4]]
    return dict(mae=sum(map(abs,deltas))/len(deltas),under=sum(d<0 for d in deltas),worst=max(map(abs,deltas)))
print(json.dumps(dict(rate=coef,train=36,test=12,previous=stats(lambda b:(b+2)//3),
                    candidate=stats(lambda b:(b*coef+999)//1000)),indent=2))
