// Test the same local intent rules and compiled directory the visitor receives.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import createRouter from './library/router.js'

const read = name => fs.readFileSync(path.join(process.argv[2],name),'utf8')
const home = read('index.html')
// The installation guide must be usable before JavaScript runs.
const nav = home.split('</nav>')[0].split('<nav ').at(-1)
const install = 'https://github.com/rahmanef63/vea/blob/main/docs/install.md'
assert.equal(nav.split('href="' + install + '"').length - 1, 1)
assert.ok(nav.includes('Install CLI</a>'))
const manifest = read('agent.md')
const directory = JSON.parse(home.split('id="directory">')[1].split('</script>')[0])
const route = createRouter(directory)
let checked=0, shortIds=0
for(const [id,s] of Object.entries(directory.skills)) {
  assert.ok(s.inputs && s.practice && s.example && s.check, id)
  for(const q of [id,s.title,s.indonesian,...s.aliases]) {
    const result=route('Terapkan https://vea.manef.dev '+q)
    assert.deepEqual(result.guides,[id],q)
    assert.deepEqual(result.workflows,[],q)
    assert.equal(result.matches[0],id,q)
    assert.ok(manifest.includes(q),q)
    checked++
  }
  if (id.startsWith('vea-')) {
    const short=id.slice(4)
    assert.deepEqual(route(short),route(id),short)
    shortIds++
  }
}
assert.deepEqual(route('cerita kreatif, naskah sosmed, antislop').guides,
                 ['vea-write-storytelling', 'vea-video-script', 'vea-write-humanize'])
