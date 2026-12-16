'use strict';
(function(){
  const V = window.VEAR = window.VEAR || {}
  V.views = V.views || {}
  const DATA_REF = () => (typeof DATA !== 'undefined' ? DATA : {})
  const main = document.getElementById('main')
  const TITLES = {
    overview: () => 'Results · VEA Lab',
    rankings: () => 'Model rankings · Results · VEA Lab',
    directory: () => 'All studies · Results · VEA Lab',
    board: (id, data) => {
      const s = data && data.studies && data.studies[id]
      return (s ? s.shortTitle || s.title : id) + ' board · Results · VEA Lab'
    },
    model: (id, data) => {
      const m = data && data.models && data.models[id]
      return (m ? m.label : id) + ' · Model profile · VEA Lab'
    },
    compare: () => 'Compare models · Results · VEA Lab',
    study: (id, data) => {
      const s = data && data.studies && data.studies[id]
      return (s ? s.title : id) + ' · Evidence sheet · VEA Lab'
    },
    methodology: () => 'Methodology · Results · VEA Lab',
    changes: () => 'Changes · Results · VEA Lab'
  }

  function esc(value){
    return String(value == null ? '' : value).replace(/[&<>"']/g, c => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]))
  }
  function fmtNum(value, precision){
    if (value === null || value === undefined || value === '' || !Number.isFinite(Number(value))) return 'N/A'
    const p = precision === undefined || precision === null ? Math.min(6, Math.max(0, decimalsOf(value))) : precision
    return Number(value).toLocaleString('en-US', {minimumFractionDigits: p, maximumFractionDigits: p})
  }
  function decimalsOf(value){
    const s = String(value)
    if (!s.includes('.')) return 0
    return Math.min(6, s.split('.')[1].length)
  }
  function fmtSigned(value, precision){
    if (value === null || value === undefined || !Number.isFinite(Number(value))) return 'N/A'
    const n = Number(value)
    const sign = n < 0 ? '−' : n > 0 ? '+' : ''
    return sign + fmtNum(Math.abs(n), precision)
  }
  function link(href, label){
    const external = /^https?:\/\//i.test(String(href || ''))
    return '<a class="textlink" href="' + esc(href) + '"' + (external ? ' target="_blank" rel="noopener noreferrer"' : '') + '>' + esc(label) + (external ? ' ↗' : '') + '</a>'
  }
  function copyBtn(text, label){
    return '<button type="button" class="outline" data-copy="' + esc(text) + '">' + esc(label || 'Copy') + '</button>'
  }
  function notify(message){
    if (typeof window.notify === 'function') return window.notify(message)
    const node = document.getElementById('notice')
    if (!node) return
    node.textContent = message
    clearTimeout(notify._timer)
    notify._timer = setTimeout(() => { node.textContent = '' }, 2200)
  }

  const STATE_KEY = 'vea-results-leave-state'
  function saveLeaveState(hash){
    try {
      const savedHash = typeof hash === 'string' && hash ? hash : location.hash
      if (!savedHash.startsWith('#results')) return
      const active = document.activeElement
      const focusKey = active && (active.getAttribute('data-focus-key') || active.id) || null
      sessionStorage.setItem(STATE_KEY, JSON.stringify({hash: savedHash, scrollY: window.scrollY, focusKey}))
    } catch (e) {}
  }
  function readLeaveState(){
    try {
      const raw = sessionStorage.getItem(STATE_KEY)
      if (!raw) return null
      const state = JSON.parse(raw)
      if (!state || state.hash !== location.hash) return null
      return state
    } catch (e) { return null }
  }
  let lastHash = location.hash
  window.addEventListener('hashchange', () => {
    if (lastHash.startsWith('#results') && !location.hash.startsWith('#results')) saveLeaveState(lastHash)
    lastHash = location.hash
  })
  window.addEventListener('beforeunload', () => saveLeaveState())

  function currentCtx(route, data){
    const ctx = {
      data,
      core: V.core,
      io: V.io,
      route,
      esc,
      fmtNum,
      fmtSigned,
      link,
      copyBtn,
      notify,
      go(hash){
        if (hash && location.hash !== hash) location.hash = hash
        else if (hash) V.route(hash)
      },
      applyRoute(routeObj, opts){
        opts = opts || {}
        if (!V.io) return
        const hash = V.io.buildHash(routeObj)
        if (opts.replace) {
          if (location.hash !== hash) history.replaceState(null, '', hash)
          if (opts.rerender === false) return
        } else {
          if (location.hash === hash) { if (opts.rerender !== false) V.route(hash, {fromApply:true, scrollY: window.scrollY}); return }
          history.pushState(null, '', hash)
        }
        const y = typeof window.scrollY === 'number' ? window.scrollY : 0
        V.route(hash, {fromApply:true, scrollY: y})
      },
      copyLink(routeObj){
        if (!V.io || !V.io.copyLink) { notify('Link copying is unavailable'); return Promise.resolve(false) }
        return V.io.copyLink(routeObj, {notify})
      },
      exportFile(format, filename, columns, rows){
        if (!V.io || !V.io.exportFile) { notify('Export is unavailable'); return null }
        const out = V.io.exportFile(format, filename, columns, rows)
        if (out) notify('Exported ' + out.filename)
        return out
      }
    }
    return ctx
  }

  function subnav(active){
    const items = [
      ['#results', 'overview', 'Overview'],
      ['#results/rankings', 'rankings', 'Rankings'],
      ['#results/all', 'directory', 'All studies'],
      ['#results/methodology', 'methodology', 'Methodology'],
      ['#results/changes', 'changes', 'Changes']
    ]
    return '<nav class="results-subnav" aria-label="Results sections">' + items.map(([href, key, label]) =>
      '<a class="results-tab" href="' + href + '"' + (active === key ? ' aria-current="page"' : '') + '>' + label + '</a>'
    ).join('') + '</nav>'
  }

  function route(hash, opts){
    opts = opts || {}
    if (!main) return
    const data = DATA_REF().evidence || null
    if (!data) {
      main.innerHTML = '<div class="results-shell"><div class="notice notice-warn" role="status">Evidence data is unavailable. Rebuild the site from site/evidence.</div></div>'
      return
    }
    const io = V.io
    const parsed = io && io.parseHash ? io.parseHash(hash, data) : {name:'overview', id:null, params:{}, canonicalHash:'#results', error:'Results router is unavailable.'}
    const name = parsed && parsed.name || 'overview'
    const routeObj = {name, id: parsed.id || null, params: parsed.params || {}}
    if (parsed.canonicalHash && parsed.canonicalHash !== location.hash) {
      try { history.replaceState(null, '', parsed.canonicalHash) } catch (e) {}
    }
    lastHash = location.hash
    const restore = readLeaveState()
    const titleFn = TITLES[name] || TITLES.overview
    document.title = titleFn(parsed.id, data)
    main.innerHTML = '<div class="results-shell">' + subnav(name) + '<div id="results-fallback"></div><div id="results-view"></div></div>'
    const fallback = document.getElementById('results-fallback')
    if (parsed.error) fallback.innerHTML = '<div class="notice notice-warn" role="status">' + esc(parsed.error) + '</div>'
    const host = document.getElementById('results-view')
    const view = V.views[name]
    try {
      if (typeof view === 'function') {
        view(host, currentCtx(routeObj, data))
      } else {
        host.innerHTML = '<div class="notice notice-warn" role="status">This Results view is not available. Choose another section above.</div>'
      }
    } catch (err) {
      host.innerHTML = '<div class="notice notice-warn" role="status">Results could not be rendered. <a class="textlink" href="#results">Return to overview</a></div>'
      if (window.console && console.error) console.error(err)
    }
    if (restore) {
      requestAnimationFrame(() => {
        try { window.scrollTo(0, Number(restore.scrollY) || 0) } catch (e) {}
        if (restore.focusKey) {
          const target = document.getElementById(restore.focusKey) || document.querySelector('[data-focus-key="' + (window.CSS && CSS.escape ? CSS.escape(restore.focusKey) : String(restore.focusKey).replace(/"/g, '\\"')) + '"]')
          if (target && typeof target.focus === 'function') target.focus({preventScroll:true})
        }
      })
    } else if (opts.fromApply) {
      if (typeof opts.scrollY === 'number') { try { window.scrollTo(0, opts.scrollY) } catch (e) {} }
    } else {
      try { window.scrollTo(0, 0) } catch (e) {}
    }
    V.lastRoute = routeObj
    if (restore) {
      try { sessionStorage.removeItem(STATE_KEY) } catch (e) {}
    }
  }

  V.route = route
  V.esc = esc
  V.fmtNum = fmtNum
  V.fmtSigned = fmtSigned
  V.link = link
  V.copyBtn = copyBtn
  V.notify = notify
  V.subnav = subnav
})();
