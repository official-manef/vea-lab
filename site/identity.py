"""Build local icon files and fingerprint share cards without a rendering dependency."""
from hashlib import sha256
import json
from pathlib import Path
import struct
from xml.etree import ElementTree
from urllib.parse import quote

HERE = Path(__file__).resolve().parent
BRAND = HERE / 'brand'
MARK = (HERE / 'vea.svg').read_text(encoding='utf8').strip()
# Preserve the entire Pulas drawing, including the open strokes and antenna tip.
ROOT = ElementTree.fromstring(MARK)
VIEWBOX = ROOT.attrib['viewBox']
INK = ROOT.attrib['fill']
SHAPES = MARK.split('>', 1)[1].rsplit('</svg>', 1)[0].strip()
SYMBOL = (f'<svg width="24" height="24" viewBox="{VIEWBOX}" fill="currentColor" aria-hidden="true">'
          + SHAPES.replace(INK, 'currentColor') + '</svg>')
MOTION = (BRAND / 'pulas.css').read_text(encoding='utf8').strip()
PAPER = '#fcfaf8'
FAVICON = (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{VIEWBOX}" fill="{INK}">'
           f'<rect width="100%" height="100%" rx="16" fill="{PAPER}"/>{SHAPES}</svg>')
ICON_VERSION = sha256(FAVICON.encode()).hexdigest()[:12]
# The inline fallback also works when opening a standalone HTML file offline.
ICONS = f'''<link rel="icon" type="image/svg+xml" href="data:image/svg+xml,{quote(FAVICON)}">
<link rel="icon" type="image/svg+xml" sizes="any" href="/favicon.svg?v={ICON_VERSION}">
<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png?v={ICON_VERSION}">
<link rel="manifest" href="/site.webmanifest">
<meta name="theme-color" content="{PAPER}">
<meta name="application-name" content="VEA Lab">
<meta name="apple-mobile-web-app-title" content="VEA Lab">'''
CAPTIONS = json.loads((BRAND / 'captions.json').read_text(encoding='utf8'))
CARDS = {}
for slug, lines in CAPTIONS.items():
    source = HERE / 'vea-lab.png' if slug == 'index' else BRAND / f'share-{slug}.png'
    digest = sha256(source.read_bytes()).hexdigest()[:12]
    CARDS[slug] = (f'vea-{slug}-{digest}.png', 'VEA Lab · ' + ' '.join(lines), source)


def loading(label):
    """A slow document can paint this before its inline catalog finishes parsing."""
    return f'''<div id="vea-loading" class="pulas-loading" role="status" hidden>{SYMBOL}{label}</div>
<script>
(() => {{
  const indicator = document.getElementById('vea-loading')
  const reveal = setTimeout(() => {{ indicator.hidden = false }}, 200)
  document.addEventListener('DOMContentLoaded', () => {{
    clearTimeout(reveal)
    indicator.remove()
  }}, {{once:true}})
}})()
</script>'''


def ico():
    """Embed the three original PNG sizes in a Windows icon directory."""
    sizes = (16, 32, 48)
    header = struct.pack('<HHH', 0, 1, len(sizes))
    pixels = bytearray()
    for size in sizes:
        data = (BRAND / f'icon-{size}.png').read_bytes()
        header += struct.pack('<BBBBHHII', size, size, 0, 0, 1, 24, len(data),
                              6 + len(sizes) * 16 + len(pixels))
        pixels.extend(data)
    return header + pixels


def write(out):
    assets = {'favicon.svg': FAVICON.encode(), 'favicon.ico': ico(),
              'vea.svg': MARK.encode(), 'apple-touch-icon.png': (BRAND / 'icon-180.png').read_bytes()}
    manifest = dict(name='VEA Lab', short_name='VEA', start_url='/', scope='/',
                    display='browser', background_color=PAPER, theme_color=PAPER, icons=[])
    for size in (192, 512):
        name = f'icon-{size}.png'
        assets[name] = (BRAND / name).read_bytes()
        manifest['icons'].append(dict(src='/' + name, sizes=f'{size}x{size}', type='image/png'))
    assets['site.webmanifest'] = json.dumps(manifest, indent=2).encode()
    for name, _, source in CARDS.values():
        assets[name] = source.read_bytes()
    # Keep existing previews that still reference the original image URL working.
    assets['vea-lab.png'] = assets[CARDS['index'][0]]
    for name, data in assets.items():
        (out / name).write_bytes(data)
    return set(assets)
