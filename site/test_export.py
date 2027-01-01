"""Check the public Vercel export from site/package.py without network access."""
import ast
import csv
import discovery
import json
import identity
import re
import sys
from pathlib import Path
from zipfile import ZipFile
from vercel_build import CORE as CORE_REVISION

import build_evidence

out = Path(sys.argv[1]).resolve()
required = {
    'sitemap.xml', 'robots.txt', 'llms.txt', 'vea-lab.png',
    'vea-chat.zip', 'LICENSE.txt', 'NOTICE.txt', 'LICENSE-APACHE-2.0.txt',
    'api/mcp.py', 'api/compact.py',
    '_vea/__init__.py', '_vea/data.py', '_vea/vea_rank.py', '_vea/vea_engine.py',
    '_vea/vea_mcp.py', '_vea/vea_cases.py',
}
required |= {'favicon.ico', 'favicon.svg', 'vea.svg', 'apple-touch-icon.png',
             'site.webmanifest', 'icon-192.png', 'icon-512.png'}
make = Path(__file__).resolve().parent / 'make'
required |= {'file.html', 'api/make.py', 'api/file.py', '_vea/make_transport.py', '_vea/vea_validate.py'}
required |= {'_vea/maker/' + n + '.py' for n in ('__init__', 'deck', 'invoice', 'metrics', 'page', 'rules', 'server')}
required |= {f'_vea/maker/skills/{s}/{n}' for s in ('invoice', 'landing-page', 'pitch-deck') for n in ('SKILL.md', 'schema.json', 'rules.json', 'example.json')}
required |= {'_vea/maker/skills/palette.json'}
required |= {(p or 'index') + '.html' for p in discovery.PAGES}
required |= {'contoh/invoice.pdf', 'contoh/landing-page.html', 'contoh/pitch-deck.pptx'}
required |= {'contoh/' + p.name for p in make.glob('*.webp')}
required |= {card[0] for card in identity.CARDS.values()}
data_src=(out / '_vea/data.py').read_text()
texts = ast.literal_eval(data_src.split('\nTEXTS = ', 1)[1])
graph=ast.literal_eval(data_src.split('GRAPH = ',1)[1].split('\nTEXTS = ',1)[0])
public_refs={f'skills/{k}/references/{n}': digest for k in texts for n,digest in graph[k]['references'].items()}
from hashlib import sha256
required |= set(public_refs)
assert all(sha256((out/path).read_bytes()).hexdigest()==digest for path,digest in public_refs.items())
team = [*json.loads((out / '_vea/agents.json').read_text(encoding='utf8')), 'index']
required |= {'_vea/vea_agents.py', '_vea/agents.json'} | {f'{at}agents/{name}.md' for at in ('', '_vea/') for name in team}
required |= {'agent.md', 'sources.csv'} | {'skills/' + k + '.md' for k in texts}
actual = {p.relative_to(out).as_posix() for p in out.rglob('*') if p.is_file()}
assert actual == required, (sorted(required - actual), sorted(actual - required))
assert not any('__pycache__' in p.parts or p.suffix in ('.pyc', '.env') or p.name.startswith('.')
               for p in out.rglob('*')), 'cache or hidden private file in export'

home = (out / 'index.html').read_text(encoding='utf8')
board = (out / 'leaderboard.html').read_text(encoding='utf8')
assert 'noindex,follow' in board and 'noindex' not in home
assert '<meta name="theme-color" content="#fcfaf8">' in home and '%%' not in home
assert '<vea-sources>' in home and 'id="directory"' in home and 'const RAW=' not in home
for path in discovery.PAGES:
    name = (path or 'index') + '.html'
    html = (out / name).read_text(encoding='utf8')
    assert not re.search(r'%%[A-Za-z-]+%%', html), 'unreplaced template placeholder in ' + name
    assert not re.search(r'<script[^>]+\bsrc\s*=', html, re.I), 'external script in ' + name
    assert not re.search(r'<link[^>]+rel=["\']?stylesheet', html, re.I), 'external stylesheet in ' + name
    for forbidden in ('session_token', 'api_key', 'BEGIN PRIVATE KEY', 'OLLAMA_API_KEY', 'GITHUB_TOKEN'):
        assert forbidden not in html, 'private token leaked: ' + forbidden + ' in ' + name
