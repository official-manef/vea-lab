import {readFileSync} from 'node:fs'
import {strict as assert} from 'node:assert'
import {createRequire} from 'node:module'
const require = createRequire(import.meta.url)
const {evaluate,tests,arena}=require('./rankings.js')
const io=require('./results_io.js')
const html=readFileSync(new URL('./index.html',import.meta.url),'utf8')
const data=JSON.parse(html.match(/const DATA=(.*);<\/script>/)[1]).evidence
const files=evaluate(data,'files')
assert.deepEqual(files.map(r=>[r.key,r.baseRank,r.veaRank,r.diff,r.move]),[
  ['gemini-4-neon-high',1,1,0,0],['deepseek-1017',3,2,3,1],['deepseek-1214',1,2,-1,-1]
])
assert.deepEqual(evaluate(data,'v31').map(x=>x.veaRank),[1,1,1])
assert.equal(evaluate(data,'v32').find(x=>x.key==='deepseek-1017').diff,-4)
assert.deepEqual(evaluate(data,'time').map(x=>x.vea),[82.674,108.763])
assert.deepEqual(evaluate(data,'tokens').map(x=>x.diff),[-2116,2637])
assert.deepEqual(evaluate(data,'checks').map(x=>x.veaRank),[1,1])
assert.equal(Object.keys(arena).length,3)
for(const test of Object.keys(tests)){
 const hash=io.buildHash({name:'rankings',params:{test,view:'chart'}})
 assert.equal(io.parseHash(hash,data).canonicalHash,hash)
}
assert.equal(io.parseHash('#results/rankings?test=constructor&view=bad',data).canonicalHash,'#results/rankings')
const fewer=structuredClone(data)
fewer.studies.rona.observations[1].volume=null
assert.equal(evaluate(fewer,'tokens').length,1)
console.log('Rankings: paired data, all six metrics, ties, missing data, routes passed')
