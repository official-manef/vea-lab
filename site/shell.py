"""One page frame. Every public page takes its header, menu, footer, styles and fonts from here."""
import base64
from html import escape
from pathlib import Path
import re

import discovery
import identity

HERE = Path(__file__).resolve().parent
# The menu, in order. Labels come from discovery.PAGES, except for sections of the home page.
MENU = ('', '#workflows', 'prompts', 'prompt-studio', 'buat', 'agen', 'leaderboard')
SECTIONS = {'#workflows': dict(en='Workflows', id='Workflow'), '#sources': dict(en='Sources', id='Sumber')}
INSTALL = discovery.CORE + '/blob/main/docs/install.md'
TERMINAL = ('<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" '
            'stroke-linejoin="round" aria-hidden="true"><path d="m2 4 4 4-4 4m6 0h6"/></svg>')
ARROW = '<span class="arrow" aria-hidden="true"></span>'


def link(path, lang, current=None):
    page = discovery.PAGES.get(path)
    label = (page['label'] if page else SECTIONS[path])[lang]
    other = f' hreflang="{page["lang"]}"' if page and page['lang'] != lang else ''
    here = ' aria-current="page"' if path == current else ''
    return f'<a href="/{path}"{other}{here}>{label}</a>'


def header(path, lang, action=None):
    """action replaces the install button: (label, address)."""
    say = dict(en=('Main', 'VEA Lab home', 'Install CLI'), id=('Utama', 'Beranda VEA Lab', 'Pasang CLI'))[lang]
    label, href = action or (TERMINAL + say[2], INSTALL)
    menu = '\n'.join(link(p, lang, path) for p in MENU)
    return (f'<header class="site-head"><nav class="frame" aria-label="{say[0]}">\n'
            f'<a class="logo" href="/" aria-label="{say[1]}">{identity.SYMBOL}VEA Lab</a>\n<div class="sections">{menu}</div>\n'
            f'<div class="actions"><a class="git" href="{discovery.CORE}">GitHub{ARROW}</a>\n<a class="install" href="{href}">{label}</a></div>\n</nav></header>')


def footer(lang):
    """List every page, so none depends on a link somewhere in the text."""
    pages = ''.join(link(p, lang) for p in [*discovery.PAGES, '#sources'])
    by, notice = dict(en=('By', 'Attribution'), id=('Oleh', 'Atribusi'))[lang]
    return (f'<footer class="site-foot frame"><span>VEA Lab · {by} {discovery.BYLINE}</span>{discovery.support_link(lang)}{pages}'
            f'<a href="{discovery.CORE}">GitHub</a><a href="/NOTICE.txt">{notice}</a></footer>')


def styles(*files):
    css = '\n'.join((HERE / name).read_text(encoding='utf8') for name in ('shell.css', *files))
    for face in ('newsreader', 'newsreader-italic', 'dm-sans'):
        data = base64.b64encode((HERE / 'overview' / (face + '.woff2')).read_bytes()).decode('ascii')
        css = css.replace('%%' + face + '%%', data)
    return css


def fill(template, parts):
    """Replace each placeholder once. Inserted text is never read as a template."""
    return re.sub(r'%%([A-Z]+)%%', lambda m: parts[m[1]], template)


def render(path, template, *css, action=None, loading=None, facts=None, lang=None, **parts):
    page = discovery.PAGES.get(path)
    lang = lang or page['lang']
    if page:
        parts['META'] = discovery.head(path, facts or {}, motion=bool(loading))
    if loading:
        parts['LOADING'] = identity.loading(escape(loading))
    return fill((HERE / template).read_text(encoding='utf8'), dict(
        parts, CSS=styles(*css), HEADER=header(path, lang, action), FOOTER=footer(lang),
        NOTICES='<!--\n' + (HERE / 'overview/FONTS.txt').read_text(encoding='utf8') + '-->'))
