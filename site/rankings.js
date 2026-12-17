'use strict';
(function(root){
  // Snapshot from the three linked Arena model pages. Never used in the VEA scoring calculation.
  const snapshot = {date:'2026-12-15', pool:172, url:'https://arena.ai/leaderboard/code/webdev'}
  const arena = {
    'gemini-4-neon-high': {rank:8,score:1758,spread:'4–13',pm:10,effort:'xHigh',slug:'gemini-4-neon-xhigh-m0ck'},
    'deepseek-1214': {rank:17,score:1710,spread:'12–23',pm:19,effort:'Max',slug:'deepseek-v4.1-flash-20261214-max-tp2u'},
    'deepseek-1017': {rank:30,score:1656,spread:'26–34',pm:6,effort:'Max',slug:'deepseek-v4.1-flash-20261017-max-wzul'}
  }
  const tests = {
    files: {title:'Three files · static checks',study:'three-files',max:15,count:3,
      note:'Three tasks × five checks. One run per task and condition. These checks cover output format and content.'},
    v32: {title:'Guides 3.2 · correct answers',study:'guides',max:48,count:1,
      note:'48 workflow questions. One malformed batch cost DeepSeek 1017 six answers. Follow-up runs are excluded.'},
    v31: {title:'Guides 3.1 · correct answers',study:'guides',max:48,count:1,
      note:'48 workflow questions. Each model answered all questions correctly with this guide. Follow-up runs are excluded.'},
    time: {title:'RONA · elapsed time',study:'rona',field:'elapsedMs',unit:'s'},
    tokens: {title:'RONA · tokens with cache',study:'rona',field:'volume',unit:'tokens'},
    checks: {title:'RONA · functional checks',study:'rona',max:4,count:1}
  }
  function measure(study, key, arm, test){
    const variant = study.variants.find(x => x.modelKey===key && x.condition===arm)
    if(!variant) return null
    const rows = study.observations.filter(x=>x.variantId===variant.id)
    if(rows.length !== (test.count||1) || rows.some(x=>!Number.isFinite(x[test.field||'checksPassed']))) return null
    if(test.max && rows.reduce((s,x)=>s+x.checksTotal,0)!==test.max) return null
    const sum = rows.reduce((s,x)=>s+x[test.field||'checksPassed'],0)
    return test.unit==='s' ? sum/1000 : sum
  }
  function evaluate(data, id){
    const t = tests[id], study = data.studies[t.study], quiz = t.study==='guides'
    const rows = data.modelOrder.map(key=>{
      const base=measure(study,key,quiz?'none':'plain',t)
      const vea=measure(study,key,quiz?id:'guide',t)
      if(base===null || vea===null) return null
      const diff=vea-base
      return {key,model:data.models[key].label,base,vea,diff,
        pct:t.max ? 100*diff/t.max : base===0 ? null : 100*diff/base}
    }).filter(Boolean)
    for(const r of rows){
      for(const arm of ['base','vea']){
        r[arm+'Rank']=1+rows.filter(x=>t.max ? x[arm]>r[arm] : x[arm]<r[arm]).length
      }
      r.move=r.baseRank-r.veaRank
    }
    return rows.sort((a,b)=>a.veaRank-b.veaRank || a.model.localeCompare(b.model))
  }
  if(typeof module!=='undefined' && module.exports) module.exports={evaluate,tests,arena,snapshot}
  if(!root.document) return
  const V=root.VEAR=root.VEAR||{}
  V.views=V.views||{}
  V.views.rankings=function(host,ctx){
    const params=ctx.route.params, id=params.test||'files', mode=params.view||'list'
    const test=tests[id], study=ctx.data.studies[test.study], rows=evaluate(ctx.data,id)
    const e=ctx.esc, fmt=(n,p=0)=>ctx.fmtNum(n,p), signed=(n,p=0)=>ctx.fmtSigned(n,p)
    const num=n=>fmt(n,test.unit==='s'?2:0)+(test.max?' / '+test.max:test.unit==='s'?' s':'')
    const change=r=>signed(r.diff,test.unit==='s'?2:0)+' '+(test.unit||'pt')+
      (r.pct===null?'':' · '+signed(r.pct,1)+(test.max?' pp':'%'))
    const move=r=>r.move===0?'Same rank':r.move>0?'Up '+r.move:'Down '+(-r.move)
    const path=(a,b)=>ctx.io.buildHash({name:'rankings',params:{test:a,view:b}})
    const jump=(key,title)=>'<a href="'+path(id,key)+'"'+(mode===key?' aria-current="page"':'')+'>'+title+'</a>'
    const profile=r=>'<a class="rank-name" href="#results/model/'+encodeURIComponent(r.key)+'">'+e(r.model)+'</a>'
    const external=a=>snapshot.url+'/models/'+a.slug
    const cap=test.max||Math.max(1,...rows.flatMap(r=>[r.base,r.vea]))
    const bar=(value,klass,scale=cap)=>'<div class="rk-track" aria-hidden="true"><i class="'+klass+'" style="width:'+100*value/scale+'%"></i></div>'
    const line=(r,arm)=>'<div class="rk-line"><span>'+(arm==='base'?'Base':'VEA')+' #'+r[arm+'Rank']+'</span>'+
      bar(r[arm],arm)+'<b>'+num(r[arm])+'</b></div>'
    function pair(r){
      const style=r.diff===0?'':(test.max?r.diff>0:r.diff<0)?'gain':'loss'
      const delta='<strong class="'+style+'">'+change(r)+'</strong>'
      if(mode==='chart')return '<li class="rk-plot"><div>'+profile(r)+'<small>'+move(r)+'</small></div><div>'+
        line(r,'base')+line(r,'vea')+'</div>'+delta+'</li>'
      return '<tr><td data-label="With VEA"><b class="rk-pos">#'+r.veaRank+'</b></td><th scope="row">'+profile(r)+'</th>'+
        '<td data-label="Base rank">#'+r.baseRank+'</td><td data-label="Position">'+move(r)+'</td>'+
        '<td data-label="Base">'+num(r.base)+'</td><td data-label="With VEA"><b>'+num(r.vea)+'</b></td>'+
        '<td data-label="Change">'+delta+'</td></tr>'
    }
    const note=test.note||'One booking brief and one run per condition. Different runtimes. All four outputs exceeded 14,000 characters. Tokens include cache and cannot establish billed cost.'
    const linked=rows.filter(r=>arena[r.key]).sort((a,b)=>arena[a.key].rank-arena[b.key].rank)
    const arenaRows=linked.map(r=>{
      const a=arena[r.key]
      return '<li><div class="rk-source"><b>#'+a.rank+'</b>'+ctx.link(external(a),r.model.replace(/ High$/,'')+' ('+a.effort+')')+'</div>'+
        '<div class="rk-range">Rank range '+a.spread+'</div>'+
        (mode==='chart'?bar(a.score,'external',Math.ceil(Math.max(...linked.map(x=>arena[x.key].score))/100)*100):'')+
        '<strong>'+fmt(a.score)+' ± '+a.pm+'</strong></li>'
    }).join('')
    host.innerHTML='<section class="rk" aria-labelledby="rk-title"><div class="rk-head"><div><p class="kicker">Model rankings · VEA Lab</p>'+
      '<h1 id="rk-title">Base <em>vs.</em> VEA</h1></div><div class="buttons"><button class="outline" id="rk-copy">Copy link</button>'+
      '<button class="outline" id="rk-save">Export CSV</button></div></div>'+
      '<div class="rk-tools"><label>Benchmark<select id="rk-test">'+Object.entries(tests).map(([key,t])=>
        '<option value="'+key+'"'+(key===id?' selected':'')+'>'+e(t.title)+'</option>').join('')+
      '</select></label><div class="rk-switch" role="group" aria-label="View">'+jump('list','List')+jump('chart','Chart')+'</div></div>'+
      '<div class="rk-summary"><b>'+rows.length+' models · '+(test.max?'Higher':'Lower')+' is better</b> '+ctx.link('#results/board/'+test.study,'Study details')+'</div>'+
      (mode==='chart'?'<ul class="rk-plots">'+rows.map(pair).join('')+'</ul>':
        '<table class="rk-list"><caption class="sr-only">Results ordered by performance with VEA</caption><thead><tr>'+
        ['VEA rank','Model','Base rank','Position','Base','With VEA','Change'].map(h=>'<th scope="col">'+h+'</th>').join('')+
        '</tr></thead><tbody>'+rows.map(pair).join('')+'</tbody></table>')+
      '<p class="rk-note">'+e(note)+' Ranks use only paired observations in this test. Ties share rank. '+
      (test.max?'One point equals one passed check or correct answer. pp = percentage points.':'Change is relative to the base run.')+'</p>'+
      (id==='files'?'<div class="rk-explain"><h3>Why +3 and −1?</h3>'+
        '<p>DeepSeek 1017 gained four checks on the JSON funnel and lost one on HTML. DeepSeek 1214 started at 15/15 and lost the same HTML check. Both wrapped the page in Markdown. Gemini stayed at 15/15.</p>'+
        '<p>The new CLI checks the raw file before completing an adaptive plan. These scores predate that change. '+
        ctx.link('https://github.com/rahmanef63/vea/blob/main/docs/guide.md#raw-delivery','Try the CLI')+' · '+
        ctx.link('https://github.com/official-manef/vea-lab/tree/main/evals/reliability','90-case protocol (no new scores)')+'</p></div>':'')+
      '<section class="rk-ref"><div class="rk-summary"><h2>Arena WebDev</h2>'+ctx.link(snapshot.url,'15 Dec 2026 · '+snapshot.pool+' models')+'</div>'+
      '<p class="rk-note">Separate reference for the same model families. Arena uses xHigh for Gemini and Max for DeepSeek. VEA tested Gemini High and did not record DeepSeek effort. Arena has no VEA score for these runs.</p>'+
      '<ul>'+arenaRows+'</ul></section></section>'
    host.querySelector('#rk-test').onchange=ev=>{
      ctx.applyRoute({name:'rankings',params:{test:ev.target.value,view:mode}})
      document.getElementById('rk-test').focus({preventScroll:true})
    }
    host.querySelector('#rk-copy').onclick=()=>ctx.copyLink(ctx.route)
    host.querySelector('#rk-save').onclick=()=>{
      const out=rows.map(r=>{
        const a=arena[r.key]
        return {study:test.title,model:r.model,base_rank:r.baseRank,vea_rank:r.veaRank,places_up:r.move,
          base:r.base,with_vea:r.vea,unit:test.unit||'points',out_of:test.max||'',change:+r.diff.toFixed(3),
          [test.max?'percentage_points':'percent_change']:r.pct===null?'':+r.pct.toFixed(3),
          reference_only:'Arena WebDev, different settings',arena_date:snapshot.date,arena_effort:a?.effort||'',
          arena_rank:a?.rank||'',arena_pool:snapshot.pool,arena_score:a?.score||'',source:a?external(a):''}
      })
      if(out.length)ctx.exportFile('csv','vea-rankings-'+id,Object.keys(out[0]).map(key=>({key,label:key})),out)
    }
  }
})(globalThis);
