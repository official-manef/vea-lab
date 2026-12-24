"""Validate HTML before JavaScript, discovery files and the public archive contract."""
import ast
import json
from hashlib import sha256
import struct
import sys
import xml.etree.ElementTree as ET
from html.parser import HTMLParser
from pathlib import Path
import discovery
import identity
from urllib.robotparser import RobotFileParser

out = Path(sys.argv[1])
origin = 'https://vea.manef.dev/'
author = 'Rahman Fakhru'
paths = {p: d['lang'] for p, d in discovery.PAGES.items() if d.get('index', True)}


class Page(HTMLParser):
    def __init__(self, source):
        super().__init__()
        self.tags, self.ld, self.stack = [], [], []
        self.feed(source)
        self.close()

    def handle_starttag(self, tag, attrs):
        data = dict(attrs)
        self.tags.append((tag, data))
        if tag == 'script':
            self.stack.append(data.get('type'))

    def handle_data(self, value):
        if self.stack and self.stack[-1] == 'application/ld+json':
            self.ld.append(json.loads(value))

    def handle_endtag(self, tag):
        if tag == 'script':
            self.stack.pop()

    def find(self, tag, **attrs):
        return [d for name, d in self.tags if tag == name and attrs.items() <= d.items()]

    def one(self, tag, **attrs):
        items = self.find(tag, **attrs)
        assert len(items) == 1, (tag, attrs, len(items))
        return items[0]


def read(name):
    return (out / name).read_text(encoding='utf8')


robots = RobotFileParser()
robots.parse(read('robots.txt').splitlines())
assert robots.site_maps() == [origin + 'sitemap.xml']
tree = ET.parse(out / 'sitemap.xml')
assert sorted(n.text for n in tree.findall('.//{http://www.sitemaps.org/schemas/sitemap/0.9}loc')) == sorted(origin + p for p in paths)
revision = '2026-12-25'
updated = {'', 'guide', 'panduan'}
xmlns = '{http://www.sitemaps.org/schemas/sitemap/0.9}'
dates = {u.findtext(xmlns + 'loc'): u.findtext(xmlns + 'lastmod') for u in tree.getroot()}
assert dates == {origin + p: revision if p in updated else None for p in paths}
update_link = 'https://github.com/rahmanef63/vea/blob/main/docs/install.md#update-or-remove'
assert update_link in read('llms.txt') and '47 public AI agent skills' in read('llms.txt')
for bot in ('Googlebot', 'Bingbot', 'OAI-SearchBot', 'Twitterbot'):
    for path in [*paths, 'vea-lab.png', 'llms.txt']:
        assert robots.can_fetch(bot, origin + path)
    assert not robots.can_fetch(bot, origin + 'api/mcp')
titles, descriptions = set(), set()
tools = {p: d['lang'] for p, d in discovery.PAGES.items() if p not in paths}
cards = set()


def dimensions(data):
    assert data.startswith(b'\x89PNG\r\n\x1a\n')
    return struct.unpack('>II', data[16:24])


