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
  const current = () => {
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

  // This function is serialized into a separate opaque-origin document. The SDK
  // cannot inspect the host DOM, form values, URL, referrer or browser storage.
  function measure(config) {
    const {id, path, title} = config
    const allowed = ['install_click', 'github_click', 'guide_click', 'copy_attempt', 'download_attempt']
    window.dataLayer = []
    function gtag() { window.dataLayer.push(arguments) }
    gtag('consent', 'default', {analytics_storage: 'granted', ad_storage: 'denied',
      ad_user_data: 'denied', ad_personalization: 'denied', personalization_storage: 'denied'})
    gtag('set', 'ads_data_redaction', true)
    gtag('set', 'url_passthrough', false)
    gtag('js', new Date())
    const safe = {page_location: 'https://vea.manef.dev' + path, page_title: title, page_referrer: ''}
    gtag('config', id, {...safe, send_page_view: false, allow_google_signals: false,
      allow_ad_personalization_signals: false, cookie_domain: 'none', cookie_prefix: 'vea',
      cookie_update: false, ignore_referrer: true, linker: {domains: [], accept_incoming: false}})
    const send = name => gtag('event', name, {...safe, send_to: id})
    send('page_view')
    window.addEventListener('message', e => {
      if (e.source === parent && e.origin === 'https://vea.manef.dev' && allowed.includes(e.data))
        send(e.data)
    })
    const tag = document.createElement('script')
    tag.async = true
    tag.referrerPolicy = 'no-referrer'
    tag.src = 'https://www.googletagmanager.com/gtag/js?id=' + id
    document.head.append(tag)
  }

  function stop() {
    if (frame) window['ga-disable-' + cfg.id] = true
    if (frame) frame.remove()
    frame = undefined
  }
  function start() {
    if (frame || !publicPage() || current() !== 'yes') return
    const child = document.createElement('iframe')
    child.hidden = true
    child.setAttribute('sandbox', 'allow-scripts')
    child.referrerPolicy = 'no-referrer'
    child.title = 'VEA analytics'
    const policy = "default-src 'none'; script-src 'unsafe-inline' https://www.googletagmanager.com/gtag/js; " +
      "connect-src https://www.google-analytics.com/g/collect https://region1.google-analytics.com/g/collect"
    const config = JSON.stringify({id:cfg.id, path:cfg.path, title:cfg.title}).replace(/</g, '\\u003c')
    child.srcdoc = '<!doctype html><meta name="referrer" content="no-referrer">' +
      '<base href="https://vea.manef.dev/">' +
      '<meta http-equiv="Content-Security-Policy" content="' + policy + '">' +
      '<script>(' + measure.toString() + ')(' + config + ')<' + '/script>'
    window['ga-disable-' + cfg.id] = false
    frame = child
    document.body.append(child)
  }
  function sync(value = current()) {
    const active = value === 'yes' && publicPage()
    if (active) start()
    else {
      if (frame || value !== 'unset') clearCookies()
      stop()
    }
    panel.hidden = false
    status.textContent = value === 'blocked' ? cfg.failed : active ? cfg.on : cfg.off
    for (const button of buttons) {
      button.hidden = (button.dataset.choice === 'revoke') !== active
      button.disabled = value === 'blocked'
    }
  }
  panel.addEventListener('click', e => {
    const button = e.target.closest('button[data-choice]')
    if (!e.isTrusted || !button || button.hidden) return
    const value = button.dataset.choice === 'yes' ? 'yes' : 'no'
    if (value === 'no') stop()
    try {
      localStorage.setItem(key, value)
      if (current() !== value) throw Error()
      sync(value)
    } catch {
      stop()
      try { localStorage.removeItem(key) } catch { /* Storage denied. */ }
      sync('blocked')
    }
    panel.querySelector('summary').focus()
  })
  window.addEventListener('storage', e => { if (!e.key || e.key === key) sync() })
  window.addEventListener('pagehide', stop)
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
    if (event) frame.contentWindow.postMessage(event, '*')
  }, true)
  sync()
})()