for name in ('api/mcp.py', 'api/compact.py'):
    text = (out / name).read_text(encoding='utf8')
    assert 'GRAPH' in text and 'TEXTS' in text
assert (out / 'api/compact.py').read_text(encoding='utf8').count('compact=True') == 1
assert (out / 'api/mcp.py').read_text(encoding='utf8').count('compact=False') == 1
print('Export checks passed: %d files, %d standalone pages' % (len(actual), len(discovery.PAGES)))

# The new views share the same sources, guides and original study measurements.
def embedded(source, prefix):
    return json.JSONDecoder().raw_decode(source.split(prefix,1)[1])[0]

def page(name):
    assert f'href="/{Path(name).stem}"' in home, 'missing Lab navigation link'
    content=(out/name).read_text(encoding='utf8')
    assert '%%' not in content and '<vea-sources>' in content
    assert not re.search(r'<script[^>]+\bsrc\s*=', content, re.I)
    assert embedded(content, '(() => {\n  const sources = ') == refs
    return content

refs=embedded(home, '(() => {\n  const sources = ')
assert len(refs)==len({r[2] for r in refs}) and refs
with (out / 'sources.csv').open(encoding='utf8') as handle:
    audit = list(csv.DictReader(handle))
assert len(audit) == len(refs) and {r['url'] for r in audit} == {r[2] for r in refs}
assert all(r['registry_rights']=='permitted_adapt' for r in audit if r['public_skills'])
assert 'Copyright 2020 The Newsreader Project Authors' in home
assert all(r[2].startswith('https://') for r in refs)
assert {r[0] for r in refs} == {'method','skill','prompt'}
assert {k:sum(row[0]==k for row in refs) for k in ('method','skill','prompt')} == {
    k:sum(('prompt' if r['kind']=='prompt documentation' else 'skill' if r['kind']=='skill_repo' else 'method')==k for r in audit) for k in ('method','skill','prompt')}
studio=embedded(page('prompt-studio.html'),'<script type="application/json" id="veadata">')
assert set(studio['db'])==set(texts)
assert len(studio['db'])==48 and len(studio['names'])==14
for row in studio['db'].values():
    assert row['templates'].keys()==studio['names'].keys()
    assert all(set(v)=={'','json','html','srt'} for v in row['templates'].values())
# Keep the prototype guide portable on every host, even outside the site or ZIP.
study_refs = {'award-studies.md', 'prototype-only.md', 'concept-exploration.md'}
assert study_refs <= graph['reincarnation']['references'].keys()
for variants in studio['db']['reincarnation']['templates'].values():
    for parts, _ in variants.values():
        text = '\n\n'.join(studio['strings'][i] for i in parts)
        assert '](references/' not in text
        for filename in study_refs:
            assert f']({discovery.CORE}/blob/{CORE_REVISION}/skills/reincarnation/references/{filename})' in text
overview=embedded(page('leaderboard.html'),'const RAW=')
# Reserve the space immediately after the introduction for the results.
for view in [page('leaderboard.html')]:
    assert view.count('<vea-sources>') == 1
    assert '</section><div id="dashboard">' in view
    assert '<div id="stories"></div><vea-sources>' in view
