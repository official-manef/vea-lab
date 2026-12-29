/* The search box and the Markdown directory use the same reviewed phrases. */
function createRouter({skills, flows}) {
  const clean = s => s.toLowerCase().replace(/[^a-z0-9]+/g,' ').trim()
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
  return raw => {
    const task = raw.trim().replace(/^(?:(?:terapkan|use|apply|gunakan)\s+)?(?:https?:\/\/)?vea\.manef\.dev\/?(?:\s+|$)/i,'')
    const query = clean(task.toLowerCase().replace(/[a-z0-9-]+/g, token=>shortIds.get(token) || token))
    if (!query) return {matches:keys, guides:[], workflows:[]}
    // Reserved private Memory is never offered by this public directory.
    if (['memory','memori','vea memory','vea memori'].includes(query)) return {matches:[],guides:[],workflows:[]}
    // The named decision interview is opt-in, not a fuzzy word match.
    if (query==='grill me') return {matches:['requirements'],guides:['requirements'],workflows:[]}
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
    // Suppress direct exclusions after resolving overlaps so "jangan audit
    // security" cannot fall back to "security". Keep later positive requests.
    const excluded = / (?:no need to|no|not|don ?t|without|jangan|bukan|tanpa|tidak(?: perlu)?)(?: (?:use|using|gunakan|pakai|menggunakan|lakukan))?(?: (?:a|an|the))?(?: skills?)?$/
    let last = 0, omit = false
    const selected = choices.sort((a,b)=>a.start-b.start).filter(hit=>{
      const between = words.slice(last,hit.start).trim()
      // Only an explicit alternative continues an exclusion across two matches.
      omit = excluded.test(' '+between) || (omit && /^(or|nor|atau)$/.test(between))
      last = hit.end+1
      return !omit
    })
    const workflows = [...new Set(selected.filter(x=>x.flow).map(x=>x.id))]
    const guides = exact ? [exact] : [...new Set(selected.filter(x=>!x.flow).map(x=>x.id))]
    const route = [...new Set(selected.flatMap(x=>x.flow ? flows[x.id].stages.flat() : [x.id]))]
    const parts = query.split(' ')
    // Generic design vocabulary alone should not surface the experimental guide.
    // Keep repository search available even for a guide with a narrower task scope.
    const overhaul = parts.some(w=>['rombak','revamp','overhaul'].includes(w))
    const surface = parts.some(w=>['website','web','situs','app','aplikasi','page','halaman','tampilan','desain','design','ui','interface','antarmuka'].includes(w))
    const search = selected.length===choices.length ? keys.filter(key=>{
      if(key==='reincarnation') return (overhaul && surface) ||
        sources[key].some(source=>parts.every(part=>source.includes(part)))
      return parts.every(part=>terms[key].includes(part))
    }) : []
    return {matches:[...new Set([...guides,...route,...search])], guides, workflows}
  }
}
if (typeof module!=='undefined') module.exports = createRouter
