'use strict';
(function () {
  const tests = {
    files: ['All files','three-files','Three files per model. Five checks each. One run per file and condition. Each guided run used a single skill.'],
    form: ['Web forms','three-files','One HTML signup form. Returning Markdown fences failed a format check.'],
    funnel: ['Data analysis','three-files','One funnel calculation. Only customers with a full observation period count.'],
    captions: ['Video captions','three-files','One SRT file. Scores measure subtitle formatting and timing, not video quality.'],
    time: ['Web speed','rona','One booking page per model and condition. All passed 4/4 checks and exceeded the length limit. Lower is faster.'],
    quiz: ['Skill quiz','guides','48 multiple-choice questions with and without v3.2 guides. A malformed batch affected 1017.']
  }
  const icons = {
    leaderboard:'M4 20v-7h4v7zM10 20V4h4v16zM16 20V9h4v11z',
    optimize:'M3 7h8m4 0h6M3 17h3m4 0h11M11 4h4v6h-4zM6 14h4v6H6z',
    prompts:'M3 4h18v13H9l-5 4V4m4 5h8m-8 4h5',
    skills:'M12 3l10 5-10 5L2 8zM2 12l10 5 10-5M2 16l10 5 10-5',
    planner:'M3 3h7v6H3zM14 15h7v6h-7zM6 9v6q0 3 3 3h5M10 6h5q3 0 3 3v3',
    results:'M3 3v17h18M6 14l5-5 4 3 6-7',
    setup:'M10 5L3 12l7 7m4-14 7 7-7 7',
    pilot:'M15 20v-2a5 5 0 0 0-5-5H8a5 5 0 0 0-5 5v2M9 4a3 3 0 1 1 0 6 3 3 0 1 1 0-6m7 1a3 3 0 0 1 0 6m1 3q5 0 5 6',
    book:'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14',
    search:'M10 3a7 7 0 1 0 .1 0M15 15l6 6',
    export:'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',
    menu:'M3 6h18M3 12h18M3 18h18',
    table:'M3 4h18v16H3zM3 10h18M3 15h18M10 4v16',
    close:'M5 5l14 14M19 5L5 19',
    arrow:'M4 12h16m-7-7 7 7-7 7',
    clock:'M12 3a9 9 0 1 0 .01 0M12 7v5l3 2'
  }
  function icon(name) {
    return '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+icons[name]+'"/></svg>'
  }
  function rowsFor(data, key) {
    const study=data.evidence.studies[tests[key][1]]
    if (key==='quiz') {
      const rows=study.derived.variantRows
      return rows.filter(r=>r.condition==='v32').map(r=>({
        name:r.modelLabel,base:rows.find(b=>b.modelKey===r.modelKey&&b.condition==='none').checksPassed,
        guide:r.checksPassed,total:r.checksTotal,n:r.n
      }))
    }
    return study.derived.pairRows.map(pair=>{
      const row={name:pair.modelLabel,n:pair.guide.n}
      if(key==='time')return {...row,base:pair.plain.values.time,guide:pair.guide.values.time,
        rawTokens:pair.plain.values.volume,guideTokens:pair.guide.values.volume,total:0}
      if(key==='files')return {...row,base:pair.plain.checksPassed,guide:pair.guide.checksPassed,total:pair.guide.checksTotal}
      const find=arm=>study.observations.find(x=>x.taskId===key&&x.variantId===pair[arm].variantId)
      return {...row,base:find('plain').checksPassed,guide:find('guide').checksPassed,total:find('guide').checksTotal,n:1}
    })
  }
  function rank(data,key) {
    const rows=rowsFor(data,key)
    return rows.map(r=>({...r,delta:r.guide-r.base,
      rank:1+rows.filter(x=>key==='time'?x.guide<r.guide:x.guide>r.guide).length
    })).sort((a,b)=>a.rank-b.rank||a.name.localeCompare(b.name))
  }
  const arms={plain:'Brief only',manual:'One manual skill',bundle:'Full bundle',vea:'VEA plan'}
  function validate(obj,data){
    if(obj?.version!=='vea-field-1'||typeof obj.batch!=='string'||!/^[a-f0-9]{64}$/.test(obj.batch)||obj.tasks!==data.fieldDigest||obj.graph!==data.evidence.studies.planner.summary.graph||
      !['en','idn'].includes(obj.language)||!Array.isArray(obj.cells)||obj.cells.length!==600)throw Error('Expected a complete Field 1 report for this task library.')
    const ids=new Set(data.prompts.map(t=>t.id))
    const seen=new Set(),models=new Set()
    const metric=x=>Number.isFinite(x)&&x>=0
    for(const c of obj.cells){
      const id=JSON.stringify([c.model,c.task,c.arm])
      if(!ids.has(c.task)||typeof c.model!=='string'||!c.model.trim()||c.model.length>120||typeof c.arm!=='string'||
        !Object.hasOwn(arms,c.arm)||seen.has(id)||c.n!==5||![c.passed,c.failed].every(x=>Number.isInteger(x)&&x>=0)||
        c.passed+c.failed>5||!metric(c.mean_seconds)||![c.mean_revision_minutes,c.usd_per_pass].every(x=>x===null||metric(x))||
        (!c.passed&&c.usd_per_pass!==null))throw Error('Inconsistent scores or duplicate rows.')
      models.add(c.model);seen.add(id)
    }
    if(models.size!==5)throw Error('Expected five models.')
    return obj.cells
  }
  function shortlist(rows,goal){
    const coverage=goal==='passed'||rows.filter(r=>r.passed>0).every(r=>r[goal]!=null)
    const sorted=rows.slice().sort((a,b)=>b.passed-a.passed||(coverage&&a.passed&&goal!=='passed'?a[goal]-b[goal]:0))
    const top=sorted[0]
    return {sorted,coverage,winners:sorted.filter(r=>r.passed>0&&r.passed===top.passed&&(!coverage||r[goal]===top[goal]))}
  }
  if (typeof module!=='undefined'&&module.exports) {module.exports={rank,validate,shortlist};return}
  let imported=null
  function init(){
    all('[data-icon]').forEach(x=>x.insertAdjacentHTML('afterbegin',icon(x.dataset.icon)))
    const toggle=$('nav-toggle'), rail=$('rail')
    function open(active){
      document.body.classList.toggle('rail-open',active)
      toggle.setAttribute('aria-expanded',String(active))
      toggle.innerHTML=icon(active?'close':'menu')
      $('cover').hidden=!active
      for(const el of [main,document.querySelector('footer')])el.inert=active
      if(active)rail.querySelector('nav a').focus()
    }
    toggle.onclick=()=>open(toggle.getAttribute('aria-expanded')!=='true')
    $('cover').onclick=()=>{open(false);toggle.focus()}
    rail.onclick=ev=>{if(ev.target.closest('a'))open(false)}
    document.addEventListener('keydown',ev=>{
      if(ev.key==='Escape'&&document.body.classList.contains('rail-open')){open(false);toggle.focus()}
    })
    matchMedia('(min-width: 961px)').addEventListener('change',()=>open(false))
  }
  const number=(x,sec)=>sec?x.toFixed(1)+'s':String(x)
  const delta=(x,sec)=>(x>0?'+':x<0?'−':'')+number(Math.abs(x),sec)
  function badge(name) {
    return '<span aria-hidden="true" class="model-icon '+(name.startsWith('Gemini')?'gem':'deep')+'">'+(name.startsWith('Gemini')?'✦':'D')+'</span>'
  }
  function introBlock(name,desc,extra=''){
    return '<div class="lab-top"><div><h1>'+name+'</h1><p>'+desc+'</p></div>'+extra+'</div>'
  }
  const categories = ['Video','Data','Writing','Design','Web','Education','Research','Support','Sales','Operations']
  const tab=(key,label,active)=>'<a href="#leaderboard/'+key+'" '+(key===active?'aria-current="page"':'')+'>'+label+'</a>'
  function tasksTeaser(){
    return '<div class="lab-row"><h2>Explore prompts</h2><a href="#prompts">View all 30 '+icon('arrow')+'</a></div><div class="teasers">'+[
      ['Video','Video production','launch','Plan shots, captions and sound.','<path d="M7 8h35v29H7zM51 8h35v29H51zM11 42h71M24 16l10 6-10 6zM57 23h3m4-6v12m4-16v20m4-14v8m4-6v4"/>'],
      ['Data','Data analysis','funnel','Find where customers drop off.','<path d="M7 40h77M14 32V21h10v11m8 0V10h10v22m8 0V17h10v15m8 0V6h10v26"/>'],
      ['Writing','Writing & localization','trial','Turn a brief into clear copy.','<path d="M10 10h45M10 20h30M10 30h25M10 40h41M53 31l22-23 7 7-22 22-10 3zM71 13l7 7"/>']
    ].map(([field,name,id,tip,art],i)=>'<a class="teaser tone'+i+'" href="#prompts/'+field+'"><svg viewBox="0 0 94 48" width="76" height="40" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+art+'</svg><strong>'+name+'</strong><span>'+tip+'</span>'+icon('arrow')+'</a>').join('')+'</div>'
  }
  function board(key) {
    if(!Object.hasOwn(tests,key))key='files'
    const [label,study,caption]=tests[key],sec=key==='time',rows=rank(DATA,key)
    let sort='rank',ascending=true,chart=false
    main.innerHTML=introBlock('Leaderboard','Compare the same models with and without skill guides.',
      '<a class="outline" href="/benchmarks.html">'+icon('book')+' How we test</a>')+
      '<div class="board-tabs" aria-label="Benchmark tasks">'+Object.entries(tests).map(([k,v])=>tab(k,v[0],key)).join('')+'</div>'+
      '<div class="board-tools"><label class="find">'+icon('search')+'<input id="model-query" type="search" aria-label="Filter models" placeholder="Search models"></label>'+
      '<div class="seg"><button id="rows" aria-pressed="true" aria-label="Table" title="Table">'+icon('table')+'</button><button id="bars" aria-pressed="false" aria-label="Chart" title="Chart">'+icon('leaderboard')+'</button></div>'+
      '<button id="csv" class="outline" title="Export filtered data" aria-label="Export CSV">'+icon('export')+'<span>CSV</span></button></div>'+
      '<div id="grid-host"></div><div class="bench-note"><p><b>Pilot study.</b> '+caption+' Ranks describe this sample only.</p>'+
      '<a href="#results/board/'+study+'">Study details '+icon('arrow')+'</a></div>'+
      tasksTeaser()+'<div class="callout"><div><b>Help test the next 3,000 runs</b><p>Contribute API credits or review real tasks with your team.</p></div><a class="solid" href="/pilot.html">Partner with VEA '+icon('arrow')+'</a></div>'+plannerHelp
    const display=()=>rows.filter(r=>r.name.toLowerCase().includes($('model-query').value.toLowerCase().trim()))
      .sort((a,b)=>(ascending?1:-1)*(sort==='name'?a.name.localeCompare(b.name):a[sort]-b[sort]))
    const score=(v,r)=>number(v,sec)+(sec?'':'<span class="den"> / '+r.total+'</span>')
    const heading=(k,label)=>'<th scope="col" '+(sort===k?'aria-sort="'+(ascending?'ascending':'descending')+'"':'')+'><button data-sort="'+k+'">'+label+'<span aria-hidden="true">'+(sort===k?(ascending?'↑':'↓'):'↕')+'</span></button></th>'
    function draw(){
      const filtered=display()
      const host=$('grid-host')
      $('csv').disabled=!filtered.length
      if(!filtered.length){host.innerHTML='<p class="empty" role="status">No matching models. Try another name.</p>';return}
      const peak=Math.max(...rows.flatMap(r=>[r.guide,r.base,r.total]))
      if(chart){
        host.innerHTML='<div class="bars">'+filtered.map(r=>'<section><h3>'+esc(r.name)+'</h3>'+['base','guide'].map(k=>'<div><span>'+(k==='base'?'Baseline':'Guided')+'</span><i><b style="width:'+r[k]*100/peak+'%"></b></i><strong>'+score(r[k],r)+'</strong></div>').join('')+'</section>').join('')+'</div>'
        return
      }
      host.innerHTML='<div class="league"><table aria-label="'+label+' results"><thead><tr>'+heading('rank','Rank')+heading('name','Model')+heading('base','Baseline')+heading('guide',key==='quiz'?'VEA 3.2':'Guided')+heading('delta','Change')+'</tr></thead><tbody>'+
        filtered.map(r=>'<tr><td>'+r.rank+'</td><th scope="row"><div class="model">'+badge(r.name)+'<span>'+esc(r.name)+'</span></div></th><td>'+score(r.base,r)+'</td><td><div class="guided">'+(sec?'':'<i><b style="width:'+100*r.guide/peak+'%"></b></i>')+'<strong>'+score(r.guide,r)+'</strong></div></td><td><span class="diff '+(r.delta===0?'same':(r.delta>0)!==sec?'up':'down')+'">'+(r.delta===0?'0':delta(r.delta,sec))+'</span></td></tr>').join('')+
        '</tbody></table></div>'
      all('[data-sort]',host).forEach(b=>b.onclick=()=>{ascending=b.dataset.sort===sort?!ascending:['rank','name'].includes(b.dataset.sort)||sec;sort=b.dataset.sort;draw();host.querySelector('[data-sort="'+sort+'"]').focus()})
    }
    $('model-query').oninput=draw
    for(const id of ['rows','bars'])$(id).onclick=()=>{
      chart=id==='bars'
      $('rows').setAttribute('aria-pressed',!chart);$('bars').setAttribute('aria-pressed',chart)
      draw()
    }
    $('csv').onclick=()=>{
      const csv=['study,task,rank,model,baseline,guided,change,unit,runs_per_condition',...display().map(r=>[study,key,r.rank,r.name,r.base,r.guide,+r.delta.toFixed(3),sec?'seconds':'checks',r.n].join(','))].join('\r\n')
      const a=document.createElement('a')
      a.href=URL.createObjectURL(new Blob([csv],{type:'text/csv'}))
      a.download='vea-'+key+'.csv';a.click()
      setTimeout(()=>URL.revokeObjectURL(a.href),1000)
    }
    draw()
    const chosen=main.querySelector('.board-tabs [aria-current]')
    chosen.parentNode.scrollLeft=Math.max(0,chosen.offsetLeft-32)
  }
  function library(key){
    let language='en'
    try{if(localStorage.getItem('vea-prompt-lang')==='idn')language='idn'}catch{}
    const picked=DATA.prompts.find(t=>t.id===key)
    main.innerHTML=introBlock('Prompt library','30 ready-to-use briefs across 10 fields. Copy a prompt or inspect its workflow.',
      '<div class="seg"><button id="lang-en" aria-label="English">EN</button><button id="lang-idn" aria-label="Bahasa Indonesia">ID</button></div>')+
      '<div class="board-tools"><label class="find">'+icon('search')+'<input type="search" id="prompt-q" placeholder="Search prompts or skills" aria-label="Search prompts"></label>'+
      '<select aria-label="Field" id="prompt-field">'+pairs([['','All fields'],...categories.map(k=>[k,k])],'')+'</select></div><div id="prompt-count" role="status"></div><div id="cards"></div>'
    const input=$('prompt-q'),field=$('prompt-field')
    field.value=categories.includes(key)?key:''
    function draw(){
      for(const l of ['en','idn'])$('lang-'+l).setAttribute('aria-pressed',language===l)
      const q=input.value.trim().toLowerCase().split(/\s+/)
      const rows=DATA.prompts.filter(t=>(!field.value||t.field===field.value)&&q.every(x=>[t.field,t.title,t.en,t.idn,t.manual,...cases[t.recipe].plan.stages.flat()].join(' ').toLowerCase().includes(x)))
      if(picked&&rows.includes(picked))rows.unshift(...rows.splice(rows.indexOf(picked),1))
      $('prompt-count').textContent=rows.length?rows.length+' of 30 prompts':'No matches. Clear the search or choose another field.'
      $('cards').innerHTML=rows.map(t=>{
        const stages=cases[t.recipe].plan.stages
        const withPlan=[t[language],language==='en'?'Use the following VEA skill IDs in order if available. Flag any missing skills.':'Gunakan ID skill VEA berikut secara berurutan jika tersedia. Sebutkan skill yang tidak tersedia.',...stages.map((s,i)=>(i+1)+'. '+s.join(' + '))].join('\n')
        return '<article class="prompt-card" id="prompt-'+t.id+'"><small>'+t.field+' · '+stages.length+' stages</small><h2>'+esc(t.title)+'</h2><p lang="'+(language==='en'?'en':'id')+'">'+esc(t[language])+'</p>'+
          '<details><summary>Skills & checks</summary><b>Suggested sequence</b><ol>'+stages.map(stage=>'<li>'+stage.map(k=>'<a href="#skills/'+k+'">'+esc(title(k))+'</a>').join(' + ')+'</li>').join('')+'</ol><b>Acceptance checks</b><ul>'+t.checks.map(c=>'<li>'+esc(c)+'</li>').join('')+'</ul><a href="#planner/'+t.recipe+'">See an example of this recipe →</a></details>'+
          '<div class="buttons">'+copy(t[language],language==='en'?'Copy prompt':'Salin prompt','solid')+copy(withPlan,language==='en'?'Copy with skills':'Salin + skill')+
          '<a class="jump" href="#prompts/'+t.id+'" aria-label="Permalink to '+esc(t.title)+'">#</a></div></article>'
      }).join('')
    }
    input.oninput=draw;field.onchange=draw
    for(const l of ['en','idn'])$('lang-'+l).onclick=()=>{language=l;try{localStorage.setItem('vea-prompt-lang',l)}catch{}draw()}
    draw()
  }
  function optimize(key){
    const kit='https://github.com/official-manef/vea-lab/tree/main/evals/field_v1'
    main.innerHTML=introBlock('Workflow optimizer','Compare measured outcomes for one task and choose what to test next.')+
      '<section class="opt"><h2>Published observations</h2><div class="buttons"><label>Task<select id="opt-task">'+pairs([['form','HTML signup'],['funnel','Data funnel'],['captions','Video subtitles'],['time','RONA booking']],'')+'</select></label>'+
      '<label>Model<select id="opt-model"></select></label><label>Goal<select id="opt-goal"></select></label></div><div class="verdict" id="verdict" aria-live="polite"></div></section>'+
      '<section class="opt"><h2>Use your own evaluations</h2><p>Run the <a href="'+kit+'">Field 1 benchmark kit</a> and open its report.json here. Results stay in this tab. Only a complete, matched report can be compared.</p>'+
      '<label class="file-label">Open report<input type="file" accept=".json,application/json" id="upload-report"></label><button id="forget" class="outline" hidden>Clear report</button>'+
      '<p role="status" id="import-status"></p><div id="private-tools" hidden><div class="buttons"><label>Task<select id="private-task">'+pairs(DATA.prompts.map(t=>[t.id,t.title]),'')+'</select></label>'+
      '<label>After acceptance, prefer<select id="private-goal">'+pairs([['mean_seconds','Lower runtime'],['usd_per_pass','Lower cost per pass'],['mean_revision_minutes','Less correction time']],'')+'</select></label></div><div id="private-out"></div></div></section>'
    const task=$('opt-task'),model=$('opt-model'),goal=$('opt-goal')
    function choices(){
      const last=model.value
      model.innerHTML=pairs([['','All tested models'],...rowsFor(DATA,task.value).map(r=>[r.name,r.name])],last)
      goal.innerHTML=pairs(task.value==='time'?[['time','Elapsed time'],['tokens','Reported tokens']]:[['quality','Checks passed']],'')
      suggest()
    }
    function suggest(){
      const k=task.value,quality=goal.value==='quality',token=goal.value==='tokens'
      model.options[0].disabled=token
      if(token&&!model.value)model.selectedIndex=1
      const options=rowsFor(DATA,k).filter(r=>!model.value||r.name===model.value).flatMap(r=>[
        {name:r.name,arm:'Brief only',value:token?r.rawTokens:r.base},
        {name:r.name,arm:'With guides',value:token?r.guideTokens:r.guide}
      ]).sort((a,b)=>quality?b.value-a.value:a.value-b.value)
      const best=options.filter(x=>x.value===options[0].value)
      const fmt=v=>quality?v+'/5':token?v.toLocaleString('en-US')+' tokens':v.toFixed(2)+' s'
      $('verdict').innerHTML='<h3>'+(best.length===1?'Candidate to retest':best.length+' tied options')+' · '+fmt(best[0].value)+'</h3>'+
        '<p>'+(quality?'One output per condition. Score counts static checks only.':'Single completed runs. All four pages exceeded the length limit. Timing excludes guide preparation. Token accounting varies between providers.')+'</p>'+
        outputTable(options.map(r=>[r.name,r.arm,fmt(r.value)]),['Model','Method','Result'])+
        '<a href="#leaderboard/'+k+'">See the leaderboard →</a>'
    }
    function outputTable(rows,heads){
      return '<div class="opt-table"><table><thead><tr>'+heads.map(h=>'<th scope="col">'+h+'</th>').join('')+'</tr></thead><tbody>'+
        rows.map(row=>'<tr>'+row.map(v=>'<td>'+esc(v)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>'
    }
    function personal(){
      $('private-tools').hidden=!imported
      $('forget').hidden=!imported
      if(!imported){$('private-out').replaceChildren();return}
      const criterion=$('private-goal').value
      const rows=imported.filter(r=>r.task===$('private-task').value)
      const {sorted,coverage,winners}=shortlist(rows,criterion)
      const result=winners.length===1?esc(winners[0].model)+' · '+arms[winners[0].arm]:winners.length?winners.length+' tied candidates':'No passing configuration'
      $('private-out').innerHTML='<h3>'+result+'</h3><p>Five trials per option. Highest first-pass count wins, then the selected metric breaks ties. '+(coverage?'':'Metric incomplete. Ties left unresolved. ')+
        'Check on held-out tasks before adopting this choice.</p>'+outputTable(sorted.map(r=>[r.model,arms[r.arm],r.passed+'/5',r.failed,r[criterion]?.toFixed(3)??'—']),['Model','Arm','Pass','Errors',{mean_seconds:'Sec',usd_per_pass:'USD/pass',mean_revision_minutes:'Min'}[criterion]])
    }
    if(['funnel','captions','time','form'].includes(key))task.value=key
    task.onchange=choices;goal.onchange=model.onchange=suggest;choices()
    $('upload-report').onchange=async ev=>{
      const input=ev.target,file=input.files[0]
      if(!file)return
      const status=$('import-status')
      imported=null;personal()
      try{
        if(file.size>2000000)throw Error('Limit 2 MB')
        const content=JSON.parse(await file.text())
        if(!input.isConnected||input.files[0]!==file)return
        imported=validate(content,DATA)
        status.textContent='Local report · 3,000 trials · '+(content.language==='idn'?'Indonesian':'English')
      }catch{status.textContent='Could not validate this report. Use an unmodified Field 1 report.json under 2 MB.'}
      if(input.isConnected)personal()
    }
    $('private-task').onchange=$('private-goal').onchange=personal
    $('forget').onclick=()=>{imported=null;$('upload-report').value='';$('import-status').textContent='Report cleared.';personal()}
    personal()
  }
  window.VEALab={init,board,library,optimize}
})()
