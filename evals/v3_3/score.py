"""Precommitted artifact contracts. Parse model output as data only."""
import json,re,sys
from html.parser import HTMLParser
from pathlib import Path

class Form(HTMLParser):
    def __init__(self):
        super().__init__()
        self.tags=[]
    def handle_starttag(self,name,attrs):
        self.tags.append((name,dict(attrs)))
    def attrs(self,tag):
        return [a for t,a in self.tags if t==tag]

def score(task,raw):
    s=raw.strip()
    if task=='form':
        doc=Form()
        doc.feed(s)
        doc.close()
        get=doc.attrs
        inputs=get('input')
        email=inputs[0] if len(inputs)==1 else {}
        explicit=any(x.get('for') and x['for']==email.get('id') for x in get('label'))
        wrapped=re.search(r'<label\b[^>]*>[^<]*<input\b[^>]*>[^<]*</label>',s,re.I)
        return [
            len(s)<700 and s.lower().startswith(('<!doctype html','<html')) and any(a.get('lang','').lower().startswith('id') for a in get('html')) and bool(get('h1') and get('title')),
            any(a.get('name')=='viewport' and 'width=device-width' in a.get('content','') for a in get('meta')),
            len(get('form'))==1 and get('form')[0].get('method','').lower()=='post' and get('form')[0].get('action')=='/register',
            email.get('type')=='email' and email.get('name')=='email' and 'required' in email and bool(explicit or wrapped),
            bool(re.search(r'<button\b[^>]*>\s*Daftar\s*</button>',s,re.I)) and any(a.get('type','submit')=='submit' for a in get('button')) and not any(get(t) for t in ('script','link','img','iframe'))]
    if task=='funnel':
        try:
            d=json.loads(s)
        except ValueError:
            return [False]*5
        if not isinstance(d,dict):
            return [False]*5
        def match(k,n):
            return type(d.get(k))==int and d[k]==n
        return [match('entered',6),match('eligible',4),match('converted',2),match('exited',2) and match('pending',2),
                d.get('rate')==0.5 and len(d)==6]
    if task=='captions':
        a=s.splitlines()
        if len(a)!=7:
            return [False]*5
        return [a[0]=='1' and a[3]=='' and a[4]=='2',a[1]=='00:00:00,250 --> 00:00:01,875',
                a[2]=='Tidak ada biaya.',a[5]=='00:00:02,000 --> 00:00:03,250',a[6]=='Mulai pukul 07.00.']
    raise ValueError(task)

if __name__=='__main__':
    rows=json.loads(Path(sys.argv[1]).read_text())
    assert len(rows)==len({tuple(r[:3]) for r in rows})==18
    for m,arm,task,raw in sorted(rows):
        marks=score(task,raw)
        print(m,arm,task,sum(marks),''.join(str(int(x)) for x in marks))
