'use strict'
const {cases,skills,stats,study}=DATA
const $=id=>document.getElementById(id)
const all=(q,root=document)=>Array.from(root.querySelectorAll(q))
const main=$('main')
const keys=Object.keys(cases)
const ids=Object.keys(skills)
const repo='https://github.com/rahmanef63/vea'
const lab='https://github.com/official-manef/vea-lab/tree/main/evals/'
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const fmt=n=>n.toLocaleString('en-US')
const num=n=>String(n).padStart(2,'0')
const title=k=>k.replace(/^vea-/,'').split('-').map(x=>({ui:'UI',seo:'SEO',sop:'SOP',ffmpeg:'FFmpeg',sfx:'SFX',ops:'Operations'}[x]||x[0].toUpperCase()+x.slice(1))).join(' ')
const link=(href,label)=>'<a class="textlink" href="'+href+'">'+label+' ↗</a>'
const intro=(a,b,note)=>'<div class="intro"><h1>'+a+' <i>'+b+'</i></h1><p>'+note+'</p></div>'
const copy=(text,label='Copy command',style='outline')=>'<button type="button" class="'+style+'" data-copy="'+esc(text)+'">'+label+'</button>'
const command=text=>'<div class="command"><code>'+esc(text)+'</code>'+copy(text)+'</div>'
const pairs=(items,selected)=>items.map(([id,label])=>'<option value="'+id+'" '+(id===selected?'selected':'')+'>'+esc(label)+'</option>').join('')
let lang='en',metric=0,active,request,timer,initialized=false
$('version').textContent='v'+stats.version
const theme=$('theme')
function showTheme(){theme.setAttribute('aria-pressed',document.documentElement.dataset.theme==='dark')}
theme.onclick=()=>{
  const value=document.documentElement.dataset.theme==='dark'?'light':'dark'
  document.documentElement.dataset.theme=value
  try{localStorage.setItem('vea-theme',value)}catch{}
  showTheme()
}
showTheme()
function notify(message){
  clearTimeout(timer)
  $('notice').textContent=message
  timer=setTimeout(()=>$('notice').textContent='',2200)
}
document.addEventListener('click',async ev=>{
  const b=ev.target.closest('[data-copy]')
  if(!b)return
  try{
    await navigator.clipboard.writeText(b.dataset.copy)
    notify('Copied to clipboard')
  }catch{
    const box=$('manual').querySelector('textarea')
    box.value=b.dataset.copy
    $('manual').showModal()
    box.focus()
    box.select()
  }
})
$('skip').onclick=ev=>{ev.preventDefault();main.focus();main.scrollIntoView()}
function diagram(plan,focus){
  const stages=plan.stages,loc={},count=stages.length
  const paths=[],pins=[]
  const height=216
  stages.forEach((group,i)=>{
    const u=count===1 ? .5:i/(count-1)
    const y=108+Math.sin(u*Math.PI*2-.6)*34
    group.forEach((k,n)=>{
      const gap=Math.min(54,148/Math.max(1,group.length-1))
      const center=group.length>2?108:y
      loc[k]=[46+u*768,center+(n-(group.length-1)/2)*gap]
    })
  })
  for(const [k,[x,y]] of Object.entries(loc)){
    const prev=plan.dependencies[k]
    const sources=prev.length?prev:[null]
    for(const source of sources){
      const [a,b]=source?loc[source]:[0,y]
      const dx=(x-a)*.48
      const on=!focus||focus===source||focus===k
      const width=prev.length>1||x-a<120?11:20
      for(let j=-5;j<=5;j++){
        const f=j/5*width
        paths.push('<path d="M'+a+' '+b+' C'+(a+dx)+' '+(b+f)+' '+(x-dx)+' '+(y+f)+' '+x+' '+y+'" opacity="'+(on ? .86 : .12)+'"/>')
      }
    }
    const filled=plan.reasons[k]!=='enhancement'
    pins.push('<g class="pin" data-pin="'+k+'" transform="translate('+x+' '+y+')"><circle r="23" fill="transparent"/><circle r="'+(focus===k?15:10)+'" fill="var(--plot)" stroke="currentColor" stroke-width="2"/><circle r="5" fill="'+(filled?'currentColor':'var(--plot)')+'"/><title>'+title(k)+'</title></g>')
  }
  const grid='<pattern id="grid" width="16" height="16" patternUnits="userSpaceOnUse"><circle cx="8" cy="8" r="1.35" fill="var(--plotLine)"/></pattern>'
  return '<svg viewBox="0 0 860 '+height+'" aria-hidden="true"><defs>'+grid+'</defs><rect width="860" height="216" fill="url(#grid)"/><g fill="none" stroke="currentColor" stroke-width=".95">'+paths.join('')+'</g>'+pins.join('')+'</svg>'
}
function plot(p){
  const n=Object.keys(p.dependencies).length
  return '<figure class="plot"><div class="line"><span class="kicker">Dependency map</span><span class="mono">'+p.stages.length+' stages · '+n+' skill'+(n===1?'':'s')+'</span></div><div id="drawing">'+diagram(p)+'</div><figcaption class="line"><span class="mono">~'+fmt(p.estimated_tokens)+' tokens</span><span class="mono buttons"><span class="legend">Core</span><span class="legend">Optional</span></span></figcaption><div class="traverse"><button id="prev" aria-label="Previous skill">←</button><span id="cursor" aria-live="polite"></span><button id="next" aria-label="Next skill">→</button></div></figure>'
}
function skillDetail(k,plan){
  const item=skills[k],deps=plan?.dependencies[k]||[]
  const related=keys.filter(key=>cases[key].plan.dependencies[k])
  return '<div class="detail"><p>'+esc(item.description)+'</p><p><strong>Output</strong> · '+esc(item.output)+'</p>'+
   (deps.length?'<p><strong>Needs</strong> · '+deps.map(title).join(', ')+'</p>':'')+
   '<p class="sub">'+esc(item.id)+' · ~'+fmt(item.cost)+' tokens</p>'+
   (!plan?'<p class="sub">'+item.packs.map(title).join(' / ')+(item.aliases.length?' · '+item.aliases.join(', '):'')+'</p>':'')+
   (k==='memory'?'<p>Local only. Get human permission before loading private context.</p>':'')+
   '<div class="buttons">'+(k==='memory'?'':copy('vea load --skill '+k,'Copy load command'))+
   link(repo+'/tree/main/skills/'+k,'Read skill')+'</div>'+
   (!plan&&related.length?'<div class="buttons">'+related.map(i=>'<a class="quiet" href="#planner/'+i+'">'+cases[i].field+' example →</a>').join('')+'</div>':'')+'</div>'
}
function routeList(p){
  return p.stages.flatMap((group,i)=>group.map(k=>'<details class="step" data-key="'+k+'"><summary><span class="index">'+num(i+1)+'</span><span>'+title(k)+'</span><small>'+esc(skills[k].output)+'</small></summary>'+skillDetail(k,p)+'</details>')).join('')
}
function traversal(p){
  const order=p.stages.flat()
  let current=-1
  const select=k=>{
    current=order.indexOf(k)
    $('drawing').innerHTML=diagram(p,k)
    $('cursor').textContent=k?num(current+1)+' · '+title(k)+' → '+skills[k].output:'Inspect the skills in this plan'
  }
  $('prev').onclick=()=>select(order[current<1?order.length-1:current-1])
  $('next').onclick=()=>select(order[(current+1)%order.length])
  $('drawing').onclick=ev=>{
    const target=ev.target.closest('[data-pin]')
    if(target)select(target.dataset.pin)
  }
  select(null)
}
function bindSteps(p){
  traversal(p)
  all('.step').forEach(d=>d.ontoggle=()=>{
    if(d.open)all('.step').forEach(x=>{if(x!==d)x.open=false})
    if($('drawing')&&d.open){
      const pin=document.querySelector('[data-pin="'+d.dataset.key+'"]')
      pin?.dispatchEvent(new MouseEvent('click',{bubbles:true}))
    }
  })
}
function planner(key){
  if(!Object.hasOwn(cases,key))key='website'
  const item=cases[key]
  active={key,item,p:item.plan,cmd:item.command}
  main.innerHTML=intro('Plan a','workflow','Choose a task to see which skills your agent needs, what each step produces and how to check the result.')+
  '<div class="planner"><aside class="picker choices"><div class="line"><span class="kicker">Example tasks</span><small>'+keys.length+'</small></div>'+
  keys.map((k,i)=>'<a class="choice" href="#planner/'+k+'" '+(k===key?'aria-current="true"':'')+'><span class="index">'+num(i+1)+'</span>'+cases[k].title+'<span class="arrow">'+(k===key?'→':'')+'</span></a>').join('')+
  '</aside><div class="work"><div class="mobilepick"><label class="kicker" for="pick">Choose a task</label><select id="pick">'+pairs(keys.map(k=>[k,cases[k].title]),key)+'</select></div>'+
  '<div class="bar"><span class="kicker">'+num(keys.indexOf(key)+1)+' / '+item.field+' · Example brief</span><div class="switch" role="group" aria-label="Brief language"><button id="en" lang="en">EN</button><button id="id" lang="id">ID</button></div></div>'+
  '<h2>'+item.title+'</h2><p class="brief" id="brief"></p><div class="buttons" id="briefActions"></div><div id="view"></div></div></div>'
  $('pick').onchange=()=>location.hash='planner/'+$('pick').value
  function brief(){
    const text=lang==='en'?item.brief:item.prompt_id
    $('brief').lang=lang
    $('brief').textContent=text
    for(const l of ['en','id'])$(l).setAttribute('aria-pressed',lang===l)
    $('briefActions').innerHTML=copy(text,'Copy brief','solid')+'<button class="outline" id="example">See sample output</button>'
    $('example').onclick=()=>{panel('sample');$('sample').focus();$('sample').scrollIntoView({block:'center'})}
  }
  for(const l of ['en','id'])$(l).onclick=()=>{lang=l;brief()}
  brief()
  showPlan()
}
function showPlan(){
  $('view').innerHTML=plot(active.p)+command(active.cmd)+
  '<div class="tabline" role="group" aria-label="Plan details"><button id="steps">Steps</button><button id="sample">Example</button><button id="edit">Adjust plan</button></div><div id="pane"></div>'
  for(const id of ['steps','sample','edit'])$(id).onclick=()=>panel(id)
  panel('steps')
}
function panel(id){
  request?.abort()
  for(const k of ['steps','sample','edit'])$(k).setAttribute('aria-pressed',k===id)
  const {item,p}=active
  if(id!=='steps')traversal(p)
  if(id==='steps'){
    $('pane').innerHTML=routeList(p)+'<p class="sub example">Matching stage numbers can run in parallel. Estimates cover skill text only. Your agent runs the steps.</p>'
    bindSteps(p)
  }else if(id==='sample'){
    $('pane').innerHTML='<div class="example"><h3>Illustrative output</h3><blockquote>'+esc(item.sample)+'</blockquote><h3>How to check it</h3><p>'+esc(item.check)+'</p><p class="sub">Written for the original brief. This example is not a recorded model response.</p></div>'
  }else editor()
}
async function compute(args,success){
  request?.abort()
  const own=new AbortController()
  request=own
  const stop=setTimeout(()=>own.abort('timeout'),12000)
  const status=$('status'),button=$('submit')
  status.textContent='Calculating…'
  button.disabled=true
  try{
    const response=await fetch('/api/mcp',{method:'POST',signal:own.signal,headers:{'Content-Type':'application/json','Accept':'application/json, text/event-stream'},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name:'vea_plan',arguments:args}})})
    if(!response.ok)throw Error('Network')
    const {result}=await response.json()
    if(own.signal.aborted||request!==own)return
    if(result.isError){status.textContent=result.content?.[0]?.text||'No plan fits these limits.';return}
    const p=JSON.parse(result.content[0].text)
    if(p.version!==stats.version)throw Error('Revision')
    status.textContent=''
    success(p)
  }catch(e){
    if(!own.signal.aborted||own.signal.reason==='timeout')status.textContent='The planner is unavailable. Check your connection and retry, or use the CLI command.'
  }finally{button.disabled=false;clearTimeout(stop)}
}
function editor(){
  const {key,item}=active
  const present=active.opts||item.options||{}
  const opts=item.optional
  $('pane').innerHTML='<form class="editor" id="adjust"><h3>Customize this example</h3><p class="sub">Only skill IDs and settings go to VEA. Your brief stays here.</p>'+
   '<label class="field">Plan size<select name="profile">'+pairs([['core','Core · required work'],['balanced','Balanced · limit extras'],['full','Full · consider all extras']],present.profile||'balanced')+'</select></label>'+
   '<label class="field">Instruction budget, in tokens<input name="budget" type="number" min="1" max="25600" value="'+(present.budget||25600)+'" required></label>'+
   (key==='video'?'<label class="field">Visuals<select name="renderer">'+pairs([['code','Code animation'],['generate','Generator brief']],present.renderer)+'</select></label>':'')+
   (opts.length?'<h3>Allow optional skills</h3>':'')+opts.map(k=>'<label class="editrow"><input type="checkbox" value="'+k+'" '+(present.exclude?.includes(k)?'':'checked')+'>'+title(k)+'</label>').join('')+
   '<div class="buttons"><button class="solid" id="submit">Recalculate</button><button class="outline" type="button" id="reset">Restore example</button></div><p class="error" role="status" id="status"></p></form>'
  $('reset').onclick=()=>{request?.abort();active.p=item.plan;active.cmd=item.command;delete active.opts;showPlan();$('steps').focus()}
  $('adjust').onsubmit=ev=>{
    ev.preventDefault()
    const f=new FormData(ev.target),budget=Number(f.get('budget'))
    const exclude=[...item.options?.exclude||[],...all('input[type=checkbox]:not(:checked)',ev.target).map(i=>i.value)]
    const args={recipe:key,budget,exclude,profile:f.get('profile')}
    if(key==='video')args.renderer=f.get('renderer')
    compute(args,p=>{
      active.p=p;active.opts=args
      active.cmd='vea plan --recipe '+key+' --profile '+args.profile+' --budget '+budget+(args.renderer?' --renderer '+args.renderer:'')+exclude.map(k=>' --exclude '+k).join('')
      showPlan();$('steps').focus();$('view').scrollIntoView({block:'start'});notify('Plan updated')
    })
  }
}
function catalog(){
  const packs=Array.from(new Set(ids.flatMap(k=>skills[k].packs))).sort()
  main.innerHTML=intro('Skill','library','Search by alias or task in English or Indonesian. Open a skill to see its output or add several to a custom plan.')+
   '<div class="filters"><label class="field">Search skills<input type="search" id="query" placeholder="Try konversi, support or vea-code-ui"></label><label class="field">Field<select id="pack">'+pairs([['','All fields'],...packs.map(x=>[x,title(x)])],'')+'</select></label><button class="outline" id="clear">Clear</button></div>'+
   '<div id="basket" tabindex="-1"></div><div id="custom"></div><div class="line"><span id="matches" class="kicker" role="status"></span><small>Open any row for details</small></div><div id="catalog" class="catalog"></div>'
  const picked=new Set()
  function basket(){
    request?.abort()
    $('custom').replaceChildren()
    $('goPlan')?.remove()
    const keys=Array.from(picked).sort()
    $('basket').innerHTML=keys.length?'<section class="example"><h3>Custom plan</h3><div class="buttons">'+keys.map(k=>'<button class="outline" data-remove="'+k+'" aria-label="Remove '+title(k)+'">'+title(k)+' ×</button>').join('')+'</div>'+command('vea plan'+keys.map(k=>' --skill '+k).join(''))+'<button class="solid" id="submit">Build plan</button><p id="status" role="status"></p></section>':''
    if(keys.length){
      all('[data-remove]').forEach(btn=>btn.onclick=()=>{picked.delete(btn.dataset.remove);basket();filter();($('submit')||$('query')).focus()})
      $('submit').onclick=()=>compute({skills:keys},p=>{
        $('custom').innerHTML=plot(p)+routeList(p)
        bindSteps(p)
        $('custom').scrollIntoView({block:'start'})
      })
    }
  }
  function filter(){
    const q=$('query').value.toLowerCase().trim()
    const pack=$('pack').value
    const candidates=ids.filter(k=>!pack||skills[k].packs.includes(pack))
    const exact=candidates.find(k=>[k,skills[k].id,...skills[k].aliases].includes(q))
    const rows=exact?[exact]:candidates.filter(k=>{
      const r=skills[k],terms=[k,r.id,r.description,...r.tags,...r.aliases,...r.packs,r.output].join(' ').toLowerCase()
      return q.split(/\s+/).every(t=>terms.includes(t))
    })
    $('matches').textContent=rows.length+' of '+ids.length+' skills'
    $('catalog').innerHTML=rows.map(k=>'<details><summary><strong>'+title(k)+'</strong><span class="sub">'+esc(skills[k].description)+'</span><small>'+title(skills[k].packs[0])+'</small></summary>'+
      (k==='memory'?'':'<button class="quiet" aria-pressed="'+picked.has(k)+'" data-add="'+k+'">'+(picked.has(k)?'Remove from plan':'Add to plan +')+'</button>')+skillDetail(k).replace('<p>'+esc(skills[k].description)+'</p>','')+'</details>').join('')||'<p class="example">No matching skill. Try a shorter search or clear the field filter.</p>'
    all('[data-add]').forEach(btn=>btn.onclick=()=>{
      const k=btn.dataset.add
      if(picked.has(k))picked.delete(k)
      else if(picked.size===32)return notify('Choose up to 32 public skills.')
      else picked.add(k)
      btn.textContent=picked.has(k)?'Remove from plan':'Add to plan +'
      btn.setAttribute('aria-pressed',picked.has(k))
      basket()
      if(picked.size){
        const go=document.createElement('button')
        go.className='outline'
        go.textContent='View plan ('+picked.size+') ↑'
        go.id='goPlan'
        go.onclick=()=>{$('basket').scrollIntoView();$('submit').focus()}
        btn.after(go)
      }
      notify(picked.size+' selected')
    })
  }
  $('query').oninput=filter
  $('pack').onchange=filter
  $('clear').onclick=()=>{$('query').value='';$('pack').value='';filter();$('query').focus()}
  filter()
}
function rona(){
  // Use unrounded elapsed seconds for the within-model changes.
  const change=(value,base)=>{
    const percent=(value/base-1)*100
    return (percent<0?'−':'+')+Math.abs(percent).toFixed(1)+'%'
  }
  function pair(model,tokens,seconds,guidedTokens,guidedSeconds){
    return `<tbody>
      <tr><th colspan="3" scope="rowgroup">${model}</th></tr>
      <tr><th scope="row">Without VEA</th><td>${fmt(tokens)}</td><td>${seconds.toFixed(2)} s</td></tr>
      <tr><th scope="row">With VEA</th>
        <td>${fmt(guidedTokens)} <span>${change(guidedTokens,tokens)}</span></td>
        <td>${guidedSeconds.toFixed(2)} s <span>${change(guidedSeconds,seconds)}</span></td>
      </tr>
    </tbody>`
  }
  return `<section class="section" id="rona" aria-labelledby="rona-title">
    <h2 id="rona-title">RONA website</h2>
    <div>
      <span class="kicker">VEA 3.3.0 / One run per variant</span>
      <p>Both models finished sooner with VEA on this booking page. DeepSeek used fewer tokens. Gemini used more when we counted cache reads.</p>
      <table class="data rona" aria-labelledby="rona-title" aria-describedby="rona-note">
        <thead><tr><th scope="col">Variant</th><th scope="col">Tokens</th><th scope="col">Time</th></tr></thead>
        ${pair('DeepSeek 1214',32945,108.284,30829,82.674)}
        ${pair('Gemini 4 Neon High',35179,118.246,20631+17185,108.763)}
      </table>
      <p class="sub" id="rona-note">Tokens include cache reads. Changes compare each model with its own run without VEA.</p>
      <p>All four pages passed 4/4 functional checks. All four exceeded the 14,000-character limit. This test cannot establish a consistent improvement in design quality.</p>
      <details class="faq">
        <summary>Method, token counts and limits</summary>
        <p>Both models received the same RONA brief. We added nine website guides and model-specific instructions for the VEA runs. We made no manual edits and excluded failed attempts.</p>
        <p>At 360 px we checked the price for four people, the capacity limit after switching times, rejection of an invalid email and the final total for two people.</p>
        <p>We added reported input, output and separately reported cache reads, counting reasoning tokens only once. Only Gemini with VEA reported cache reads separately (20,631 + 17,185 = 37,816). These counts measure volume. Billing depends on provider rates.</p>
        <p>Time includes network latency from API request or CLI launch to completion. It excludes guide preparation. We calculated changes before rounding. Cache use can affect timing, and DeepSeek (Ollama API) and Gemini (agy CLI) use different system contexts and token accounting.</p>
        <p class="sub">The four interactive pages and raw logs have restricted access. Only summary results are public.</p>
      </details>
    </div>
  </section>`
}

