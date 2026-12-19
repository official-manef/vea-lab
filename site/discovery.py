"""Static public pages and sharing metadata. Never infer the origin from a request."""
from html import escape
import json

BASE = 'https://vea.manef.dev/'
AUTHOR = 'Rahman Fakhru'
PROFILE = 'https://github.com/rahmanef63'
# Set the verified creator handle here to show the link on all pages.
COFFEE_HANDLE = ''
CORE = PROFILE + '/vea'
IMAGE = BASE + 'vea-lab.png'
PAGES = {
    '': ('en', 'VEA Lab – Open-source AI agent workflow planner',
         'Choose a task and see which skills your AI agent needs, in what order and how to check the work. Explore examples in English and Indonesian and inspect benchmarks.'),
    'guide.html': ('en', 'How to plan an AI agent workflow with VEA | VEA Lab',
                   'Use VEA to plan a workshop registration page. Follow the CLI example, inspect the skill order and test the finished form. A guide by Rahman Fakhru.'),
    'panduan.html': ('id', 'Cara menyusun alur kerja agen AI dengan VEA | VEA Lab',
                     'Pelajari cara memakai VEA untuk membuat halaman pendaftaran lokakarya, dari memilih skill hingga menguji formulir. Panduan oleh Rahman Fakhru.'),
    'benchmarks.html': ('en', 'VEA benchmarks – AI agent skills and workflow tests', 'Compare AI agent results with and without VEA guides. Review file quality, booking page timings, planner consistency and the limits of each test.'),
    'pilot.html': ('en', 'Test VEA with your team | AI workflow pilot partners', 'Help test whether VEA reduces manual corrections. Teams, investors and accelerators can propose a real task, introduce a pilot partner or support evaluation.'),
}
GUIDES = ('guide.html', 'panduan.html')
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
         'programmingLanguage': 'Python', 'url': CORE, 'description': 'An open-source planner that selects and orders AI agent skills.'},
        {'@type': 'TechArticle' if path and path != 'pilot.html' else 'WebPage', '@id': url + '#page',
         'url': url, 'headline': title, 'name': title, 'description': description,
         'inLanguage': lang, 'isPartOf': website, 'author': author, 'about': software, 'image': IMAGE},
    ]
    ld = json.dumps({'@context': 'https://schema.org', '@graph': graph}, ensure_ascii=False).replace('<', r'\u003c')
    alt = 'VEA Lab by Rahman Fakhru. Choose a task, see the skills and check each step.'
    tags = [f'<title>{escape(title)}</title>', f'<link rel="canonical" href="{url}">',
            f'<link rel="author" href="{PROFILE}">']
    if path in GUIDES:
        for code, target in [('en', 'guide.html'), ('id', 'panduan.html'), ('x-default', 'guide.html')]:
            tags.append(f'<link rel="alternate" hreflang="{code}" href="{BASE}{target}">')
    for key, value in {
        'description': description, 'author': AUTHOR, 'robots': 'index,follow,max-image-preview:large',
        'og:site_name': 'VEA Lab', 'og:type': 'article' if path and path != 'pilot.html' else 'website',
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
<div><h1>Plan an <i>AI workflow</i></h1>
<div class="study-links"><a href="/benchmarks.html">See benchmarks</a><a href="/pilot.html">Test VEA with your team →</a></div></div>
<p>VEA is an open-source planner for AI agents. Pick a task to see which skills to use, in what order and how to check the result.<br>{LINKS}</p>
</div>"""


def article(path, version, studies):
    lang = PAGES[path][0]
    ind = lang == 'id'
    def t(en, idn):
        return idn if ind else en
    if path in GUIDES:
        nav = f"""<nav><a href="/">VEA Lab</a><a lang="{t('id','en')}" href="/{t('panduan','guide')}.html">{t('Bahasa Indonesia','English')}</a></nav>"""
        body = f"""<h1>{t('How to plan an AI agent workflow with VEA','Cara menyusun alur kerja agen AI dengan VEA')}</h1>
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
<p><a href="/benchmarks.html">{t('Read the benchmarks','Baca hasil pengujian')}</a> · <a href="/pilot.html">{t('Join a pilot','Ajukan uji coba')}</a></p>"""
    else:
        nav = '<nav><a href="/">VEA Lab</a><a href="/guide.html">Quick guide</a></nav>'
        body = pilot_body() if path == 'pilot.html' else benchmark_body(studies)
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
table{{border-collapse:collapse;width:100%;font-size:clamp(14px,3.8vw,17px);font-variant-numeric:tabular-nums}}
caption{{text-align:left;font-weight:bold;margin:12px 0}}
th,td{{text-align:right;border-bottom:1px solid #96999b;padding:12px 4px}}
th:first-child{{text-align:left;width:45%}}
.cta{{display:inline-block;background:#233cc9;color:white;border-radius:8px;padding:12px 16px;font-weight:bold;text-decoration:none}}
.cta:hover{{text-decoration:underline}}
</style></head><body>
{nav}
<main><article>{body}</article></main>
<footer><small>{t('By','Oleh')} {BYLINE}</small>{support_link(lang)}</footer>
</body></html>
"""


def write_public(out, version, studies):
    for path in PAGES:
        if path:
            (out / path).write_text(article(path, version, studies), encoding='utf8')
    urls = ''.join(f'<url><loc>{BASE}{path}</loc></url>\n' for path in PAGES)
    (out / 'sitemap.xml').write_text(
        '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
        + urls + '</urlset>\n', encoding='utf8')
    (out / 'robots.txt').write_text(f'User-agent: *\nAllow: /\nDisallow: /api/\nSitemap: {BASE}sitemap.xml\n', encoding='utf8')
    (out / 'llms.txt').write_text(
        f'# VEA Lab\n\n> AI agent workflow planner by {AUTHOR}. VEA selects and orders skills. The user or agent performs the work.\n\n'
        f'## Guides\n\n- [Getting started]({BASE}guide.html)\n- [Panduan Indonesia]({BASE}panduan.html)\n'
        f'- [Benchmarks and limitations]({BASE}benchmarks.html)\n- [Independent pilot proposal]({BASE}pilot.html)\n'
        f'- [VEA source and CLI]({CORE})\n- [Worked examples]({CORE}/blob/main/docs/examples.md)\n'
        f'- [Evaluation methodology and data](https://github.com/official-manef/vea-lab/tree/main/evals)\n',
        encoding='utf8')


EVAL = 'https://github.com/official-manef/vea-lab'
CONTACT = 'https://rahmanef.com/en/contact'


def benchmark_body(studies):
    """Use the same validated data as the interactive boards."""
    planner = studies['planner']['summary']
    def rows(study, metric):
        lines = []
        for pair in studies[study]['derived']['pairRows']:
            values = [pair[arm]['values'][metric] for arm in ('plain', 'guide')]
            cells = ''.join(f'<td>{v:.1f} s</td>' if metric == 'time' else f'<td>{v}/15</td>' for v in values)
            lines.append(f'<tr><th scope="row">{escape(pair["label"])}</th>{cells}</tr>')
        assert lines
        return ''.join(lines)

    return f"""<h1>Does VEA improve AI agent results?</h1>
<p>VEA reproduced the same plans across {planner['replays']} checks. Quality varied by model. In a separate test of three files, one model improved with a guide, one lost a point and one stayed level.</p>
<small>VEA {escape(planner['version'])} · Project tests · Independent replication welcome</small>
<h2>Did the files pass more checks?</h2>
<p>Each model produced an HTML form, a JSON funnel calculation and timed subtitles once per condition. Each file had five checks. We added the task guide directly, so this test says nothing about automatic skill selection.</p>
<table><caption>Static checks passed across three files</caption><thead><tr><th scope="col">Model</th><th scope="col">No guide</th><th scope="col">With guide</th></tr></thead>
<tbody>{rows('three-files','points')}</tbody></table>
<p>DeepSeek 1017 corrected a counting error. Both DeepSeek versions wrapped the guided HTML in Markdown, which failed a format check.</p>
<p><a href="{EVAL}/tree/main/evals/v3_3">Inspect the prompts, answers and scoring code</a></p>
<h2>Was the booking page faster to build?</h2>
<p>We gave both models the same RONA booking brief. The guided condition added nine website guides and model-specific instructions. Both models finished sooner in these runs.</p>
<table><caption>Elapsed time for one completed run per condition</caption><thead><tr><th scope="col">Model</th><th scope="col">No guide</th><th scope="col">With VEA</th></tr></thead>
<tbody>{rows('rona','time')}</tbody></table>
<p>All four pages passed four functional checks. All exceeded the 14,000-character limit. Timing includes network latency, excludes guide preparation and omits failed attempts. Token use fell for DeepSeek and rose for Gemini when cache reads were counted. Raw RONA logs are restricted.</p>
<p><a href="/#results/board/rona">Review the RONA summary</a></p>
<h2>What stayed consistent?</h2>
<p>Across {planner['examples']} examples, ten replays each produced matching plan IDs, stage order and dependencies. This checks the planner. It cannot tell you whether the final work satisfied a customer.</p>
<p><a href="{EVAL}/blob/main/evals/v3_3/results.json">Read the planner results</a> · <a href="/#results">Explore all studies</a></p>
<h2>What is still unknown?</h2>
<p>Does a team finish more real tasks without corrections when VEA chooses and orders the skills? We need independent tests against the same skills selected manually.</p>
<p><a class="cta" href="/pilot.html">Propose an independent test →</a></p>"""


def pilot_body():
    return f"""<h1>Test VEA on one real workflow</h1>
<p>We’re looking for teams and investors who can help test whether VEA reduces the number of corrections a person makes before accepting an AI agent’s work.</p>
<p><a class="cta" href="{CONTACT}">Contact the creator about a pilot →</a></p>
<h2>How can I help?</h2>
<p><strong>Teams</strong> can bring a recurring task, a reviewer and a clear definition of a good result. A redacted example or a synthetic version works well.</p>
<p><strong>Investors and accelerators</strong> can introduce one portfolio team with a repeatable workflow or offer evaluation credits. The first conversation can focus on a single task.</p>
<h2>What would we compare?</h2>
<p>For example, build a mobile booking form that updates the total and stops a customer from booking more seats than are available.</p>
<ol><li>Give the agent the brief alone.</li>
<li>Repeat with skills picked by the team from the same library.</li>
<li>Let VEA choose and order skills for the same brief.</li></ol>
<p>Keep the model, tools, environment and budget fixed. Randomize the order, use fresh sessions and count failed attempts. Have a reviewer score the outputs without seeing which method produced them.</p>
<h2>What counts as success?</h2>
<p>Agree on acceptance checks before starting. Compare first-pass acceptance, minutes spent correcting the work, elapsed time including setup and cost per accepted result. Record losses and ties alongside wins.</p>
<p>This is a proposed test. <a href="/benchmarks.html">Existing VEA benchmarks</a> do not establish savings for your team.</p>
<h2>Start a conversation</h2>
<p>Use <strong>VEA pilot</strong> in your message. Include the task, the mistake you see most often and how you check the result. Please leave out customer data, code from private projects and credentials.</p>
<p><a class="cta" href="{CONTACT}">Suggest a test →</a></p>
<p>Prefer a public discussion? <a href="{EVAL}/issues/new?title=VEA%20pilot%20proposal">Open a public GitHub issue</a> with a synthetic example.</p>"""
