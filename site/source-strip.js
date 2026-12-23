// Local, editorial references. Remote sites are contacted only by following a link.
(() => {
  const sources = /*__REFERENCES__*/[]
  const credits = /*__CREDITS__*/{}
  const asRefs = key => (credits.skills[key] || [])
  const github = 'https://github.com/'
  const outbound = 'target="_blank" rel="noopener noreferrer"'
  const arrow = '<svg aria-hidden="true" viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5"><path d="M4 12 12 4M4 4h8v8"/></svg>'
  const photo = (owner, size) => {
    const src = credits.avatars[owner.toLowerCase()]
    return src ? `<img class="owner-avatar" alt="" width="${size}" height="${size}" decoding="async" src="${src}">`
      : `<span class="owner-avatar" aria-hidden="true" title="Portrait unavailable" style="display:inline-grid;place-items:center;flex:none;width:${size}px;height:${size}px;border-radius:50%;background:#eee;color:#555;font-size:10px">${owner.slice(0,2).toUpperCase()}</span>`
  }
  const sourceHtml = (key, id=false) => {
    const label = id ? 'Repo rujukan skill' : 'Skill repository sources'
    const entries = asRefs(key).map(([owner,repo,rev])=>{
      const path=owner+'/'+repo, original=credits.upstream[path]
      const [reviewed, committed] = credits.dates[key][rev]
      const dates = `<span class="source-date">Commit <time>${committed}</time> · ${id?'Ditinjau VEA':'VEA reviewed'} <time>${reviewed}</time></span>`
      const upstream=original ? `<a class="original" ${outbound} href="${github+original}">${id?'Asal':'Original'} · ${original} ${arrow}</a>` : ''
      return `<span class="source-row"><a class="repo-link" ${outbound} href="${github+path}">${photo(owner,24)}<span>${path}</span></a><a class="pin-link" ${outbound} href="${github+path}/tree/${rev}" aria-label="${id?'Revisi':'Revision'} ${path} ${rev}" title="${rev}">${rev.slice(0,7)}</a>${dates}${upstream}</span>`
    })
    return `<p class="skill-references"><strong>${label}</strong>${entries.join('')}</p>`
  }
  window.VEASourceRefs = {render:sourceHtml, terms:key=>asRefs(key).map(([owner,repo])=>'@'+owner+'/'+repo+' '+(credits.upstream[owner+'/'+repo]||'')).join(' ')}
  const style=document.createElement('style')
  style.textContent=`
    .skill-references{font-size:13px!important;line-height:1.5;overflow-wrap:anywhere;margin:8px 0 14px;color:var(--muted,#5d6268)}
    .skill-references strong{font-size:inherit}
    .skill-references .source-row,.skill-references .repo-link{display:flex;align-items:center;gap:7px;min-width:0}
    .skill-references .source-row{flex-wrap:wrap;column-gap:12px;row-gap:0;margin-top:3px}
    .skill-references .source-row a{min-height:32px;display:inline-flex;align-items:center;text-decoration:underline;text-underline-offset:3px;color:var(--ink,inherit)}
    .skill-references .repo-link img{border-radius:50%;flex:none}
    .skill-references .source-row .pin-link{font:12px/1.45 ui-monospace,monospace;color:inherit}
    .skill-references .source-date{flex-basis:100%;font-size:12px;margin:0 0 6px 31px}
    .skill-references .original{flex-basis:100%;font-size:12px}
    @media(pointer:coarse){.skill-references .source-row a{min-height:44px}}
  `
  document.head.append(style)
  const ownerOf = url => /^https:\/\/github\.com\/([a-z0-9-]+)\//i.exec(url)?.[1]?.toLowerCase()

  const icons = {
    skill:'M8 7 3 12l5 5m8-10 5 5-5 5m-3-13-2 16',
    method:'M5 3h10l4 4v14H5zM9 11h6m-6 4h4M14 3v5h5',
    prompt:'M3 4h18v13H10l-5 4v-4H3zM7 9h10m-10 4h6',
    pause:'M8 5v14m8-14v14', play:'M7 4v16l12-8z',
    all:'M4 6h16M4 12h16M4 18h16', close:'M5 5l14 14M19 5 5 19'
  }
  const svg = name => `<svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${icons[name]}"/></svg>`
  const css = `
    :host{display:block;min-width:0;max-width:100%;margin:32px 0 26px;color:var(--ink,#292725);font:14px/1.45 var(--sans,"DM Sans",Arial,sans-serif);container-type:inline-size}
    *{box-sizing:border-box} [hidden]{display:none!important}
    .top,.actions,button,.item,.copy,.track{display:flex;align-items:center}
    .top{justify-content:space-between;flex-wrap:wrap;gap:10px 16px;margin-bottom:14px}
    h2,p{margin:0}h2{font-size:20px;font-weight:600;letter-spacing:-.65px}
    p,.caption{color:var(--muted,#66625e);font-size:13px}
    .actions{gap:8px}button,input,select{font:inherit;color:inherit;background:var(--white,transparent);border:1px solid var(--line,#d7d5d2);border-radius:9px;padding:9px 12px;min-height:42px;min-width:0}
    button,select{cursor:pointer}button{font-weight:500;gap:7px;font-size:13px}
    button:hover,.item:hover{background:var(--soft,#f0efec)}
    :focus-visible{outline:3px solid var(--accent,#175bc0);outline-offset:2px}
    /* The deep link focuses a heading. Keep rings on the interactive controls. */
    h2[tabindex="-1"]:focus{outline:none}
    .rails{display:grid;overflow:hidden;gap:7px;mask-image:linear-gradient(to right,transparent,#000 5%,#000 95%,transparent)}
    .track{width:max-content;animation:travel var(--seconds,260s) linear infinite;will-change:transform}
    .track:nth-child(2){animation-direction:reverse}
    @keyframes travel{to{transform:translate3d(-50%,0,0)}}
    .halt .track,:host([offscreen]) .track{animation-play-state:paused}
    @media(hover:hover){.rails:hover .track{animation-play-state:paused}}
    .copy{gap:10px;padding-right:10px}
    .item{gap:9px;min-height:44px;border:1px solid var(--line,#ddd9d6);border-radius:11px;padding:9px 14px;white-space:nowrap;color:inherit;text-decoration:none;font-size:14px;font-weight:500;letter-spacing:-.18px;line-height:1.4}
    .item:hover{border-color:currentColor}.item svg{flex:none;color:#4674cf}
    .item .owner-avatar{width:28px;height:28px;flex:none;border-radius:50%;object-fit:cover;background:var(--soft,#eee)}

    .item.method svg{color:#11836c}.item.prompt svg{color:#cb572b}
    .filter{display:flex;flex-wrap:wrap;gap:8px;margin:14px 0 7px}
    input{flex:3 1 196px}select{flex:1 1 124px}
    ul{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,265px),1fr));list-style:none;padding:4px;max-height:420px;overflow-y:auto;gap:7px;margin:6px -4px}
    li{display:flex;min-width:0}li .item{white-space:normal;overflow-wrap:anywhere;width:100%;font-weight:500}
    small{display:block;font-size:12px;color:var(--muted,#66625e);letter-spacing:0;margin-top:3px;font-weight:400}
    .caption{margin:7px 0}
    @media(max-width:620px){:host{margin:24px 0}.item{font-size:13px}.actions button{min-height:44px}.top{gap:10px;margin-bottom:10px}h2{font-size:18px}.filter>*{width:100%;flex-basis:100%}}
    .github{border-top:1px solid var(--line,var(--border,#dedbd6));margin-top:30px;padding-top:24px}
    .github a{color:inherit;text-decoration:none;overflow-wrap:anywhere}
    .github a:hover,.github a:focus-visible,.fork-origin:hover{text-decoration:underline;text-underline-offset:3px}
    .profiles,.more-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px 24px}
    .profiles{margin:18px 0 12px}
    .profile{display:grid;grid-template-columns:52px minmax(0,1fr);align-content:start;gap:0 14px}
    .identity{display:grid;grid-column:1/-1;grid-template-columns:52px minmax(0,1fr);align-items:center;gap:14px;width:fit-content;max-width:100%}
    .github img{border-radius:50%;object-fit:cover;flex:none;background:var(--soft,#eee)}
    .identity b{font-size:17px;letter-spacing:-.45px;font-weight:600;display:block}
    .identity small{font-size:13px;margin:0}
    .projects{grid-column:2;display:flex;flex-wrap:wrap;gap:0 18px}
    .projects a,summary,.more-grid a,.fork-origin{font-size:13px;display:inline-flex;align-items:center;gap:6px;min-height:38px}
    .projects a{font-weight:550;gap:4px}
    .projects a svg{color:var(--muted,#66625e)}
    .github details{border-top:1px solid var(--line,var(--border,#dedbd6))}
    summary{cursor:pointer;font-weight:550;min-height:44px;border-radius:5px}
    summary:before{content:"+";font-size:18px;font-weight:400;line-height:1}
    details[open] summary:before{content:"−"}
    .more-grid{gap:4px 24px;margin:6px 0 12px}
    .more-grid a{gap:9px;min-width:0;min-height:46px}
    .more-grid small{margin:0}
    li:has(.fork-origin){flex-direction:column}
    .fork-origin{color:inherit;text-decoration:underline;text-underline-offset:2px;overflow-wrap:anywhere;padding:0 6px;font-size:12px}
    @container(max-width:820px){.profiles,.more-grid{grid-template-columns:1fr}.profile{grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:4px}.identity{grid-column:1;grid-template-columns:44px 1fr;gap:10px}.identity img{width:44px;height:44px}.identity b{font-size:15px}.projects{justify-content:end;gap:0 10px}.projects a,.fork-origin{min-height:44px}.profiles{gap:16px}}
    @container(max-width:440px){.github{padding-top:18px;margin-top:22px}.profiles{gap:12px}.projects{max-width:132px}.projects a{min-height:44px}.identity b{line-height:1.2}}
    @container(max-width:320px){.profile{grid-template-columns:44px minmax(0,1fr);gap:0 10px}.identity{grid-column:1/-1}.projects{justify-content:start;gap:0 14px;max-width:none}}
    @media(prefers-reduced-motion:reduce){.track{animation:none;will-change:auto}}
  `
  class SourceStrip extends HTMLElement {
    connectedCallback(){
      const say = (en, ind) => document.documentElement.lang === 'id' ? ind : en
      const kinds = {prompt:say('Prompt guides','Panduan prompt'),skill:say('Skill repositories','Repositori skill'),method:say('Research & tools','Riset dan alat')}
      const tags = {
        permitted_adapt:say('Adaptation permitted','Adaptasi diizinkan'),
        permitted_reference_only:say('Reference only','Hanya referensi'),
        blocked_unclear_rights:say('Unclear rights · excluded','Lisensi belum jelas · dikecualikan'),
        blocked_restrictive:say('Restricted · excluded','Lisensi terbatas · dikecualikan')
      }
      const profiles=credits.profiles.map(({owner,name,repo})=>{
        return `<div class="profile">
          <a class="identity" ${outbound} href="${github+owner}">${photo(owner,52)}<span><b>${name}</b><small>@${owner}</small></span></a>
          <div class="projects"><a ${outbound} href="${github+owner+'/'+repo}" aria-label="${owner}/${repo}">${repo} ${arrow}</a></div></div>`
      }).join('')
      const other=(path,hint='')=>`<a ${outbound} href="${github+path}">${photo(path.split('/')[0],28)}<span>${path}${hint?' <small>'+hint+'</small>':''}</span></a>`
      const related=[
        ...Object.entries(credits.upstream).map(([fork,path])=>other(path,say('Original of ','Repo asal ')+fork)),
        other('multica-ai/andrej-karpathy-skills',say('Community project by multica-ai','Proyek komunitas multica-ai')),
        `<a ${outbound} href="${credits.wiki}">${photo('karpathy',28)}<span>karpathy/llm-wiki<small>GitHub Gist</small></span></a>`,
        ...credits.related.map(path=>other(path))
      ].join('')
      const root = this.shadowRoot || this.attachShadow({mode:'open'})
      const label = say('Sources reviewed','Sumber yang ditinjau')
      const search = say('Find a source','Cari sumber')
      root.innerHTML = `<style>${css}</style><section aria-labelledby="heading">
        <div class="top"><div><h2 id="heading">${label}</h2><p>${Object.entries(kinds).map(([k,v])=>sources.filter(r=>r[0]===k).length+' '+v.toLowerCase()).join(' · ')}</p></div>
        <div class="actions"><button type="button" id="pause"></button><button type="button" id="toggle" aria-controls="directory" aria-expanded="false"></button></div></div>
        <div class="rails" aria-hidden="true"></div>
        <div id="directory" hidden>
          <p>${say('Registry status describes usage rights. A listing does not imply adoption or endorsement.','Status registri menjelaskan izin pakai. Pencantuman tidak menyatakan pemakaian atau dukungan.')}</p>
          <div class="filter"><input type="search" aria-label="${search}" placeholder="${search}"><select aria-label="${say('Source type','Jenis sumber')}"><option value="">${say('All types','Semua jenis')}</option></select></div>
          <div class="caption" role="status"></div><ul aria-label="${label}"></ul>
        </div></section>
        <section class="github" aria-labelledby="github-title">
          <h2 id="github-title">${say('More on GitHub','Jelajahi GitHub')}</h2>
          <div class="profiles">${profiles}</div>
          <details><summary>${say('Original repositories and related projects','Repo asli dan proyek terkait')}</summary>
            <div class="more-grid">${related}</div>
          </details>
        </section>`
      const get = s => root.querySelector(s)
      const pause = get('#pause'), toggle = get('#toggle'), rails = get('.rails'), directory = get('#directory')
      const input = get('input'), type = get('select'), list = get('ul')
      const motion = matchMedia('(prefers-reduced-motion: reduce)')
      let stopped=false, expanded=motion.matches
      const card = ([kind, name, url, rights, checked], compact) => {
        const link=document.createElement('a')
        link.className='item '+kind
        link.href=url
        link.target='_blank'
        link.rel='noopener noreferrer'
        const avatar=credits.avatars[ownerOf(url)]
        if(avatar){
          const image=document.createElement('img')
          image.className='owner-avatar'
          image.alt=''
          image.width=image.height=28
          image.decoding='async'
          image.src=avatar
          link.append(image)
        }else link.innerHTML=svg(kind)
        const text=document.createElement('span')
        text.textContent=name
        link.append(text)
        if(compact) link.tabIndex=-1
        else {
          const hint=document.createElement('small')
          hint.textContent=(name==='multica-ai/andrej-karpathy-skills'?say('Community project','Proyek komunitas'):kinds[kind])+' · '+tags[rights]+' · '+say('Last VEA review ','Tinjauan VEA terakhir ')+checked+' UTC'
          text.append(hint)
        }
        return link
      }
      for(const [key, title] of Object.entries(kinds)) type.add(new Option(title,key))
      const filter = () => {
        const query=input.value.trim().toLowerCase()
        const matching=sources.filter(([k,name,url])=>(!type.value||k===type.value) && (name+' '+url+' '+(credits.upstream[name]||'')).toLowerCase().includes(query))
        list.replaceChildren(...matching.map(r=>{
          const li=document.createElement('li')
          li.append(card(r,false))
          const original=credits.upstream[r[1]]
          if(original){
            const a=document.createElement('a')
            a.href=github+original
            a.className='fork-origin'
            a.target='_blank'
            a.rel='noopener noreferrer'
            a.textContent=say('Original','Repo asli')+' · '+original
            li.append(a)
          }
          return li
        }))
        list.scrollTop=0
        get('.caption').textContent=matching.length+' / '+sources.length+' '+say('sources','sumber')
      }
      // Both copies are decorative. The searchable directory provides one
      // keyboard and screen-reader link per unique reference.
      // Start the two lanes with projects that have a recognizable GitHub photo.
      const first = ['mattpocock/skills','garrytan/gstack','pbakaus/impeccable','anthropics/skills','obra/superpowers','nextlevelbuilder/ui-ux-pro-max-skill']
      const ordered = [...first.map(name=>sources.find(r=>r[1]===name)).filter(Boolean),
                       ...sources.filter(r=>!first.includes(r[1]))]
      for(let i=0;i<2;i++){
        const line=document.createElement('div'), copy=document.createElement('div')
        line.className='track'
        copy.className='copy'
        for(const row of ordered.filter((_,j)=>j%2===i)) copy.append(card(row,true))
        line.append(copy,copy.cloneNode(true))
        rails.append(line)
      }
      const paint=()=>{
        rails.hidden=expanded
        directory.hidden=!expanded
        toggle.hidden=motion.matches
        pause.hidden=motion.matches || expanded
        toggle.setAttribute('aria-expanded',String(expanded))
        toggle.innerHTML=expanded ? svg('close')+say('Close list','Tutup daftar') : svg('all')+say('View all ','Lihat semua ')+sources.length
        pause.innerHTML=stopped ? svg('play')+say('Resume','Lanjutkan') : svg('pause')+say('Pause','Jeda')
        rails.classList.toggle('halt',stopped)
        if(expanded) filter()
      }
      toggle.onclick=()=>{expanded=!expanded;paint();if(expanded)input.focus({preventScroll:true})}
      pause.onclick=()=>{stopped=!stopped;paint()}
      input.oninput=type.onchange=filter
      directory.onkeydown=e=>{
        if(e.key==='Escape' && !motion.matches && !input.value){expanded=false;paint();toggle.focus()}
      }
      const change=()=>{expanded=motion.matches;paint()}
      motion.addEventListener('change',change)
      const visibility=new IntersectionObserver(([e])=>this.toggleAttribute('offscreen',!e.isIntersecting))
      visibility.observe(this)
      const size=new ResizeObserver(entries=>{
        for(const e of entries) if(e.contentRect.width>0) e.target.style.setProperty('--seconds',e.contentRect.width/2/38+'s')
      })
      for(const el of rails.children) size.observe(el)
      this.clean=()=>{size.disconnect();visibility.disconnect();motion.removeEventListener('change',change)}
      paint()
    }
    disconnectedCallback(){this.clean?.()}
  }
  customElements.define('vea-sources', SourceStrip)
})()
