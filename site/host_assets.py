"""Move only VEA's three reviewed fonts out of the hosted HTML copy."""
import base64
from hashlib import sha256
from pathlib import Path
import re

HERE = Path(__file__).resolve().parent
INLINE = re.compile(rb'data:font/woff2;base64,[A-Za-z0-9+/=]+(?=")')
URL = re.compile(rb'/vea-assets/font-[a-f0-9]{64}\.woff2')


def fonts(site=HERE):
    entries = {}
    for face in ('dm-sans', 'newsreader', 'newsreader-italic'):
        data = (site / 'overview' / (face + '.woff2')).read_bytes()
        if not (48 <= len(data) <= 256 * 1024 and data.startswith(b'wOF2')
                and int.from_bytes(data[8:12], 'big') == len(data)):
            raise ValueError('Invalid WOFF2 asset')
        name = 'font-' + sha256(data).hexdigest() + '.woff2'
        entries[b'data:font/woff2;base64,' + base64.b64encode(data)] = name, data
    return entries


def externalize(public):
    assets = public / 'vea-assets'
    if assets.exists() or assets.is_symlink():
        raise ValueError('Use a fresh hosted output directory')
    approved = fonts()
    replace = {src: b'/vea-assets/' + name.encode('ascii') for src, (name, _) in approved.items()}
    reverse = {url: key for key, url in replace.items()}
    pages = {}
    for page in sorted(public.glob('*.html')):
        if page.name == 'file.html':
            continue
        data = page.read_bytes()
        if b'/vea-assets/' in data:
            raise ValueError('Unexpected existing asset reference')
        changed = INLINE.sub(lambda m: replace.get(m.group(), m.group()), data)
        if set(URL.findall(changed)) != reverse.keys() or URL.sub(lambda m: reverse[m.group()], changed) != data:
            raise ValueError('Incomplete or irreversible hosted font substitution')
        pages[page] = changed
    if not pages:
        raise ValueError('Missing hosted pages')
    assets.mkdir()
    for name, content in approved.values():
        (assets / name).write_bytes(content)
        if sha256((assets / name).read_bytes()).hexdigest() != name[5:-6]:
            raise ValueError('Hosted font digest mismatch')
    for page, content in pages.items():
        page.write_bytes(content)
    return len(pages), len(approved)
