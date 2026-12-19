import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {runInNewContext} from 'node:vm'

const source=file=>readFileSync(new URL(file,import.meta.url),'utf8')
const html=source('index.html')
const data=JSON.parse(html.match(/const DATA=(.*);<\/script>/)[1])
const window={}
runInNewContext(source('studio.js'),{window})
const {compose,allowed,checkOutput}=window.VEAStudio
const {guides,archive}=data.chat
assert.equal(Object.keys(guides).length,47)
assert.deepEqual(Object.keys(guides).sort(),Object.keys(data.skills).filter(k=>k!=='memory').sort())
assert.equal(Buffer.from(archive,'base64').subarray(0,2).toString(),'PK')
for(const [key,g] of Object.entries(guides)){
  assert.ok(g.label&&g.brief&&g.text.startsWith('# '))
  assert.doesNotMatch(g.text,/^## (Worked example|Worked review|Regression example)/m)
  const text=compose(g.brief,g.text,key)
  assert.ok(text.includes(g.text)&&text.endsWith(g.brief))
}
assert.doesNotMatch(guides['vea-data-funnel'].text,/120 entries/)
assert.ok(data.prompts.every(t=>Object.hasOwn(guides,t.manual)))
assert.match(compose('Return SRT','Guide','vea-video-caption','en'),/HH:MM:SS,mmm/)
assert.doesNotMatch(compose('Return VTT','Guide','vea-video-caption','en'),/HH:MM:SS,mmm/)
const id='google/gemma-4-26b-a4b-it:free'
const catalog=(pricing,model=id)=>({data:[{id:model,pricing}]})
assert.ok(allowed(catalog({prompt:'0',completion:'0.000'}),id))
for(const price of [{},null,{prompt:'0'},{prompt:'0',completion:0.2},{prompt:'0',completion:'0',request:'1'}])assert.ok(!allowed(catalog(price),id))
assert.ok(!allowed(catalog({prompt:'0',completion:'0'},'unknown:free'),'unknown:free'))
assert.ok(checkOutput('json','{"value": true}'))
assert.ok(!checkOutput('json','Answer\n{"value": true}'))
const srt='1\n00:00:00,500 --> 00:00:03,250\nA\n\n2\n00:00:03,250 --> 00:00:04,600\nB'
assert.ok(checkOutput('srt',srt))
assert.ok(checkOutput('srt',srt.replaceAll('\n','\r\n')))
for(const bad of [srt.slice(2),srt.replace('03,250','07,600'),srt.replace('00,500','60,000'),srt.replace('\n\n2','\n2'),srt.replace('\n2','\n3'),srt.slice(0,-2)])assert.ok(!checkOutput('srt',bad))
console.log('Studio passed for 47 public guides, 30 briefs, price guard, SRT and JSON checks')
