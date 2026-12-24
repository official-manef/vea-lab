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
let checked=0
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
}
for(const [key,flow] of Object.entries(directory.flows)) {
  const order=flow.stages.map(stage=>stage.join(' + ')).join(' → ')
  assert.ok(manifest.includes(order),key)
  for(const q of [flow.title,...flow.aliases]){
    const result=route(q)
    assert.deepEqual(result.workflows,[key],q)
    assert.deepEqual(result.guides,[],q)
    assert.deepEqual(result.matches.slice(0,flow.stages.flat().length),flow.stages.flat())
    checked++
  }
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
console.log('Library passed for '+checked+' named routes, security, mixed and ambiguous requests.')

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