function results(){
  const labels=['Tasks passed','Prompt bytes','Exact matches','Total tokens']
  const notes=['A response had to pass every check for that task. Every method missed the same exact error string.','Average final task prompt size. This excludes prior calls, responses and model overhead.','An exact match requires all and only the expected skills. Fixed approaches have no selection step.','Mean runtime tokens per task, including earlier selection calls. Token counts alone cannot establish price or quality.']
  main.innerHTML=intro('Test','results','See what three models delivered, how much the agent loaded and which checks you can repeat.')+
   rona()+
   '<section class="section"><h2>Three files</h2><div><p>We asked for a signup form, a funnel report and timed captions. Each file had five checks.</p><div class="tablewrap"><table class="data"><thead><tr><th>Model</th><th>Plain</th><th>Guide</th></tr></thead><tbody><tr><td>DeepSeek 1017</td><td>11/15</td><td>14/15</td></tr><tr><td>DeepSeek 1214</td><td>15/15</td><td>14/15</td></tr><tr><td>Gemini 4 Neon High</td><td>15/15</td><td>15/15</td></tr></tbody></table></div><p class="sub">The guide fixed a counting error on 1017. Both DeepSeek versions wrapped the HTML in Markdown. This pilot checks structure and selected values, with only one sample per condition.</p>'+link(lab+'v3_3','Read the files and scoring rules')+'</div></section>'+
   '<section class="section"><h2>Tool calls</h2><div><p>For 13 complete examples, classic MCP used 80 calls. Reading one stage at a time used 58. Grouping stages within 2,400 estimated guide tokens used 16.</p><p class="sub">All three delivered identical instructions. Serialized JSON fell from 163,694 to 143,591 bytes. We did not measure provider charges.</p>'+link(lab+'v3_3/traffic.json','Inspect each workflow')+'</div></section>'+
   '<section class="section"><h2>48 guide checks</h2><div><p>Each model answered one multiple-choice question per workflow. DeepSeek 1017 scored 40/48 with VEA 3.2, down from 48/48 with 3.1. One formatting error cost six answers. DeepSeek 1214 and Gemini 4 Neon High scored 48/48 with both versions.</p><p class="sub">A separate 1017 run scored 42 with 3.1, 44 with 3.2 and 48 with an extra format check. These questions do not measure completed work.</p>'+link(lab+'v3_2','See answers and follow-up')+'</div></section>'+
   '<section class="section"><h2>Planner checks</h2><div><span class="kicker">VEA '+stats.version+' / Offline</span><p>All '+fmt(stats.replays)+' repeat comparisons matched the original plans. The CLI and MCP agreed on '+keys.length+' example tasks. All '+stats.blocked+' invalid requests were rejected.</p><p class="sub">These synthetic checks cannot predict model quality. Guide estimates use 218 units per 1,000 bytes, fitted on 36 guides. Actual costs vary by tokenizer.</p><details class="faq"><summary>Inspect all '+keys.length+' examples</summary><table class="data"><thead><tr><th>Task</th><th>Steps</th><th>Skills</th><th>Est. tokens</th></tr></thead><tbody>'+
   keys.map(k=>{const c=cases[k],p=c.plan;return '<tr><td><a href="#planner/'+k+'">'+c.field+'</a></td><td>'+p.stages.length+'</td><td>'+Object.keys(p.dependencies).length+'</td><td>'+fmt(p.estimated_tokens)+'</td></tr>'}).join('')+'</tbody></table></details>'+link(lab+'v3_1','Reproduce these checks')+'</div></section>'+
   '<section class="section"><h2>Model study</h2><div><span class="kicker">16 Dec 2026 / DeepSeek 1214</span><p>On ten synthetic tasks, the description proxy and loading all eight skills each passed nine. The unaided model passed eight. This study predates the current planner.</p><div class="metrics" role="group" aria-label="Study metric">'+labels.map((s,i)=>'<button data-m="'+i+'">'+s+'</button>').join('')+'</div><div id="chart" aria-live="polite"></div><p id="note" class="sub"></p>'+link(lab+'comparative/results','Inspect scores and outputs')+'</div></section>'
  function render(){
    all('[data-m]').forEach(b=>b.setAttribute('aria-pressed',Number(b.dataset.m)===metric))
    const rate=metric===0||metric===2
    const max=rate?10:Math.max(...study.map(row=>row[metric+1]))
    $('chart').innerHTML=study.map(row=>{
      const v=row[metric+1]
      const value=v===null?'n/a':rate?v+' / 10':fmt(Math.round(v))+(metric===1?' B':'')
      return '<div class="metricrow"><span>'+row[0]+'</span><div class="track"><span style="width:'+100*v/max+'%"></span></div><span class="mono">'+value+'</span></div>'
    }).join('')
    $('note').textContent=notes[metric]
  }
  all('[data-m]').forEach(b=>b.onclick=()=>{metric=Number(b.dataset.m);render()})
  render()
}
function setup(){
  main.innerHTML=intro('Set up','VEA','Use a portable file, a local Python CLI or the read-only MCP service. Each provides instructions for your agent to follow.')+
  '<section class="section"><h2>Portable file</h2><div><p>Import vea.skill in a compatible client, or unzip the archive and open vea/SKILL.md. Use the included Python scripts for planning.</p>'+link(repo+'/raw/refs/heads/main/vea.skill','Download vea.skill')+'</div></section>'+
  '<section class="section"><h2>Local CLI</h2><div><p>Start with Git and Python 3.10 or later. This command downloads the repository and prints one example.</p>'+command('git clone --depth 1 '+repo+'.git && python3 vea/vea.py start analytics')+
  '<p>To use the short vea commands from the planner, install from the checkout in a virtual environment.</p>'+command('python3 -m pip install ./vea')+command('vea plan --recipe analytics')+
  '<p>After installation you can work offline. Load a single set of instructions with its ID. The agent must still check the output.</p>'+command('vea load --skill vea-data-quality')+link(repo+'/blob/main/docs/planning.md','Checkpoints and repairs')+'</div></section>'+
  '<section class="section"><h2>Public MCP</h2><div><p>Choose Streamable HTTP in your MCP client. Paste this address into its server field.</p>'+command('https://vea.manef.dev/api/mcp').replace('Copy command','Copy URL')+
  '<p>Use vea_examples for briefs, vea_list and vea_info for discovery, vea_plan for steps and vea_load for one public skill. Keep private content out of remote requests. Memory requires explicit local permission.</p>'+command('https://vea.manef.dev/api/compact').replace('Copy command','Copy URL')+'<p>For two tools, use this second endpoint. Search finds IDs. Execute returns one stage by default. Set window to 2400 to group stages, or checks_only to review one stage. It cannot run code.</p>'+link(repo+'/blob/main/docs/compact.md','Compact mode and PTC')+'</div></section>'
}
function route(){
  request?.abort()
  const [part,key]=location.hash.slice(1).split('/')
  const views={skills:catalog,results,setup}
  const page=Object.hasOwn(views,part)?part:'planner'
  const wasChoice=document.activeElement?.classList.contains('choice')
  const wasPicker=document.activeElement?.id==='pick'
  all('nav a').forEach(a=>{if(a.hash==='#'+page)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current')})
  if(page==='planner')planner(key)
  else views[page]()
  document.title=title(page)+' · VEA Lab'
  if(wasChoice){
    document.querySelector('.choice[aria-current]').focus({preventScroll:true})
    const work=document.querySelector('.work')
    if(work.getBoundingClientRect().top<0)work.scrollIntoView({block:'start'})
  }
  else if(wasPicker)$('pick').focus({preventScroll:true})
  else{
    window.scrollTo(0,0)
    if(initialized)main.focus({preventScroll:true})
  }
  initialized=true
}
window.addEventListener('hashchange',route)
route()
