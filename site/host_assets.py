"""Static assets for the hosted copy. Never modify the offline package."""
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


# Public proof of control for vea.manef.dev, published at /<key>.txt.
# This is a static file only. Deployments never notify search engines.
INDEXNOW_KEY = '6f33d0bae08cd800209fa1abe4a05904'


def write_indexnow(public, environment):
    if environment != 'production':
        return
    with (public / (INDEXNOW_KEY + '.txt')).open('xb') as output:
        output.write(INDEXNOW_KEY.encode('ascii'))


def hosted_policy(page, data):
    """Match the two offline CSP meta tags exactly at the font directive."""
    if page.name not in ('prompt-studio.html', 'leaderboard.html'):
        return data
    tag = rb'<meta http-equiv="Content-Security-Policy" content="[^"]+">'
    policies = re.findall(tag, data)
    directive = b'font-src data:;'
    if len(policies) != 1 or policies[0].count(directive) != 1:
        raise ValueError(f'Unexpected offline font policy in {page.name}')
    policy = policies[0]
    return data.replace(policy, policy.replace(directive, b"font-src 'self';"), 1)


def externalize(public):
    assets = public / 'vea-assets'
    if assets.exists() or assets.is_symlink():
        raise ValueError('Use a fresh hosted output directory')
    approved = fonts()
    replace = {src: b'/vea-assets/' + name.encode('ascii') for src, (name, _) in approved.items()}
    reverse = {url: key for key, url in replace.items()}
    # Inline @font-face can send the full page query even with a no-referrer response.
    # Start the same anonymous font requests explicitly, after the page CSP and before CSS.
    preloads = b''.join(
        b'<link rel="preload" as="font" type="font/woff2" crossorigin referrerpolicy="no-referrer" href="'
        + url + b'">\n' for url in reverse)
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
        marker = b'<style>@font-face'
        if changed.count(marker) != 1:
            raise ValueError('Cannot place hosted font preloads in ' + page.name)
        pages[page] = hosted_policy(page, changed).replace(marker, preloads + marker, 1)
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