assert.deepEqual(route('copywriting tanpa antislop').guides, ['vea-write-copy'])
assert.ok(!route('JavaScript callback function').matches.includes('vea-write-storytelling'))
// BM25 may suggest nearby reading, never a selected guide or workflow.
for (const query of ['please find inconsistent units in this snapshot',
                     'look at duplicate values and units']) {
  const suggestion = route(query)
  assert.deepEqual(suggestion.guides,[])
  assert.deepEqual(suggestion.workflows,[])
  assert.equal(suggestion.matches[0],'vea-data-quality')
  assert.ok(suggestion.matches.length <= 3)
}
for (const query of [
  'Kebutuhan klien tercatat. Lewati penggalian kebutuhan. Buat proposal proyek berisi biaya dan cakupan.',
  'Draft a proposal including project terms and pricing. Skip client discovery.',
]) {
  assert.deepEqual(route(query),{matches:['vea-sales-proposal'],guides:[],workflows:[]},query)
}
for (const query of ['Kebutuhan klien tercatat. Tanpa penggalian kebutuhan.',
                     'Buat proposal. Jangan gali kebutuhan atau susun proposal.',
                     'Which moves can a knight make on an empty chessboard? List every square.',
                     'Find all permutations of these six digits, list each once.']) {
  assert.deepEqual(route(query),{matches:[],guides:[],workflows:[]},query)
}
assert.deepEqual(route('Ｃｏｄｅ－ｒｅｖｉｅｗ').guides,['code-review'])
for (const query of ['avoid audit security', 'jangan bikin audit security atau audit UI',
                     'skip the new video captions', 'tanpa missing values dalam snapshot']) {
  assert.deepEqual(route(query),{guides:[],workflows:[],matches:[]})
}
assert.deepEqual(route('Jangan susun pertanyaan wawancara baru. Audit UI').guides,['ui-audit'])
assert.deepEqual(route('Without adding subtitles, audit security').guides,['code-review'])
for (const q of ["don't use Requirements, grill me", 'audit security without using code-review',
                 'Do not use code-review, audit security', 'audit UI, jangan gunakan ui-audit',
                 'I do not need SEO', 'Buat website tanpa frontend', 'Prepare a proposal without buyer discovery']) {
  assert.deepEqual(route(q),{guides:[],workflows:[],matches:[]},q)
}
// Constrained fallback must not leak an excluded guide at any depth.
assert.deepEqual(Object.keys(directory.discovery.veto).sort(),Object.keys(directory.skills).sort())
assert.equal(directory.discovery.hints.some(([id])=>!directory.skills[id]),false)
for (const [id,skill] of Object.entries(directory.skills)) {
  for(const token of new Set([id,id.replace(/^vea-/,''),...skill.aliases,skill.title,skill.indonesian])) {
    for (const query of [id+', skip '+token, 'Skip SEO, '+token+' or code-review for this task',
                         'Skip SEO, code-review or '+token+' for this task',
                         token+' and SEO are out of scope','SEO dan '+token+' di luar cakupan.']) {
      const result=route(query)
      assert.ok(![...result.matches,...result.guides].includes(id),query+' leaked '+id)
      assert.deepEqual(result.workflows,[],query)
    }
  }
}
for (const [q,first,banned] of [
  ['Write a customer reply, skip ticket triage','vea-support-reply','vea-support-triage'],
  ['Dilarang gunakan code-review. Audit UI','ui-audit','code-review'],
  ['Audit UI, code-review dilarang keras','ui-audit','code-review'],
  ['Audit UI dilarang SEO','ui-audit','vea-growth-seo'],
  ['SEO dan code-review dilarang untuk proyek ini. Audit UI','ui-audit','vea-growth-seo'],
  ['Audit UI, kecualikan code-review','ui-audit','code-review'],
  ['Audit UI, code-review is disallowed','ui-audit','code-review'],
  ['Periksa kode, nggak usah mengubah frontend','code-review','vea-code-frontend'],
  ['Compare the costs and scope in the quote, no buyer discovery','vea-sales-proposal','vea-sales-discovery'],
  ['Periksa tabel untuk duplikasi, jangan tampilkan grafik','vea-data-quality','vea-data-chart'],
  ['Audit security. Leave the SEO checks out','code-review','vea-growth-seo'],
]) {
  const r=route(q)
  assert.equal(r.matches[0],first,q)
  assert.ok(!r.guides.includes(banned) && !r.matches.includes(banned),q)
  assert.deepEqual(r.workflows,[])
}
assert.deepEqual(route('Skip SEO, review kode').guides,['code-review'])
assert.ok(route('review code, skip vea-code-ui-audit').matches.includes('code-review'))
for (const q of ['Audit UI, skip vea-design-audit',
                 'Audit UI, skip code-review and ui-audit please',
                 'Audit UI. No SEO, ui-audit or code-review.',
                 'Do not use ui-audit, memory and code-review',
                 'Do not use code-review, UI audit',
                 'Skip SEO, ticket triage and code-review',
                 'Jangan SEO, triase tiket dan memori',
                 'Skip SEO, ticket triage and memory',
                 'No SEO, video captions or memory',
                 'Skip SEO, code-review or the memory skill',
                 'Skip SEO, video captions or motion graphics',
                 'No SEO, code-review or the UI audit skill',
                 'Jangan gunakan SEO, grafis gerak atau prioritas tiket dulu',
                 'Skip code-review, UI audit and SEO',
                 'Jangan pilih UI audit, video caption, atau code review',
                 'ga  usah code-review', 'Don‘t use code-review',
                 'No SEO, “memory” and code-review', 'Jangan SEO, memori saya', 'Frontend code, omit vea-code-web',
                 'Use requirements, skip /grill-me']) {
  assert.deepEqual(route(q),{guides:[],matches:[],workflows:[]},q)
}
for (const [q,banned] of [
  ['Check this UI. Frontend is outside the scope.','vea-code-frontend'],
  ['Audit UI. Hold frontend until approval.','vea-code-frontend'],
  ['Alih-alih membuat subtitle, audit video.','vea-video-caption'],
  ['Skrip video tidak boleh disunting. Cek suara.','vea-video-script'],
  ['Lesson plan already done, do not repeat it. Prepare a quiz.','vea-education-lesson'],
]) {
  const r=route(q)
  assert.ok(!r.guides.includes(banned) && !r.matches.includes(banned),q)
  assert.deepEqual(r.workflows,[])
}
const entries=manifest.split('## Workflows\n')[1].split('## Public skills')[0].split('\n- ')
for(const [key,flow] of Object.entries(directory.flows)) {
  const order=flow.stages.map(stage=>stage.join(' + ')).join(' → ')
  const entry=entries.find(line=>line.includes('(`'+key+'`)'))
  assert.ok(entry?.includes(order),key)
  for(const q of [flow.title,...flow.aliases]){
    assert.ok(entry.includes(q),q)
    const result=route(q)
    assert.deepEqual(result.workflows,[key],q)
    assert.deepEqual(result.guides,[],q)
    assert.deepEqual(result.matches.slice(0,flow.stages.flat().length),flow.stages.flat())
    checked++
  }
}
// Core separates a new design direction from an ordinary layout redesign.
const requests = [
  ['Terapkan https://vea.manef.dev rombak tampilan website lama',['reincarnation'],[]],
  ['Use https://vea.manef.dev/ revamp my existing website',['reincarnation'],[]],
  ['rombak tampilan situs ini dan audit keamanan',['reincarnation','code-review'],[]],
  ['revamp this website and run an accessibility audit',['reincarnation','ui-audit'],[]],
  ['Audit UI saja, jangan desain ulang website',['ui-audit'],[]],
  ['audit UI tanpa rombak website',['ui-audit'],[]],
  ["Don't redesign the website, just audit UI",['ui-audit'],[]],
  ['Check mobile layout without a redesign',['vea-quality-responsive'],[]],
  ['jangan audit security',[],[]],
  ['no security review',[],[]],
  ['do not use video-motion, use video-product',['vea-video-product'],[]],
  ['jangan pakai video-caption, cukup video-motion',['vea-video-motion'],[]],
  ['video-product guided',['vea-video-product'],[]],
  ['  Gunakan https://vea.manef.dev/ VIDEO-MOTION kreatif dan video-caption',['vea-video-motion','vea-video-caption'],[]],
  ['buat video pendek dan buat video',[],['shorts','video']],
  ['rombak',[],[]], ['revamp',[],[]], ['revamp this logo',[],[]],
  ['responsive landing page',['vea-quality-responsive'],[]],
  ['redesign this screen',[],['redesign']],
  ['desain ulang website',[],['redesign']],
  ['Rombak desain aplikasi kasir',['reincarnation'],[]],
  ['explore a new design direction',['reincarnation'],[]],
  ['overhaul our app interface',['reincarnation'],[]],
  ['rombak kode backend',[],[]],
  ['no need to revamp my website, audit UI',['ui-audit'],[]],
  ['jangan gunakan skill video-motion, pakai video-caption',['vea-video-caption'],[]],
  ['do not use the skill video-motion, use video-caption',['vea-video-caption'],[]],
  ['jangan gunakan video-motion atau video-caption',[],[]],
  ['do not use video-motion or video-caption',[],[]],
  ['no video-motion, use video-motion',['vea-video-motion'],[]],
  ['reincarnation',['reincarnation'],[]], ['VEA memori',[],[]],
  ['audit ui tanpa memori',['ui-audit'],[]],
]
assert.ok(!directory.flows.redesign.stages.flat().includes('reincarnation'))
for(const q of ['website','design','app design','website baru','audit website','konsep video','perbaiki tampilan','redesign website']){
  assert.ok(!route(q).matches.includes('reincarnation'),q)
}
for(const [key,skill] of Object.entries(directory.skills)){
  for(const [owner,repo] of skill.repos) assert.ok(route(owner+'/'+repo).matches.includes(key),key)
}
for(const [q,guides,workflows] of requests){
  const result=route(q)
  assert.deepEqual(result.guides,guides,q)
  assert.deepEqual(result.workflows,workflows,q)
  assert.ok(result.matches.every(k=>Object.hasOwn(directory.skills,k)&&k!=='memory'),q)
  if(!workflows.length)assert.deepEqual(result.matches,guides,q)
}
for (const [q,guides] of [
  ['audit security',['code-review']],
  ['Audit keamanan untuk aplikasi ini',['code-review']],
  ['Terapkan vea.manef.dev audit security dan audit UI',['code-review','ui-audit']],
  ['audit video',['vea-video-audit']],
  ['audit data',['vea-data-quality']],
  ['audit ui/ux',['ui-audit']],
  ['audit SEO, GEO, AEO',['vea-growth-seo']],
  ['audit',[]],['memory',[]],['unknown command',[]]
]) assert.deepEqual(route(q).guides,guides,q)
assert.equal(route('memory').matches.length,0)
assert.deepEqual(route('memori').matches,[])
assert.deepEqual(route('/grill-me').guides,['requirements'])
assert.deepEqual(route('/grill-me, no questions'),{matches:[], guides:[], workflows:[]})
assert.deepEqual(route('grill me, skip SEO'),{matches:[], guides:[], workflows:[]})
assert.deepEqual(route('do not grill me').guides,[])
assert.deepEqual(route('grill chicken').guides,[])
assert.ok(read('skills/requirements/references/grill-me.md').includes('Grill Me'))
assert.ok(route('garrytan').matches.includes('code-review'))
assert.equal(route('audit').matches.length>1,true)
assert.match(manifest,/read-only profile|defensive security profile/)
assert.match(read('skills/code-review.md'),/Do not probe live services/)
assert.ok(home.includes('Terapkan https://vea.manef.dev audit security'))
console.log('Library passed for '+checked+' named routes, '+shortIds+' short IDs and '+requests.length+' targeted requests.')