shell_css = (Path(__file__).parent / 'shell.css').read_text(encoding='utf8').split('body{font-size', 1)[1]
for path, lang in (paths | tools).items():
    src = read((path or 'index') + '.html')
    # Every page uses the same frame.
    assert src.count(shell_css) == 1, path
    assert src.count('<header class="site-head">') == src.count('<footer class="site-foot frame">') == 1, path
    foot = src.split('<footer', 1)[1].split('</footer>', 1)[0]
    assert all(f'href="/{p}"' in foot for p in discovery.PAGES), path
    page = Page(src)
    assert page.one('html')['lang'] == lang
    if path in paths:
        page.one('h1')
    page.one('title')
    assert len(page.ld) == 1
    assert page.one('link', rel='canonical')['href'] == origin + path
    assert page.one('meta', property='og:url')['content'] == origin + path
    assert page.one('meta', name='author')['content'] == author
    assert page.one('meta', name='twitter:card')['content'] == 'summary_large_image'
    assert ('noindex' in page.one('meta', name='robots')['content']) == (path in tools)
    page.one('link', rel='icon', href='/favicon.svg?v=' + identity.ICON_VERSION)
    page.one('link', rel='apple-touch-icon', href='/apple-touch-icon.png?v=' + identity.ICON_VERSION, sizes='180x180')
    interactive = not path or path in tools
    assert src.count(identity.MOTION) == int(interactive), path
    if interactive:
        loader = page.one('div', id='vea-loading', role='status')
        assert 'hidden' in loader and loader['class'] == 'pulas-loading'
        assert "document.addEventListener('DOMContentLoaded'" in src and 'indicator.remove()' in src
    else:
        assert 'vea-loading' not in src
    assert identity.SYMBOL in src and '%%SYMBOL%%' not in src, path
    page.one('link', rel='manifest', href='/site.webmanifest')
    assert page.one('meta', name='theme-color')['content'] == '#fcfaf8'
    assert page.one('meta', property='og:locale')['content'] == ('id_ID' if lang == 'id' else 'en_US')
    image = page.one('meta', property='og:image')['content']
    assert image == page.one('meta', name='twitter:image')['content'] == page.one('meta', property='og:image:secure_url')['content']
    alt = page.one('meta', property='og:image:alt')['content']
    assert alt and alt == page.one('meta', name='twitter:image:alt')['content']
    assert image.startswith(origin + 'vea-' + (path or 'index') + '-')
    assert robots.can_fetch('Twitterbot', image)
    data = (out / image.removeprefix(origin)).read_bytes()
    assert image.endswith('-' + sha256(data).hexdigest()[:12] + '.png')
    assert dimensions(data) == (1200, 630)
    assert page.one('meta', property='og:image:type')['content'] == 'image/png'
    assert tuple(int(page.one('meta', property='og:image:'+k)['content']) for k in ('width','height')) == (1200,630)
    cards.add(sha256(data).digest())
    if not path:
        assert (out / 'vea-lab.png').read_bytes() == data
    graph = {node['@type']: node for node in page.ld[0]['@graph']}
    person = graph['Person']
    doc = graph['TechArticle' if path in ('guide','panduan','benchmarks') else 'WebPage']
    assert person['name'] == author and doc['author']['@id'] == person['@id']
    assert doc['url'] == origin + path and doc['inLanguage'] == lang
    assert doc['name'] == page.one('meta', property='og:title')['content']
    assert doc['description'] == page.one('meta', name='description')['content']
    assert '<title>' + doc['name'] + '</title>' in src
    assert doc['image'] == doc['primaryImageOfPage']['url'] == image
    assert doc['name'] == page.one('meta', name='twitter:title')['content']
    assert doc['description'] == page.one('meta', name='twitter:description')['content'] == page.one('meta', property='og:description')['content']
    assert doc['dateModified'] == (revision if path in updated else '2026-12-23')
    if path == '':
        assert doc['name'] == 'VEA Lab – Find AI agent skills and plan workflows'
        assert '47 public AI agent skills' in doc['description']
        assert '<h1>Find the right <em>AI agent skills</em></h1>' in src
        page.one('a', href='/guide#update')
    if path in ('guide', 'panduan'):
        page.one('h2', id='update')
        page.one('h2', id='choose')
        for fragment in ('vea search "vertical product demo" --explain',
                         'vea route "review code and check accessibility" --debug',
                         'vea start website', '41/45', '43/45', '8/9', '7/9', '130',
                         '47', '48', 'Memory', 'vea-video-product', '/api/compact'):
            assert fragment in src, (path, fragment)
        assert page.find('a', href='/benchmarks')
        page.one('a', href=update_link)
        assert 'git pull --ff-only' in src and 'git status' in src and 'Rust' in src
        assert src.index('git clone') < src.index('id="update"') < src.index('id="connect"')
    if doc['@type'] == 'TechArticle':
        assert page.one('meta', property='article:modified_time')['content'] == doc['dateModified']
    titles.add(doc['name'])
    descriptions.add(doc['description'])
    page.one('footer')
    assert author not in src.split('<body>', 1)[1].split('<footer', 1)[0]
    assert author in src.split('<footer', 1)[1].split('</footer>', 1)[0]
    assert page.find('a', rel='author', href='https://github.com/rahmanef63')
    footer = src.split('<footer', 1)[1].split('</footer>', 1)[0]
    support = [a['href'] for a in page.find('a') if 'buymeacoffee.com' in a.get('href', '')]
    if discovery.COFFEE_HANDLE:
        assert support == ['https://buymeacoffee.com/' + discovery.COFFEE_HANDLE]
        assert support[0] in footer
    else:
        assert not support
    for link in page.find('a'):
        dest = link.get('href', '').split('#')[0]
        if dest.startswith('/'):
            file = dest[1:] or 'index'
            assert (out / (file if '.' in file else file + '.html')).is_file(), dest
    if path in tools:
        continue
    if path == 'prompts':
        assert len(page.find('article')) == len(page.find('p', lang='id')) == 30
        assert not any('src' in s for s in page.find('script'))
        continue
    if path == 'agen':
        agents = [i['id'].removeprefix('pilih-') for i in page.find('input', type='radio')]
        assert agents[0] == 'seo' and {p.stem for p in (out / 'agents').glob('*.md')} == {*agents, 'index'}
        for agent in agents:
            # Both copied texts and the index point to a file that is really exported.
            assert src.count(f'{origin}agents/{agent}.md') == 2 and f'{origin}agents/{agent}.md' in read('agents/index.md')
        assert origin + 'agents/index.md' in read('agent.md') and origin + 'agents/index.md' in read('llms.txt')
        assert '%%' not in src and not any('src' in s for s in page.find('script'))
        continue
    if path == 'buat':
        assert len(page.find('script')) == 2 and not any('src' in s for s in page.find('script'))
        assert origin + path in read('llms.txt') and '%%' not in src
        assert len(page.find('input', type='radio')) == len(page.find('a', **{'class': 'get'})) == 3
        for image in page.find('img'):
            assert image['alt'] and (out / image['src'].lstrip('/')).is_file()
        continue
    if path:
        assert len(page.find('script')) == 1 and 'src' not in page.one('script')
        assert origin + path in read('llms.txt')
        if path in ('benchmarks', 'pilot'):
            assert not page.find('link', rel='alternate')
            if path == 'pilot':
                assert page.find('a', href='https://rahmanef.com/en/contact')
                assert 'proposed test' in src
                assert '20 requests per model' in src and 'partner/CONSENT.md' in src
            else:
                assert len(page.find('table')) == 2 and '14,000-character' in src
                assert page.find('a', href='/pilot')
                assert '130 checks' in src and '11/15' in src and '82.7 s' in src
                assert '41/45 to 43/45' in src and '8/9 to 7/9' in src
            continue
        for code, target in [('en', 'guide'), ('id', 'panduan'), ('x-default', 'guide')]:
            assert page.one('link', rel='alternate', hreflang=code)['href'] == origin + target
        assert origin + path in read('llms.txt')
        assert 'python3 vea.py start website --profile core --skill growth-seo' in src
    else:
        page.one('section', id='about')
