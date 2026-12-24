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
# Every public page, once. The menu, footer, metadata, sitemap and routing test all read this list.
# Numbers in braces are filled from the built catalog.
PAGES = {
    '': dict(lang='en', label=dict(en='Skills', id='Skill'), title='VEA Lab – Find AI agent skills and plan workflows',
             description='Choose from {skills} public AI agent skills. Plan a workflow, check the sources behind each guide '
                         'and learn how to update a local VEA installation.'),
    'prompts': dict(lang='en', label=dict(en='Prompts', id='Contoh prompt'), title='Prompt library for AI agents | VEA Lab',
                    description='Copy one of {prompts} briefs in English or Indonesian for video, data, writing, design and code. '
                                'Each lists its skills and three checks.'),
    'prompt-studio': dict(lang='id', index=False, label=dict(en='Prompt Studio', id='Studio Prompt'), title='Studio Prompt | VEA Lab',
                          description='Pilih skill dan profil agen, tulis tugas, lalu salin prompt untuk dipakai di aplikasi AI kamu.'),
    'buat': dict(lang='id', label=dict(en='Make files', id='Buat file'), title='Buat invoice, landing page dan pitch deck | VEA Lab',
                 description='Tulis kebutuhanmu di chat, lalu terima invoice PDF, landing page HTML atau pitch deck PPTX yang sudah diperiksa kode. Lihat dan unduh contohnya.'),
    'agen': dict(lang='id', label=dict(en='Agents', id='Agent'), title='Satu agent AI untuk semua project | VEA Lab',
                 description='Salin tautan agent SEO, penulis, desainer atau developer. Perbarui aturannya sekali, dan semua project ikut tanpa mengubah konteks masing-masing.'),
    'leaderboard': dict(lang='en', index=False, label=dict(en='Benchmarks', id='Hasil uji'), title='Model and guide results | VEA Lab',
                        description='Compare VEA pilot results, inspect paired outputs and explore the published guide, routing and transport tests.'),
    'benchmarks': dict(lang='en', article=True, label=dict(en='Findings', id='Temuan uji'), title='VEA benchmarks – AI agent skills and workflow tests',
                       description='Compare AI agent results with and without VEA guides. Review file quality, booking page timings, planner consistency and the limits of each test.'),
    'guide': dict(lang='en', article=True, label=dict(en='Quick guide', id='Panduan Inggris'), title='How to plan an AI agent workflow with VEA | VEA Lab',
                  description='Use VEA to plan a workshop registration page. Follow the CLI example, inspect the skill order and test the finished form. A guide by Rahman Fakhru.'),
    'panduan': dict(lang='id', article=True, label=dict(en='Panduan Indonesia', id='Panduan'), title='Cara menyusun alur kerja agen AI dengan VEA | VEA Lab',
                    description='Pelajari cara memakai VEA untuk membuat halaman pendaftaran lokakarya, dari memilih skill hingga menguji formulir. Panduan oleh Rahman Fakhru.'),
    'pilot': dict(lang='en', label=dict(en='Pilot partners', id='Mitra uji coba'), title='Sponsor VEA benchmarks | API credits and testing partners',
                  description='Sponsor a 100-request calibration or review one task. VEA Lab seeks API credits and testing partners for a proposed 3,000-run AI skills benchmark.'),
}
# Built from article() below. The other pages have their own templates.
ARTICLES = ('guide', 'panduan', 'benchmarks', 'pilot')
GUIDES = ('guide', 'panduan')
# Editorial revision of the page templates, not a build or upstream review timestamp.
MODIFIED = '2026-12-23'
# Editorial dates in Asia/Jakarta. Only publish lastmod for dated revisions.
REVISIONS = {'': '2026-12-25', 'guide': '2026-12-25', 'panduan': '2026-12-25'}
UPDATE = CORE + '/blob/main/docs/install.md#update-or-remove'
BYLINE = f'<a rel="author" href="{PROFILE}">{AUTHOR}</a>'


def support_link(lang='en'):
    if not COFFEE_HANDLE:
        return ''
    if not COFFEE_HANDLE.isascii() or not COFFEE_HANDLE.isalnum():
        raise ValueError('Invalid Buy Me a Coffee handle')
    label = 'Traktir saya kopi' if lang == 'id' else 'Buy me a coffee'
    return (f'<a class="support" href="https://buymeacoffee.com/{COFFEE_HANDLE}" '
            f'rel="noopener noreferrer"><span aria-hidden="true">☕</span> {label}</a>')


