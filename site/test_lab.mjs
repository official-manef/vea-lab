import {readFileSync} from 'node:fs'
import {strict as assert} from 'node:assert'
import {createRequire} from 'node:module'
import {createHash} from 'node:crypto'
import {runInNewContext} from 'node:vm'
const {rank,pilotTotals,boardCsv,routeFor,promptWithSkills,validate,shortlist} = createRequire(import.meta.url)('./lab.js')
const html=readFileSync(new URL('./index.html',import.meta.url),'utf8')
const data=JSON.parse(html.match(/const DATA=(.*);<\/script>/)[1])
const files=rank(data,'files')
assert.deepEqual(files.map(r=>[r.rank,r.base,r.guide,r.total,r.delta,r.n]),[
  [1,15,15,15,0,3],[2,11,14,15,3,3],[2,15,14,15,-1,3]
])
assert.deepEqual(pilotTotals(data),{
  checks:{base:41,guide:43,total:45},files:{base:8,guide:7,total:9},better:1,ties:6,worse:2
})
const passing=rank(data,'files','files')
assert.deepEqual(passing.map(r=>[r.rank,r.base,r.guide,r.total,r.delta,r.n]),[
  [1,3,3,3,0,3],[2,2,2,3,0,3],[2,3,2,3,-1,3]
])
assert.match(boardCsv('files','files',passing.slice(-1)),/\r\nthree-files,files,2,[^,]+,3,2,-1,files_passing_all_checks,3,3$/)
assert.match(boardCsv('files','checks',files),/,15,14,-1,checks,3,15$/)
assert.match(boardCsv('time','checks',rank(data,'time')),/,seconds,1,/)
// A change to one observed file must update both measures, even with rows reordered.
const modified=structuredClone(data)
const observations=modified.evidence.studies['three-files'].observations.reverse()
assert.deepEqual(pilotTotals(modified),pilotTotals(data))
observations.find(r=>r.variantId==='deepseek-1214-guide'&&r.taskId==='form').checksPassed=5
assert.deepEqual(pilotTotals(modified),{
  checks:{base:41,guide:44,total:45},files:{base:8,guide:8,total:9},better:1,ties:7,worse:1
})
assert.deepEqual(rank(modified,'files','files').map(r=>r.rank),[1,1,3])
observations.pop()
assert.throws(()=>pilotTotals(modified),/one primary file/)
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
// Field 1 hashes the raw task definitions. Only the presentation route is added by render.py.
const tasks=data.prompts.map(({route,...task})=>task)
const stable=JSON.stringify(sorted(tasks),null,1).replace(/\n */g,(m,i,t)=>t[i-1]===','?' ':'')
assert.equal(createHash('sha256').update(stable).digest('hex'),data.fieldDigest)
assert.equal(routeFor(data,tasks[0]),data.cases[tasks[0].recipe].plan)
if(data.prompts.some(t=>t.route)){
  assert.deepEqual(tasks,JSON.parse(readFileSync(new URL('../evals/field_v1/tasks.json',import.meta.url),'utf8')))
  for(const t of data.prompts){
    assert.equal(t.route.protocol,'field-1.1')
    assert.ok(t.route.reason&&t.route.plan_id&&Number.isFinite(t.route.estimated_tokens))
    assert.ok(t.route.stages.length&&t.route.stages.every(s=>s.length&&s.every(id=>Object.hasOwn(data.skills,id))))
    assert.equal(routeFor(data,t),t.route)
    const ids=t.route.stages.flat()
    assert.ok(ids.includes(t.manual)&&!ids.includes(t.extra)&&!ids.includes('memory'))
    if(t.route_skills){
      assert.equal(t.route.reason,t.route_note)
      assert.ok(t.route_skills.every(id=>ids.includes(id)))
    }
    for(const lang of ['en','idn']){
      const copied=promptWithSkills(data,t,lang).slice(t[lang].length).trim().split('\n').slice(1)
      assert.deepEqual(copied,t.route.stages.map((s,i)=>(i+1)+'. '+s.join(' + ')))
    }
  }
}
const routed={...tasks[0],route:{reason:'Prepare the cut before captions.',plan_id:'0123456789abcdef',estimated_tokens:1321,
  stages:[['vea-video-edit'],['vea-video-caption','vea-audio-sfx']]}}
for(const lang of ['en','idn']){
  const copied=promptWithSkills(data,routed,lang)
  assert.ok(copied.startsWith(routed[lang]+'\n'))
  assert.ok(copied.endsWith('\n1. vea-video-edit\n2. vea-video-caption + vea-audio-sfx'))
}
// Test-only synthetic cells. No model calls or public score changes.
const cells=[]
for(const t of data.prompts)for(const arm of ['plain','manual','bundle','vea'])for(let i=0;i<5;i++)
  cells.push({model:'test'+i,arm,task:t.id,n:5,passed:i,failed:0,mean_seconds:2,mean_revision_minutes:null,usd_per_pass:null})
const report={version:'vea-field-1',tasks:data.fieldDigest,graph:data.evidence.studies.planner.summary.graph,batch:'a'.repeat(64),language:'idn',cells}
assert.equal(validate(report,data).length,600)
const declared={...report,protocol:'field-1.1',models:['test0','test1','test2','test3','test4']}
assert.equal(validate(declared,data).length,600)
for(const edit of [{protocol:'field-2'},{models:['test0']},{models:declared.models.map(()=> 'test0')}])
  assert.throws(()=>validate({...declared,...edit},data))
