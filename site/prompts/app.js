(() => {
  'use strict'
  const all = selector => [...document.querySelectorAll(selector)]
  const at = id => document.getElementById(id)
  const cards = all('.brief')
  const fields = all('[data-field]')
  let language = 'en', field = ''
  try { if (localStorage.getItem('vea-prompt-lang') === 'id') language = 'id' } catch {}
  const press = (buttons, chosen) => buttons.forEach(b => b.setAttribute('aria-pressed', String(b === chosen)))
  function speak(next) {
    language = next
    press(all('.seg button'), all('.seg button').find(b => b.dataset.lang === language))
    all('.brief>p').forEach(p => { p.hidden = p.lang !== language })
  }
  function show() {
    const words = at('query').value.toLowerCase().trim().split(/\s+/)
    let shown = 0
    for (const card of cards) {
      const text = card.textContent.toLowerCase()
      card.hidden = Boolean(field && card.dataset.kind !== field) || !words.every(word => text.includes(word))
      if (!card.hidden) shown++
    }
    at('count').textContent = shown + (shown === 1 ? ' prompt' : ' prompts')
    at('none').hidden = shown > 0
  }
  function choose(name) {
    field = name
    press(fields, fields.find(b => b.dataset.field === name))
    show()
  }
  function open() {
    const key = location.hash.slice(1)
    if (fields.some(b => b.dataset.field && b.dataset.field === key)) return choose(key)
    const card = cards.find(c => c.id === key)
    if (!card) return
    at('query').value = ''
    choose('')
    card.scrollIntoView()
  }
  document.addEventListener('click', async event => {
    const button = event.target.closest('[data-copy]')
    if (!button) return
    const card = button.closest('.brief')
    const brief = card.querySelector('p[lang="' + language + '"]')
    const steps = [...card.querySelectorAll('ol li')].map((li, i) => (i + 1) + '. ' + li.dataset.ids)
    const lead = language === 'id' ? 'Gunakan ID skill VEA berikut secara berurutan jika tersedia. Sebutkan skill yang tidak tersedia.' :
      'Use the following VEA skill IDs in order if available. Flag any missing skills.'
    const text = button.dataset.copy === 'brief' ? brief.textContent : [brief.textContent, lead, ...steps].join('\n')
    let label = 'Copied'
    try { await navigator.clipboard.writeText(text) }
    catch { getSelection().selectAllChildren(brief); label = 'Selected' }
    const before = button.dataset.label ||= button.textContent
    button.textContent = at('said').textContent = label
    setTimeout(() => { button.textContent = before }, 2500)
  })
  all('.seg button').forEach(b => { b.onclick = () => {
    speak(b.dataset.lang)
    try { localStorage.setItem('vea-prompt-lang', language) } catch {}
  } })
  fields.forEach(b => { b.onclick = () => choose(b.dataset.field) })
  at('query').oninput = show
  all('.seg,.finder,.brief .copy').forEach(el => { el.hidden = false })
  speak(language)
  show()
  addEventListener('hashchange', open)
  open()
})()
