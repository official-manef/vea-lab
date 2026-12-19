"""Static public pages and sharing metadata. Never infer the origin from a request."""
from html import escape
import json

BASE = 'https://vea.manef.dev/'
AUTHOR = 'Rahman Fakhru'
PROFILE = 'https://github.com/rahmanef63'
# Set the verified creator handle here to show the link on all three pages.
COFFEE_HANDLE = ''
CORE = PROFILE + '/vea'
IMAGE = BASE + 'vea-lab.png'
PAGES = {
    '': ('en', 'VEA Lab – AI agent workflow planner by Rahman Fakhru',
         'Plan a task for your AI agent with VEA. Explore skills, see which steps depend on each other and check the output with examples in English and Indonesian.'),
    'guide.html': ('en', 'How to plan an AI agent workflow with VEA | VEA Lab',
                   'Use VEA to plan a workshop registration page. Follow the CLI example, inspect the skill order and test the finished form. A guide by Rahman Fakhru.'),
    'panduan.html': ('id', 'Cara menyusun alur kerja agen AI dengan VEA | VEA Lab',
                     'Pelajari cara memakai VEA untuk membuat halaman pendaftaran lokakarya, dari memilih skill hingga menguji formulir. Panduan oleh Rahman Fakhru.'),
}
BYLINE = f'<a rel="author" href="{PROFILE}">{AUTHOR}</a>'
LINKS = '<a href="/guide.html" hreflang="en">Quick guide</a> · <a href="/panduan.html" lang="id" hreflang="id">Panduan Indonesia</a>'


def support_link(lang='en'):
    if not COFFEE_HANDLE:
        return ''
    if not COFFEE_HANDLE.isascii() or not COFFEE_HANDLE.isalnum():
        raise ValueError('Invalid Buy Me a Coffee handle')
    label = 'Traktir saya kopi' if lang == 'id' else 'Buy me a coffee'
    return (f'<a class="support" href="https://buymeacoffee.com/{COFFEE_HANDLE}" '
            f'rel="noopener noreferrer"><span aria-hidden="true">☕</span> {label}</a>')


def head(path):
    lang, title, description = PAGES[path]
    url = BASE + path
    author = {'@id': BASE + '#author'}
    website = {'@id': BASE + '#website'}
    software = {'@id': BASE + '#vea'}
    graph = [
        {'@type': 'Person', **author, 'name': AUTHOR, 'url': PROFILE},
        {'@type': 'WebSite', **website, 'name': 'VEA Lab', 'url': BASE, 'creator': author},
        {'@type': 'SoftwareSourceCode', **software, 'name': 'VEA', 'codeRepository': CORE,
         'programmingLanguage': 'Python', 'url': CORE},
        {'@type': 'TechArticle' if path else 'WebPage', '@id': url + '#page',
         'url': url, 'headline': title, 'name': title, 'description': description,
         'inLanguage': lang, 'isPartOf': website, 'author': author, 'about': software, 'image': IMAGE},
    ]
    ld = json.dumps({'@context': 'https://schema.org', '@graph': graph}, ensure_ascii=False).replace('<', r'\u003c')
    alt = 'VEA Lab by Rahman Fakhru. Choose a task, see the skills and check each step.'
    tags = [f'<title>{escape(title)}</title>', f'<link rel="canonical" href="{url}">',
            f'<link rel="author" href="{PROFILE}">']
    if path:
        for code, target in [('en', 'guide.html'), ('id', 'panduan.html'), ('x-default', 'guide.html')]:
            tags.append(f'<link rel="alternate" hreflang="{code}" href="{BASE}{target}">')
    for key, value in {
        'description': description, 'author': AUTHOR, 'robots': 'index,follow,max-image-preview:large',
        'og:site_name': 'VEA Lab', 'og:type': 'article' if path else 'website',
        'og:locale': 'id_ID' if lang == 'id' else 'en_US',
        'og:title': title, 'og:description': description, 'og:url': url, 'og:image': IMAGE,
        'og:image:type': 'image/png', 'og:image:width': '1200', 'og:image:height': '630',
        'og:image:alt': alt, 'twitter:card': 'summary_large_image', 'twitter:title': title,
        'twitter:description': description, 'twitter:image': IMAGE, 'twitter:image:alt': alt,
    }.items():
        attr = 'property' if key.startswith('og:') else 'name'
        tags.append(f'<meta {attr}="{key}" content="{escape(value)}">')
    return '\n'.join(tags + [f'<script type="application/ld+json">{ld}</script>'])


