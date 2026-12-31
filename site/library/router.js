/* The search box and the Markdown directory use the same reviewed phrases. */
const normalizeTask = s => s.normalize('NFKC').replace(/[‘’]/g,"'").replace(/\s+/g,' ').trim()
function createRouter({skills, flows, discovery}) {
  // Static patterns from the reviewed Core, never from user input.
  const negative = new RegExp(discovery.negative,'i')
  const prototypeOnly = new RegExp(discovery.prototypeOnly,'i')
  const deferred = new RegExp(discovery.postNegative,'i')
  const existing = new RegExp(discovery.existing,'i')
  const item = new RegExp(discovery.listItem,'i')
  const followingVeto = new RegExp(discovery.followingVeto,'i')
  const clean = s => s.normalize('NFKC').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim()
  const keys = Object.keys(skills)
  // Core accepts short IDs. Expand only literal tokens from the public catalog
  // before punctuation is stripped, so "video-motion" is not a fuzzy search.
  const shortIds = new Map(keys.filter(id=>id.startsWith('vea-')).map(id=>[id.slice(4),id]))
  const rules = []
  for (const [collection, flow] of [[skills,false],[flows,true]]) {
    for (const [id,item] of Object.entries(collection)) {
      const names = [item.title, ...item.aliases]
      if (!flow) names.push(id, item.indonesian)
      for (const phrase of new Set(names.map(clean))) {
        rules.push({id, flow, phrase})
      }
    }
  }
  const sources = Object.fromEntries(keys.map(id=>[id,
    skills[id].repos.map(([owner,repo])=>clean(owner+' '+repo))]))
  const terms = Object.fromEntries(keys.map(id => {
    const item=skills[id]
    return [id,clean([id,item.title,item.indonesian,item.group,...item.aliases,item.purpose,
      ...sources[id]].join(' '))]
  }))
  // Context terms are shared with the pinned Core. Require one entire
  // phrase from every group. Use them to rank or veto, never to select.
  const concepts = discovery.hints.map(([id,...groups])=>
    [id,groups.map(g=>g.split('|'))])
  function signals(words) {
    const has = term=>words.includes(' '+term+' ')
    const scores = new Map()
    for (const [id,groups] of concepts) {
      if (groups.every(g=>g.some(has))) scores.set(id,Math.max(scores.get(id)||0,groups.length))
    }
    return scores
  }
  const listNames = new Set(discovery.names.map(([name])=>name))
  const actionNames = new Set(rules.filter(rule=>!rule.flow).map(rule=>rule.phrase))
  // Noun phrases continue an exclusion list. A fresh instruction such as
  // "review kode" after a comma can still request a separate positive task.
  for (const name of [...rules.filter(r=>!r.flow).map(r=>r.phrase),
                      ...Object.values(discovery.cues).flat(),...Object.values(discovery.veto).flat()]) {
    if (!discovery.verbs.includes(name.split(' ')[0])) listNames.add(name)
  }
  // BM25 for a last-resort shortlist only. Never promote a guess to an
  // actionable guide, an experimental skill, a private skill or a workflow.
  const stop = new Set(('a an as at of by from about for my our your this these that those to into on in '+
    'is are if have has their its with and the can i it do give make using use need now me we please '+
    'all any some every each semua seluruh setiap masing beberapa '+
    'ini itu ada sebuah dan dari dalam saya anda kamu kami aku mau ingin yang ke untuk pada dengan '+
    'buat bantu buatkan bikin pakai tolong punya agar supaya di bisa juga saja lagi').split(' '))
  const tokenize = s => clean(s).split(' ').filter(w=>w.length>2 && !stop.has(w) && !/^\d+$/.test(w))
  const docs = keys.filter(k=>k!=='reincarnation' && k!=='memory').map(id=>{
    const s = skills[id]
    const words = tokenize([id,s.title,s.indonesian,...s.aliases,s.purpose,s.contextId,s.benefit,s.inputs,s.check].join(' '))
    const freq = new Map()
    for(const word of words) freq.set(word,(freq.get(word)||0)+1)
    const names=new Set(tokenize([id,s.title,s.indonesian,...s.aliases].join(' ')))
    const topic=new Set(tokenize(s.purpose+' '+s.contextId))
    return {id, freq, names, topic, length:words.length}
  })
  const mean = docs.reduce((a,d)=>a+d.length,0)/docs.length
  const df = new Map()
  for (const {freq} of docs) for (const w of freq.keys()) df.set(w,(df.get(w)||0)+1)
  function related(query) {
    if (/\b(?:no|not|don ?t|never|avoiding|avoid|skip|stop|disable|cannot|(?:doesn|didn|won|can|wouldn|shouldn|couldn|mustn|isn|aren)[’']?t|exclude|omit|hold off on|without|jangan|hindari|tak|bukan|tanpa|tidak|memory|memori|grill)\b/.test(query)) return []
    const words = [...new Set(tokenize(query))]
    if(words.length<3) return []
    const rows=[]
    for (const {id,freq,names,topic,length} of docs) {
      const hits = words.filter(w=>freq.has(w))
      if (hits.length<2 || !hits.some(w=>df.get(w)<=4)) continue
      // Two incidental words from input or check instructions are weak
      // evidence. Require two distinctive terms or a named task with
      // both terms in the task description. This never selects a guide.
      if (hits.length===2 && !hits.every(w=>df.get(w)<=4) &&
          !(hits.every(w=>topic.has(w)) && hits.some(w=>names.has(w)))) continue
      const score = hits.reduce((v,w)=>{
        const tf=freq.get(w)
        const idf=Math.log(1+(docs.length-df.get(w)+0.5)/(df.get(w)+0.5))
        return v+idf*tf*2.2/(tf+1.2*(0.25+0.75*length/mean))
      },0)
      rows.push({id,score})
    }
    return rows.sort((a,b)=>b.score-a.score || (a.id<b.id?-1:1)).slice(0,3).map(r=>r.id)
  }
  return raw => {
    let task = normalizeTask(raw).replace(/^(?:(?:terapkan|use|apply|gunakan)\s+)?(?:https?:\/\/)?vea\.manef\.dev\/?(?:\s+|$)/i,'')
    // An explicit reminder or question about a data defect is not a
    // request to exclude that topic. Only offer a shortlist in this mode.
    const original=task
    task=task.replace(/^(?:please |tolong )?(?:do not forget|don[’']?t forget|jangan lupa|(?:saya |aku )?tidak tahu cara|i (?:do not|don[’']?t) know how) +/i,'')
    task=task.replace(/^(?:how (?:can|do|should) (?:i|we) avoid |(?:cek|periksa|validasi) (?:data|tabel|csv) (?:agar|supaya) tidak ada )(?:duplicate (?:rows|records|values)|missing values|duplikat)\b/i,'data-quality')
    const advisory=task!==original
    if(advisory && !clean(task)) return {matches:[],guides:[],workflows:[]}
    // Preserve clause boundaries while removing direct exclusions. A bare
    // negative must not become the default "show everything" view.
    const expand = text=>clean(text.toLowerCase().replace(/[a-z0-9-]+/g, token=>shortIds.get(token) || token))
    const removed=[]
    const restated=new Set()
    // A comma may continue a list of names. A new verb ("use ...")
    // or a stronger boundary ends it. Match whole IDs, not generic words.
    let carry=false
    const segments=task.replace(/\s+(?:and|dan|then|lalu)\s+(?=(?:review|periksa|audit|tinjau|check|cek|debug|use|gunakan|buat|build|write|tulis)\b)/gi,', ')
      .split(/([,;.!?\n]|\b(?:but|tapi|namun|instead(?!\s+of)|melainkan)\b)/i)
    const nounList = part=>{
      // A catalog title can contain an action verb, an ampersand or 'dan'.
      // Disjunctions bind whole titles before splitting into smaller terms.
      const terms=part.trim().toLowerCase().split(/\s+\b(?:or|atau|serta)\b\s+/)
      return terms.every(term=>{
        if(terms.length>1) {
          const title=clean(term).replace(/ (?:please|for now|dulu|saja|for (?:this|the) (?:task|project|request|brief)|untuk (?:tugas|proyek|permintaan) ini)$/, '')
          if(actionNames.has(title)) return true
        }
        return term.split(/\s*(?:[+&]|\b(?:and|dan)\b)\s*/).filter(Boolean).every(token=>{
          const id=token.replace(/["'`“”«»]/g,'')
          return item.test(id) || listNames.has(clean(id))
        })
      })
    }
    const positive=[]
    segments.forEach((part,i,all)=>{
      if(i%2) {
        if(part!==',') carry=false
        return
      }
      const contextual=!discovery.verbs.includes(clean(part).split(' ')[0]) &&
        existing.test(part) && followingVeto.test(all.slice(i+1,i+3).join(''))
      const offset=deferred.test(part) || contextual
      if(offset) {
        for(let j=i-2;j>=0 && all[j+1]===',' && nounList(all[j]);j-=2) {
          removed.push(' '+expand(all[j])+' ')
          positive[j/2]=''
        }
      }
      const start = (carry && nounList(part)) || offset ? 0 : part.search(negative)
      carry=start>=0
      if(start<0) {
        // A subsequent explicit "use <id>" can correct an earlier exclusion.
        // A synonym, bare topic, or ingredient of a workflow cannot.
        const correction=part.trim().match(/^(?:use|gunakan|pakai)\s+(?:the\s+)?(?:skill\s+)?([a-z0-9-]+)$/i)
        if(removed.length && correction) restated.add(expand(correction[1]))
        positive.push(part)
        return
      }
      restated.clear()
      removed.push(' '+expand(part.slice(start))+' ')
      positive.push(part.slice(0,start))
    })
    const query = expand(removed.length ? positive.join(' ') : task)
    const empty = {matches:[], guides:[], workflows:[]}
    if(removed.length && (!query || /^(?:(?:i|we|please|tolong|do|mohon|saya|aku) *)+$/.test(query))) return empty
    const barred = new Set()
    if(removed.length) {
      for(let part of removed) {
        // Resolve aliases as units. "vea-code-ui-audit" denotes one guide.
        for(const [name,id] of discovery.names) {
          const whole=' '+name+' '
          if(part.includes(whole)) {
            barred.add(id)
            part=part.split(whole).join(' ')
          }
        }
        for(const r of rules) {
          if(!r.flow && part.includes(' '+r.phrase+' ')) barred.add(r.id)
        }
        for(const id of keys) {
          if(discovery.veto[id].some(term=>part.includes(' '+term+' '))) barred.add(id)
        }
        for(const [id,level] of signals(part)) {
          if(level>=2 && id!=='vea-data-quality') barred.add(id)
        }
      }
      for(const id of keys) if(restated.has(clean(id))) barred.delete(id)
    }
    if (!query) return {matches:keys, guides:[], workflows:[]}
    // Reserved private Memory is never offered by this public directory.
    if (['memory','memori','vea memory','vea memori'].includes(query)) return {matches:[],guides:[],workflows:[]}
    // The named decision interview is opt-in, not a fuzzy word match.
    if (query==='grill me') return advisory || removed.length || barred.has('requirements') ? empty : {matches:['requirements'],guides:['requirements'],workflows:[]}
    const exact = keys.find(k=>clean(k)===query)
    const words = ' '+query+' '
    const hits = []
    for (const rule of rules) {
      const phrase = ' '+rule.phrase+' '
      for (let start=words.indexOf(phrase); start!==-1; start=words.indexOf(phrase,start+1)) {
        hits.push({...rule,start,end:start+rule.phrase.length})
      }
    }
    // Prefer a specific phrase over a nested one ("audit data" vs "data").
    const choices = []
    for (const hit of hits.sort((a,b)=>(b.end-b.start)-(a.end-a.start))) {
      if (choices.every(x=>hit.end<=x.start || hit.start>=x.end)) choices.push(hit)
    }
    const selected = choices.sort((a,b)=>a.start-b.start)
    const workflows = [...new Set(selected.filter(x=>x.flow).map(x=>x.id))]
    const guides = exact ? [exact] : [...new Set(selected.filter(x=>!x.flow).map(x=>x.id))]
    const route = [...new Set(selected.flatMap(x=>x.flow ? flows[x.id].stages.flat() : [x.id]))]
    const parts = query.split(' ')
    // Generic design vocabulary alone should not surface the experimental guide.
    // Keep repository search available even for a guide with a narrower task scope.
    const overhaul = parts.some(w=>['rombak','revamp','overhaul'].includes(w))
    const surface = parts.some(w=>['website','web','situs','app','aplikasi','page','halaman','tampilan','desain','design','ui','interface','antarmuka'].includes(w))
    const search = keys.filter(key=>{
      if(key==='reincarnation') return (overhaul && surface) ||
        sources[key].some(source=>parts.every(part=>source.includes(part)))
      return parts.every(part=>terms[key].includes(part))
    })
    const bySource = keys.filter(id=>sources[id].includes(query))
    if(!removed.length && !advisory && bySource.length)
      return {matches:bySource, guides:[], workflows:[]}
    const signalStrength = signals(words)
    const scores = new Map(signalStrength)
    for(const id of keys) {
      for(const cue of discovery.cues[id]) {
        if(words.includes(' '+cue+' ')) scores.set(id,Math.max(scores.get(id)||0,cue.split(' ').length))
      }
    }
    // A prototype-only brief must not turn the HTML format into a
    // build suggestion. Keep an explicit request for frontend work.
    if (prototypeOnly.test(positive.join(' '))) {
      const redesign = scores.has('reincarnation') || guides.includes('reincarnation') ||
        (overhaul && surface)
      if(redesign || discovery.prototypeNouns.some(term=>parts.includes(term))) {
        const explicit = parts.includes('frontend')
        if(!explicit) barred.add('vea-code-frontend')
        const matches=[...new Set([...(redesign ? ['reincarnation'] : []),
          ...(explicit ? ['vea-code-frontend'] : []),...guides,...scores.keys()])]
          .filter(id=>!barred.has(id)).slice(0,3)
        return {matches,guides:[],workflows:[]}
      }
    }
    const nearby = [...scores.keys()].filter(id=>!barred.has(id))
      .sort((a,b)=>scores.get(b)-scores.get(a) || (a<b?-1:1))
    const allowed = guides.filter(id=>!barred.has(id))
    const limited = removed.length || advisory
    if (limited && workflows.length) {
      // A blocked workflow may still name a clear deliverable. Only surface
      // a single allowed stage supported by three distinct cue groups.
      // Never expand the workflow or auto-select the stage.
      if(!advisory && !allowed.length) {
        const standalone=nearby.filter(id=>route.includes(id) && (signalStrength.get(id)||0)>=3)
        if(standalone.length===1) return {matches:standalone,guides:[],workflows:[]}
      }
      return {matches:allowed, guides:advisory ? [] : allowed, workflows:[]}
    }
    const exactPhrase = selected.some(x=>x.phrase===query)
    // A full public name always wins. For longer briefs a more specific
    // combination can outrank a nested fragment, without auto-selection.
    const stronger = nearby.length && scores.get(nearby[0]) >
      Math.max(0,...selected.map(x=>x.phrase.split(' ').length))
    if(!exact && !exactPhrase && !workflows.length && nearby.length &&
       (!selected.length || stronger)) {
      return {matches:[...new Set([...nearby,...allowed])].slice(0,3),guides:[],workflows:[]}
    }
    if(limited) {
      return {matches:allowed, guides:advisory ? [] : allowed, workflows:[]}
    }
    const matches = [...new Set([...guides,...route,...search])]
    if(!choices.length && !matches.length) matches.push(...related(query))
    return {matches, guides, workflows}
  }
}
if (typeof module!=='undefined') module.exports = createRouter
