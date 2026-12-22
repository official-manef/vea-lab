"""Check the public Vercel export from site/package.py without network access."""
import ast
import csv
import json
import identity
import re
import sys
from pathlib import Path

out = Path(sys.argv[1]).resolve()
required = {
    'planner.html', 'leaderboard.html', 'prompt-studio.html', 'benchmarks.html', 'pilot.html', 'guide.html', 'panduan.html', 'sitemap.xml', 'robots.txt', 'llms.txt', 'vea-lab.png',
    'index.html', 'LICENSE.txt', 'NOTICE.txt', 'LICENSE-APACHE-2.0.txt',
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
required |= {'buat.html', 'contoh/invoice.pdf', 'contoh/landing-page.html', 'contoh/pitch-deck.pptx'}
required |= {'contoh/' + p.name for p in make.glob('*.webp')}
required |= {card[0] for card in identity.CARDS.values()}
texts = ast.literal_eval((out / '_vea/data.py').read_text().split('\nTEXTS = ', 1)[1])
required |= {'agent.md', 'sources.csv'} | {'skills/' + k + '.md' for k in texts}
actual = {p.relative_to(out).as_posix() for p in out.rglob('*') if p.is_file()}
assert actual == required, (sorted(required - actual), sorted(actual - required))
assert not any('__pycache__' in p.parts or p.suffix in ('.pyc', '.env') or p.name.startswith('.')
               for p in out.rglob('*')), 'cache or hidden private file in export'

home = (out / 'index.html').read_text(encoding='utf8')
html = (out / 'planner.html').read_text(encoding='utf8')
assert 'noindex,follow' in html and 'noindex' not in home
assert '<meta name="theme-color" content="#fcfaf8">' in home and '%%' not in home
assert '<vea-sources>' in home and 'id="directory"' in home and 'const RAW=' not in home and 'const DATA=' not in home
assert '%%' not in html, 'unreplaced template placeholder'
assert not re.search(r'<script[^>]+\bsrc\s*=', html, re.I), 'external script tag in standalone export'
assert not re.search(r'<link[^>]+rel=["\']?stylesheet', html, re.I), 'external stylesheet in standalone export'
for token in ('const DATA=', 'window.VEAR', 'evidence', 'rona', 'three-files', 'compare', 'methodology'):
    assert token in html, 'missing built token: ' + token
for forbidden in ('session_token', 'api_key', 'BEGIN PRIVATE KEY', 'OLLAMA_API_KEY', 'GITHUB_TOKEN'):
    assert forbidden not in html and forbidden not in home, 'private token leaked: ' + forbidden
assert 'raw restricted' in html, 'restricted-access marker missing'
for name in ('api/mcp.py', 'api/compact.py'):
    text = (out / name).read_text(encoding='utf8')
    assert 'GRAPH' in text and 'TEXTS' in text
assert (out / 'api/compact.py').read_text(encoding='utf8').count('compact=True') == 1
assert (out / 'api/mcp.py').read_text(encoding='utf8').count('compact=False') == 1
print('Export checks passed: %d files, standalone index.html' % len(actual))

# The new views share the same sources, guides and original study measurements.
def embedded(source, prefix):
    return json.JSONDecoder().raw_decode(source.split(prefix,1)[1])[0]

def page(name):
    assert f'href="/{Path(name).stem}"' in html, 'missing Lab navigation link'
    content=(out/name).read_text(encoding='utf8')
    assert '%%' not in content and '<vea-sources>' in content
    assert not re.search(r'<script[^>]+\bsrc\s*=', content, re.I)
    assert embedded(content, '(() => {\n  const sources = ') == refs
    return content

refs=embedded(html, '(() => {\n  const sources = ')
assert len(refs)==len({r[2] for r in refs})==94
with (out / 'sources.csv').open(encoding='utf8') as handle:
    audit = list(csv.DictReader(handle))
assert len(audit) == 94 and {r['url'] for r in audit} == {r[2] for r in refs}
assert all(r['registry_rights']=='permitted_adapt' for r in audit if r['public_skills'])
assert 'Copyright 2020 The Newsreader Project Authors' in home
assert all(r[2].startswith('https://') for r in refs)
assert {k:sum(row[0]==k for row in refs) for k in ('method','skill','prompt')}=={'method':22,'skill':49,'prompt':23}
studio=embedded(page('prompt-studio.html'),'<script type="application/json" id="veadata">')
assert set(studio['db'])==set(embedded(html,'const DATA=')['skills'])-{'memory'}
assert len(studio['db'])==47 and len(studio['names'])==14
for row in studio['db'].values():
    assert row['templates'].keys()==studio['names'].keys()
    assert all(set(v)=={'','json','html','srt'} for v in row['templates'].values())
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
manifest=(out/'agent.md').read_text()
assert 'audit security' in manifest and 'audit keamanan' in manifest
assert '/skills/memory.md' not in manifest
for key,body in texts.items():
    url='https://vea.manef.dev/skills/'+key+'.md'
    assert 'href="'+url+'"' in home and ']('+url+')' in manifest
    guide=(out/'skills'/(key+'.md')).read_text()
    assert body.split('\n---\n',1)[1].strip() in guide and 'NOTICE.txt' in guide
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
assert home.split('<style>',1)[1].splitlines()[:7] == page('leaderboard.html').split('<style>',1)[1].splitlines()[:7]
evidence=embedded(html,'const DATA=')['evidence']
assert set(overview['study'])==set(evidence['studies'])
for key, study in overview['study'].items():
    source=evidence['studies'][key]
    for field, archive in [('variants','variants'),('obs','observations'),('agg','aggregates')]:
        assert len(study[field])==len(source[archive])
        for showing, measured in zip(study[field],source[archive]):
            assert all(v==measured[k] for k,v in showing.items() if k!='text')
            if key!='three-files':
                assert 'text' not in showing
print('All 94 sources, six published studies and 47 public prompt skills verified')

# Keep upstream adaptation links and the reviewed source list distinct.
import base64
credits = embedded(html, 'const credits = ')
assert set(credits['skills']) == set(embedded(html, 'const DATA=')['skills'])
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
assert len(repos) == 58 and {k.split('/')[0].lower() for k in repos} >= owners
assert credits['upstream'] == {'isTurn/REA':'morluto/rea','felipotr/i-have-adhd-skill':'ayghri/i-have-adhd'}
assert credits['upstream'].keys() <= repos
profiles = {p['owner'] + '/' + p['repo'] for p in credits['profiles']}
assert profiles == {'t3dotgg/tstack','poteto/how','karpathy/autoresearch'}
assert 'multica-ai/andrej-karpathy-skills' in repos and not profiles.intersection(repos)
repos.update(profiles, credits['related'], credits['upstream'].values())
assert set(credits['avatars']) == {path.split('/')[0].lower() for path in repos}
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
assert 'data:image/jpeg;base64,' in html and 'prefers-reduced-motion:reduce' in html
print('Skill source pins, local thumbnails and bylines verified')