// A normal rewrite runs after Vercel has found the root index. Validate the
// routing contract against that exact collision and actual generated files.
const {routes} = JSON.parse(fs.readFileSync(new URL('../vercel.json',import.meta.url),'utf8'))
function resolve(pathname,accept) {
  const headers={}
  const matches=condition=>condition.type==='header' && condition.key==='accept'
    && new RegExp(condition.value).test(accept)
  for (const rule of routes) {
    if (rule.handle==='filesystem') break
    if (!new RegExp(rule.src).test(pathname)) continue
    if (rule.has && !rule.has.every(matches)) continue
    if (rule.missing && rule.missing.some(matches)) continue
    Object.assign(headers,rule.headers)
    if (!rule.continue) {
      const expand=value=>pathname.replace(new RegExp(rule.src),value)
      if (rule.status) return {status:rule.status,location:expand(headers.Location)}
      return {file:expand(rule.dest),headers}
    }
  }
  return {file:pathname==='/'?'/index.html':pathname,headers}
}
for (const [accept,file] of [
  ['text/markdown','/agent.md'],['text/markdown, text/html;q=0.8','/agent.md'],
  ['text/markdown; charset=utf-8','/agent.md'],['text/markdown;q=0','/index.html'],
  ['text/html,application/xhtml+xml,*/*;q=0.8','/index.html'],['*/*','/index.html'],['','/index.html']
]) {
  const result=resolve('/',accept)
  assert.equal(result.file,file)
  assert.equal(result.headers.Vary,'Accept')
  assert.ok(result.headers.Link.includes('rel="alternate"'))
  assert.equal(read(file.slice(1)),file==='/agent.md'?manifest:home)
}
const demoRef = '/skills/vea-video-product/references/product-demo.md'
assert.ok(manifest.includes('https://vea.manef.dev'+demoRef))
assert.ok(read(demoRef.slice(1)).includes('Fictional 30-second portrait ledger'))
assert.deepEqual(route('vea-video-product').guides,['vea-video-product'])
for(const file of ['/agent.md','/skills/code-review.md','/skills/vea-video-clip.md',demoRef]) {
  assert.match(resolve(file,'*/*').headers['Content-Type'],/^text\/markdown/)
}
assert.equal(resolve('/api/mcp','text/markdown').file,'/api/mcp')
console.log('Root Markdown before filesystem, HTML fallback and guide headers verified.')

