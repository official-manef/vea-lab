import {readFileSync} from 'node:fs'
import {strict as assert} from 'node:assert'
import {createRequire} from 'node:module'
import {createHash} from 'node:crypto'
const {rank, validate, shortlist} = createRequire(import.meta.url)('./lab.js')
const html=readFileSync(new URL('./index.html',import.meta.url),'utf8')
const data=JSON.parse(html.match(/const DATA=(.*);<\/script>/)[1])
const files=rank(data,'files')
assert.deepEqual(files.map(r=>[r.rank,r.base,r.guide,r.total,r.delta,r.n]),[
  [1,15,15,15,0,3],[2,11,14,15,3,3],[2,15,14,15,-1,3]
])
for(const row of files){
  const split=['form','funnel','captions'].map(key=>rank(data,key).find(r=>r.name===row.name))
  assert.ok(split.every(p=>p.n===1&&p.total===5))
  for(const k of ['base','guide'])assert.equal(split.reduce((n,r)=>n+r[k],0),row[k])
}
assert.ok(rank(data,'captions').every(r=>r.rank===1&&r.base===r.guide))
assert.deepEqual(rank(data,'time').map(r=>r.guide),[82.674,108.763])
assert.deepEqual(rank(data,'quiz').map(r=>r.guide),[48,48,40])
assert.equal(data.prompts.filter(t=>t.field==='Video').length,6)
assert.equal(new Set(data.prompts.map(t=>t.field)).size,10)
assert.equal(Object.keys(data.skills).length,48)
assert.ok(data.prompts.every(t=>t.en&&t.idn&&t.checks.length===3&&data.cases[t.recipe]))
const sorted=t=>Array.isArray(t)?t.map(sorted):t&&typeof t==='object'?Object.fromEntries(Object.keys(t).sort().map(k=>[k,sorted(t[k])])):t
const stable=JSON.stringify(sorted(data.prompts),null,1).replace(/\n */g,(m,i,t)=>t[i-1]===','?' ':'')
assert.equal(createHash('sha256').update(stable).digest('hex'),data.fieldDigest)
// Test-only synthetic cells. No model calls or public score changes.
const cells=[]
for(const t of data.prompts)for(const arm of ['plain','manual','bundle','vea'])for(let i=0;i<5;i++)
  cells.push({model:'test'+i,arm,task:t.id,n:5,passed:i,failed:0,mean_seconds:2,mean_revision_minutes:null,usd_per_pass:null})
const report={version:'vea-field-1',tasks:data.fieldDigest,graph:data.evidence.studies.planner.summary.graph,batch:'a'.repeat(64),language:'idn',cells}
assert.equal(validate(report,data).length,600)
for(const edit of [{graph:''},{tasks:'bad'},{batch:''},{language:'xx'},{cells:cells.slice(1)}])
  assert.throws(()=>validate({...report,...edit},data))
for(const edit of [cells[1],{passed:6},{n:4},{passed:2,failed:4},{usd_per_pass:0},{mean_seconds:Infinity},{arm:'constructor'},{model:2}])
  assert.throws(()=>validate({...report,cells:[{...cells[0],...edit},...cells.slice(1)]},data))
assert.equal(shortlist([cells[0]],'mean_seconds').winners.length,0)
const options=[cells[0],{...cells[3],usd_per_pass:.10},{...cells[3],usd_per_pass:.20}]
assert.equal(shortlist(options,'usd_per_pass').winners[0].usd_per_pass,.10)
assert.equal(shortlist(options,'mean_revision_minutes').winners.length,2)
assert.equal(shortlist([...options,cells[4]],'usd_per_pass').winners[0].passed,4)
console.log('OK: paired scores, ties, prompt digest, private reports and missing measures')
