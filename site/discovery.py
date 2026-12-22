"""Static public pages and sharing metadata. Never infer the origin from a request."""
from html import escape
import json
import identity

BASE = 'https://vea.manef.dev/'
AUTHOR = 'Rahman Fakhru'
PROFILE = 'https://github.com/rahmanef63'
# Set the verified creator handle here to show the link on all pages.
COFFEE_HANDLE = ''
CORE = PROFILE + '/vea'
TOOLS = {
    'planner': ('en', 'Workflow planner | VEA Lab',
                'Choose a task, order the skills your AI agent needs and review what to check at each step.'),
    'leaderboard': ('en', 'Model and guide results | VEA Lab',
                    'Compare VEA pilot results, inspect paired outputs and explore the published guide, routing and transport tests.'),
    'prompt-studio': ('id', 'Studio Prompt | VEA Lab',
                      'Pilih skill dan profil agen, tulis tugas, lalu salin prompt untuk dipakai di aplikasi AI kamu.'),
}
PAGES = {
    '': ('en', 'VEA Lab – AI skill benchmarks, prompts and workflow planner',
         'Compare AI model results with and without guides. Explore 30 bilingual prompts and 48 skills for video production, data analysis, writing, design and code.'),
    'guide': ('en', 'How to plan an AI agent workflow with VEA | VEA Lab',
                   'Use VEA to plan a workshop registration page. Follow the CLI example, inspect the skill order and test the finished form. A guide by Rahman Fakhru.'),
    'panduan': ('id', 'Cara menyusun alur kerja agen AI dengan VEA | VEA Lab',
                     'Pelajari cara memakai VEA untuk membuat halaman pendaftaran lokakarya, dari memilih skill hingga menguji formulir. Panduan oleh Rahman Fakhru.'),
    'buat': ('id', 'Buat invoice, landing page dan pitch deck | VEA Lab',
             'Tulis kebutuhanmu di chat, lalu terima invoice PDF, landing page HTML atau pitch deck PPTX yang sudah diperiksa kode. Lihat dan unduh contohnya.'),
    'benchmarks': ('en', 'VEA benchmarks – AI agent skills and workflow tests', 'Compare AI agent results with and without VEA guides. Review file quality, booking page timings, planner consistency and the limits of each test.'),
    'pilot': ('en', 'Sponsor VEA benchmarks | API credits and testing partners', 'Sponsor a 100-request calibration or review one task. VEA Lab seeks API credits and testing partners for a proposed 3,000-run AI skills benchmark.'),
}
GUIDES = ('guide', 'panduan')
# Editorial revision of the page templates, not a build or upstream review timestamp.
MODIFIED = '2026-12-22'
BYLINE = f'<a rel="author" href="{PROFILE}">{AUTHOR}</a>'
LINKS = '<a href="/guide" hreflang="en">Quick guide</a> · <a href="/panduan" lang="id" hreflang="id">Panduan Indonesia</a>'


def support_link(lang='en'):
    if not COFFEE_HANDLE:
        return ''
    if not COFFEE_HANDLE.isascii() or not COFFEE_HANDLE.isalnum():
        raise ValueError('Invalid Buy Me a Coffee handle')
    label = 'Traktir saya kopi' if lang == 'id' else 'Buy me a coffee'
    return (f'<a class="support" href="https://buymeacoffee.com/{COFFEE_HANDLE}" '
            f'rel="noopener noreferrer"><span aria-hidden="true">☕</span> {label}</a>')


