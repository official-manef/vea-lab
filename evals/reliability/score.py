"""Independent static rubric. Never import the candidate validator or execute output."""
from html.parser import HTMLParser
import json
import math
import re


class Form(HTMLParser):
    def __init__(self):
        super().__init__()
        self.stack=[]
        self.items=[]
        self.safe=True
        self.text={}
        self.inside=True
        self.root=False

    def handle_starttag(self,tag,attrs):
        attr=dict(attrs)
        if len(attr)!=len(attrs) or (not self.stack and tag!='html'):
            raise ValueError
        if tag=='html':
            if self.root:
                raise ValueError
            self.root=True
        if tag in ('input','button','label') and not any(t=='form' for t,_ in self.stack):
            self.inside=False
        if tag in 'script iframe object embed svg style link img video audio source base meta textarea select template noscript'.split():
            self.safe=False
        for key in attr:
            if key.startswith('on') or key in ('src','href','style','hidden','disabled','form','formaction','formmethod','novalidate','formnovalidate'):
                self.safe=False
        self.items.append((tag,attr))
        if tag not in ('input','br','hr','meta','link','img','embed','source','base'):
            self.stack.append((tag,len(self.items)-1))

    def handle_endtag(self,tag):
        if not self.stack or self.stack.pop()[0]!=tag:
            raise ValueError

    def handle_data(self,data):
        if data.strip() and not self.stack:
            raise ValueError
        for _,i in self.stack:
            self.text[i]=self.text.get(i,'')+data

    def find(self,tag):
        return [(attrs,self.text.get(i,'').strip()) for i,(t,attrs) in enumerate(self.items) if t==tag]


def html(body,expected):
    method,action,fields=expected
    doc=Form()
    doc.feed(body)
    doc.close()
    forms=doc.find('form')
    inputs=doc.find('input')
    labels=doc.find('label')
    buttons=doc.find('button')
    def normalize(attrs):
        return {k:('' if k=='required' else v) for k,v in attrs.items()}
    return dict(
        document=doc.root and not doc.stack and body.lower().endswith('</html>') and
                 all(len(doc.find(k))==1 and bool(doc.find(k)[0][1]) for k in ('title','h1')),
        submission=len(forms)==1 and forms[0][0].get('method','').lower()==method and forms[0][0].get('action')==action,
        inputs=doc.inside and len(inputs)==len(fields) and
               {a.get('name'):normalize(a) for a,_ in inputs}=={k:v[0] for k,v in fields.items()},
        labels=len(labels)==len(fields) and {a.get('for'):t for a,t in labels}=={a['id']:t for a,t in fields.values()},
        button=doc.safe and len(buttons)==1 and buttons[0][1]=='Daftar' and
               buttons[0][0].get('type','submit')=='submit' and 'name' not in buttons[0][0])


def unique(pairs):
    if len(dict(pairs))!=len(pairs):
        raise ValueError
    return dict(pairs)


def funnel(body,expected):
    obj=json.loads(body,object_pairs_hook=unique)
    if type(obj)!=dict:
        raise ValueError
    def match(k):
        return type(obj.get(k)) is int and obj[k]==expected[k]
    rate=obj.get('rate')
    return dict(schema=set(obj)==set(expected), entrants=match('entered') and match('pending'),
                eligible=match('eligible'), outcomes=match('converted') and match('exited'),
                rate=('rate' in obj and rate is None) if expected['rate'] is None else
                type(rate) in (int,float) and math.isclose(rate,expected['rate'],abs_tol=1e-6))


def captions(body,expected):
    def ms(s):
        h,m,sec,mm=map(int,re.split('[:,]',s))
        return h*3600000+m*60000+sec*1000+mm
    pattern=r'\d\d:[0-5]\d:[0-5]\d,\d{3}'
    cues=[]
    for block in body.split('\n\n'):
        n,t,label=block.split('\n',2)
        if not re.fullmatch(pattern+' --> '+pattern,t,re.ASCII):
            raise ValueError
        a,b=map(ms,t.split(' --> '))
        cues.append((n,a,b,label))
    return dict(count=len(cues)==len(expected), numbering=all(c[0]==str(i) for i,c in enumerate(cues,1)),
                starts=[c[1] for c in cues]==[c[0] for c in expected],
                ends=[c[2] for c in cues]==[c[1] for c in expected],
                text=[c[3] for c in cues]==[c[2] for c in expected])


def score(case,raw):
    try:
        body=raw.replace('\r\n','\n').strip(' \n\t')
        if not body or '\0' in body or len(body)>65536 or body.startswith(('~~~',chr(96)*3)):
            raise ValueError
        checks={'html':html,'json':funnel,'srt':captions}[case['fmt']](body,case['expected'])
        return dict(points=sum(checks.values()),passed=all(checks.values()),checks=checks)
    except (ValueError,AssertionError,RecursionError,OverflowError):
        return dict(points=0,passed=False,checks={'parse':False})
