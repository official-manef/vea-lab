'use strict';
(function(root){
  const hasOwn = Object.prototype.hasOwnProperty
  const STATE_KEY = 'vea-results-state'
  const ROUTE_NAMES = {
    overview: true,
    rankings: true,
    directory: true,
    board: true,
    model: true,
    compare: true,
    study: true,
    methodology: true,
    changes: true
  }
  const ALLOWED = {
    overview: [],
    rankings: ['test','view'],
    directory: ['q', 'kind'],
    board: ['metric', 'arm', 'condition', 'model', 'effort', 'version', 'sort', 'dir', 'q', 'recipe'],
    model: [],
    compare: ['study', 'models', 'metric', 'version'],
    study: [],
    methodology: [],
    changes: []
  }
  const DANGEROUS = new Set(['__proto__', 'constructor', 'prototype'])
  const LEGACY = Object.assign(Object.create(null), {
    'rona': 'rona',
    'three-files': 'three-files',
    'tool-calls': 'mcp',
    'mcp': 'mcp',
    'guides': 'guides',
    'planner': 'planner',
    'model-study': 'routing',
    'study': 'routing',
    'routing': 'routing'
  })

  function str(v){
    return v === null || v === undefined ? '' : String(v)
  }
  function normId(v){
    return str(v).trim().toLowerCase()
  }
  function hasControl(s){
    return /[\u0000-\u001f\u007f]/.test(s)
  }
  function encodeValue(v){
    return encodeURIComponent(String(v)).replace(/[!'()*]/g, function(c){
      return '%' + c.charCodeAt(0).toString(16).toUpperCase()
    })
  }
  function findMetric(study, value){
    if (!study || !Array.isArray(study.metrics) || !value) return null
    const wanted = str(value).trim().toLowerCase()
    if (!wanted) return null
    for (const m of study.metrics) {
      if (m && m.id !== undefined && m.id !== null && str(m.id).toLowerCase() === wanted) return m
    }
    return null
  }
  function getStudy(data, id){
    if (!data || !data.studies || typeof data.studies !== 'object') return null
    return hasOwn.call(data.studies, id) ? data.studies[id] : null
  }
  function studyExists(data, id){
    if (!data || !data.studies || typeof data.studies !== 'object') return true
    return hasOwn.call(data.studies, id)
  }
  function boardExists(data, id){
    if (id === 'planner') return true
    return studyExists(data, id)
  }
  function modelExists(data, id){
    if (!data || !data.models || typeof data.models !== 'object') return true
    if (!hasOwn.call(data.models, id)) return false
    const entry = data.models[id]
    return !(entry && entry.isModel === false)
  }
  function fallback(message){
    return {
      name: 'overview',
      id: null,
      params: {},
      canonicalHash: '#results',
      error: message || 'That Results link is not available. Showing the overview instead.'
    }
  }
  function okRoute(name, id, params){
    const route = {
      name: name,
      id: name === 'board' || name === 'model' || name === 'study' ? id : null,
      params: params || {}
    }
    const parsed = {
      name: route.name,
      id: route.id,
      params: route.params,
      error: null
    }
    parsed.canonicalHash = buildHash(route)
    return parsed
  }
  function splitList(v){
    if (Array.isArray(v)) return v
    return str(v).split(',')
  }

  function normalizeParam(key, value, data, study){
    let v = str(value).trim()
    if (!v) return undefined
    switch (key) {
      case 'test': return ['v31','v32','time','tokens','checks'].includes(v) ? v : undefined
      case 'view': return v==='chart' ? v : undefined
      case 'arm': {
        const arm = v.toLowerCase()
        if (arm === 'all' || arm === 'both') return undefined
        if (arm === 'plain' || arm === 'guide') return arm
        return undefined
      }
      case 'dir': {
        const dir = v.toLowerCase()
        return dir === 'desc' ? 'desc' : undefined
      }
      case 'condition':
        return v.toLowerCase()
      case 'model':
        return v.toLowerCase()
      case 'effort':
        return v.toLowerCase()
      case 'kind': {
        const kind = v.toLowerCase()
        if (data && data.studies && typeof data.studies === 'object') {
          const kinds = Object.keys(data.studies).map(function(id){
            const s = data.studies[id]
            return s && typeof s === 'object' ? str(s.kind).trim().toLowerCase() : ''
          }).filter(Boolean)
          if (kinds.length && kinds.indexOf(kind) === -1) return undefined
        }
        return kind
      }
      case 'metric': {
        if (study) {
          const found = findMetric(study, v)
          return found ? str(found.id) : undefined
        }
        return v
      }
      case 'sort': {
        const lower = v.toLowerCase()
        if (lower === 'model' || lower === 'condition') return lower
        if (study) {
          const found = findMetric(study, v)
          return found ? str(found.id) : undefined
        }
        return v
      }
      case 'recipe': {
        const recipe = v.toLowerCase()
        if (study && Array.isArray(study.tasks) && study.tasks.length) {
          const known = study.tasks.some(function(t){
            return t && t.id !== undefined && t.id !== null && str(t.id).toLowerCase() === recipe
          })
          return known ? recipe : undefined
        }
        return recipe
      }
      case 'q':
        return v
      case 'version':
        return v
      case 'study':
        return v.toLowerCase()
      case 'models': {
        const tokens = splitList(value).map(function(x){ return str(x).trim().toLowerCase() }).filter(Boolean)
        const uniq = []
        const seen = Object.create(null)
        for (const token of tokens) {
          if (!seen[token]) {
            seen[token] = true
            uniq.push(token)
          }
        }
        let list = uniq
        if (data && data.models && typeof data.models === 'object') {
          list = list.filter(function(m){ return hasOwn.call(data.models, m) })
          if (uniq.length && !list.length) {
            return {error: 'The selected comparison models are not available. Showing the overview instead.'}
          }
        }
        list.sort()
        return list.length ? list.join(',') : undefined
      }
      default:
        return undefined
    }
  }

  function normalizeParams(routeName, raw, data, study){
    const allowed = hasOwn.call(ALLOWED, routeName) ? ALLOWED[routeName] : []
    const collected = {}
    if (raw && typeof raw === 'object') {
      for (const key of allowed) {
        if (DANGEROUS.has(key) || !hasOwn.call(raw, key)) continue
        const value = normalizeParam(key, raw[key], data, study)
        if (value && typeof value === 'object' && value.error) {
          return {params: null, error: value.error}
        }
        if (value !== undefined && value !== null && value !== '') collected[key] = value
      }
    }
    const sorted = {}
    for (const key of Object.keys(collected).sort()) sorted[key] = collected[key]
    return {params: sorted, error: null}
  }

  function parseQuery(queryString){
    const raw = Object.create(null)
    if (!queryString) return {raw: raw, error: null}
    const parts = queryString.split('&')
    for (const part of parts) {
      if (!part) continue
      const eq = part.indexOf('=')
      const rawKey = eq === -1 ? part : part.slice(0, eq)
      const rawVal = eq === -1 ? '' : part.slice(eq + 1)
      let key, val
      try {
        key = decodeURIComponent(rawKey)
        val = decodeURIComponent(rawVal)
      } catch (e) {
        return {raw: null, error: 'This Results link contains an invalid encoding. Showing the overview instead.'}
      }
      if (DANGEROUS.has(key)) continue
      key = key.trim()
      if (!key) continue
      raw[key] = val
    }
    return {raw: raw, error: null}
  }

  function parseHash(hash, data){
    const input = str(hash).trim()
    if (!input || input === '#') return okRoute('overview', null, {})
    const body = input.charAt(0) === '#' ? input.slice(1) : input
    if (body.charAt(0) === '#') return fallback('This Results link is malformed. Showing the overview instead.')
    const qIndex = body.indexOf('?')
    let pathPart = qIndex === -1 ? body : body.slice(0, qIndex)
    const queryPart = qIndex === -1 ? '' : body.slice(qIndex + 1)
    pathPart = pathPart.trim()
    if (pathPart.charAt(0) === '/') return fallback('This Results link is malformed. Showing the overview instead.')
    pathPart = pathPart.replace(/\/+$/, '')
    if (!pathPart) return okRoute('overview', null, {})

    const rawSegs = pathPart.split('/')
    const segs = []
    for (const rs of rawSegs) {
      if (rs === '') return fallback('This Results link is malformed. Showing the overview instead.')
      let dec
      try {
        dec = decodeURIComponent(rs)
      } catch (e) {
        return fallback('This Results link contains an invalid encoding. Showing the overview instead.')
      }
      if (!dec || hasControl(dec)) return fallback('This Results link is malformed. Showing the overview instead.')
      segs.push(dec)
    }
    if (segs[0].trim().toLowerCase() !== 'results') {
      return fallback('That Results route was not found. Showing the overview instead.')
    }
    const q = parseQuery(queryPart)
    if (q.error) return fallback(q.error)

    const rest = segs.slice(1).map(function(seg, i){
      return i === 0 ? seg.trim().toLowerCase() : seg.trim()
    })
    const head = rest.length ? rest[0] : ''
    let rawName = null
    let rawId = null
    if (!rest.length) {
      rawName = 'overview'
    } else if (head === 'all' || head === 'directory') {
      if (rest.length !== 1) return fallback('This Results link is malformed. Showing the overview instead.')
      rawName = 'directory'
    } else if (head === 'overview') {
      if (rest.length !== 1) return fallback('This Results link is malformed. Showing the overview instead.')
      rawName = 'overview'
    } else if (head === 'rankings' || head === 'methodology' || head === 'changes' || head === 'compare') {
      if (rest.length !== 1) return fallback('This Results link is malformed. Showing the overview instead.')
      rawName = head
    } else if (head === 'board') {
      if (rest.length === 1) {
        rawName = 'directory'
      } else if (rest.length === 2) {
        rawName = 'board'
        rawId = normId(rest[1])
      } else {
        return fallback('This Results link is malformed. Showing the overview instead.')
      }
    } else if (rest.length === 1 && hasOwn.call(LEGACY, head)) {
      rawName = 'board'
      rawId = LEGACY[head]
    } else if (head === 'model') {
      if (rest.length !== 2) return fallback('The model profile link is missing a model. Showing the overview instead.')
      rawName = 'model'
      rawId = normId(rest[1])
    } else if (head === 'study') {
      if (rest.length !== 2) return fallback('The evidence sheet link is missing a study. Showing the overview instead.')
      rawName = 'study'
      rawId = normId(rest[1])
    } else {
      return fallback('That Results route was not found. Showing the overview instead.')
    }

    if (rawId !== null && (!rawId || hasControl(rawId))) {
      return fallback('This Results link is malformed. Showing the overview instead.')
    }
    if (rawName === 'board' && !boardExists(data, rawId)) {
      return fallback('That board was not found. Showing the overview instead.')
    }
    if (rawName === 'study' && !studyExists(data, rawId)) {
      return fallback('That study was not found. Showing the overview instead.')
    }
    if (rawName === 'model' && !modelExists(data, rawId)) {
      return fallback('That model profile was not found. Showing the overview instead.')
    }

    const study = rawName === 'board' ? getStudy(data, rawId) : null
    const normalized = normalizeParams(rawName, q.raw, data, study)
    if (normalized.error) return fallback(normalized.error)
    const params = normalized.params
    if (rawName === 'compare' && params.study && data && data.studies && typeof data.studies === 'object' && !hasOwn.call(data.studies, params.study)) {
      return fallback('That study was not found for comparison. Showing the overview instead.')
    }
    return okRoute(rawName, rawId, params)
  }

  function buildHash(routeObj){
    if (!routeObj || typeof routeObj !== 'object') return '#results'
    const name = str(routeObj.name).trim().toLowerCase()
    if (!hasOwn.call(ROUTE_NAMES, name)) return '#results'
    let id = null
    if (name === 'board' || name === 'model' || name === 'study') {
      id = normId(routeObj.id)
      if (!id || hasControl(id)) return '#results'
    }
    const normalized = normalizeParams(name, routeObj.params, null, null)
    if (normalized.error) return '#results'
    const params = normalized.params
    let base
    if (name === 'overview') base = '#results'
    else if (name === 'directory') base = '#results/all'
    else if (name === 'board') base = '#results/board/' + encodeValue(id)
    else if (name === 'model') base = '#results/model/' + encodeValue(id)
    else if (name === 'compare') base = '#results/compare'
    else if (name === 'study') base = '#results/study/' + encodeValue(id)
    else base = '#results/' + name
    const pairs = []
    for (const key of Object.keys(params).sort()) {
      const value = params[key]
      if (value === undefined || value === null || value === '') continue
      pairs.push(encodeValue(key) + '=' + encodeValue(value))
    }
    return pairs.length ? base + '?' + pairs.join('&') : base
  }

  function absoluteUrl(hash){
    let h
    if (hash && typeof hash === 'object') {
      h = buildHash(hash)
    } else {
      h = str(hash).trim()
      if (!h) h = '#results'
      else if (h.charAt(0) !== '#') h = '#' + h
    }
    const loc = root.location
    const href = loc && loc.href ? String(loc.href) : ''
    if (!href) return h
    const base = href.split('#')[0]
    return base + h
  }

  function getSessionStorage(){
    try {
      return root.sessionStorage || null
    } catch (e) {
      return null
    }
  }
  function readState(){
    try {
      const storage = getSessionStorage()
      if (!storage || typeof storage.getItem !== 'function') return null
      const raw = storage.getItem(STATE_KEY)
      if (!raw) return null
      const parsed = JSON.parse(raw)
      return parsed && typeof parsed === 'object' ? parsed : null
    } catch (e) {
      return null
    }
  }
  function saveState(state){
    try {
      const storage = getSessionStorage()
      if (!storage || typeof storage.setItem !== 'function') return false
      storage.setItem(STATE_KEY, JSON.stringify(state === undefined ? null : state))
      return true
    } catch (e) {
      return false
    }
  }

  function resolveNotify(opts){
    if (opts && typeof opts.notify === 'function') return opts.notify
    if (root.VEAR && typeof root.VEAR.notify === 'function') return root.VEAR.notify
    if (typeof root.notify === 'function') return root.notify
    return null
  }
  function callNotify(fn, message){
    if (typeof fn !== 'function') return
    try { fn(message) } catch (e) {}
  }
  function openManual(url, message, notify){
    try {
      const doc = root.document || null
      if (doc && typeof doc.getElementById === 'function') {
        const dialog = doc.getElementById('manual')
        if (dialog) {
          let textarea = null
          if (typeof dialog.querySelector === 'function') textarea = dialog.querySelector('textarea')
          if (!textarea && typeof dialog.getElementsByTagName === 'function') {
            const list = dialog.getElementsByTagName('textarea')
            if (list && list.length) textarea = list[0]
          }
          if (textarea) {
            textarea.value = url
            const isOpen = dialog.open === true || (typeof dialog.hasAttribute === 'function' && dialog.hasAttribute('open'))
            if (!isOpen && typeof dialog.showModal === 'function') {
              try { dialog.showModal() } catch (e) {}
            } else if (!isOpen && typeof dialog.setAttribute === 'function') {
              try { dialog.setAttribute('open', '') } catch (e) {}
            }
            if (typeof textarea.focus === 'function') { try { textarea.focus() } catch (e) {} }
            if (typeof textarea.select === 'function') { try { textarea.select() } catch (e) {} }
            if (typeof textarea.setSelectionRange === 'function') {
              try { textarea.setSelectionRange(0, String(url).length) } catch (e) {}
            }
          }
        }
      }
    } catch (e) {}
    callNotify(notify, message)
    return false
  }
  function copyLink(routeObj, opts){
    opts = opts && typeof opts === 'object' ? opts : {}
    const notify = resolveNotify(opts)
    const url = absoluteUrl(buildHash(routeObj))
    const successMessage = typeof opts.message === 'string' && opts.message ? opts.message : 'Link copied to clipboard'
    const failureMessage = typeof opts.manualMessage === 'string' && opts.manualMessage
      ? opts.manualMessage
      : 'Clipboard access is unavailable. Copy the link from the dialog.'
    const manual = function(){ return openManual(url, failureMessage, notify) }
    const nav = root.navigator
    const clipboard = nav && nav.clipboard
    if (!clipboard || typeof clipboard.writeText !== 'function') {
      return Promise.resolve(manual())
    }
    let written
    try {
      written = clipboard.writeText(url)
    } catch (e) {
      return Promise.resolve(manual())
    }
    return Promise.resolve(written).then(function(){
      callNotify(notify, successMessage)
      return true
    }, manual)
  }

  function normalizeColumns(columns){
    const out = []
    if (!Array.isArray(columns)) return out
    for (const col of columns) {
      if (!col || typeof col !== 'object' || Array.isArray(col)) continue
      const key = str(col.key)
      if (!key || DANGEROUS.has(key)) continue
      const label = col.label === undefined || col.label === null ? key : String(col.label)
      out.push({key: key, label: label})
    }
    return out
  }
  function csvCell(value){
    let cell
    if (value === null || value === undefined) {
      cell = ''
    } else if (typeof value === 'number') {
      cell = Number.isFinite(value) ? String(value) : ''
    } else if (typeof value === 'boolean') {
      cell = value ? 'true' : 'false'
    } else if (typeof value === 'string') {
      cell = value
      if (/^[=+\-@\t\r]/.test(cell)) cell = "'" + cell
    } else {
      let text
      try { text = JSON.stringify(value) } catch (e) { text = String(value) }
      cell = text === undefined ? '' : String(text)
      if (/^[=+\-@\t\r]/.test(cell)) cell = "'" + cell
    }
    return '"' + cell.replace(/"/g, '""') + '"'
  }
  function toCSV(columns, rows){
    const cols = normalizeColumns(columns)
    if (!cols.length) return ''
    const lines = []
    lines.push(cols.map(function(col){
      const header = col.label !== undefined && col.label !== null && String(col.label) !== '' ? col.label : col.key
      return csvCell(header)
    }).join(','))
    const list = Array.isArray(rows) ? rows : []
    for (const row of list) {
      const source = row && typeof row === 'object' ? row : {}
      const cells = cols.map(function(col){
        const value = hasOwn.call(source, col.key) ? source[col.key] : null
        return csvCell(value)
      })
      lines.push(cells.join(','))
    }
    return lines.join('\r\n')
  }
  function pickRow(row, cols){
    const out = {}
    const source = row && typeof row === 'object' ? row : {}
    for (const col of cols) {
      let value = hasOwn.call(source, col.key) ? source[col.key] : null
      if (value === undefined) value = null
      Object.defineProperty(out, col.key, {
        value: value,
        enumerable: true,
        writable: true,
        configurable: true
      })
    }
    return out
  }
  function toJSON(columns, rows){
    let payload
    if (columns && typeof columns === 'object' && !Array.isArray(columns) && rows === undefined) {
      payload = columns
    } else {
      const cols = normalizeColumns(columns)
      const list = Array.isArray(rows) ? rows : []
      payload = {
        columns: cols,
        rows: list.map(function(row){ return pickRow(row, cols) })
      }
    }
    const out = JSON.stringify(payload, null, 2)
    return out === undefined ? 'null' : out
  }
  function sanitizeFilename(name){
    let s = str(name)
    try {
      if (typeof s.normalize === 'function') {
        s = s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
      }
    } catch (e) {}
    s = s.replace(/[^A-Za-z0-9._-]+/g, '-')
    s = s.replace(/-+/g, '-')
    s = s.replace(/\.{2,}/g, '.')
    s = s.replace(/^[.\-]+/, '')
    s = s.replace(/[.\-]+$/, '')
    if (!s) s = 'export'
    if (s.length > 120) {
      const dot = s.lastIndexOf('.')
      const ext = dot > 0 && s.length - dot <= 12 ? s.slice(dot) : ''
      const stem = ext ? s.slice(0, dot) : s
      const truncated = stem.slice(0, 120 - ext.length).replace(/[.\-]+$/, '')
      s = (truncated || 'export') + ext
    }
    const dot = s.indexOf('.')
    const stem = (dot >= 0 ? s.slice(0, dot) : s).toUpperCase()
    if (/^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])$/.test(stem)) s = '_' + s
    if (!s || s === '.') s = 'export'
    return s
  }
  function exportFile(format, filename, columns, rows){
    const fmt = str(format).trim().toLowerCase()
    if (fmt !== 'csv' && fmt !== 'json') return null
    const mime = fmt === 'csv' ? 'text/csv;charset=utf-8' : 'application/json;charset=utf-8'
    const content = fmt === 'csv' ? toCSV(columns, rows) : toJSON(columns, rows)
    let safe = sanitizeFilename(filename)
    const ext = '.' + fmt
    if (safe.toLowerCase().slice(-ext.length) !== ext) safe = sanitizeFilename(safe + ext)
    const result = {filename: safe, mime: mime, content: content}
    const doc = root.document
    if (!doc || typeof doc.createElement !== 'function') return result
    try {
      const BlobCtor = root.Blob || (typeof Blob !== 'undefined' ? Blob : null)
      const URLObj = root.URL || (typeof URL !== 'undefined' ? URL : null)
      if (!BlobCtor || !URLObj || typeof URLObj.createObjectURL !== 'function') return result
      const blob = new BlobCtor([content], {type: mime})
      const url = URLObj.createObjectURL(blob)
      const anchor = doc.createElement('a')
      anchor.href = url
      anchor.download = safe
      anchor.rel = 'noopener'
      if (anchor.style) anchor.style.display = 'none'
      const body = doc.body
      if (body && typeof body.appendChild === 'function') body.appendChild(anchor)
      if (typeof anchor.click === 'function') anchor.click()
      if (anchor.parentNode && typeof anchor.parentNode.removeChild === 'function') {
        anchor.parentNode.removeChild(anchor)
      } else if (body && typeof body.removeChild === 'function' && anchor.parentNode === body) {
        body.removeChild(anchor)
      }
      const revoke = function(){
        try {
          if (URLObj && typeof URLObj.revokeObjectURL === 'function') URLObj.revokeObjectURL(url)
        } catch (e) {}
      }
      const schedule = typeof root.setTimeout === 'function'
        ? root.setTimeout.bind(root)
        : (typeof setTimeout === 'function' ? setTimeout : null)
      if (typeof schedule === 'function') schedule(revoke, 0)
      else if (typeof Promise === 'function') Promise.resolve().then(revoke)
    } catch (e) {}
    return result
  }

  const api = {
    parseHash: parseHash,
    buildHash: buildHash,
    absoluteUrl: absoluteUrl,
    readState: readState,
    saveState: saveState,
    copyLink: copyLink,
    toCSV: toCSV,
    toJSON: toJSON,
    exportFile: exportFile,
    sanitizeFilename: sanitizeFilename
  }

  if (typeof module !== 'undefined' && module.exports) module.exports = api
  root.VEAR = root.VEAR || {}
  root.VEAR.io = api
})(typeof window !== 'undefined' ? window : globalThis)