def head(path, *, library=False):
    lang, title, description = (TOOLS if path in TOOLS else PAGES)[path]
    article_page = path in (*GUIDES, 'benchmarks')
    card, alt, _ = identity.CARDS[path or 'index']
    image = BASE + card
    if library:
        title = 'VEA Lab – Open skill library for AI agents'
        description = ('Find a reusable AI skill for a task or combine several into a workflow. '
                       'Explore verified source revisions, instructions and checks for 47 public skills.')
    url = BASE + path
    author = {'@id': BASE + '#author'}
    website = {'@id': BASE + '#website'}
    software = {'@id': BASE + '#vea'}
    graph = [
        {'@type': 'Person', **author, 'name': AUTHOR, 'url': PROFILE},
        {'@type': 'WebSite', **website, 'name': 'VEA Lab', 'url': BASE, 'creator': author},
        {'@type': 'SoftwareSourceCode', **software, 'name': 'VEA', 'codeRepository': CORE, 'logo': BASE + 'icon-512.png',
         'programmingLanguage': 'Python', 'url': CORE, 'description': 'An open-source planner that selects and orders AI agent skills.'},
        {'@type': 'TechArticle' if article_page else 'WebPage', '@id': url + '#page',
         'url': url, 'headline': title, 'name': title, 'description': description,
         'inLanguage': lang, 'isPartOf': website, 'author': author, 'about': software, 'image': image,
         'dateModified': MODIFIED, 'primaryImageOfPage': {'@type': 'ImageObject',
          'url': image, 'width': 1200, 'height': 630, 'caption': alt}},
    ]
    ld = json.dumps({'@context': 'https://schema.org', '@graph': graph}, ensure_ascii=False).replace('<', r'\u003c')
    tags = [identity.ICONS, f'<title>{escape(title)}</title>', f'<link rel="canonical" href="{url}">',
            f'<link rel="author" href="{PROFILE}">']
    if not path or path in TOOLS:
        tags.append(f'<style>{identity.MOTION}</style>')
    if article_page:
        tags.append(f'<meta property="article:modified_time" content="{MODIFIED}">')
    if path in GUIDES:
        for code, target in [('en', 'guide'), ('id', 'panduan'), ('x-default', 'guide')]:
            tags.append(f'<link rel="alternate" hreflang="{code}" href="{BASE}{target}">')
    for key, value in {
        'description': description, 'author': AUTHOR, 'robots': 'noindex,follow' if path in TOOLS else 'index,follow,max-image-preview:large',
        'og:site_name': 'VEA Lab', 'og:type': 'article' if article_page else 'website',
        'og:locale': 'id_ID' if lang == 'id' else 'en_US',
        'og:title': title, 'og:description': description, 'og:url': url, 'og:image': image,
        'og:image:secure_url': image,
        'og:image:type': 'image/png', 'og:image:width': '1200', 'og:image:height': '630',
        'og:image:alt': alt, 'twitter:card': 'summary_large_image', 'twitter:title': title,
        'twitter:description': description, 'twitter:image': image, 'twitter:image:alt': alt,
    }.items():
        attr = 'property' if key.startswith('og:') else 'name'
        tags.append(f'<meta {attr}="{key}" content="{escape(value)}">')
    return '\n'.join(tags + [f'<script type="application/ld+json">{ld}</script>'])


def intro():
    return f"""<div class="intro" id="planner-intro">
<div><h1>Plan an <i>AI workflow</i></h1>
<div class="study-links"><a href="/benchmarks">See benchmarks</a><a href="/pilot">Test VEA with your team →</a></div></div>
<p>Start with a task. VEA orders the skills your agent needs and shows how to check each step.<br>{LINKS}</p>
</div>"""


