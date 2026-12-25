"""Offline checks for release gating. Only a synthetic ID is used here."""
from hashlib import sha256
import os
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

import analytics
import discovery

FAKE = 'G-TEST000000'


def fixture(source, output):
    """Build intercepted browser fixtures in an empty directory, never in public/."""
    if output.exists() or output.name == 'public':
        raise ValueError('Use a fresh fixture directory')
    output.mkdir()
    # Include same-origin examples for the intercepted browser session.
    import shutil
    shutil.copytree(source / 'contoh', output / 'contoh')
    analytics.write_frame(output, FAKE)
    for page in source.glob('*.html'):
        path = '' if page.stem == 'index' else page.stem
        html = page.read_text(encoding='utf8')
        if 'id="vea-analytics"' in html:
            raise ValueError('Expected an offline export')
        (output / page.name).write_text(analytics.inject(html, path), encoding='utf8')


class ConsentTests(unittest.TestCase):
    def test_unknown_ids_never_ship(self):
        self.assertIsNone(analytics.measurement_id('', None))
        for bad in ['G-abc1234567', 'G-TEST000000\n', ' G-TEST000000', 'G-TEST00000<', 'test']:
            with self.assertRaises(ValueError):
                analytics.measurement_id(bad, sha256(bad.encode()).hexdigest())
        for unverified in (None, analytics.REVIEWED_SHA256, 'G-OTHER00000'):
            with self.assertRaises(ValueError):
                analytics.measurement_id(FAKE, unverified)

    def test_routes_and_origins(self):
        src = '<html><head></head><body><footer></footer></body></html>'
        for route in [*discovery.PAGES, 'file', 'api', 'api/mcp', 'agent.md', 'Guide', 'guide/', 'foo']:
            text = analytics.inject(src, route)
            if route not in ('', 'guide', 'panduan', 'prompts', 'agen', 'pilot', 'benchmarks'):
                self.assertEqual(src, text)
                continue
            self.assertIn('Pilihan analitik' if route in ('panduan', 'agen') else 'Analytics preferences', text)
            self.assertIn('Global Privacy Control', text)
            self.assertIn('Do Not Track', text)
            self.assertIn('pengaturan ini' if route in ('panduan', 'agen') else 'these settings', text)
            self.assertNotIn('<script src', text)
            self.assertEqual(text.count('</script>'), 1)
            with self.assertRaises(ValueError):
                analytics.inject(text, route)

    def test_production_only_and_reversible(self):
        with tempfile.TemporaryDirectory() as tmp, patch.dict(os.environ, {}, clear=True), \
                patch.object(analytics, 'REVIEWED_SHA256', sha256(FAKE.encode()).hexdigest()):
            root = Path(tmp)
            for path in analytics.ROUTES:
                (root / ((path or 'index') + '.html')).write_text('<head></head><footer></footer>')
            index = root / 'index.html'
            start = index.read_bytes()
            analytics.configure(root)
            self.assertEqual(index.read_bytes(), start)
            os.environ.update(VERCEL_ENV='production')
            analytics.configure(root)
            self.assertEqual(index.read_bytes(), start)
            os.environ.update(VEA_GA4_MEASUREMENT_ID='G-OTHER00000')
            with self.assertRaises(ValueError):
                analytics.configure(root)
            self.assertEqual(index.read_bytes(), start)
            os.environ.update(VERCEL_ENV='preview', VEA_GA4_MEASUREMENT_ID=FAKE)
            analytics.configure(root)
            self.assertEqual(index.read_bytes(), start)
            self.assertFalse((root / 'vea-assets').exists())
            os.environ.update(VERCEL_ENV='production')
            analytics.configure(root)
            self.assertNotIn(FAKE, index.read_text())
            self.assertIn("id=\"vea-analytics\"", index.read_text())
            self.assertIn(FAKE, (root / 'vea-assets/measure.html').read_text())

    def test_frame_is_limited_to_the_reviewed_origin_and_script(self):
        import base64
        import json
        import re
        with tempfile.TemporaryDirectory() as tmp:
            out = Path(tmp)
            analytics.write_frame(out, FAKE)
            html = (out / 'vea-assets/measure.html').read_text()
            script = html.split('<script>', 1)[1].split('</script>')[0]
            expected = base64.b64encode(sha256(script.encode()).digest()).decode()
            self.assertIn("script-src 'sha256-" + expected + "'", html)
            self.assertNotIn('unsafe-inline', html)
            self.assertIn('noindex,nofollow', html)
            self.assertEqual(html.count(FAKE), 1)
            with self.assertRaises(FileExistsError):
                analytics.write_frame(out, FAKE)
        routes = json.loads((Path(__file__).resolve().parents[1] / 'vercel.json').read_text())['routes']
        rule, = [r for r in routes if re.fullmatch(r.get('src', ''), '/vea-assets/measure.html')]
        self.assertEqual(rule['headers']['Content-Security-Policy'], 'frame-ancestors https://vea.manef.dev')
        self.assertEqual(rule['headers']['Cache-Control'], 'no-store')
        self.assertIn('noindex', rule['headers']['X-Robots-Tag'])


if __name__ == '__main__':
    if len(sys.argv) == 4 and sys.argv[1] == '--fixture':
        fixture(Path(sys.argv[2]), Path(sys.argv[3]))
    else:
        unittest.main()
