"""Package only verified public VEA reference text for chat clients."""
import base64
from io import BytesIO
from pathlib import Path
import re
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED

HERE = Path(__file__).parent
EXAMPLES = re.compile(r"(?ms)^## (?:Worked example|Worked review|Regression example)\s*\n.*?(?=^## |\Z)")


def build(vea, graph):
    entries = vea.catalog()
    rows = [line.split('|', 3) for line in (HERE/'chat_examples.txt').read_text('utf8').splitlines()]
    public = set(graph) - {'memory'}
    assert len(public) == len(rows) == 47 and {r[0] for r in rows} == public
    buf = BytesIO()
    index = [(HERE/'chat_intro.md').read_text('utf8').strip(), '## Guide index']
    group = None
    guides = {}
    with ZipFile(buf, 'w') as bundle:
        def add(path, text):
            item = ZipInfo('vea-chat/' + path, (2020, 1, 1, 0, 0, 0))
            item.create_system = 3
            item.external_attr = 0o100644 << 16
            bundle.writestr(item, text.encode('utf8'), compress_type=ZIP_DEFLATED, compresslevel=9)
        for name in ('LICENSE', 'NOTICE', 'LICENSE-APACHE-2.0'):
            add(name+'.txt', (Path(vea.__file__).parent/name).read_text('utf8'))
        for key, category, title, brief in rows:
            assert re.fullmatch('[a-z0-9-]+', key) and all([title, brief, category])
            if category != group:
                group = category
                index.append('### ' + group)
            raw = vea.read_verified(entries[key])
            assert raw.startswith('---\n')
            body = raw.split('---\n', 2)[2].strip()
            short = EXAMPLES.sub('', body).strip()
            assert short.startswith('# ') and len(short) > 120
            guides[key] = dict(group=group, label=title, brief=brief, text=short)
            add('guides/'+key+'.md', body+'\n')
            index.append(f'- [{title} · {key}](guides/{key}.md)')
        index.extend(['## Source', f'Public guides from [VEA {vea.VERSION}](https://github.com/rahmanef63/vea). '
                      'See LICENSE.txt, NOTICE.txt and LICENSE-APACHE-2.0.txt for attribution.'])
        add('SKILL.md', '\n\n'.join(index)+'\n')
    return dict(guides=guides, archive=base64.b64encode(buf.getvalue()).decode('ascii'))