def article(path, version, studies):
    lang = PAGES[path][0]
    ind = lang == 'id'
    def t(en, idn):
        return idn if ind else en
    if path in GUIDES:
        nav = f"""<nav><a href="/">{identity.SYMBOL}VEA Lab</a><a lang="{t('id','en')}" href="/{t('panduan','guide')}">{t('Bahasa Indonesia','English')}</a></nav>"""
        body = f"""<h1>{t('How to plan an AI agent workflow with VEA','Cara menyusun alur kerja agen AI dengan VEA')}</h1>
<small>VEA {escape(version)}</small>
<p>{t('VEA helps you decide which skills an AI agent needs, in what order to use them and how to verify each result. VEA Lab lets you inspect the plan before giving it to your agent.', 'VEA membantu kamu memilih keterampilan yang dibutuhkan agen AI, mengurutkan langkah kerja, dan menentukan cara memeriksa hasilnya. Di VEA Lab, kamu bisa meninjau rencana itu sebelum memberikannya ke agen.')}</p>
<h2>{t('Can I use VEA without a terminal?', 'Bisakah saya memakai VEA tanpa terminal?')}</h2>
<p>{t('Open Studio, pick a skill and edit your brief. Copy the prompt into a chat app. The prompt contains the guidance itself. Turn it off to compare the same brief without guidance. Check JSON or SRT structure in your browser.', 'Buka Studio, pilih skill dan tulis tugasmu. Salin prompt beserta isi panduannya ke aplikasi chat. Matikan panduan untuk membandingkan jawaban dari brief yang sama. Struktur JSON dan SRT bisa dicek di browser.')}</p>
<p><a href="/planner#studio/captions/{t('en','idn')}">{t('Try a subtitle brief in Studio','Coba tugas takarir di Studio')}</a></p>
<h2>{t('What does a plan look like?', 'Seperti apa contoh rencananya?')}</h2>
<p>{t('Say you need a registration page for a free 45-minute workshop. What happens if someone submits the same email twice?', 'Misalnya, kamu ingin membuat halaman pendaftaran lokakarya gratis berdurasi 45 menit. Apa yang terjadi kalau peserta mendaftar dua kali dengan alamat email yang sama?')}</p>
<ol>
<li>{t('Define success. Ask for an email address and explain when the workshop link will arrive.', 'Tentukan dulu hasil yang diinginkan. Minta alamat email dan beri tahu peserta kapan tautan acara akan dikirim.')}</li>
<li>{t('Write the button and error messages. Design the mobile form and choose a descriptive page title.', 'Tulis teks tombol dan pesan kesalahan. Rancang formulir untuk ponsel dan pilih judul yang menjelaskan isi halaman.')}</li>
<li>{t('Build the form, then try it with a keyboard. Submit twice and check that returning participants can request another link without a duplicate registration.', 'Buat formulir, lalu uji dengan keyboard. Daftar dua kali dan pastikan peserta bisa meminta tautan baru tanpa membuat pendaftaran ganda.')}</li>
</ol>
<p><a href="/planner#planner/website">{t('Open the website example in VEA Lab','Buka contoh website di VEA Lab')} →</a></p>
<h2>{t('How do I try VEA locally?', 'Bagaimana cara mencoba VEA di komputer?')}</h2>
<p>{t('With Git and Python 3.10 or newer, run these commands in a terminal. The last command includes the SEO skill.', 'Siapkan Git dan Python 3.10 atau versi lebih baru. Jalankan perintah berikut di terminal. Perintah terakhir menyertakan keterampilan SEO.')}</p>
<pre><code>git clone --depth 1 https://github.com/rahmanef63/vea.git
cd vea
python3 vea.py start website --profile core --skill growth-seo</code></pre>
<p>{t('The first output is a brief. Review it before moving on to copy, design and implementation.', 'Hasil pertama yang perlu disiapkan adalah ringkasan kebutuhan. Periksa isinya sebelum menulis teks, mendesain, dan membuat halaman.')}</p>
<h2>{t('Does VEA run the work?', 'Apakah VEA menjalankan tugasnya?')}</h2>
<p>{t('VEA supplies a plan and guides. You or your agent carry out the steps. Replaying a plan checks routing consistency. It cannot establish how well a model will perform on your task.', 'VEA menyediakan rencana dan panduan. Kamu atau agenmu yang menjalankan langkahnya. Pengujian ulang rencana memeriksa konsistensi pemilihan keterampilan. Kualitas hasil model perlu diuji pada tugasmu sendiri.')}</p>
<p><a href="/planner#results">{t('See results and limitations','Lihat hasil dan batas pengujian')}</a> · <a href="{CORE}">{t('VEA source','Kode sumber VEA')}</a> · <a href="{CORE}/blob/main/docs/examples.md">{t('More examples','Contoh lain')}</a></p>
<p><a href="/benchmarks">{t('Read the benchmarks','Baca hasil pengujian')}</a> · <a href="/pilot">{t('Join a pilot','Ajukan uji coba')}</a></p>"""
    else:
        nav = f'<nav><a href="/">{identity.SYMBOL}VEA Lab</a><a href="/guide">Quick guide</a></nav>'
        body = pilot_body() if path == 'pilot' else benchmark_body(studies)
    return f"""<!doctype html>
<html lang="{lang}"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
{head(path)}
<style>
html{{scroll-padding-block:8px}}
body{{margin:auto;max-width:44rem;padding:0 6vw 4rem;font:17px/1.65 system-ui,sans-serif;color:#17181b;background:white}}
nav{{display:flex;align-items:center;justify-content:space-between;border-bottom:1px solid #d9dad6;padding:22px 0}}
nav a:first-child{{display:inline-flex;align-items:center;gap:6px;font:bold 22px Arial;color:inherit;text-decoration:none}}
h1,h2{{font:700 clamp(32px,4vw,48px)/1.15 system-ui,sans-serif;letter-spacing:-.04em;margin:1em 0 .4em}}
h2{{font-size:clamp(22px,3vw,28px);margin-top:1.6em}}
a{{color:#2458c9;text-underline-offset:3px}}small{{color:#595f69}}li{{margin-bottom:10px}}
pre{{white-space:pre-wrap;overflow-wrap:anywhere;padding:18px;background:#e9ecff;font:16px/1.55 monospace;border-radius:10px}}
@media(prefers-color-scheme:dark){{body{{background:#191c21;color:#faf9f5}}a{{color:#b5c3ff}}pre{{background:#252d45}}small{{color:#d9dad6}}}}
footer{{border-top:1px solid #d9dad6;margin-top:2rem;padding-top:1rem;display:flex;gap:12px;align-items:center;justify-content:space-between;flex-wrap:wrap}}
.support{{font:600 14px Arial;text-decoration:none;padding:12px 16px;border-radius:24px;background:#ffdd64;color:#191c21}}
table{{border-collapse:collapse;width:100%;font-size:clamp(14px,3.8vw,17px);font-variant-numeric:tabular-nums}}
caption{{text-align:left;font-weight:bold;margin:12px 0}}
th,td{{text-align:right;border-bottom:1px solid #96999b;padding:12px 4px}}
th:first-child{{text-align:left;width:45%}}
.cta{{display:inline-block;background:#2458c9;color:white;border-radius:8px;padding:12px 16px;font-weight:bold;text-decoration:none}}
.pilot-actions{{display:flex;align-items:center;gap:8px 16px;flex-wrap:wrap}}
.pilot-actions a:last-child{{display:inline-flex;align-items:center;min-height:44px}}
.cta:hover{{text-decoration:underline}}
</style></head><body>
{nav}
<main><article>{body}</article></main>
<footer><small>{t('By','Oleh')} {BYLINE}</small>{support_link(lang)}</footer>
</body></html>
"""