assert len(titles) == len(descriptions) == len(cards) == len(paths | tools)
assert dimensions((out / 'apple-touch-icon.png').read_bytes()) == (180, 180)
manifest = json.loads(read('site.webmanifest'))
assert manifest['start_url'] == '/' and manifest['name'] == 'VEA Lab'
assert {entry['sizes'] for entry in manifest['icons']} == {'192x192', '512x512'}
for entry in manifest['icons']:
    assert dimensions((out / entry['src'].lstrip('/')).read_bytes()) == tuple(map(int, entry['sizes'].split('x')))
ico = (out / 'favicon.ico').read_bytes()
assert struct.unpack_from('<HHH', ico) == (0, 1, 3)
for i, size in enumerate((16, 32, 48)):
    width, height, length, offset = struct.unpack_from('<BB6xII', ico, 6 + i * 16)
    assert dimensions(ico[offset:offset + length]) == (size, size) == (width, height)
assert read('vea.svg') == identity.MARK
favicon = ET.fromstring(read('favicon.svg'))
symbol = ET.fromstring(read('vea.svg'))
assert favicon.attrib['viewBox'] == symbol.attrib['viewBox']
assert [ET.tostring(e).strip() for e in favicon[1:]] == [ET.tostring(e).strip() for e in symbol]
assert len(symbol.findall('.//{*}path')) == 4 and symbol.find('.//{*}circle') is not None
assert 'prefers-reduced-motion: no-preference' in identity.MOTION
assert 'animation-iteration-count:infinite' in identity.MOTION
for part in ('head', 'eyes', 'arms', 'antenna'):
    assert symbol.find(f'.//*[@class="pulas-{part}"]') is not None
    assert f'.pulas-loading .pulas-{part} ' in identity.MOTION
for asset in ('vea.svg', 'favicon.svg'):
    assert '@keyframes' not in read(asset) and '<animate' not in read(asset)
texts = ast.literal_eval(read('_vea/data.py').split('\nTEXTS = ', 1)[1])
assert texts and 'memory' not in texts
print('Discovery checks passed for all pages, social image, crawler rules and public guides.')
