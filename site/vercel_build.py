"""Build a clean Vercel Git checkout. Only static export files go under public/."""
from pathlib import Path
from subprocess import run, check_output
import os
import shutil
import sys
import tempfile

import analytics
import host_assets

ROOT = Path(__file__).resolve().parent.parent
CORE = '7cba8538581c78e5283b7a5fe4150ec9550687b6'
REMOTE = 'https://github.com/rahmanef63/vea.git'


def checked(*args):
    run(args, cwd=ROOT, check=True)


def build():
    public, runtime = ROOT / 'public', ROOT / '_vea'
    if public.exists() or runtime.exists():
        raise SystemExit('Build in a fresh checkout without public/ or _vea/')
    with tempfile.TemporaryDirectory() as tmp:
        core, export = Path(tmp) / 'vea', Path(tmp) / 'export'
        # Fetch one reviewed, public revision. No credentials or floating branches.
        checked('git', 'init', '-q', core)
        checked('git', '-C', core, '-c', 'credential.helper=', 'fetch', '-q', '--depth=1', REMOTE, CORE)
        checked('git', '-C', core, 'checkout', '-q', '--detach', 'FETCH_HEAD')
        if check_output(['git', '-C', core, 'rev-parse', 'HEAD'], text=True).strip() != CORE:
            raise SystemExit('Wrong core revision')
        py = (sys.executable, '-B')
        checked(*py, 'site/test_evidence.py')
        checked(*py, 'site/test_analytics.py')
        checked(*py, 'site/test_host_assets.py')
        checked(*py, 'site/package.py', core, export)
        checked(*py, 'site/test_provenance.py', core, export)
        for test in ('library', 'links'):
            checked('node', 'site/test_' + test + '.mjs', export)
        for test in ('http', 'make', 'export', 'discovery'):
            checked(*py, 'site/test_' + test + '.py', export)

        shutil.copytree(export / '_vea', runtime)
        shutil.copyfile(export / 'api/mcp.py', runtime / 'transport.py')
        public.mkdir()
        for folder in ('skills', 'contoh', 'agents'):
            shutil.copytree(export / folder, public / folder)
        for file in export.iterdir():
            if file.is_file():
                shutil.copyfile(file, public / file.name)
        pages, files = host_assets.externalize(public)
        print(f"Hosted assets verified for {pages} pages and {files} unique files")
        analytics.configure(public)
        host_assets.write_indexnow(public, os.environ.get("VERCEL_ENV"))
        # Smoke-test the two actual Vercel entry points with the same fixture suite.
        checked(*py, 'site/test_http.py', ROOT)
        checked(*py, 'site/test_make.py', ROOT)


if __name__ == '__main__':
    build()