def intro():
    return f"""<div class="intro" id="planner-intro">
<h1>Plan an <i>AI workflow</i></h1>
<p>VEA picks the skills your AI agent needs and puts them in order. Choose a task to see what to produce and how to check each step.<br>{LINKS}</p>
</div>"""


def guide(path, version):
    lang = PAGES[path][0]
    ind = lang == 'id'
    def t(en, idn):
        return idn if ind else en
    return f"""<!doctype html>
<html lang="{lang}"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
{head(path)}
<style>
body{{margin:auto;max-width:44rem;padding:0 6vw 4rem;font:18px/1.62 Arial,sans-serif;color:#191c21;background:#faf9f5}}
nav{{display:flex;align-items:center;justify-content:space-between;border-bottom:1px solid #d9dad6;padding:22px 0}}
nav a:first-child{{font:bold 24px Arial;color:inherit;text-decoration:none}}
h1,h2{{font:normal clamp(36px,6vw,60px)/1.07 Georgia,serif;letter-spacing:-.04em;margin:1em 0 .4em}}
h2{{font-size:clamp(27px,4vw,34px);margin-top:1.6em}}
a{{color:#233cc9;text-underline-offset:3px}}small{{color:#595f69}}li{{margin-bottom:10px}}
pre{{white-space:pre-wrap;overflow-wrap:anywhere;padding:18px;background:#e9ecff;font:16px/1.55 monospace;border-radius:10px}}
@media(prefers-color-scheme:dark){{body{{background:#191c21;color:#faf9f5}}a{{color:#b5c3ff}}pre{{background:#252d45}}small{{color:#d9dad6}}}}
footer{{border-top:1px solid #d9dad6;margin-top:2rem;padding-top:1rem;display:flex;gap:12px;align-items:center;justify-content:space-between;flex-wrap:wrap}}
.support{{font:600 14px Arial;text-decoration:none;padding:12px 16px;border-radius:24px;background:#ffdd64;color:#191c21}}
</style></head><body>
<nav><a href="/">VEA Lab</a><a lang="{t('id','en')}" href="/{t('panduan','guide')}.html">{t('Bahasa Indonesia','English')}</a></nav>
<main><article>
<h1>{t('How to plan an AI agent workflow with VEA','Cara menyusun alur kerja agen AI dengan VEA')}</h1>
<small>VEA {escape(version)}</small>
<p>{t('VEA helps you decide which skills an AI agent needs, in what order to use them and how to verify each result. VEA Lab lets you inspect the plan before giving it to your agent.', 'VEA membantu kamu memilih keterampilan yang dibutuhkan agen AI, mengurutkan langkah kerja, dan menentukan cara memeriksa hasilnya. Di VEA Lab, kamu bisa meninjau rencana itu sebelum memberikannya ke agen.')}</p>
<h2>{t('What does a plan look like?', 'Seperti apa contoh rencananya?')}</h2>
<p>{t('Say you need a registration page for a free 45-minute workshop. What happens if someone submits the same email twice?', 'Misalnya, kamu ingin membuat halaman pendaftaran lokakarya gratis berdurasi 45 menit. Apa yang terjadi kalau peserta mendaftar dua kali dengan alamat email yang sama?')}</p>
<ol>
<li>{t('Define success. Ask for an email address and explain when the workshop link will arrive.', 'Tentukan dulu hasil yang diinginkan. Minta alamat email dan beri tahu peserta kapan tautan acara akan dikirim.')}</li>
<li>{t('Write the button and error messages. Design the mobile form and choose a descriptive page title.', 'Tulis teks tombol dan pesan kesalahan. Rancang formulir untuk ponsel dan pilih judul yang menjelaskan isi halaman.')}</li>
<li>{t('Build the form, then try it with a keyboard. Submit twice and check that returning participants can request another link without a duplicate registration.', 'Buat formulir, lalu uji dengan keyboard. Daftar dua kali dan pastikan peserta bisa meminta tautan baru tanpa membuat pendaftaran ganda.')}</li>
</ol>
<p><a href="/#planner/website">{t('Open the website example in VEA Lab','Buka contoh website di VEA Lab')} →</a></p>
<h2>{t('How do I try VEA locally?', 'Bagaimana cara mencoba VEA di komputer?')}</h2>
<p>{t('With Git and Python 3.10 or newer, run these commands in a terminal. The last command includes the SEO skill.', 'Siapkan Git dan Python 3.10 atau versi lebih baru. Jalankan perintah berikut di terminal. Perintah terakhir menyertakan keterampilan SEO.')}</p>
<pre><code>git clone --depth 1 https://github.com/rahmanef63/vea.git
cd vea
python3 vea.py start website --profile core --skill growth-seo</code></pre>
<p>{t('The first output is a brief. Review it before moving on to copy, design and implementation.', 'Hasil pertama yang perlu disiapkan adalah ringkasan kebutuhan. Periksa isinya sebelum menulis teks, mendesain, dan membuat halaman.')}</p>
<h2>{t('Does VEA run the work?', 'Apakah VEA menjalankan tugasnya?')}</h2>
<p>{t('VEA supplies a plan and guides. You or your agent carry out the steps. Replaying a plan checks routing consistency. It cannot establish how well a model will perform on your task.', 'VEA menyediakan rencana dan panduan. Kamu atau agenmu yang menjalankan langkahnya. Pengujian ulang rencana memeriksa konsistensi pemilihan keterampilan. Kualitas hasil model perlu diuji pada tugasmu sendiri.')}</p>
<p><a href="/#results">{t('See results and limitations','Lihat hasil dan batas pengujian')}</a> · <a href="{CORE}">{t('VEA source','Kode sumber VEA')}</a> · <a href="{CORE}/blob/main/docs/examples.md">{t('More examples','Contoh lain')}</a></p>
</article></main>
<footer><small>{t('By','Oleh')} {BYLINE}</small>{support_link(lang)}</footer>
</body></html>
"""


def write_public(out, version):
    for path in PAGES:
        if path:
            (out / path).write_text(guide(path, version), encoding='utf8')
    urls = ''.join(f'<url><loc>{BASE}{path}</loc></url>\n' for path in PAGES)
    (out / 'sitemap.xml').write_text(
        '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
        + urls + '</urlset>\n', encoding='utf8')
    (out / 'robots.txt').write_text(f'User-agent: *\nAllow: /\nDisallow: /api/\nSitemap: {BASE}sitemap.xml\n', encoding='utf8')
    (out / 'llms.txt').write_text(
        f'# VEA Lab\n\n> AI agent workflow planner by {AUTHOR}. VEA selects and orders skills. The user or agent performs the work.\n\n'
        f'## Guides\n\n- [Getting started]({BASE}guide.html)\n- [Panduan Indonesia]({BASE}panduan.html)\n'
        f'- [VEA source and CLI]({CORE})\n- [Worked examples]({CORE}/blob/main/docs/examples.md)\n'
        f'- [Evaluation methodology and data](https://github.com/official-manef/vea-lab/tree/main/evals)\n',
        encoding='utf8')