def write_public(out, version, studies):
    for path in PAGES:
        # make_page.py builds /buat from the skills.
        if path and path != 'buat':
            (out / (path + '.html')).write_text(article(path, version, studies), encoding='utf8')
    urls = ''.join(f'<url><loc>{BASE}{path}</loc></url>\n' for path in PAGES)
    (out / 'sitemap.xml').write_text(
        '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
        + urls + '</urlset>\n', encoding='utf8')
    (out / 'robots.txt').write_text(f'User-agent: *\nDisallow: /api/\nAllow: /\nSitemap: {BASE}sitemap.xml\n', encoding='utf8')
    (out / 'llms.txt').write_text(
        f'# VEA Lab\n\n> Open skill library and workflow planning by {AUTHOR}. VEA selects and orders skills. Compare measured pilots separately from the proposed Field 1 study. The user or agent performs the work.\n\n'
        f'## Apply VEA\n\n- [Skill library]({BASE})\n- [Choose and follow a skill]({BASE}agent.md)\n- [Audit security or audit keamanan]({BASE}skills/code-review.md) for authorized read-only code review.\n\n'
        f'## Make files\n\n- [Invoice PDF, landing page HTML and pitch deck PPTX]({BASE}buat) with examples, the trial MCP address and local setup, in Indonesian.\n\n'
        f'## Explore\n\n- [Task leaderboards]({BASE}planner#leaderboard)\n- [Studio for chat prompts and local JSON or SRT checks]({BASE}planner#studio)\n- [Workflow optimizer]({BASE}planner#optimize)\n- [30 bilingual prompts]({BASE}planner#prompts)\n- [Field 1 protocol and rubrics](https://github.com/official-manef/vea-lab/tree/main/evals/field_v1)\n\n'
        f'## Guides\n\n- [Getting started]({BASE}guide)\n- [Panduan Indonesia]({BASE}panduan)\n'
        f'- [Benchmarks and limitations]({BASE}benchmarks)\n- [Independent pilot proposal]({BASE}pilot)\n'
        f'- [VEA source and CLI]({CORE})\n- [Worked examples]({CORE}/blob/main/docs/examples.md)\n'
        f'- [Evaluation methodology and data](https://github.com/official-manef/vea-lab/tree/main/evals)\n',
        encoding='utf8')


