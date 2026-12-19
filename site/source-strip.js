// Local, editorial references. Remote sites are contacted only by following a link.
(() => {
  const sources = /*__REFERENCES__*/[]
  const credits = /*__CREDITS__*/{}
  const asRefs = key => (credits.skills[key] || [])
  const sourceHtml = (key, id=false) => {
    const label = id ? 'Repo rujukan skill' : 'Skill repository sources'
    return '<p class="skill-references"><strong>'+label+'</strong> · '+asRefs(key).map(([owner,repo,rev])=>
      '<a target="_blank" rel="noopener noreferrer" href="https://github.com/'+owner+'/'+repo+'/tree/'+rev+'" title="Revision '+rev+'">@'+owner+'/'+repo+' ↗</a>').join(' · ')+'</p>'
  }
  window.VEASourceRefs = {render:sourceHtml, terms:key=>asRefs(key).map(([owner,repo])=>'@'+owner+'/'+repo).join(' ')}
  const style=document.createElement('style')
  style.textContent='.skill-references{font-size:13px!important;line-height:1.65;overflow-wrap:anywhere;margin:8px 0 14px;color:var(--muted,#5d6268)}.skill-references a{color:var(--accent,#2458b0);text-decoration:underline;text-underline-offset:2px}.skill-references strong{font-size:inherit}'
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
    :host{display:block;min-width:0;max-width:100%;margin:32px 0 26px;color:var(--ink,#292725);font:14px/1.45 var(--sans,Arial,sans-serif)}
    *{box-sizing:border-box} [hidden]{display:none!important}
    .top,.actions,button,.item,.copy,.track{display:flex;align-items:center}
    .top{justify-content:space-between;flex-wrap:wrap;gap:10px 16px;margin-bottom:14px}
    h2,p{margin:0}h2{font-size:20px;font-weight:600;letter-spacing:-.65px}
    p,.caption{color:var(--muted,#66625e);font-size:13px}
    .actions{gap:8px}button,input,select{font:inherit;color:inherit;background:var(--white,transparent);border:1px solid var(--line,#d7d5d2);border-radius:9px;padding:9px 12px;min-height:42px;min-width:0}
    button,select{cursor:pointer}button{font-weight:500;gap:7px;font-size:13px}
    button:hover,.item:hover{background:var(--soft,#f0efec)}
    :focus-visible{outline:3px solid var(--accent,#175bc0);outline-offset:2px}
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
        </div></section>`
      const get = s => root.querySelector(s)
      const pause = get('#pause'), toggle = get('#toggle'), rails = get('.rails'), directory = get('#directory')
      const input = get('input'), type = get('select'), list = get('ul')
      const motion = matchMedia('(prefers-reduced-motion: reduce)')
      let stopped=false, expanded=motion.matches
      const card = ([kind, name, url, rights], compact) => {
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
          image.src='data:image/webp;base64,'+avatar
          link.append(image)
        }else link.innerHTML=svg(kind)
        const text=document.createElement('span')
        text.textContent=name
        link.append(text)
        if(compact) link.tabIndex=-1
        else {
          const hint=document.createElement('small')
          hint.textContent=kinds[kind]+' · '+tags[rights]
          text.append(hint)
        }
        return link
      }
      for(const [key, title] of Object.entries(kinds)) type.add(new Option(title,key))
      const filter = () => {
        const query=input.value.trim().toLowerCase()
        const matching=sources.filter(([k,name,url])=>(!type.value||k===type.value) && (name+' '+url).toLowerCase().includes(query))
        list.replaceChildren(...matching.map(r=>{
          const li=document.createElement('li')
          li.append(card(r,false))
          return li
        }))
        list.scrollTop=0
        get('.caption').textContent=matching.length+' / '+sources.length+' '+say('sources','sumber')
      }
      // Both copies are decorative. The searchable directory provides one
      // keyboard and screen-reader link per unique reference.
      for(let i=0;i<2;i++){
        const line=document.createElement('div'), copy=document.createElement('div')
        line.className='track'
        copy.className='copy'
        for(const row of sources.filter((_,j)=>j%2===i)) copy.append(card(row,true))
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