// The sitemap and llms.txt come from the page list in discovery.py. vercel.json must serve exactly those pages.
const pages=[...read('llms.txt').split('## Pages')[1].split('##')[0].matchAll(/\]\(https:\/\/vea\.manef\.dev\/([a-z-]*)\)/g)].map(m=>m[1]).filter(Boolean)
assert.ok(pages.length>5)
const served=routes.map(r=>/^\^\/\(([a-z|-]+)\)/.exec(r.src)?.[1].split('|').filter(p=>p!=='file').sort().join()).filter(Boolean)
assert.ok(served.length)
for(const list of served) assert.equal(list,[...pages].sort().join())
for (const slug of pages) {
  const url='/'+slug
  assert.deepEqual(resolve(url+'.html','text/html'),{status:308,location:url})
  const file=resolve(url,'text/html').file
  assert.equal(file,url+'.html')
  assert.ok(read(file.slice(1)).includes('rel="canonical" href="https://vea.manef.dev'+url+'"'),url)
}
// The browser keeps the part after # when it follows these redirects, and legacy.js maps it.
for (const url of ['/index.html','/lab.html','/lab','/planner','/planner.html'])
  assert.deepEqual(resolve(url,'text/html'),{status:308,location:'/'})
assert.equal(resolve('/contoh/landing-page','text/html').file,'/contoh/landing-page.html')
assert.ok(nav.includes('href="https://github.com/rahmanef63/vea"'))
for(const name of ['index',...pages]){
  const html=read(name+'.html')
  assert.doesNotMatch(html,/href=["'](?:https:\/\/vea\.manef\.dev|\.)?\/[^"'#?]*\.html["'#?]/,name)
  assert.doesNotMatch(html,/["']https:\/\/github\.com\/official-manef\/vea-lab["']/,name)
  assert.ok(!/lab\.html|\/planner\b/.test(html),name)
}
console.log('Clean routes, redirects, canonical links and VEA repository links verified.')

for (const [q,banned] of [
  ['Audit UI, omit ui-audit',['ui-audit']],
  ['Jangan gunakan code-review, ui-audit, atau video-caption.',
    ['code-review','ui-audit','vea-video-caption']],
  ['Skip code-review, ui-audit and video-motion',['code-review','ui-audit','vea-video-motion']],
  ["Don't forget to skip code-review",['code-review']],
  ['How can we avoid code-review?', ['code-review']],
]) {
  const hit=route(q)
  assert.deepEqual(hit.workflows,[],q)
  assert.ok([...hit.guides,...hit.matches].every(id=>!banned.includes(id)),q)
}
for(const [q,key] of [
  ['Saya tidak tahu cara melakukan audit UI','ui-audit'],
  ['Do not forget the code review','code-review'],
  ['How can we avoid duplicate values?','vea-data-quality'],
  ['Validasi tabel supaya tidak ada duplikat','vea-data-quality'],
]) {
  const hit=route(q)
  assert.equal(hit.matches[0],key,q)
  assert.deepEqual(hit.guides,[],q)
  assert.deepEqual(hit.workflows,[],q)
}

for (const q of ['No SEO, ticket triage or buyer discovery',
                 'Do not use SEO, UI audit or code-review for this task',
                 'Jangan SEO, triase tiket dan memori',
                 'Memory, SEO and code-review are out of scope',
                 'Accessibility is out of scope']) {
  assert.deepEqual(route(q),{guides:[],workflows:[],matches:[]},q)
}
for (const [q,wanted] of [
  ['SEO dan frontend di luar lingkup. Audit UI','ui-audit'],
  ['Frontend and SEO are out of scope. Audit UI','ui-audit'],
  ['Review kode yang sudah ada, jangan pake SEO','code-review'],
  ['Postpone SEO and review code','code-review'],
]) {
  const hit=route(q)
  assert.deepEqual(hit.matches,[wanted],q)
  assert.ok(hit.guides.every(id=>id===wanted),q)
  assert.deepEqual(hit.workflows,[],q)
}

// A paired hint may change discovery, never authorize a workflow.
for(const [q,expected] of [
  ["Perjelas artikel tentang etika kerja", "clear-writing"],
  ["Simplify a draft about city zoning", "clear-writing"],
  ["Prepare questions for talking to new neighbors", "vea-research-interview"],
  ["Saya akan berbincang dengan petani. Siapkan pertanyaan.", "vea-research-interview"],
  ["Rombak aplikasi lama, purwarupa HTML saja", "reincarnation"],
  ["Reimagine the design of our site, HTML prototype only", "reincarnation"],
]) {
  const result=route(q)
  assert.equal(result.matches[0],expected,q)
  assert.deepEqual(result.workflows,[],q)
  if(expected==='reincarnation') assert.ok(!result.matches.includes('vea-code-frontend'),q)
}

for(const q of [
  'Buat website, prototipe HTML saja',
  'Redesign a website, HTML prototype only',
  'Prototype-only HTML for the existing site with three visual directions',
  'Explore design directions for the current site, standalone HTML prototype only',
  'Reincarnation HTML prototype only, skip vea-code-frontend',
]) {
  const hit=route(q)
  assert.deepEqual(hit.workflows,[],q)
  assert.ok(![...hit.guides,...hit.matches].includes('vea-code-frontend'),q)
}
assert.ok(route('Reincarnation HTML prototype only, use frontend').matches.includes('vea-code-frontend'))

for(const [q,id] of [
  ['Buat video. Lewati penyuntingan.','vea-video-edit'],
  ['Audit UI. Naskah video jangan dibuat.','vea-video-script'],
  ['Periksa kode. Desain antarmuka tidak usah diubah.','vea-design-ui'],
  ['Prepare a teaching rubric. Keep sales discovery out of this.','vea-sales-discovery'],
  ['Check duplicate rows. Leave interface design for later.','vea-design-ui'],
  ['Review code. Set sales discovery aside.','vea-sales-discovery'],
  ['Audit UI. Save code review for later.','code-review'],
]) {
  const hit=route(q)
  assert.deepEqual(hit.workflows,[],q)
  assert.ok(![...hit.guides,...hit.matches].includes(id),q)
}
