"""Build /agen and the agent links from the team in the pinned core."""
from html import escape
import json
from pathlib import Path

import discovery
import shell
from make_page import command, script

HERE = Path(__file__).resolve().parent
SITE = discovery.BASE + 'agents/'


def block(row, key):
    """Text for the instructions of one project: a reference to the shared core, then the facts of that project."""
    return (f'Untuk pekerjaan {row["title_id"]}, buka lagi {SITE}{key}.md sebelum mulai dan ikuti isinya. '
            'Kalau tautan itu tidak bisa dibuka, bilang dulu dan jangan menebak isinya.\n\n'
            'Fakta di bawah hanya untuk project ini.\n'
            '- Tujuan: \n- Audiens dan bahasa: \n- Lokasi kerja: \n- Harus minta izin dulu: menerbitkan, membayar, menghapus, menghubungi orang')


def copyable(key, name, label, text):
    return (f'<div class="request"><div><strong>{label}</strong><button class="copy" type="button" data-copy="{key}" hidden '
            f'aria-label="Salin untuk {escape(name)}">Salin</button></div><p id="{key}">{escape(text)}</p></div>')


def write(out):
    """Return the exported paths. The core must already be importable."""
    import vea_agents as agents
    team = agents.team()
    titles = json.loads((HERE / 'prompt_studio/id.json').read_text(encoding='utf8'))
    say = json.loads((HERE / 'agents/tasks.json').read_text(encoding='utf8'))
    assert list(say) == list(team), 'Give every agent one example task in site/agents/tasks.json'
    (out / 'agents').mkdir()
    files = {'agen.html'}
    for name in [*team, 'index']:
        text = agents.published('' if name == 'index' else name)
        (out / 'agents' / (name + '.md')).write_text(text, encoding='utf8')
        files.add(f'agents/{name}.md')
    picks, panels = [], []
    first = 'seo'
    order = [first, *[k for k in team if k != first]]
    for key in order:
        row = team[key]
        name = row['title_id']
        picks.append(f'<label class="pick"><input type="radio" name="agent" id="pilih-{key}"{" checked" if key == first else ""}>{escape(name)}<span>{key}</span></label>')
        skills = ''.join(f'<li><a href="/skills/{k}.md">{escape(titles[k]["title"])}</a></li>' for k in row['skills'])
        panels.append(f'<div class="agent" data-for="{key}"><h2>{escape(name)}</h2><p>{escape(row["mission_id"])}</p>'
                      + copyable('sekali-' + key, name, 'Sekali pakai', f'Ikuti {SITE}{key}.md. Tugas: {say[key]}')
                      + copyable('project-' + key, name, 'Pasang di project', block(row, key))
                      + '<p class="where">Tempel ke instruksi project di aplikasi AI-mu, atau ke AGENTS.md. Isi faktanya sekali saja.</p>'
                      + f'<h3>Skill yang dipakai</h3><ul class="skills">{skills}</ul>'
                      f'<p class="more"><a href="/agents/{key}.md">Baca instruksi lengkap</a></p></div>')
    chosen = ',\n'.join(f'body:has(#pilih-{k}:checked) [data-for={k}]' for k in order)
    parts = dict(
        PICKS='\n'.join(picks), PANELS='\n'.join(panels), CHOSEN=chosen, COUNT=str(len(team)),
        CLONE=command('unduh', 'git clone --depth 1 https://github.com/rahmanef63/vea.git'),
        ADD=command('tambah', 'python3 vea/vea.py agents add seo --project toko-kopi --hub agent-hub --repo toko-kopi --apply'),
        UPDATE=command('perbarui', 'git -C vea pull --ff-only && python3 vea/vea.py agents update --hub agent-hub --apply'),
        CHECK=command('periksa', 'python3 vea/vea.py agents check --hub agent-hub'))
    (out / 'agen.html').write_text(shell.render('agen', 'agents/template.html', 'make/style.css', 'agents/style.css',
                                                action=('Banyak project', '#banyak'), SCRIPT=script(), **parts), encoding='utf8')
    return files