EVAL = 'https://github.com/official-manef/vea-lab'
CONTACT = 'https://rahmanef.com/en/contact'


def benchmark_body(studies):
    """Use the same validated data as the interactive boards."""
    planner = studies['planner']['summary']
    pilot = studies['three-files']

    def totals(arm):
        files = []
        for pair in pilot['derived']['pairRows']:
            for task in pilot['tasks']:
                item, = [r for r in pilot['observations']
                         if r['variantId'] == pair[arm]['variantId'] and r['taskId'] == task['id']]
                files.append(item)
        points = sum(r['checksPassed'] for r in files)
        possible = sum(r['checksTotal'] for r in files)
        complete = sum(r['checksPassed'] == r['checksTotal'] for r in files)
        return f'{points}/{possible}', f'{complete}/{len(files)}'

    baseline, guided = totals('plain'), totals('guide')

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
<p>Across all models, individual checks rose from <strong>{baseline[0]} to {guided[0]}</strong>.
Files passing every check fell from <strong>{baseline[1]} to {guided[1]}</strong>.
For work you need to publish without edits, look at complete files first.</p>
<p>DeepSeek 1017 corrected a counting error. Both DeepSeek versions wrapped the guided HTML in Markdown, which failed a format check.</p>
<p><a href="{EVAL}/tree/main/evals/v3_3">Inspect the prompts, answers and scoring code</a></p>
<h2>Was the booking page faster to build?</h2>
<p>We gave both models the same RONA booking brief. The guided condition added nine website guides and model-specific instructions. Both models finished sooner in these runs.</p>
<table><caption>Elapsed time for one completed run per condition</caption><thead><tr><th scope="col">Model</th><th scope="col">No guide</th><th scope="col">With VEA</th></tr></thead>
<tbody>{rows('rona','time')}</tbody></table>
<p>All four pages passed four functional checks. All exceeded the 14,000-character limit. Timing includes network latency, excludes guide preparation and omits failed attempts. Token use fell for DeepSeek and rose for Gemini when cache reads were counted. Raw RONA logs are restricted.</p>
<p><a href="/planner#results/board/rona">Review the RONA summary</a></p>
<h2>What stayed consistent?</h2>
<p>Across {planner['examples']} examples, ten replays each produced matching plan IDs, stage order and dependencies. This checks the planner. It cannot tell you whether the final work satisfied a customer.</p>
<p><a href="{EVAL}/blob/main/evals/v3_3/results.json">Read the planner results</a> · <a href="/planner#results">Explore all studies</a></p>
<h2>What is still unknown?</h2>
<p>Does a team finish more real tasks without corrections when VEA chooses and orders the skills? We need independent tests against the same skills selected manually.</p>
<p>Field 1.1 has no published scores yet. Its design compares four methods on 30 public tasks with preselected routes. The manual method uses one skill chosen in advance. The study cannot isolate the effect of guide order.
Partner cases stay separate. Inspect the <a href="{EVAL}/tree/main/evals/field_v1">frozen tasks</a>,
<a href="{EVAL}/blob/main/evals/field_v1/COMPARISONS.md">paired comparison</a> and
<a href="{EVAL}/blob/main/evals/field_v1/review_failures.py">failure report code</a>.</p>
<p><a class="cta" href="/pilot">Propose an independent test →</a></p>"""


def pilot_body():
    return f"""<h1>Help test when AI skills improve real work</h1>
