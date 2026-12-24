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
    for page in source.glob('*.html'):
        path = '' if page.stem == 'index' else page.stem
        html = page.read_text(encoding='utf8')
        if 'id="vea-analytics"' in html:
            raise ValueError('Expected an offline export')
        (output / page.name).write_text(analytics.inject(html, path, FAKE), encoding='utf8')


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
            text = analytics.inject(src, route, FAKE)
            if route not in ('', 'guide', 'panduan', 'prompts', 'agen', 'pilot', 'benchmarks'):
                self.assertEqual(src, text)
                continue
            self.assertIn('Pilihan analitik' if route in ('panduan', 'agen') else 'Analytics preferences', text)
            self.assertNotIn('<script src', text)
            self.assertEqual(text.count('</script>'), 1)
            with self.assertRaises(ValueError):
                analytics.inject(text, route, FAKE)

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
            os.environ.update(VERCEL_ENV='production')
            analytics.configure(root)
            self.assertIn(FAKE, index.read_text())


if __name__ == '__main__':
    if len(sys.argv) == 4 and sys.argv[1] == '--fixture':
        fixture(Path(sys.argv[2]), Path(sys.argv[3]))
    else:
        unittest.main()