assert home.count('<vea-sources>') == 1
directory=embedded(home,'<script type="application/json" id="directory">')
assert set(directory['skills']) == set(texts) == set(studio['db'])
assert len(directory['flows']) == 13
assert directory['revision'] == CORE_REVISION
assert set(directory['skills']) == {k for k,s in directory['skills'].items() if s['evidence']['gap'] and s['contextId']}
manifest=(out/'agent.md').read_text()
assert 'audit security' in manifest and 'audit keamanan' in manifest
assert '/skills/memory.md' not in manifest
# One local Design UI pointer. The reference never joins the global prompt or adaptation credits.
ui_ref = 'skills/vea-design-ui/references/open-ui.md'
ui_link = '](https://vea.manef.dev/' + ui_ref + ')'
assert public_refs[ui_ref] == 'e8fd10b268586d4ca9e24291a373935263c431cc5ee2be36e43e690ea8c0b56b'
assert 'open-ui.md' not in manifest and '21ar/open-ui' not in manifest
assert [p.name for p in (out/'skills').glob('*.md') if ui_link in p.read_text(encoding='utf8')] == ['vea-design-ui.md']
ui_pin = '9cb21bdeb84792eefdb07a08a99145890113c048'
ui_page = (out/ui_ref).read_text(encoding='utf8')
prefix = 'https://github.com/21ar/open-ui/blob/' + ui_pin + '/guides/references/'
assert len(set(re.findall(re.escape(prefix) + r'([0-9]{10})/DESIGN\.md\)', ui_page))) == 10
ui_source, = (r for r in audit if r['id'] == '21ar-open-ui')
assert ui_source['url'] == 'https://github.com/21ar/open-ui'
assert ui_source['registry_revision_or_digest'] == ui_pin
assert ui_source['registry_rights'] == 'permitted_reference_only' and not ui_source['public_skills']
assert ui_source['review_notes'] == 'Reference only'
routes = json.loads((Path(__file__).resolve().parents[1] / 'vercel.json').read_text(encoding='utf8'))['routes']
markdown, = (r for r in routes if r.get('headers', {}).get('Content-Type', '').startswith('text/markdown')
             and re.fullmatch(r['src'], '/' + ui_ref))
assert markdown['continue'] and markdown['headers']['X-Content-Type-Options'] == 'nosniff'
assert not re.fullmatch(markdown['src'], '/skills/vea-design-ui/references/../open-ui.md')
assert not (out / 'skills/ui-audit/references/open-ui.md').exists()

story_ref = 'skills/vea-write-storytelling/references/creative-storytelling.md'
assert story_ref in public_refs and '](https://vea.manef.dev/' + story_ref + ')' in manifest
assert '](' + story_ref.removeprefix('skills/') + ')' in (out/'skills/vea-write-storytelling.md').read_text()
assert 'under 3 seconds' in (out/'skills/vea-video-script.md').read_text()
assert 'Contoh rekaan' in (out/story_ref).read_text()

demo_ref = 'skills/vea-video-product/references/product-demo.md'
assert demo_ref in public_refs and public_refs[demo_ref] == '89d9e716fc0d6ad8669806d436c95222e2851257ac208f54139e9d0dcbc23b85'
demo_href = 'https://vea.manef.dev/'+demo_ref
assert ']('+demo_href+')' in manifest and ']('+demo_href+')' in (out/'skills/vea-video-product.md').read_text(encoding='utf8')
assert 'not a video renderer' in (out/'skills/vea-video-product.md').read_text(encoding='utf8')

for key,body in texts.items():
    url='https://vea.manef.dev/skills/'+key+'.md'
    assert 'href="'+url+'"' in home and ']('+url+')' in manifest
    guide=(out/'skills'/(key+'.md')).read_text()
    expected_body=body.split('\n---\n',1)[1].strip()
    for name in graph[key]['references']:
        expected_body=expected_body.replace('](references/'+name+')', ']('+key+'/references/'+name+')')
    if key in ('vea-video-motion', 'vea-video-product'):
        assert '**Creative.** ' in guide and '**Guided.** ' in guide
    assert expected_body in guide and 'NOTICE.txt' in guide
    for owner,repo,rev in directory['skills'][key]['repos']:
        assert f'https://github.com/{owner}/{repo}/tree/{rev}' in guide
        reviewed, committed = directory['skills'][key]['dates'][rev]
        assert f'Commit {committed} · VEA reviewed {reviewed}' in guide
        assert committed <= reviewed
        assert any(r['url'] == f'https://github.com/{owner}/{repo}'
                   and json.loads(r['public_skill_pins'])[key]['revision'] == rev
                   and key in r['public_skills'].split(' | ') for r in audit)
motion = directory['skills']['vea-video-motion']
assert len(motion['repos']) == 2 and all(d[0] == '2026-12-21' for d in motion['dates'].values())
assert motion['repos'][0][2] != directory['skills']['vea-code-animation']['repos'][0][2]
assert 'Defensive security review' in (out/'skills/code-review.md').read_text()
assert embedded(home, '(() => {\n  const sources = ') == refs
evidence=build_evidence.build(Path(__file__).resolve().parent)
assert set(overview['study'])==set(evidence['studies'])
for key, study in overview['study'].items():
    source=evidence['studies'][key]
    for field, archive in [('variants','variants'),('obs','observations'),('agg','aggregates')]:
        assert len(study[field])==len(source[archive])
        for showing, measured in zip(study[field],source[archive]):
            assert all(v==measured[k] for k,v in showing.items() if k!='text')
            if key!='three-files':
                assert 'text' not in showing
