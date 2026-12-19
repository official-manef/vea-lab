"""Validate HTML before JavaScript, discovery files and the public archive contract."""
import ast
import json
import struct
import sys
import xml.etree.ElementTree as ET
from html.parser import HTMLParser
from pathlib import Path
import discovery
from urllib.robotparser import RobotFileParser

out = Path(sys.argv[1])
origin = 'https://vea.manef.dev/'
author = 'Rahman Fakhru'
paths = {'': 'en', 'guide.html': 'en', 'panduan.html': 'id', 'benchmarks.html': 'en', 'pilot.html': 'en'}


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
for bot in ('Googlebot', 'Bingbot', 'OAI-SearchBot', 'Twitterbot'):
    for path in [*paths, 'vea-lab.png', 'llms.txt']:
        assert robots.can_fetch(bot, origin + path)
    assert not robots.can_fetch(bot, origin + 'api/mcp')
titles, descriptions = set(), set()
for path, lang in paths.items():
    src = read(path or 'index.html')
    page = Page(src)
    assert page.one('html')['lang'] == lang
    page.one('h1')
    page.one('title')
    assert len(page.ld) == 1
    assert page.one('link', rel='canonical')['href'] == origin + path
    assert page.one('meta', property='og:url')['content'] == origin + path
    assert page.one('meta', name='author')['content'] == author
    assert page.one('meta', name='twitter:card')['content'] == 'summary_large_image'
    assert 'noindex' not in page.one('meta', name='robots')['content']
    image = page.one('meta', property='og:image')['content']
    assert image == page.one('meta', name='twitter:image')['content'] == origin + 'vea-lab.png'
    graph = {node['@type']: node for node in page.ld[0]['@graph']}
    person = graph['Person']
    doc = graph['TechArticle' if path and path != 'pilot.html' else 'WebPage']
    assert person['name'] == author and doc['author']['@id'] == person['@id']
    assert doc['url'] == origin + path and doc['inLanguage'] == lang
    assert doc['name'] == page.one('meta', property='og:title')['content']
    assert doc['description'] == page.one('meta', name='description')['content']
    assert '<title>' + doc['name'] + '</title>' in src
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
    titles.add(doc['name'])
    descriptions.add(doc['description'])
    for link in page.find('a'):
        dest = link.get('href', '').split('#')[0]
        if dest.startswith('/'):
            assert (out / (dest[1:] or 'index.html')).is_file(), dest
    if path:
        assert len(page.find('script')) == 1 and 'src' not in page.one('script')
        assert origin + path in read('llms.txt')
        if path in ('benchmarks.html', 'pilot.html'):
            assert not page.find('link', rel='alternate')
            if path == 'pilot.html':
                assert page.find('a', href='https://rahmanef.com/en/contact')
                assert 'proposed test' in src
                assert '20 requests per model' in src and 'partner/CONSENT.md' in src
            else:
                assert len(page.find('table')) == 2 and '14,000-character' in src
                assert page.find('a', href='/pilot.html')
                assert '130 checks' in src and '11/15' in src and '82.7 s' in src
                assert '41/45 to 43/45' in src and '8/9 to 7/9' in src
            continue
        for code, target in [('en', 'guide.html'), ('id', 'panduan.html'), ('x-default', 'guide.html')]:
            assert page.one('link', rel='alternate', hreflang=code)['href'] == origin + target
        assert origin + path in read('llms.txt')
        assert 'python3 vea.py start website --profile core --skill growth-seo' in src
    else:
        page.one('section', id='planner-help')
        for target in ('/guide.html', '/panduan.html', '/benchmarks.html', '/pilot.html'):
            assert page.find('a', href=target)
assert len(titles) == len(descriptions) == len(paths)
png = (out / 'vea-lab.png').read_bytes()
assert png.startswith(b'\x89PNG\r\n\x1a\n') and struct.unpack('>II', png[16:24]) == (1200, 630)
texts = ast.literal_eval(read('_vea/data.py').split('\nTEXTS = ', 1)[1])
assert texts and 'memory' not in texts
print('Discovery checks passed for all pages, social image, crawler rules and public guides.')
