(() => {
  'use strict'
  const $ = selector => document.querySelector(selector)
  const all = selector => [...document.querySelectorAll(selector)]
  const {skills,flows} = JSON.parse($('#directory').textContent)
  const match = createRouter({skills,flows})
  const dialog = $('dialog'), task = $('#task')
  const picked = new Set()
  const command = text => 'Terapkan https://vea.manef.dev ' + text
  const taskName = id => id==='code-review' ? 'audit security' : id
  const plain = text => String(text).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
  const make = (name,text,action) => Object.assign(document.createElement(name),{textContent:text,onclick:action})
  const categories = ['All',...new Set(Object.values(skills).map(s=>s.group))]
  let active = 'All'
  const timers = new WeakMap()
  const box = text => `<div class="command"><code lang="id" id="command">${plain(command(text))}</code>
    <button data-copy="command">Copy</button></div>`
  function display(tag, title, markup) {
    $('#eyebrow').textContent = tag
    $('#detail').innerHTML = `<h2 id="title">${plain(title)}</h2>` + markup
    if (!dialog.open) dialog.showModal()
    $('#close').focus({preventScroll:true})
    dialog.scrollTop = 0
  }
  function guide(id, back) {
    const s = skills[id], security = id==='code-review'
    display(s.group+' / '+id, s.title,
      (back?'<button id="return">← Back to workflow</button>':'') +
      `<p>${plain(s.benefit)}</p>${box(taskName(id))}
       <div class="guide-links"><a href="./skills/${id}.md">Read the full skill<span class="arrow" aria-hidden="true"></span></a>
       <a href="./vea-chat.zip" download>All skills (.zip) ↓</a></div>
       <h3>What to provide</h3><p>${security?'An authorized repository or redacted diff, expected permissions and scope. Read-only review. Do not share secrets or probe live systems.':plain(s.inputs)}</p>
       ${id==='reincarnation'?'<p class="requirement">Experimental. Review the HTML prototype before approving any changes to the app.</p>':''}
       <details class="more"><summary>More details</summary>
       <p>${plain(s.purpose)}</p>
       <h3>${security?'Read-only security audit':plain(s.practice)}</h3>
       <p>${security?'Review access controls, handling of sensitive data, dependencies and configuration. Report severity, file, line, evidence, impact and a minimal fix. Do not request secrets or probe live systems.':plain(s.example)}</p>
       <h3>How to verify</h3><p>${security?'Tie each risk to a safe regression test. Separate confirmed issues from untested assumptions.':plain(s.check)}</p>
       ${window.VEASourceRefs.render(id)}</details>`)
    if (back) $('#return').onclick=back
  }
  const example = e => !e ? '' : `<details class="example"><summary>Example brief and result</summary>
    <div class="command"><span id="brief">${plain(e.en)}</span><button data-copy="brief">Copy</button></div>
    <div class="command"><span id="brief-id" lang="id">${plain(e.id)}</span><button data-copy="brief-id">Copy</button></div>
    <h3>Illustrative result</h3><p>${plain(e.sample)}</p><h3>How to check it</h3><p>${plain(e.check)}</p>
    <p class="aside">Written for this brief. It is not a recorded model response.</p></details>`
  function workflow(title, stages, instruction, sample) {
    const restart=()=>workflow(title,stages,instruction,sample)
    display('Workflow · '+stages.flat().length+' skills',title,
      `<p>Use each result as input for the next step. Skills on the same line can run together.</p>
       ${box(instruction)}<ol class="steps"></ol>${example(sample)}`)
    stages.forEach((stage,i)=>{
      const item=document.createElement('li'), names=document.createElement('div')
      item.append(make('span',String(i+1).padStart(2,'0')),names)
      for(const id of stage) names.append(make('button',skills[id].title,()=>guide(id,restart)))
      $('.steps').append(item)
    })
  }
  function recipe(id) {
    const flow=flows[id]
    workflow(flow.title,flow.stages,flow.aliases[0],flow.example)
  }
  const custom=ids=>workflow('Your workflow',ids.map(id=>[id]),ids.map(taskName).join(' → '))
  function updateSelection() {
    $('#selection').hidden=!picked.size
    $('#selection strong').textContent=picked.size+' selected'
    for (const el of all('article[data-skill]')) {
      const id=el.dataset.skill, present=picked.has(id), add=el.querySelector('.add')
      add.setAttribute('aria-pressed',String(present))
      add.setAttribute('aria-label',(present?'Remove ':'Add ')+skills[id].title+(present?' from':' to')+' workflow')
      add.textContent=present?'−':'+'
    }
  }
  $('#clear').onclick=()=>{
    picked.clear()
    updateSelection()
    task.focus()
  }
  $('#combine').onclick=()=>custom([...picked])
  $('#close').onclick=()=>dialog.close()
  dialog.addEventListener('click',e=>{
    if(e.target!==dialog)return
    const r=dialog.getBoundingClientRect()
    if(e.clientX<r.left || e.clientX>r.right || e.clientY<r.top || e.clientY>r.bottom) dialog.close()
  })
  document.addEventListener('click',async event=>{
    const btn=event.target.closest('[data-copy]')
    if(!btn)return
    const id=btn.closest('article[data-skill]')?.dataset.skill
    const value=id?command(taskName(id)):document.getElementById(btn.dataset.copy).textContent
    const opener=document.activeElement
    let copied=false
    try {
      await navigator.clipboard.writeText(value)
      if(!btn.isConnected || (dialog.open && !dialog.contains(btn)))return
      copied=true
      btn.textContent='Copied'
    } catch {
      // A card has no visible command to select. Show the same prompt in its guide.
      if(id){
        if(dialog.open || document.activeElement!==opener || !btn.getClientRects().length)return
        btn.focus({preventScroll:true})
        guide(id)
      }
      const code=document.getElementById(id?'command':btn.dataset.copy)
      if(!code || !code.getClientRects().length || code.textContent!==value)return
      const range=document.createRange()
      range.selectNodeContents(code)
      getSelection().removeAllRanges()
      getSelection().addRange(range)
    }
    const feedback=dialog.open?$('#detail'):$('#announcement')
    const msg=make('span',copied?'Command copied':'Select and copy the command manually.')
    msg.className='feedback'
    if(dialog.open)msg.setAttribute('role','status')
    feedback.querySelector('.feedback')?.remove()
    feedback.prepend(msg)
    clearTimeout(timers.get(btn))
    timers.set(btn,setTimeout(()=>{ msg.remove();btn.textContent=id?'Copy prompt':'Copy' },2700))
  })
  const rows = {}
  for(const el of all('article[data-skill]')){
    const id=el.dataset.skill, s=skills[id], add=el.querySelector('.add')
    rows[id]=el
    el.querySelector('a').onclick=e=>{
      if(e.ctrlKey||e.metaKey||e.shiftKey||e.altKey) return
      e.preventDefault()
      guide(id)
    }
    el.querySelector('.aliases').hidden=true
    el.querySelector('.copy-skill').hidden=false
    el.querySelector('.faces').innerHTML=s.repos.map(([owner])=>window.VEASourceRefs.photo(owner,26)).join('')
    add.hidden=false
    add.onclick=()=>{
      if(picked.has(id)) picked.delete(id)
      else picked.add(id)
      updateSelection()
    }
  }
  function search(category) {
    active=category
    for(const btn of all('#filters button')) btn.setAttribute('aria-pressed',String(btn.textContent===active))
    const {matches,guides,workflows}=match(task.value)
    const visible=matches.filter(id=>active==='All'||skills[id].group===active)
    for(const [id,el] of Object.entries(rows)) el.hidden=!visible.includes(id)
    for(const id of visible) $('#rows').append(rows[id])
    const suggest=$('#suggest')
    suggest.replaceChildren()
    if(active==='All'){
      if(workflows.length && workflows.length+guides.length>1) {
        const ids=[...new Set([...workflows.flatMap(id=>flows[id].stages.flat()),...guides])]
        const terms=[...workflows.map(id=>flows[id].aliases[0]),...guides.map(taskName)]
        suggest.append(make('button','Use '+ids.length+' workflow skills →',()=>workflow('Your workflow',ids.map(id=>[id]),terms.join(' + '))))
      } else if(workflows.length) {
        const id=workflows[0]
        suggest.append(make('button',flows[id].title+' →',()=>recipe(id)))
      } else if(guides.length>1) suggest.append(make('button','Combine '+guides.length+' matched skills →',()=>custom(guides)))
      else if(guides.length===1 && !workflows.length) suggest.append(make('button','Use '+skills[guides[0]].title+' →',()=>guide(guides[0])))
    }
    suggest.hidden=!suggest.children.length
    suggest.classList.toggle('single',visible.length===1&&guides.length===1&&!workflows.length)
    $('#empty').hidden=!!visible.length
    $('#status').textContent=visible.length+' skill'+(visible.length===1?'':'s')+(task.value.trim()&&visible.length&&!guides.length&&!workflows.length?' · Choose the closest match':'')
  }
  for(const category of categories) $('#filters').append(make('button',category,()=>search(category)))
  task.oninput=()=>search('All')
  task.onkeydown=e=>{
    if(e.key!=='Enter'||e.isComposing)return
    e.preventDefault() // Enter must not activate the newly focused dialog close button.
    const targets=all('#suggest button')
    if(targets.length===1)targets[0].click()
    else $('article:not([hidden]) a')?.focus()
  }
  $('#empty button').onclick=()=>{task.value='';search('All');task.focus()}
  for(const [id,flow] of Object.entries(flows)){
    const trigger=make('button',flow.title,()=>recipe(id))
    trigger.append(make('small',flow.stages.flat().length+' →'))
    $('#recipes').append(trigger)
  }
  for(const btn of all('.examples button')){
    btn.onclick=()=>{
      for(const b of all('.examples button'))b.setAttribute('aria-pressed',String(b===btn))
      const example=btn.textContent.toLowerCase()
      $('#prompt').textContent=command(example)
      const {guides,workflows}=match(example)
      $('#route').replaceChildren('Selected → ',workflows.length ?
        make('button',flows[workflows[0]].title,()=>recipe(workflows[0])) :
        make('button',skills[guides[0]].title,()=>guide(guides[0])))
    }
  }
  for(const selector of ['.examples','.search','#hint','#filters','[data-copy]'])$(selector).hidden=false
  $('.examples button').click()
  search('All')
  function route(){
    const moved=legacy(location.hash,'/')
    if(moved)return location.replace(moved)
    const [name,id]=location.hash.slice(1).split('/')
    if(name==='workflows'&&Object.hasOwn(flows,id)){
      $('#workflows').scrollIntoView()
      return recipe(id)
    }
    if(name==='skills')return Object.hasOwn(skills,id)?guide(id):$('#all').scrollIntoView()
    if(name==='sources'){
      const strip=$('vea-sources')
      const expanded=strip.offsetHeight>innerHeight-90
      const heading=strip.shadowRoot.querySelector(expanded?'#github-title':'#heading')
      heading.tabIndex=-1
      heading.focus({preventScroll:true})
      const target=expanded?strip.shadowRoot.querySelector('.github'):strip
      target.scrollIntoView({block:'center',behavior:'instant'})
    }
  }
  window.addEventListener('hashchange',route)
  route()
})()
