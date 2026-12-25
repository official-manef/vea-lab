"""Optional hosted analytics. The offline package never reads deployment settings."""
from hashlib import sha256
from html import escape
import base64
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
        'your IP address to estimate country and city. Analytics uses session cookies isolated to '
        'this site. We exclude search text, prompts, link parameters and advertising. '
        'Your choice stays in this browser. You can turn this off here at any time.',
        'Allow analytics', 'Decline', 'Turn off analytics',
        'Off', 'On', 'Off. Browser storage is unavailable.',
        'Off. Global Privacy Control or Do Not Track is enabled, or these settings '
        'cannot be read.', 'Google privacy policy'),
    'id': (
        'Pilihan analitik', 'Google Analytics opsional',
        'Jika kamu setuju, kami mengirim nama halaman publik dan jumlah klik tombol instalasi, '
        'GitHub, panduan, salin, dan unduh ke Google. Google menerima informasi jaringan seperti '
        'alamat IP untuk memperkirakan negara dan kota. Cookie analitik tersimpan selama sesi '
        'dan terpisah untuk situs ini. Kami mengecualikan pencarian, isi prompt, parameter tautan, dan iklan. '
        'Pilihanmu tersimpan di browser ini. Kamu bisa menonaktifkannya di sini kapan saja.',
        'Izinkan analitik', 'Tolak', 'Nonaktifkan analitik',
        'Nonaktif', 'Aktif', 'Nonaktif. Penyimpanan browser tidak tersedia.',
        'Nonaktif. Global Privacy Control atau Do Not Track aktif, atau pengaturan ini tidak dapat dibaca.', 'Kebijakan privasi Google'),
}


def measurement_id(value, reviewed):
    if not value:
        return None
    if not re.fullmatch(r'G-[A-Z0-9]{10}', value) or sha256(value.encode()).hexdigest() != reviewed:
        raise ValueError('Unverified VEA GA4 measurement ID')
    return value


def configured_script(name, config):
    script = Path(__file__).with_name(name).read_text(encoding='utf8')
    if script.count('/*CONFIG*/null') != 1 or '</script' in script.lower():
        raise ValueError('Unexpected analytics script')
    payload = json.dumps(config, ensure_ascii=False).replace('<', r'\u003c')
    return script.replace('/*CONFIG*/null', payload)


def write_frame(public, tag):
    pages = {'/' + route: discovery.PAGES[route]['title'] for route in ROUTES}
    script = configured_script('measure.js', dict(id=tag, pages=pages))
    digest = base64.b64encode(sha256(script.encode()).digest()).decode()
    policy = (f"default-src 'none'; base-uri 'none'; form-action 'none'; "
              f"script-src 'sha256-{digest}' https://www.googletagmanager.com/gtag/js; "
              "connect-src https://www.google-analytics.com/g/collect https://region1.google-analytics.com/g/collect")
    assets = public / 'vea-assets'
    assets.mkdir(exist_ok=True)
    with (assets / 'measure.html').open('x', encoding='utf8', newline='\n') as output:
        output.write(f'<!doctype html><html lang="en"><head><meta charset="utf-8">'
                     f'<meta name="robots" content="noindex,nofollow"><meta name="referrer" content="no-referrer">'
                     f'<meta http-equiv="Content-Security-Policy" content="{policy}">'
                     f'<title>VEA</title></head><body><script>{script}</script></body></html>')


def inject(html, path):
    if path not in ROUTES or not discovery.PAGES[path].get('index', True):
        return html
    marker = '</footer>'
    if html.count(marker) != 1 or 'id="vea-analytics"' in html:
        raise ValueError('Expected one unmodified page footer')
    page = discovery.PAGES[path]
    label, heading, description, accept, decline, revoke, off, on, failed, restricted, privacy = COPY[page['lang']]
    config = dict(path='/' + path, off=off, on=on, failed=failed, restricted=restricted)
    script = configured_script('analytics.js', config)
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
    write_frame(public, tag)
    for route in ROUTES:
        target = public / ((route or 'index') + '.html')
        target.write_text(inject(target.read_text(encoding='utf8'), route), encoding='utf8')