def head(path, facts, *, motion=False):
    page = PAGES[path]
    lang, title, description = page['lang'], page['title'], page['description'].format(**facts)
    modified = REVISIONS.get(path, MODIFIED)
    article_page = page.get('article', False)
    card, alt, _ = identity.CARDS[path or 'index']
    image = BASE + card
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
         'dateModified': modified, 'primaryImageOfPage': {'@type': 'ImageObject',
          'url': image, 'width': 1200, 'height': 630, 'caption': alt}},
    ]
    ld = json.dumps({'@context': 'https://schema.org', '@graph': graph}, ensure_ascii=False).replace('<', r'\u003c')
    tags = [identity.ICONS, f'<title>{escape(title)}</title>', f'<link rel="canonical" href="{url}">',
            f'<link rel="author" href="{PROFILE}">']
    if motion:
        tags.append(f'<style>{identity.MOTION}</style>')
    if article_page:
        tags.append(f'<meta property="article:modified_time" content="{modified}">')
    if path in GUIDES:
        for code, target in [('en', 'guide'), ('id', 'panduan'), ('x-default', 'guide')]:
            tags.append(f'<link rel="alternate" hreflang="{code}" href="{BASE}{target}">')
    for key, value in {
        'description': description, 'author': AUTHOR, 'robots': 'index,follow,max-image-preview:large' if page.get('index', True) else 'noindex,follow',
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


def article(path, version, studies, skills):
    lang = PAGES[path]['lang']
    ind = lang == 'id'
    def t(en, idn):
        return idn if ind else en
    if path in GUIDES:
        replays = studies['planner']['summary']['replays']
        baseline, guided = pilot_totals(studies)
        return f"""<h1>{t('How to plan an AI agent workflow with VEA','Cara menyusun alur kerja agen AI dengan VEA')}</h1>
<small>VEA {escape(version)}</small>
<h2>{t('What is VEA?', 'Apa itu VEA?')}</h2>
<p>{t(f'VEA is an open-source library and planner for AI agent skills. Choose from {skills} public guides. The local installation adds Memory for a total of {skills + 1}. VEA orders the work and lists checks. You or your agent carry out the plan using the model you choose.', f'VEA adalah pustaka skill sumber terbuka untuk menyusun rencana kerja agen AI. Ada {skills} panduan publik. Instalasi lokal menambahkan Memory sehingga totalnya {skills + 1}. VEA mengurutkan langkah dan menyarankan pemeriksaan. Kamu atau agenmu menjalankannya dengan model pilihanmu.')}</p>
<h2>{t('Can I use VEA without a terminal?', 'Bisakah saya memakai VEA tanpa terminal?')}</h2>
<p>{t('Open Prompt Studio, pick a skill and describe your task. Copy the prompt into a chat app. The prompt contains the guidance itself. Paste a JSON or SRT answer back into Prompt Studio to check its structure in your browser.', 'Buka Studio Prompt, pilih skill dan tulis tugasmu. Salin prompt beserta isi panduannya ke aplikasi chat. Tempel jawaban JSON atau SRT ke Studio Prompt untuk mengecek strukturnya di browser.')}</p>
<p><a href="/prompt-studio">{t('Open Prompt Studio','Buka Studio Prompt')}</a> · <a href="/prompts#captions">{t('See a subtitle brief','Lihat contoh tugas takarir')}</a></p>
<h2>{t('What does a plan look like?', 'Seperti apa contoh rencananya?')}</h2>
<p>{t('Say you need a registration page for a free 45-minute workshop. What happens if someone submits the same email twice?', 'Misalnya, kamu ingin membuat halaman pendaftaran lokakarya gratis berdurasi 45 menit. Apa yang terjadi kalau peserta mendaftar dua kali dengan alamat email yang sama?')}</p>
<ol>
<li>{t('Define success. Ask for an email address and explain when the workshop link will arrive.', 'Tentukan dulu hasil yang diinginkan. Minta alamat email dan beri tahu peserta kapan tautan acara akan dikirim.')}</li>
<li>{t('Write the button and error messages. Design the mobile form and choose a descriptive page title.', 'Tulis teks tombol dan pesan kesalahan. Rancang formulir untuk ponsel dan pilih judul yang menjelaskan isi halaman.')}</li>
<li>{t('Build the form, then try it with a keyboard. Submit twice and check that returning participants can request another link without a duplicate registration.', 'Buat formulir, lalu uji dengan keyboard. Daftar dua kali dan pastikan peserta bisa meminta tautan baru tanpa membuat pendaftaran ganda.')}</li>
</ol>
<p><a href="/#workflows/website">{t('Open the website example in VEA Lab','Buka contoh website di VEA Lab')} →</a></p>
<h2>{t('How do I try VEA locally?', 'Bagaimana cara mencoba VEA di komputer?')}</h2>
<p>{t('With Git and Python 3.10 or newer, run these commands in a terminal. The last command includes the SEO skill.', 'Siapkan Git dan Python 3.10 atau versi lebih baru. Jalankan perintah berikut di terminal. Perintah terakhir menyertakan keterampilan SEO.')}</p>
<pre><code>git clone --depth 1 https://github.com/rahmanef63/vea.git
cd vea
python3 vea.py start website --profile core --skill growth-seo</code></pre>
<p>{t('The first output is a brief. Review it before moving on to copy, design and implementation.', 'Hasil pertama yang perlu disiapkan adalah ringkasan kebutuhan. Periksa isinya sebelum menulis teks, mendesain, dan membuat halaman.')}</p>
<h2 id="choose">{t('How do I choose a skill?', 'Bagaimana cara memilih skill?')}</h2>
<p>{t('Once the VEA command is installed, search for a task, check which guides match a brief, or start a complete workflow.', 'Setelah CLI VEA terpasang, cari skill untuk satu tugas, periksa panduan yang cocok, atau mulai satu alur kerja lengkap.')} <a href="{CORE}/blob/main/docs/install.md">{t('Install the CLI', 'Pasang CLI')}</a></p>
<pre><code>vea search "vertical product demo" --explain
vea route "review code and check accessibility" --debug
vea start website</code></pre>
<p>{t('The search puts <code>vea-video-product</code> first. The second command suggests <code>code-review</code> and <code>ui-audit</code>. The website plan starts with requirements, so you can clarify the brief before building.', 'Hasil pencarian teratas adalah <code>vea-video-product</code>. Perintah kedua menyarankan <code>code-review</code> dan <code>ui-audit</code>. Rencana website dimulai dari kebutuhan agar kamu bisa memperjelas tujuan sebelum membangun halaman.')}</p>
<h2 id="update">{t('How do I update a local VEA installation?', 'Bagaimana cara memperbarui VEA di komputer?')}</h2>
<p>{t('Updates to the public library leave local copies unchanged. In your VEA checkout, check that you are on <code>main</code> and <code>git status</code> shows a clean working tree. Then run', 'Pembaruan di situs ini tidak mengubah salinan lokal. Di folder VEA, pastikan kamu berada di branch <code>main</code> dan <code>git status</code> menunjukkan tidak ada perubahan lokal. Lalu jalankan')}</p>
<pre><code>git pull --ff-only</code></pre>
<p>{t('Review the changes, then repeat the install step you used. If you use the optional Rust CLI, rebuild it too. For an imported skill package, review the new version and reimport it in your app.', 'Tinjau perubahannya, lalu ulangi langkah instalasi yang kamu gunakan. Jika memakai CLI Rust, jalankan build ulang. Jika kamu memakai paket skill impor, periksa versi baru dan impor ulang di aplikasimu.')} <a href="{UPDATE}">{t('Update or remove VEA', 'Perbarui atau hapus VEA')}</a></p>
<h2 id="connect">{t('Do I need MCP?', 'Apakah saya perlu MCP?')}</h2>
<p>{t('No. You can use the public guides or the CLI directly. If your app supports remote MCP servers, choose an address below (Streamable HTTP).', 'Tidak. Kamu bisa memakai panduan publik atau CLI secara langsung. Jika aplikasimu mendukung server MCP jarak jauh, pilih salah satu alamat berikut (Streamable HTTP).')}</p>
<ul>
<li><code>{BASE}api/make</code><br>{t('Makes an invoice, a landing page or a pitch deck and returns a link to the file.', 'Membuat invoice, landing page atau pitch deck, lalu memberi tautan filenya.')} <a href="/buat">{t('See the examples (in Indonesian)', 'Lihat contohnya')}</a></li>
<li><code>{BASE}api/mcp</code><br>{t('Lists, explains and plans skills, and loads one public guide at a time. Read-only.', 'Mendaftar, menjelaskan dan mengurutkan skill, lalu memuat satu panduan publik. Hanya baca.')}</li>
<li><code>{BASE}api/compact</code><br>{t('The same skills behind two tools, for apps that limit the number of tools.', 'Skill yang sama lewat dua alat saja, untuk aplikasi yang membatasi jumlah alat.')} <a href="{CORE}/blob/main/docs/compact.md">{t('Compact mode', 'Mode ringkas')}</a></li>
</ul>
<p>{t('Keep private content out of these requests. Memory works only in a local installation.', 'Jangan kirim data pribadi lewat alamat ini. Memory hanya jalan di pemasangan lokal.')}</p>
<p>{t(f'No MCP in your app? Import <a href="/vea-chat.zip">vea-chat.zip</a> as a custom skill in Claude. It contains the {skills} public guides and their licenses.', f'Aplikasimu belum mendukung MCP? Impor <a href="/vea-chat.zip">vea-chat.zip</a> sebagai skill kustom di Claude. Isinya {skills} panduan publik beserta lisensinya.')}</p>
<h2>{t('Will the results always improve?', 'Apakah hasilnya selalu lebih baik?')}</h2>
<p>{t(f'No. The same plans appeared across {replays} replay checks. In a separate small pilot, the number of checks passed rose from {baseline[0]} to {guided[0]} with guides, while files passing every check fell from {baseline[1]} to {guided[1]}. Test a real task before relying on the output.', f'Belum tentu. Sebanyak {replays} pengujian ulang menunjukkan pemilihan skill yang konsisten. Dalam uji coba kecil yang terpisah, jumlah pemeriksaan yang lolos naik dari {baseline[0]} menjadi {guided[0]} dengan panduan. Jumlah file yang lolos semua pemeriksaan justru turun dari {baseline[1]} menjadi {guided[1]}. Uji hasil pada tugasmu sendiri.')}</p>
<p><a href="/leaderboard">{t('See results and limitations','Lihat hasil dan batas pengujian')}</a> · <a href="{CORE}">{t('VEA source','Kode sumber VEA')}</a> · <a href="{CORE}/blob/main/docs/examples.md">{t('More examples','Contoh lain')}</a></p>
<p><a href="/benchmarks">{t('Read the benchmarks','Baca hasil pengujian')}</a> · <a href="/pilot">{t('Join a pilot','Ajukan uji coba')}</a></p>"""
    return pilot_body() if path == 'pilot' else benchmark_body(studies)


def write_public(out, version, studies, facts):
    import shell  # shell reads this module's page list
    for path in ARTICLES:
        body = article(path, version, studies, facts['skills'])
        (out / (path + '.html')).write_text(shell.render(path, 'article.html', 'article.css', facts=facts, BODY=body,
                                                         LANG=PAGES[path]['lang']), encoding='utf8')
    public = [path for path, page in PAGES.items() if page.get('index', True)]

    def entry(path):
        date = f'<lastmod>{REVISIONS[path]}</lastmod>' if path in REVISIONS else ''
        return f'<url><loc>{BASE}{path}</loc>{date}</url>\n'

    urls = ''.join(entry(path) for path in public)
    (out / 'sitemap.xml').write_text(
        '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
        + urls + '</urlset>\n', encoding='utf8')
    (out / 'robots.txt').write_text(f'User-agent: *\nDisallow: /api/\nAllow: /\nSitemap: {BASE}sitemap.xml\n', encoding='utf8')
    pages = '\n'.join(f"- [{page['label'][page['lang']]}]({BASE}{path}): {page['description'].format(**facts)}" for path, page in PAGES.items())
    (out / 'llms.txt').write_text(
        f'# VEA Lab\n\n> VEA Lab by {AUTHOR} helps you choose from {facts["skills"]} public AI agent skills and plan workflows. You or your agent carry out the steps. Published pilots describe specific tests. Field 1 is a proposed study.\n\n'
        f'## Apply VEA\n\n- [Choose and follow a skill]({BASE}agent.md)\n- [Audit security or audit keamanan]({BASE}skills/code-review.md) for authorized read-only code review.\n- [Work as one agent]({BASE}agents/index.md) such as SEO, writer or developer.\n\n'
        f'## Pages\n\n{pages}\n\n'
        f'## Source and data\n\n- [VEA source and CLI]({CORE})\n- [Update a local VEA installation]({UPDATE})\n- [Worked examples]({CORE}/blob/main/docs/examples.md)\n'
        f'- [Evaluation methodology and data]({EVAL}/tree/main/evals)\n- [Field 1 protocol and rubrics]({EVAL}/tree/main/evals/field_v1)\n',
        encoding='utf8')


EVAL = 'https://github.com/official-manef/vea-lab'
CONTACT = 'https://rahmanef.com/en/contact'


def pilot_totals(studies):
    """Use the same validated pilot counts for both guides and the benchmark page."""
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

    return totals('plain'), totals('guide')


def benchmark_body(studies):
    """Use the same validated data as the interactive boards."""
    planner = studies['planner']['summary']
    baseline, guided = pilot_totals(studies)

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
<p><a href="/leaderboard#board/time">Review the RONA summary</a></p>
<h2>What stayed consistent?</h2>
<p>Across {planner['examples']} examples, ten replays each produced matching plan IDs, stage order and dependencies. This checks the planner. It cannot tell you whether the final work satisfied a customer.</p>
<p><a href="{EVAL}/blob/main/evals/v3_3/results.json">Read the planner results</a> · <a href="/leaderboard">Explore all studies</a></p>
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
