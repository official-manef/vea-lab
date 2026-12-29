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