<p>VEA Lab is seeking API credits and three to five testing teams. Our question is simple. Does a guided workflow produce more usable first drafts than a brief alone or skills chosen by hand?</p>
<p class="pilot-actions"><a class="cta" href="{CONTACT}">Discuss a pilot →</a> <a href="{EVAL}/tree/main/evals/field_v1">Inspect the test kit</a></p>
<h2>What will we test?</h2>
<p>Field 1 is a proposed test of 30 tasks across 10 fields, from a shot list for a short video to a sales funnel calculation. Each task has three acceptance checks. It tests text and code deliverables, including video plans and captions. It does not score rendered video.</p>
<ol><li>Give the model the brief alone.</li><li>Add one skill selected by a person.</li><li>Add a fixed bundle of relevant skills in one pass.</li><li>Use the ordered skills from a VEA recipe.</li></ol>
<p>Five model versions × 30 tasks × four methods × five repetitions gives 3,000 planned trials in one language. We choose the recipe in advance. This comparison does not isolate ordering from the number of skills.</p>
<h2>For API providers and sponsors</h2>
<p>Start with <strong>20 requests per model</strong> across five sample tasks and four methods.
The <a href="{EVAL}/tree/main/evals/calibration">calibration</a> has a ceiling of 100 requests.
We will use measured tokens and actual rates to agree on a separate cap for the main study. Calibration results stay out of the scores.</p>
<p>We share methods, costs and permitted aggregate scores, including failures and ties. A contribution cannot buy a ranking or a veto over results.</p>
<h2>For testing teams and investors</h2>
<p>Bring one recurring task, a rights-cleared example and two independent reviewers, or introduce us to a team.
Allow 75 minutes. Agree on three checks before the session, compare four drafts with method labels hidden
and time the corrections. Keep original files private. Sharing a summary requires separate permission.</p>
<p>Read the <a href="{EVAL}/blob/main/evals/partner/SESSION.md">session plan</a> and
<a href="{EVAL}/blob/main/evals/partner/CONSENT.md">consent options</a>. Partner cases stay separate from the public study.</p>
<h2>How will we decide?</h2>
<p>Count a first-pass success only when all three checks pass. Keep failures in the denominator. Partner teams time their corrections. Field 1.1 tracks elapsed time and cost per accepted output. Confirm promising choices on new tasks. <a href="/benchmarks">Earlier pilot results</a> do not establish savings for a team.</p>
<p>Use <strong>VEA pilot</strong> in your message and mention the model or task you can help test. Please leave out API keys, customer data and private files. We will agree on permissions before any test.</p>
<p><a class="cta" href="{CONTACT}">Contact the project →</a></p>"""
