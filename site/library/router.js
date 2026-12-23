/* The search box and the Markdown directory use the same reviewed phrases. */
function createRouter({skills, flows}) {
  const clean = s => s.toLowerCase().replace(/[^a-z0-9]+/g,' ').trim()
  const keys = Object.keys(skills)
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
  const terms = Object.fromEntries(keys.map(id => {
    const item=skills[id]
    return [id,clean([id,item.title,item.indonesian,item.group,...item.aliases,item.purpose,
      ...item.repos.map(([owner,repo])=>owner+' '+repo)].join(' '))]
  }))
  return raw => {
    const query = clean(raw.replace(/^(?:(?:terapkan|use|apply|gunakan)\s+)?(?:https?:\/\/)?vea\.manef\.dev\/?\s*/i,''))
    if (!query) return {matches:keys, guides:[], workflows:[]}
    // Reserved private Memory is never offered by this public directory.
    if (['memory','memori','vea memory','vea memori'].includes(query)) return {matches:[],guides:[],workflows:[]}
    // The named decision interview is opt-in, not a fuzzy word match.
    if (query==='grill me') return {matches:['requirements'],guides:['requirements'],workflows:[]}
    const exact = keys.find(k=>clean(k)===query)
    const words = ' '+query+' '
    const hits = []
    for (const rule of rules) {
      const start = words.indexOf(' '+rule.phrase+' ')
      if (start!==-1) hits.push({...rule,start,end:start+rule.phrase.length})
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
    const search = keys.filter(key=>query.split(' ').every(part=>terms[key].includes(part)))
    return {matches:[...new Set([...guides,...route,...search])], guides, workflows}
  }
}
if (typeof module!=='undefined') module.exports = createRouter
