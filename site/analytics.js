// Only the public origin and the exact route used to render this page may opt in.
;(() => {
  'use strict'
  const cfg = /*CONFIG*/null
  const origin = 'https://vea.manef.dev'
  const key = 'vea.analytics.v1'
  const panel = document.getElementById('vea-analytics')
  const publicPage = () => self === top && location.origin === origin && location.pathname === cfg.path
  if (!panel || !publicPage()) return
  const status = panel.querySelector('output')
  const buttons = panel.querySelectorAll('button')
  // Browser opt-outs take priority over a remembered choice and a new click.
  function privacySignal() {
    try {
      if (navigator.globalPrivacyControl === true) return true
      return [navigator.doNotTrack, window.doNotTrack, navigator.msDoNotTrack]
        .some(value => /^(1|yes)$/i.test(String(value).trim()))
    } catch { return true }
  }
  const current = () => {
    if (privacySignal()) return 'private'
    try { return localStorage.getItem(key) || 'unset' } catch { return 'blocked' }
  }
  let frame
  function clearCookies() {
    // Only the dedicated host-only cookie prefix. Never touch other Manef cookies.
    try {
      for (const part of document.cookie.split(';')) {
        const name = part.split('=')[0].trim()
        if (/^vea_ga(?:_[a-zA-Z0-9_]+)?$/.test(name))
          document.cookie = name + '=; Max-Age=0; Path=/; Secure; SameSite=Lax'
      }
    } catch { /* Browser policy already blocks cookie access. */ }
  }

  const relay = 'https://vea-lab.vercel.app'
  function stop() {
    if (!frame) return
    const child = frame
    frame = undefined
    // Disable the SDK and expire its partitioned cookies before removing the frame.
    let timer
    function detach() {
      clearTimeout(timer)
      window.removeEventListener('message', ack)
      child.remove()
    }
    function ack(e) {
      if (e.origin === relay && e.source === child.contentWindow && e.data === 'stopped') detach()
    }
    window.addEventListener('message', ack)
    timer = setTimeout(detach, 1200)
    child.contentWindow.postMessage('stop', relay)
  }
  function start() {
    if (frame || !publicPage() || current() !== 'yes') return
    const child = document.createElement('iframe')
    child.hidden = true
    // A different origin on this same Vercel project isolates Google from the site DOM.
    child.setAttribute('sandbox', 'allow-scripts allow-same-origin')
    child.referrerPolicy = 'no-referrer'
    child.title = 'VEA analytics'
    child.addEventListener('load', () => {
      if (frame !== child) return
      if (!publicPage() || current() !== 'yes') return sync()
      child.contentWindow.postMessage({page: cfg.path}, relay)
    }, {once: true})
    child.src = relay + '/vea-assets/measure.html'
    frame = child
    document.body.append(child)
  }
  function sync(value = current()) {
    const restricted = value === 'private'
    const active = value === 'yes' && publicPage()
    if (active) start()
    else {
      if (frame || value !== 'unset') clearCookies()
      stop()
      if (restricted) {
        // Drop a stored grant without erasing a previous decline.
        try {
          if (localStorage.getItem(key) === 'yes') localStorage.removeItem(key)
        } catch { /* The browser signal still blocks measurement. */ }
      }
    }
    panel.hidden = false
    if (restricted) status.textContent = cfg.restricted
    else if (value === 'blocked') status.textContent = cfg.failed
    else status.textContent = active ? cfg.on : cfg.off
    for (const button of buttons) {
      button.hidden = (button.dataset.choice === 'revoke') !== active
      button.disabled = restricted || value === 'blocked'
    }
  }
  panel.addEventListener('click', e => {
    const button = e.target.closest('button[data-choice]')
    if (!e.isTrusted || !button || button.hidden) return
    const value = button.dataset.choice === 'yes' ? 'yes' : 'no'
    if (value === 'yes' && (!publicPage() || privacySignal())) return sync()
    if (value === 'no') stop()
    try {
      localStorage.setItem(key, value)
      if (current() !== value) throw Error()
      sync()
    } catch {
      stop()
      try { localStorage.removeItem(key) } catch { /* Storage denied. */ }
      sync('blocked')
    }
    panel.querySelector('summary').focus()
  })
  window.addEventListener('storage', e => { if (!e.key || e.key === key) sync() })
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden || frame) sync()
  })
  window.addEventListener('pagehide', () => {
    if (frame) frame.remove()
    frame = undefined
  })
  window.addEventListener('pageshow', e => { if (e.persisted) sync() })
  document.addEventListener('click', e => {
    if (!frame || !e.isTrusted || panel.contains(e.target)) return
    if (!publicPage() || current() !== 'yes') { sync(); return }
    const el = e.target.closest('button[data-copy],a[href]')
    if (!el) return
    let event
    if (el.matches('button[data-copy]')) event = 'copy_attempt'
    else if (el.href === 'https://github.com/rahmanef63/vea') event = 'github_click'
    else if (el.href === 'https://github.com/rahmanef63/vea/blob/main/docs/install.md') event = 'install_click'
    else if (el.origin === origin && !el.search && !el.hash) {
      if (['/vea-chat.zip', '/sources.csv'].includes(el.pathname)) event = 'download_attempt'
      if (/^\/(?:guide|panduan|skills\/[a-z0-9-]+\.md)$/.test(el.pathname)) event = 'guide_click'
    }
    // A click alone says nothing about the success of the destination action.
    if (event) frame.contentWindow.postMessage(event, relay)
  }, true)
  sync()
})()