print(f'All {len(refs)} sources, six published studies and {len(texts)} public prompt skills verified')

# Keep upstream adaptation links and the reviewed source list distinct.
import base64
credits = embedded(home, 'const credits = ')
assert set(credits['skills']) - {'memory'} == set(texts)
assert all(rows and len(rows) == len({tuple(row) for row in rows}) for rows in credits['skills'].values())
owners = set()
for rows in credits['skills'].values():
    for owner, repo, revision in rows:
        assert re.fullmatch('[A-Za-z0-9-]{1,39}', owner)
        assert re.fullmatch('[A-Za-z0-9_.-]+', repo)
        assert re.fullmatch('[0-9a-f]{40}', revision)
        assert any(r[2] == 'https://github.com/' + owner + '/' + repo for r in refs)
        owners.add(owner.lower())
repos = {row[2].split('github.com/')[1] for row in refs if row[2].startswith('https://github.com/')}
assert repos == {r['url'].removeprefix('https://github.com/') for r in audit if r['url'].startswith('https://github.com/')}
assert {k.split('/')[0].lower() for k in repos} >= owners
assert credits['upstream'] == {'isTurn/REA':'morluto/rea','felipotr/i-have-adhd-skill':'ayghri/i-have-adhd'}
assert credits['upstream'].keys() <= repos
profiles = {p['owner'] + '/' + p['repo'] for p in credits['profiles']}
assert profiles == {'t3dotgg/tstack','poteto/how','karpathy/autoresearch'}
assert 'multica-ai/andrej-karpathy-skills' in repos and not profiles.intersection(repos)
repos.update(profiles, credits['related'], credits['upstream'].values())
assert set(credits['avatars']).isdisjoint(credits['avatar_pending'])
assert set(credits['avatars']) | set(credits['avatar_pending']) == {path.split('/')[0].lower() for path in repos}
assert all(type(value) is int and value > 0 for value in credits['avatar_pending'].values())
for owner, uri in credits['avatars'].items():
    mime, encoded = uri.split(',',1)
    image = base64.b64decode(encoded, validate=True)
    assert len(image) <= 24576 and (
        (mime == 'data:image/jpeg;base64' and image.startswith(b'\xff\xd8\xff')) or
        (mime == 'data:image/png;base64' and image.startswith(b'\x89PNG\r\n\x1a\n')))
for name in ('index.html','leaderboard.html','prompt-studio.html'):
    view = (out/name).read_text(encoding='utf8')
    assert embedded(view, 'const credits = ') == credits
    assert 'Rahman Fakhru' in view
assert 'data:image/jpeg;base64,' in home and 'prefers-reduced-motion:reduce' in home
print('Skill source pins, local thumbnails and bylines verified')

# The counts written on the home page come from the same registers.
text = re.sub(r'<[^>]+>', '', home)
rights = [r['registry_rights'] for r in audit if r['type'] != 'prompt'] if 'type' in audit[0] else [r[3] for r in refs if r[0] != 'prompt']
used = {(o, r) for i in directory['skills'].values() for o, r, _ in i['repos']}
for claim in (f'{len(used)} source repos', f'{len(refs)} sources indexed', f'{len(used)} repositories supply the {len(texts)} public guides',
              f"{rights.count('permitted_adapt')} entries allow adaptation"):
    assert claim in text, claim
assert all(flow['example']['en'] and flow['example']['id'] and flow['example']['check'] for flow in directory['flows'].values())
with ZipFile(out / 'vea-chat.zip') as chat:
    names = set(chat.namelist())
    for path,digest in public_refs.items():
        zipped='vea-chat/guides/'+path.removeprefix('skills/')
        assert sha256(chat.read(zipped)).hexdigest()==digest
    assert not any('/memory/' in name for name in names)
assert {f'vea-chat/guides/{k}.md' for k in texts} | {'vea-chat/SKILL.md', 'vea-chat/LICENSE.txt'} <= names and 'vea-chat/guides/memory.md' not in names
print('Page counts, workflow examples and the chat package verified')
