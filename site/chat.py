"""Package only verified public VEA reference text for chat clients."""
from io import BytesIO
from pathlib import Path
import re
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED

from discovery import CORE as REPOSITORY
from vercel_build import CORE

HERE = Path(__file__).parent


def examples():
    """One row per public guide: skill ID, group, Indonesian title and example request."""
    return [line.split('|', 3) for line in (HERE/'chat_examples.txt').read_text('utf8').splitlines()]


def build(vea, graph):
    entries = vea.catalog()
    rows = examples()
    public = set(graph) - {'memory'}
    assert len(public) == len(rows) and {r[0] for r in rows} == public
    buf = BytesIO()
    index = [(HERE/'chat_intro.md').read_text('utf8').strip(), '## Guide index']
    group = None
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
            for name, entry in entries[key]['references'].items():
                if not re.fullmatch(r'[a-z0-9-]+(?:[.][a-z0-9-]+)*[.]md', name):
                    raise ValueError('Unexpected public reference filename')
                add('guides/'+key+'/references/'+name, vea.read_verified(entry))
                body=body.replace('](references/'+name+')', ']('+key+'/references/'+name+')')
            add('guides/'+key+'.md', body+'\n')
            index.append(f'- [{title} · {key}](guides/{key}.md)')
        index.extend(['## Source', f'Public guides from [VEA {vea.VERSION} · {CORE[:7]}]({REPOSITORY}/tree/{CORE}). '
                      'See LICENSE.txt, NOTICE.txt and LICENSE-APACHE-2.0.txt for attribution.'])
        add('SKILL.md', '\n\n'.join(index)+'\n')
    return buf.getvalue()
