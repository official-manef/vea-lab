"""Compare the hosted font output with the original offline pages."""
from hashlib import sha256
import json
from pathlib import Path
import re
import shutil
import tempfile
import unittest

import host_assets as host


class Hosted(unittest.TestCase):
    def test_only_approved_data_uris(self):
        with tempfile.TemporaryDirectory() as tmp:
            public = Path(tmp)
            other = b'data:font/woff2;base64,b3RoZXI='
            data = b'<style>@font-face"' + b'","'.join([*host.fonts(), other]) + b'"</style>'
            (public / 'index.html').write_bytes(data)
            (public / 'file.html').write_bytes(data)
            (public / 'docs').mkdir()
            (public / 'docs/sample.html').write_bytes(data)
            (public / 'vea-chat.zip').write_bytes(data)
            self.assertEqual(host.externalize(public), (1, 3))
            result = (public / 'index.html').read_bytes()
            self.assertIn(other, result)
            links, css = result.split(b'<style>', 1)
            self.assertEqual(links.count(b'<link rel="preload" as="font" type="font/woff2" '
                                         b'crossorigin referrerpolicy="no-referrer"'), 3)
            self.assertEqual(len(set(host.URL.findall(css))), 3)
            self.assertCountEqual(host.URL.findall(links), host.URL.findall(css))
            for name in ('file.html', 'docs/sample.html', 'vea-chat.zip'):
                self.assertEqual((public / name).read_bytes(), data)
            with self.assertRaises(ValueError):
                host.externalize(public)

    def test_corrupt_font_and_stale_hosted_paths(self):
        with tempfile.TemporaryDirectory() as tmp:
            site = Path(tmp)
            (site / 'overview').mkdir()
            for face in ('dm-sans', 'newsreader', 'newsreader-italic'):
                name = 'overview/' + face + '.woff2'
                shutil.copyfile(host.HERE / name, site / name)
            (site / name).write_bytes(b'wOF2')
            with self.assertRaises(ValueError):
                host.fonts(site)
            for bad in (b'/vea-assets/stale', b'<html>missing</html>'):
                (site / 'index.html').write_bytes(bad)
                with self.assertRaises(ValueError):
                    host.externalize(site)

    def test_hosted_csp_only_changes_the_two_font_directives(self):
        policy = (b'<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; '
                  b'font-src data:; connect-src \'none\'; form-action \'none\'">')
        marker = b'<p>font-src data:;</p>'
        data = policy + marker
        for name in ('prompt-studio.html', 'leaderboard.html'):
            page = Path(name)
            self.assertEqual(host.hosted_policy(page, data),
                             policy.replace(b'font-src data:;', b"font-src 'self';") + marker)
            for broken in (marker, policy + policy, policy.replace(b'data:', b'*')):
                with self.assertRaises(ValueError):
                    host.hosted_policy(page, broken)
        self.assertEqual(host.hosted_policy(Path('guide.html'), data), data)

    def test_indexnow_proof_is_production_only_and_never_overwrites(self):
        with tempfile.TemporaryDirectory() as tmp:
            public = Path(tmp)
            self.assertRegex(host.INDEXNOW_KEY, r'^[a-f0-9]{32}$')
            for env in (None, '', 'preview', 'development'):
                host.write_indexnow(public, env)
                self.assertFalse(list(public.iterdir()))
            host.write_indexnow(public, 'production')
            proof, = public.iterdir()
            self.assertEqual(proof.name, host.INDEXNOW_KEY + '.txt')
            self.assertEqual(proof.read_bytes(), host.INDEXNOW_KEY.encode('ascii'))
            with self.assertRaises(FileExistsError):
                host.write_indexnow(public, 'production')

    def test_cache_only_for_hashed_files(self):
        routes = json.loads((host.HERE.parent / 'vercel.json').read_text())['routes']
        cache, = [rule for rule in routes if 'vea-assets/font-' in rule.get('src', '')]
        self.assertTrue(cache['continue'])
        self.assertEqual(cache['headers']['Cache-Control'], 'public, max-age=31536000, immutable')
        for name, content in host.fonts().values():
            self.assertRegex('/vea-assets/' + name, cache['src'])
            self.assertIn(sha256(content).hexdigest(), name)
        for path in ['/vea-assets/font-a.woff2', '/vea-assets/font-' + '0'*64 + '.js',
                     '/index.html', '/api/mcp', '/file', '/vea-assets/measure.html', '/vea-assets/avatar-' + '0'*64 + '.woff2']:
            self.assertIsNone(re.fullmatch(cache['src'], path))


if __name__ == '__main__':
    unittest.main()
