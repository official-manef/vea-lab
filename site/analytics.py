"""Optional hosted analytics. The offline package never reads deployment settings."""
from hashlib import sha256
from html import escape
import json
import os
from pathlib import Path
import re

import discovery

# Scope the public build variable to the reviewed VEA stream. Recheck stream settings before repinning.
REVIEWED_SHA256 = 'd7b7316c8a3fbb9f5c7b5cc56433a57c90acfdb116bcb678a19067eb4dacb02a'
ROUTES = ('', 'guide', 'panduan', 'prompts', 'agen', 'benchmarks', 'pilot')
COPY = {
    'en': (
        'Analytics preferences', 'Optional Google Analytics',
        'With permission we send Google the public page name and counts of clicks on install, '
        'GitHub, guide, copy and download controls. Google receives network information such as '
        'your IP address. We exclude search text, prompts, link parameters and advertising. '
        'Your choice stays in this browser. You can turn this off here at any time.',
        'Allow analytics', 'Decline', 'Turn off analytics',
        'Off', 'On', 'Off. Browser storage is unavailable.', 'Google privacy policy'),
    'id': (
        'Pilihan analitik', 'Google Analytics opsional',
        'Jika kamu setuju, kami mengirim nama halaman publik dan jumlah klik tombol instalasi, '
        'GitHub, panduan, salin, dan unduh ke Google. Google menerima informasi jaringan seperti '
        'alamat IP. Kami mengecualikan kata pencarian, isi prompt, parameter tautan, dan iklan. '
        'Pilihanmu tersimpan di browser ini. Kamu bisa menonaktifkannya di sini kapan saja.',
        'Izinkan analitik', 'Tolak', 'Nonaktifkan analitik',
        'Nonaktif', 'Aktif', 'Nonaktif. Penyimpanan browser tidak tersedia.', 'Kebijakan privasi Google'),
}


def measurement_id(value, reviewed):
    if not value:
        return None
    if not re.fullmatch(r'G-[A-Z0-9]{10}', value) or sha256(value.encode()).hexdigest() != reviewed:
        raise ValueError('Unverified VEA GA4 measurement ID')
    return value


def inject(html, path, tag):
    if path not in ROUTES or not discovery.PAGES[path].get('index', True):
        return html
    marker = '</footer>'
    if html.count(marker) != 1 or 'id="vea-analytics"' in html:
        raise ValueError('Expected one unmodified page footer')
    page = discovery.PAGES[path]
    label, heading, description, accept, decline, revoke, off, on, failed, privacy = COPY[page['lang']]
    config = json.dumps(dict(id=tag, path='/' + path, title=page['title'],
                             off=off, on=on, failed=failed), ensure_ascii=False).replace('<', r'\u003c')
    script = Path(__file__).with_suffix('.js').read_text(encoding='utf8')
    if script.count('/*CONFIG*/null') != 1 or '</script' in script.lower():
        raise ValueError('Unexpected analytics script')
    script = script.replace('/*CONFIG*/null', config)
    panel = f"""<details id="vea-analytics" hidden>
<summary>{escape(label)}</summary>
<p><strong>{escape(heading)}</strong> · <output aria-live="polite">{off}</output></p>
<p>{escape(description)} <a href="https://policies.google.com/privacy" rel="noreferrer">{privacy}</a></p>
<button type="button" data-choice="yes">{accept}</button>
<button type="button" data-choice="no">{decline}</button>
<button type="button" data-choice="revoke" hidden>{revoke}</button>
</details>"""
    style = """<style>
#vea-analytics{max-width:42rem;color:var(--copy);font-size:0.9375rem;line-height:1.55}
#vea-analytics summary{cursor:pointer;padding:10px 0;text-decoration:underline;text-underline-offset:3px}
#vea-analytics p{font:inherit;margin:10px 0;max-width:58ch}
#vea-analytics button{font:inherit;padding:8px 14px;min-height:44px;border:1px solid var(--muted);border-radius:8px;background:var(--paper);color:var(--ink);cursor:pointer;margin:0 6px 6px 0}
#vea-analytics button:focus-visible,#vea-analytics summary:focus-visible{outline:2px solid currentColor;outline-offset:3px}
#vea-analytics [hidden],#vea-analytics[hidden]{display:none}
</style>"""
    return html.replace('</head>', style + '</head>').replace(marker, panel + marker + '<script>' + script + '</script>')


def configure(public):
    if os.environ.get('VERCEL_ENV') != 'production':
        return
    tag = measurement_id(os.environ.get('VEA_GA4_MEASUREMENT_ID'), REVIEWED_SHA256)
    if not tag:
        return
    for route in ROUTES:
        target = public / ((route or 'index') + '.html')
        target.write_text(inject(target.read_text(encoding='utf8'), route, tag), encoding='utf8')
