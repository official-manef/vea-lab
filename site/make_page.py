"""Build /buat from the skills in the pinned core. Files and numbers shown here come from a real run."""
from hashlib import sha256
from html import escape
import json
from pathlib import Path
import re

import discovery
import identity
from vercel_build import CORE

HERE = Path(__file__).resolve().parent / 'make'
# The file-making MCP in api/make.py. Leave empty to show only the local setup steps.
MAKE_URL = 'https://vea.manef.dev/api/make'
TICK = '<svg width="13" height="13" viewBox="0 0 13 13" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="m1.5 7 3.4 3.4L11.5 3"/></svg>'


def command(key, text):
    return (f'<div class="command"><code id="{key}">{escape(text)}</code>'
            f'<button class="copy" type="button" data-copy="{key}" hidden>Salin</button></div>')


def setup():
    ask = '<li>Tulis permintaanmu seperti contoh di atas.</li></ol>'
    local = ('<p>Jalankan di komputermu dengan Git, Python 3.10 atau lebih baru, dan Claude Code. File tersimpan di folder <code>vea-output</code>.</p>'
             '<ol><li>Unduh VEA.' + command('unduh', 'git clone --depth 1 https://github.com/rahmanef63/vea.git')
             + '</li><li>Hubungkan, lalu buka Claude Code dari folder yang sama.'
             + command('hubungkan', 'claude mcp add vea-make -- python3 "$PWD/vea/vea.py" mcp --make --out "$PWD/vea-output"') + '</li>' + ask)
    if not MAKE_URL:
        return '<h2>Pakai dari komputermu</h2><p>Server online untuk umum belum dibuka.</p>' + local
    if not re.fullmatch(r'https://[a-z0-9.-]+(?:/[a-z0-9/-]*)?', MAKE_URL):
        raise ValueError('Use the HTTPS address of the server')
    return ('<h2>Pakai di aplikasi AI-mu</h2><p>Tidak ada yang perlu dipasang.</p><ol><li>Tambahkan alamat ini sebagai konektor MCP. '
            'Di Claude, buka Settings, lalu Connectors.' + command('alamat', MAKE_URL) + '</li>' + ask
            + '<p>Server ini masih uji coba dan belum punya login. VEA tidak menyimpan filemu. Isinya ada di dalam tautan, jadi siapa pun yang punya '
            'tautannya bisa membukanya. Untuk data rahasia, pakai cara di bawah.</p>'
            '<details class="local"><summary>Jalankan di komputermu sendiri</summary>' + local + '</details>')


def section(title, rows, kind=''):
    mark = TICK if kind else ''
    return f'<div><h2>{title}</h2><ul class="{kind}">' + ''.join(f'<li>{mark}<span>{escape(r)}</span></li>' for r in rows) + '</ul></div>'


def write(out, css, notices):
    """Return the exported paths. The core must already be importable."""
    import maker
    from maker import rules
    copy = json.loads((HERE / 'skills.json').read_text(encoding='utf8'))
    assert sorted(copy) == rules.names(), 'Describe every skill in site/make/skills.json'
    folder = out / 'contoh'
    folder.mkdir()
    picks, requests, results, facts = [], [], [], []
    files, used = {'buat.html', 'file.html'}, set()
    for i, (key, item) in enumerate(copy.items()):
        book = rules.load(key)
        raw, report = maker.make(key, rules.example(key))
        assert list(item['checks']) == list(book['checks']) == report['checks_passed'], 'Translate the checks of ' + key
        ext = book['output']['extension']
        assert item['file'].lower() == ext
        example = f'{key}.{ext}'
        (folder / example).write_bytes(raw)
        pictures = sorted(HERE.glob(f'{key}-{sha256(raw).hexdigest()[:12]}-*.webp'))
        assert len(pictures) == len(item['alt']), 'Run site/make/previews.py for ' + key
        images = ''
        for picture, alt in zip(pictures, item['alt']):
            used.add(picture.name)
            (folder / picture.name).write_bytes(picture.read_bytes())
            wide, tall = {'invoice': (1100, 1555), 'landing-page': (1200, 1500), 'pitch-deck': (1100, 618)}[key]
            images += (f'<a href="/contoh/{picture.name}"><img src="/contoh/{picture.name}" width="{wide}" height="{tall}" '
                       f'alt="{escape(alt)}" loading="{"lazy" if i else "eager"}"></a>')
        files |= {'contoh/' + example} | {'contoh/' + p.name for p in pictures}
        checked = ' checked' if i == 0 else ''
        href = '/contoh/' + (key if ext == 'html' else example)
        picks.append(f'<label class="pick"><input type="radio" name="contoh" id="pilih-{key}"{checked}>{item["name"]}<span>{item["file"]}</span></label>')
        requests.append(f'<div class="request" data-for="{key}"><div><strong>Contoh permintaan</strong><button class="copy" type="button" '
                        f'data-copy="minta-{key}" hidden aria-label="Salin permintaan {item["name"]}">Salin</button></div><p id="minta-{key}">{escape(book["brief"])}</p></div>')
        size = f'{max(1, round(len(raw) / 1024))} KB'
        results.append(f'<div class="result {key}" data-for="{key}"><div class="sheet">{images}</div><div class="file"><p><b>{item["name"]} {item["file"]} · {size}</b>'
                       + escape(item['result'].format(**report['summary']))
                       + f'</p><a class="get" href="{href}" download="contoh-{example}">Unduh contoh</a></div></div>')
        facts.append(f'<div class="fact" data-for="{key}">' + section('Yang kamu siapkan', item['bring'])
                     + section('Yang diperiksa kode', [c.format(**book['design']) for c in item['checks'].values()], 'passed')
                     + section('Tidak cocok untuk', item['avoid']) + '</div>')
    assert used == {p.name for p in HERE.glob('*.webp')}, 'Remove unused previews'
    parts = dict(CORE=CORE, META=discovery.head('buat'), CSS=css + (HERE / 'style.css').read_text(encoding='utf8'), SYMBOL=identity.SYMBOL,
                 PICKS='\n'.join(picks), REQUESTS='\n'.join(requests), RESULTS='\n'.join(results), FACTS='\n'.join(facts),
                 SETUP=setup(), BYLINE=discovery.BYLINE + discovery.support_link('id'), NOTICES=notices)
    for source, name in (('template.html', 'buat.html'), ('file.html', 'file.html')):
        template = (HERE / source).read_text(encoding='utf8')
        (out / name).write_text(re.sub(r'%%([A-Z]+)%%', lambda m: parts[m[1]], template), encoding='utf8')
    return files