for(const edit of [{protocol:'unknown'},{failed:5,mean_revision_minutes:1},{total_usd:-1},
  {passed:1,total_usd:0.2,usd_per_pass:0.3},{passed:1,total_usd:null,usd_per_pass:0.3}])
  assert.throws(()=>validate({...declared,cells:[{...cells[0],...edit},...cells.slice(1)]},data))
for(const edit of [{graph:''},{tasks:'bad'},{batch:''},{language:'xx'},{cells:cells.slice(1)}])
  assert.throws(()=>validate({...report,...edit},data))
for(const edit of [cells[1],{passed:6},{n:4},{passed:2,failed:4},{usd_per_pass:0},{mean_seconds:Infinity},{arm:'constructor'},{model:2}])
  assert.throws(()=>validate({...report,cells:[{...cells[0],...edit},...cells.slice(1)]},data))
assert.equal(shortlist([cells[0]],'mean_seconds').winners.length,0)
const options=[cells[0],{...cells[3],usd_per_pass:.10},{...cells[3],usd_per_pass:.20}]
assert.equal(shortlist(options,'usd_per_pass').winners[0].usd_per_pass,.10)
assert.equal(shortlist(options,'mean_revision_minutes').winners.length,2)
assert.equal(shortlist([...options,cells[4]],'usd_per_pass').winners[0].passed,4)
// Exercise actual view handlers with only the DOM surface used by these views.
const nodes=new Map()
function $(id){
  if(!nodes.has(id))nodes.set(id,{value:'',options:[{}],isConnected:true,replaceChildren(){this.innerHTML=''},
    setAttribute(k,v){this[k]=String(v)}})
  return nodes.get(id)
}
const main={querySelector:()=>({parentNode:{},offsetLeft:0})}
const measures=['checks','files'].map(measure=>Object.assign($(measure),{dataset:{measure}}))
const window={}
const DATA={...data,prompts:[routed,...data.prompts.slice(1)]}
runInNewContext(readFileSync(new URL('./lab.js',import.meta.url),'utf8'),{
  showProgress:(status,message)=>{status.textContent=message},
  window,main,DATA,$,all:q=>q==='[data-measure]'?measures:[],plannerHelp:'',
  title:String,esc:s=>String(s).replaceAll('<','&lt;'),pairs:()=>'',copy:t=>'<button>'+t+'</button>'
})
const lab=window.VEALab
lab.board('files')
assert.match(main.innerHTML,/1 better · 6 ties · 2 worse/)
assert.match(main.innerHTML,/3,000 planned trials/)
const grid=$('grid-host')
assert.match(grid.innerHTML,/Checks passed/)
assert.match(grid.innerHTML,/\/ 15/)
$('files').onclick()
assert.equal($('files')['aria-pressed'],'true')
assert.match(grid.innerHTML,/Files passing all checks/)
assert.match(grid.innerHTML,/\/ 3/)
$('bars').onclick()
assert.equal(grid.innerHTML.match(/Rank 2/g).length,2)
$('model-query').value='1214'
$('model-query').oninput()
assert.match(grid.innerHTML,/1 of 3 models/)
assert.doesNotMatch(grid.innerHTML,/Gemini/)
$('checks').onclick()
assert.match(grid.innerHTML,/Rank 2/)
assert.match(grid.innerHTML,/\/ 15/)
lab.library(routed.id)
const card=$('cards').innerHTML.split('</article>')[0]
for(const item of [routed.route.reason,'0123456789','1,321 tokens','Separate recipe example',promptWithSkills(data,routed,'en')])
  assert.ok(card.includes(item),item)
$('lang-idn').onclick()
assert.ok($('cards').innerHTML.includes(promptWithSkills(data,routed,'idn')))
$('opt-goal').value='quality'
$('private-task').value=routed.id
$('private-goal').value='usd_per_pass'
lab.optimize('form')
assert.match($('verdict').innerHTML,/Cost was unmeasured/)
$('opt-task').value='time'
$('opt-goal').value='time'
$('opt-task').onchange()
assert.match($('verdict').innerHTML,/All pages exceeded/)
assert.doesNotMatch($('verdict').innerHTML,/Retest/)
const upload=$('upload-report')
upload.files=[{size:50000,text:async()=>JSON.stringify({...report,cells:[{...cells[0],failed:2},...cells.slice(1)]})}]
let rejectPrevious
const validFile=upload.files[0]
upload.files=[{size:20,text:()=>new Promise((resolve,reject)=>{rejectPrevious=reject})}]
const previous=upload.onchange({target:upload})
assert.equal($('import-status').textContent,'Reading local report…')
upload.files=[validFile]
await upload.onchange({target:upload})
const completed=$('import-status').textContent
assert.match(completed,/Local report/)
rejectPrevious(Error('Stale read'))
await previous
assert.equal($('import-status').textContent,completed)
const privateOut=$('private-out').innerHTML
for(const item of ['20 percentage points','ties remain unresolved','Cost per pass is unknown','2/5 (40%)','5/5 (100%)','No passes','Unknown'])
  assert.ok(privateOut.includes(item),item)
$('forget').onclick()
assert.equal($('private-tools').hidden,true)
assert.equal($('private-out').innerHTML,'')
console.log('OK: pilot measures, charts, CSV, ties, prompt digest, skill order, private reports and missing measures')
