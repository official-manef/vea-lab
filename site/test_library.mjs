// Test the same local intent rules and compiled directory the visitor receives.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import createRouter from './library/router.js'

const read = name => fs.readFileSync(path.join(process.argv[2],name),'utf8')
const home = read('index.html')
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
assert.ok(route('garrytan').matches.includes('code-review'))
assert.equal(route('audit').matches.length>1,true)
assert.match(manifest,/read-only profile|defensive security profile/)
assert.match(read('skills/code-review.md'),/Do not probe live services/)
assert.ok(home.includes('Terapkan https://vea.manef.dev audit security'))
console.log('Library passed for '+checked+' named routes, security, mixed and ambiguous requests.')
