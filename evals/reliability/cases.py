"""Synthetic fixtures. Each task has public input and a private-to-the-scorer oracle."""
from html import escape
import json


FIELDS = [
    ('email','email','Email'), ('phone','tel','Telepon'), ('count','number','Jumlah'),
    ('arrival','date','Kedatangan'), ('name','text','Nama'), ('link','url','Alamat'),
    ('slot','time','Jam'), ('month','month','Bulan'), ('code','text','Kode'),
    ('search','search','Cari'),
]
LIMIT = [{}, {'pattern':'[0-9]{8,12}'}, {'min':'1','max':'8'}, {'min':'2027-01-01'},
         {'maxlength':'50'}, {'required':''}, {'step':'900'}, {'min':'2027-01'},
         {'pattern':'[A-Z]{3}'}, {'minlength':'2'}]


def form(i, tier):
    fields = {}
    for j in range(tier+1):
        index=(i+3*j)%10
        name,kind,label=FIELDS[index]
        attrs=dict(type=kind, name=name, id='f-'+name)
        if j==0 or tier==2:
            attrs['required']=''
        if tier:
            attrs.update(LIMIT[index])
        fields[name]=(attrs,label)
    method='get' if i%2 else 'post'
    action='/booking/'+str(i+1)
    brief=('Output one raw HTML document in Indonesian with a title and h1. Use one form, '
           'one visible submit button labeled Daftar and no other controls except the listed inputs. '
           'Use exactly the specified input attributes (empty required means boolean true). '
           'Label each input using for. No scripts, inline handlers, resources or style. '
           f'Form method {method}, action {action}. Fields and labels: '+json.dumps(fields))
    parts=[]
    for attrs,label in fields.values():
        properties=' '.join(f'{k}="{escape(v)}"' for k,v in attrs.items())
        parts.append(f'<label for="{attrs["id"]}">{label}</label><input {properties}>')
    ref=('<!doctype html><html lang="id"><head><title>Acara</title></head><body><h1>Acara</h1>'
         f'<form method="{method}" action="{action}">'+''.join(parts)+
         '<button type="submit">Daftar</button></form></body></html>')
    return brief, (method,action,fields), ref


def funnel(i, tier):
    # Hand-labelled relative event sequences. None is a purchase-only person.
    window=[1,3,6,12,24,36,48,60,72,96][i]
    cutoff=window*3+1
    patterns=[
        ('converted',[('E',0),('P',1)]),
        ('exited',[('E',0),('P',0)]),
        ('converted',[('E',1),('P',1+window)]),
        ('exited',[('E',1),('P',2+window)]),
        ('pending',[('E',cutoff-window+1),('P',cutoff)]),
        ('exited',[('E',cutoff-window)]),
        ('converted',[('E',cutoff-window),('P',cutoff),('P',cutoff)]),
        (None,[('P',1)]),
        ('exited',[('P',0),('E',1),('E',2),('P',window+2)]),
        ('pending',[('E',cutoff)]),
    ]
    labels=[]
    events=[]
    for j in range(3+2*tier+i%3):
        label,rows=patterns[(i+j)%10]
        labels.append(label)
        events.extend((chr(65+j),kind,t) for kind,t in rows)
    if tier:
        events=list(reversed(events))+events[:tier]
    if tier==2:
        events.extend([('Z','E',cutoff+1),('A','P',cutoff+2)])
    eligible=labels.count('converted')+labels.count('exited')
    converted=labels.count('converted')
    expected=dict(entered=eligible+labels.count('pending'),eligible=eligible,converted=converted,
                  exited=labels.count('exited'),pending=labels.count('pending'),
                  rate=converted/eligible if eligible else None)
    brief=(f'Compute a conversion funnel at hour {cutoff} using a {window} hour window. '
           'Ignore events after the cutoff. Count each person once from earliest E. A conversion '
           'requires P strictly later and within the window, including the endpoint. Only mature '
           'entrants whose window has ended are eligible. Everyone else who entered is pending, '
           'even if purchased. Exited means eligible without conversion. Return raw JSON only with '
           'integer entered, eligible, converted, exited, pending and numeric rate (converted/eligible, '
           'absolute tolerance 0.000001, null if no eligible). Events [person,type,hour]: '+json.dumps(events))
    return brief,expected,json.dumps(expected)


def stamp(ms):
    h,r=divmod(ms,3600000)
    m,r=divmod(r,60000)
    s,r=divmod(r,1000)
    return f'{h:02}:{m:02}:{s:02},{r:03}'


def captions(i,tier):
    offset=[0,1,125,250,500,999,1000,1500,60000,3600000][i]
    start=[0,999,59000,59999,60000,3599000,3599999,3600000,120,5000][i]
    rows=[]
    for j,label in enumerate(['Mulai.','Biaya Rp0.','Jam 07.00.\nSelesai.','Terima kasih!'][:2+tier]):
        end=start+501+i*23+j
        rows.append((start,end,label))
        start=end+(i%3)*50
    source=[(a+offset,b+offset,label) for a,b,label in rows]
    if tier:
        source.insert(0,(0,offset,'Buang.')) if offset else source.append((start+10,start+90,'Buang.'))
    if tier==2:
        source.reverse()
    brief=(f'Return raw SRT only. Drop cues saying Buang. Shift every remaining cue earlier by '
           f'{offset} ms. Sort chronologically and number from 1. Preserve text and line breaks exactly. '
           'Source [start ms,end ms,text]: '+json.dumps(source))
    ref='\n\n'.join(f'{n}\n{stamp(a)} --> {stamp(b)}\n{label}' for n,(a,b,label) in enumerate(rows,1))
    return brief,rows,ref


def cases():
    result={}
    for fmt,make in [('html',form),('json',funnel),('srt',captions)]:
        for tier,level in enumerate(['easy','medium','hard']):
            for i in range(10):
                prompt,expected,ref=make(i,tier)
                result[f'{fmt}-{level}-{i:02}']=dict(fmt=fmt,level=level,prompt=prompt,expected=expected,ref=ref)
    return result
