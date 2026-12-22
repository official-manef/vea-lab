"""Optional artwork refresh. The offline build uses the checked-in WebP files.

Run with LibreOffice, Poppler, Node, Playwright and Pillow:
python3 -B site/make/previews.py /path/to/vea
Names carry the hash of the example file, so a stale picture stops the build.
"""
from hashlib import sha256
from io import BytesIO
from pathlib import Path
from subprocess import run
import sys
import tempfile

from PIL import Image

HERE = Path(__file__).resolve().parent
SHOT = """const {chromium}=require('playwright');(async()=>{const [,url,out]=process.argv.slice(1)
const b=await chromium.launch(process.env.CHROMIUM?{executablePath:process.env.CHROMIUM}:{})
const p=await b.newPage({viewport:{width:1200,height:1500},deviceScaleFactor:1.5})
await p.goto(url);await p.screenshot({path:out});await b.close()})()"""


def save(picture, width, key, raw, index):
    image = Image.open(picture).convert('RGB')
    image = image.resize((width, round(image.height * width / image.width)), Image.LANCZOS)
    data = BytesIO()
    image.save(data, 'WEBP', quality=86, method=6)
    (HERE / f'{key}-{sha256(raw).hexdigest()[:12]}-{index}.webp').write_bytes(data.getvalue())


def main(core):
    for old in HERE.glob('*.webp'):
        old.unlink()
    with tempfile.TemporaryDirectory() as name:
        tmp = Path(name)
        for key in ('invoice', 'landing-page', 'pitch-deck'):
            source, = (core / 'maker/skills' / key).glob('example.[!j]*')
            raw = source.read_bytes()
            if source.suffix == '.html':
                run(['node', '-e', SHOT, '--', '', source.as_uri(), str(tmp / 'page.png')], check=True)
                save(tmp / 'page.png', 1200, key, raw, 1)
                continue
            pdf = source
            if source.suffix == '.pptx':
                run(['soffice', '--headless', '--convert-to', 'pdf', '--outdir', str(tmp), str(source)], check=True, capture_output=True)
                pdf = tmp / 'example.pdf'
            run(['pdftoppm', '-r', '180', '-png', str(pdf), str(tmp / key)], check=True)
            for i, picture in enumerate(sorted(tmp.glob(key + '-*.png')), 1):
                save(picture, 1100, key, raw, i)


if __name__ == '__main__':
    main(Path(sys.argv[1]).resolve())
