"""Check the public Vercel export from site/package.py without network access."""
import re
import sys
from pathlib import Path

out = Path(sys.argv[1]).resolve()
required = {
    'benchmarks.html', 'pilot.html', 'guide.html', 'panduan.html', 'sitemap.xml', 'robots.txt', 'llms.txt', 'vea-lab.png',
    'index.html', 'LICENSE.txt', 'NOTICE.txt', 'LICENSE-APACHE-2.0.txt',
    'api/mcp.py', 'api/compact.py',
    '_vea/__init__.py', '_vea/data.py', '_vea/vea_rank.py', '_vea/vea_engine.py',
    '_vea/vea_mcp.py', '_vea/vea_cases.py',
}
actual = {p.relative_to(out).as_posix() for p in out.rglob('*') if p.is_file()}
assert actual == required, (sorted(required - actual), sorted(actual - required))
assert not any('__pycache__' in p.parts or p.suffix in ('.pyc', '.env') or p.name.startswith('.')
               for p in out.rglob('*')), 'cache or hidden private file in export'

html = (out / 'index.html').read_text(encoding='utf8')
assert '%%' not in html, 'unreplaced template placeholder'
assert not re.search(r'<script[^>]+\bsrc\s*=', html, re.I), 'external script tag in standalone export'
assert not re.search(r'<link[^>]+rel=["\']?stylesheet', html, re.I), 'external stylesheet in standalone export'
for token in ('const DATA=', 'window.VEAR', 'evidence', 'rona', 'three-files', 'compare', 'methodology'):
    assert token in html, 'missing built token: ' + token
for forbidden in ('session_token', 'api_key', 'BEGIN PRIVATE KEY', 'OLLAMA_API_KEY', 'GITHUB_TOKEN'):
    assert forbidden not in html, 'private token leaked: ' + forbidden
assert 'raw restricted' in html, 'restricted-access marker missing'
for name in ('api/mcp.py', 'api/compact.py'):
    text = (out / name).read_text(encoding='utf8')
    assert 'GRAPH' in text and 'TEXTS' in text
assert (out / 'api/compact.py').read_text(encoding='utf8').count('compact=True') == 1
assert (out / 'api/mcp.py').read_text(encoding='utf8').count('compact=False') == 1
print('Export checks passed: %d files, standalone index.html' % len(actual))
