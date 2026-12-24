// Served only in production. This document never receives the referring URL or page text.
;(() => {
  'use strict'
  const {id, pages} = /*CONFIG*/null
  const site = 'https://vea.manef.dev'
  if (self === top || location.href !== 'https://vea-lab.vercel.app/vea-assets/measure.html' ||
      document.referrer || parent !== top) return

  const allowed = ['install_click', 'github_click', 'guide_click', 'copy_attempt', 'download_attempt']
  let send, stopped = false

  function stop() {
    if (stopped) return
    stopped = true
    window['ga-disable-' + id] = true
    // Disallow even unload beacons when the visitor withdraws permission.
    const policy = document.createElement('meta')
    policy.httpEquiv = 'Content-Security-Policy'
    policy.content = "connect-src 'none'; img-src 'none'; script-src 'none'"
    document.head.append(policy)
    try {
      for (const name of ['vea_ga', 'vea_ga_' + id.slice(2)])
        document.cookie = name + '=; Max-Age=0; Path=/; Secure; SameSite=None; Partitioned'
    } catch { /* Browser storage unavailable. */ }
    parent.postMessage('stopped', site)
  }

  function start(path) {
    window.dataLayer = []
    function gtag() { window.dataLayer.push(arguments) }
    gtag('consent', 'default', {analytics_storage: 'granted', ad_storage: 'denied',
      ad_user_data: 'denied', ad_personalization: 'denied', personalization_storage: 'denied'})
    const safe = {page_location: site + path, page_title: pages[path], page_referrer: ''}
    const settings = {...safe, send_page_view: false, allow_google_signals: false,
      allow_ad_personalization_signals: false, ads_data_redaction: true, url_passthrough: false,
      cookie_domain: 'none', cookie_prefix: 'vea', cookie_update: false, cookie_expires: 0,
      cookie_flags: 'SameSite=None;Secure;Partitioned',
      ignore_referrer: true, linker: {domains: [], accept_incoming: false}}
    // Apply the same defaults before SDK initialization to suppress its automatic frame view.
    gtag('set', settings)
    gtag('js', new Date())
    gtag('config', id, settings)
    send = name => gtag('event', name, {...safe, send_to: id})
    send('page_view')
    const tag = document.createElement('script')
    tag.async = true
    tag.referrerPolicy = 'no-referrer'
    tag.src = 'https://www.googletagmanager.com/gtag/js?id=' + id
    document.head.append(tag)
  }

  window.addEventListener('message', e => {
    if (e.origin !== site || e.source !== parent || stopped) return
    if (e.data === 'stop') return stop()
    if (send) {
      if (allowed.includes(e.data)) send(e.data)
      return
    }
    const path = e.data?.page
    if (typeof path === 'string' && Object.hasOwn(pages, path)) start(path)
  })
})()
