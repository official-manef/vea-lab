import assert from 'node:assert/strict'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const io = require('./results_io.js')

let passed = 0
function check(name, fn) {
  fn()
  passed += 1
  console.log('ok - ' + name)
}
async function checkAsync(name, fn) {
  await fn()
  passed += 1
  console.log('ok - ' + name)
}
function setGlobal(name, value) {
  const prev = Object.getOwnPropertyDescriptor(globalThis, name)
  Object.defineProperty(globalThis, name, {
    value,
    writable: true,
    configurable: true,
    enumerable: true
  })
  return function restore() {
    if (prev) Object.defineProperty(globalThis, name, prev)
    else {
      try { delete globalThis[name] } catch (e) {}
    }
  }
}

const data = {
  studies: {
    rona: { id: 'rona', kind: 'pilot', metrics: [{ id: 'time' }, { id: 'volume' }] },
    'three-files': { id: 'three-files', kind: 'pilot', metrics: [{ id: 'points' }] },
    guides: { id: 'guides', kind: 'diagnostic', metrics: [{ id: 'score' }] },
    planner: { id: 'planner', kind: 'replay', metrics: [] },
    mcp: { id: 'mcp', kind: 'replay', metrics: [{ id: 'calls' }, { id: 'bytes' }] },
    routing: {
      id: 'routing',
      kind: 'comparative',
      metrics: [{ id: 'tasksPassed' }, { id: 'promptBytes' }, { id: 'exactMatches' }, { id: 'totalTokens' }]
    }
  },
  models: {
    'deepseek-1214': { key: 'deepseek-1214' },
    'deepseek-1017': { key: 'deepseek-1017' },
    'gemini-4-neon-high': { key: 'gemini-4-neon-high' }
  }
}

function assertFallback(parsed, pattern) {
  assert.deepEqual(Object.keys(parsed).sort(), ['canonicalHash', 'error', 'id', 'name', 'params'])
  assert.equal(parsed.name, 'overview')
  assert.equal(parsed.id, null)
  assert.deepEqual(parsed.params, {})
  assert.equal(parsed.canonicalHash, '#results')
  assert.equal(typeof parsed.error, 'string')
  assert.ok(parsed.error.length > 10)
  if (pattern) assert.match(parsed.error, pattern)
}

function assertRoundtrip(routeObj, rawData, expectedCanonical) {
  const hash = io.buildHash(routeObj)
  if (expectedCanonical !== undefined) assert.equal(hash, expectedCanonical)
  assert.ok(hash.startsWith('#results'))
  const parsed = io.parseHash(hash, rawData)
  assert.equal(parsed.error, null)
  assert.equal(parsed.name, routeObj.name)
  const wantsId = routeObj.name === 'board' || routeObj.name === 'model' || routeObj.name === 'study'
  assert.equal(parsed.id, wantsId ? String(routeObj.id).trim().toLowerCase() : null)
  assert.equal(parsed.canonicalHash, hash)
  assert.deepEqual(Object.keys(parsed.params), Object.keys(parsed.params).slice().sort())
  assert.equal(io.buildHash(parsed), hash)
  return parsed
}

check('UMD exports window.VEAR.io', () => {
  assert.equal(typeof io.parseHash, 'function')
  assert.equal(typeof io.buildHash, 'function')
  assert.equal(globalThis.VEAR.io, io)
})

check('parse/build roundtrip all routes', () => {
  assertRoundtrip({ name: 'overview' }, data, '#results')
  assertRoundtrip({ name: 'directory', params: { q: 'Guide Test', kind: 'PILOT' } }, data,
    '#results/all?kind=pilot&q=Guide%20Test')
  assertRoundtrip({
    name: 'board',
    id: ' RONA ',
    params: {
      metric: 'time',
      arm: 'all',
      condition: 'Plain',
      model: 'DeepSeek-1214',
      effort: 'UNREPORTED',
      version: '3.3.0',
      sort: 'time',
      dir: 'asc',
      q: ' cache read '
    }
  }, data,
    '#results/board/rona?condition=plain&effort=unreported&metric=time&model=deepseek-1214&q=cache%20read&sort=time&version=3.3.0')
  assertRoundtrip({ name: 'board', id: 'rona', params: { arm: 'guide', dir: 'desc' } }, data,
    '#results/board/rona?arm=guide&dir=desc')
  assertRoundtrip({ name: 'board', id: 'planner' }, data, '#results/board/planner')
  assertRoundtrip({ name: 'model', id: ' DeepSeek-1214 ' }, data, '#results/model/deepseek-1214')
  assertRoundtrip({
    name: 'compare',
    params: {
      study: 'RONA',
      models: ['Gemini-4-Neon-High', 'deepseek-1214', 'gemini-4-neon-high'],
      metric: 'time',
      version: '3.3.0'
    }
  }, data,
    '#results/compare?metric=time&models=deepseek-1214%2Cgemini-4-neon-high&study=rona&version=3.3.0')
  assertRoundtrip({ name: 'study', id: 'three-files' }, data, '#results/study/three-files')
  assertRoundtrip({ name: 'methodology' }, data, '#results/methodology')
  assertRoundtrip({ name: 'changes' }, data, '#results/changes')

  const overview = io.parseHash('#results', data)
  assert.deepEqual(overview, {
    name: 'overview',
    id: null,
    params: {},
    canonicalHash: '#results',
    error: null
  })
  assert.equal(io.parseHash('', data).name, 'overview')
  assert.equal(io.parseHash('#', data).canonicalHash, '#results')
  assert.equal(io.parseHash('results/board/rona/', data).name, 'board')
  assert.equal(io.parseHash('#results/all', data).name, 'directory')
  assert.equal(io.parseHash('#results/directory', data).name, 'directory')
  assert.equal(io.parseHash('#results/overview', data).name, 'overview')
})

check('board defaults and validation with data', () => {
  assert.deepEqual(io.parseHash('#results/board/rona?arm=all&dir=asc&metric=time', data), {
    name: 'board',
    id: 'rona',
    params: { metric: 'time' },
    canonicalHash: '#results/board/rona?metric=time',
    error: null
  })
  assert.deepEqual(io.parseHash('#results/board/rona?metric=bogus&foo=bar&arm=wat&dir=up', data), {
    name: 'board',
    id: 'rona',
    params: {},
    canonicalHash: '#results/board/rona',
    error: null
  })
  const routing = io.parseHash('#results/board/routing?metric=TASKSPASSED&sort=TOTALTOKENS', data)
  assert.deepEqual(routing.params, { metric: 'tasksPassed', sort: 'totalTokens' })
  assert.equal(routing.canonicalHash, '#results/board/routing?metric=tasksPassed&sort=totalTokens')
  assert.equal(io.parseHash('#results/board/planner', { studies: { rona: {} }, models: {} }).error, null)
  assert.equal(io.parseHash('#results/board/rona', { studies: { rona: {} }, models: {} }).error, null)
})

check('legacy mappings', () => {
  const cases = [
    ['#results/rona', 'rona', '#results/board/rona'],
    ['#results/three-files', 'three-files', '#results/board/three-files'],
    ['#results/tool-calls', 'mcp', '#results/board/mcp'],
    ['#results/mcp', 'mcp', '#results/board/mcp'],
    ['#results/guides', 'guides', '#results/board/guides'],
    ['#results/planner', 'planner', '#results/board/planner'],
    ['#results/model-study', 'routing', '#results/board/routing'],
    ['#results/study', 'routing', '#results/board/routing'],
    ['#results/routing', 'routing', '#results/board/routing']
  ]
  for (const [hash, id, canonical] of cases) {
    const parsed = io.parseHash(hash, data)
    assert.equal(parsed.error, null, hash)
    assert.equal(parsed.name, 'board', hash)
    assert.equal(parsed.id, id, hash)
    assert.equal(parsed.canonicalHash, canonical, hash)
    assert.deepEqual(parsed.params, {}, hash)
  }
  const board = io.parseHash('#results/board', data)
  assert.equal(board.error, null)
  assert.equal(board.name, 'directory')
  assert.equal(board.canonicalHash, '#results/all')
  const legacyQuery = io.parseHash('#results/rona?arm=all&metric=volume', data)
  assert.equal(legacyQuery.name, 'board')
  assert.deepEqual(legacyQuery.params, { metric: 'volume' })
  assert.equal(legacyQuery.canonicalHash, '#results/board/rona?metric=volume')
})

check('unknown and malformed fallbacks', () => {
  const hashes = [
    '#results/nope',
    '#results/nope/extra',
    '#results/board/nope',
    '#results/board/rona/extra',
    '#results/model',
    '#results/model/nope',
    '#results/study/nope',
    '#results/compare?study=nope',
    '#results/compare?study=rona&models=nope',
    '#results/methodology/extra',
    '#results/changes/extra',
    '#results//rona',
    '#planner'
  ]
  for (const hash of hashes) {
    const parsed = io.parseHash(hash, data)
    assertFallback(parsed)
  }
  assertFallback(io.parseHash('#results/nope'), /not found/i)
  assertFallback(io.parseHash('#results/board/missing', data), /not found/i)
  assertFallback(io.parseHash('#results/compare?study=rona&models=nope', data), /not available/i)
})

check('query injection safety and dangerous keys', () => {
  const qValue = 'a&b=c #d? e%f <img src=x onerror=1> \'"!()*'
  const params = JSON.parse(JSON.stringify({
    q: qValue,
    evil: '1'
  }))
  Object.defineProperty(params, '__proto__', { value: 'polluted', enumerable: true })
  Object.defineProperty(params, 'constructor', { value: 'x', enumerable: true })
  Object.defineProperty(params, 'prototype', { value: 'y', enumerable: true })
  const built = io.buildHash({ name: 'directory', params })
  assert.ok(built.startsWith('#results/all?q='))
  assert.ok(!built.includes('evil'))
  assert.ok(!built.includes('polluted'))
  const valuePart = built.slice('#results/all?q='.length)
  assert.ok(!/[<>"'& =#?()*!]/.test(valuePart), valuePart)
  assert.ok(!/[<>"'!()* ]/.test(built))
  const parsed = io.parseHash(built, data)
  assert.equal(parsed.error, null)
  assert.deepEqual(parsed.params, { q: qValue })
  assert.equal(parsed.canonicalHash, built)
  assert.equal(io.buildHash(parsed), built)
  assert.equal(({}).polluted, undefined)

  const rawQuery = io.parseHash('#results/board/rona?__proto__=polluted&constructor=x&prototype=y&q=ok', data)
  assert.equal(rawQuery.error, null)
  assert.deepEqual(rawQuery.params, { q: 'ok' })
  assert.equal(rawQuery.canonicalHash, '#results/board/rona?q=ok')
  assert.equal(({}).polluted, undefined)

  const withRaw = io.parseHash('#results/board/rona?q=a%26b%3Dc&metric=volume', data)
  assert.deepEqual(withRaw.params, { metric: 'volume', q: 'a&b=c' })
  assert.equal(withRaw.canonicalHash, '#results/board/rona?metric=volume&q=a%26b%3Dc')

  const pathBuilt = io.buildHash({
    name: 'board',
    id: 'rona"><script>alert(1)</script>',
    params: { q: 'x' }
  })
  assert.ok(!/[<>"'()]/.test(pathBuilt), pathBuilt)
  assert.equal(pathBuilt, '#results/board/rona%22%3E%3Cscript%3Ealert%281%29%3C%2Fscript%3E?q=x')
  assert.equal(io.buildHash(io.parseHash(pathBuilt)), pathBuilt)
  assert.equal(io.buildHash({ name: 'unknown' }), '#results')
  assert.equal(io.buildHash(null), '#results')
  assert.equal(io.buildHash({ name: 'board' }), '#results')
  assert.equal(io.buildHash({ name: 'study', id: '' }), '#results')
})

check('invalid percent encoding fallback', () => {
  for (const hash of [
    '#results/board/rona?q=%E0%A4%A',
    '#results/board/%E0%A4%A',
    '#results/board/rona?%ZZ=1',
    '#results/board/rona?q=ok&metric=%'
  ]) {
    assertFallback(io.parseHash(hash, data), /invalid encoding/i)
  }
})

check('compare models dedupe and sort', () => {
  const built = io.buildHash({
    name: 'compare',
    params: {
      study: 'rona',
      models: 'gemini-4-neon-high,deepseek-1017,deepseek-1214,deepseek-1017, gemini-4-neon-high'
    }
  })
  assert.equal(built, '#results/compare?models=deepseek-1017%2Cdeepseek-1214%2Cgemini-4-neon-high&study=rona')
  const parsed = io.parseHash(built, data)
  assert.equal(parsed.error, null)
  assert.deepEqual(parsed.params, {
    models: 'deepseek-1017,deepseek-1214,gemini-4-neon-high',
    study: 'rona'
  })
  assert.equal(parsed.canonicalHash, built)
  assert.deepEqual(Object.keys(parsed.params), ['models', 'study'])

  const withUnknown = io.parseHash('#results/compare?study=rona&models=nope,deepseek-1214,DEEPSEEK-1017,deepseek-1214', data)
  assert.equal(withUnknown.error, null)
  assert.deepEqual(withUnknown.params, {
    models: 'deepseek-1017,deepseek-1214',
    study: 'rona'
  })
  assert.equal(withUnknown.canonicalHash, '#results/compare?models=deepseek-1017%2Cdeepseek-1214&study=rona')
  assertFallback(io.parseHash('#results/compare?study=rona&models=nope,missing', data), /not available/i)
  const noData = io.parseHash('#results/compare?study=rona&models=Zed,alpha,Alpha,beta', null)
  assert.deepEqual(noData.params, { models: 'alpha,beta,zed', study: 'rona' })
  assert.equal(noData.canonicalHash, '#results/compare?models=alpha%2Cbeta%2Czed&study=rona')
})

const columns = [
  { key: 'model', label: 'Model' },
  { key: 'note', label: 'Note' },
  { key: 'number', label: 'Number' },
  { key: 'missing', label: 'Missing' },
  { key: 'flag', label: 'Flag' }
]
const rows = [
  { model: 'DeepSeek', note: '=cmd', number: 32945, missing: null, flag: true, private: 'secret' },
  { model: 'A', note: '+1', number: -2, missing: undefined, flag: false },
  { model: 'B', note: '-2', number: 0 },
  { model: 'C', note: '@x' },
  { model: 'D', note: '\tTAB' },
  { model: 'E', note: '\rCR' },
  { model: 'F', note: 'say "hi", ok\nline2' },
  { model: 'G', note: '', number: '-2' },
  { model: 'H', note: 'comma,value",quoted' }
]

check('CSV formatting, RFC4180 quoting and formula guard', () => {
  const frozenRows = JSON.parse(JSON.stringify(rows, (k, v) => v === undefined ? null : v))
  const csv = io.toCSV(columns, rows)
  const lines = csv.split('\r\n')
  assert.equal(lines.length, rows.length + 1)
  assert.equal(csv.endsWith('\r\n'), false)
  assert.equal(lines[0], '"Model","Note","Number","Missing","Flag"')
  assert.equal(lines[1], '"DeepSeek","\'=cmd","32945","","true"')
  assert.equal(lines[2], '"A","\'+1","-2","","false"')
  assert.equal(lines[3], '"B","\'-2","0","",""')
  assert.equal(lines[4], '"C","\'@x","","",""')
  assert.equal(lines[5], '"D","\'\tTAB","","",""')
  assert.equal(lines[6], '"E","\'\rCR","","",""')
  assert.equal(lines[7], '"F","say ""hi"", ok\nline2","","",""')
  assert.equal(lines[8], '"G","","\'-2","",""')
  assert.equal(lines[9], '"H","comma,value"",quoted","","",""')
  assert.ok(!csv.includes('secret'))
  assert.ok(csv.includes('"\'=cmd"'))
  assert.ok(csv.includes('"\'+1"'))
  assert.ok(csv.includes('"\'@x"'))
  assert.ok(csv.includes('"\'-2"'))
  assert.ok(csv.includes('"-2"'))
  assert.ok(!lines[2].includes('"\'-2"'))
  assert.deepEqual(JSON.parse(JSON.stringify(rows, (k, v) => v === undefined ? null : v)), frozenRows)
  assert.equal(io.toCSV([], rows), '')
  assert.equal(io.toCSV(columns, []), '"Model","Note","Number","Missing","Flag"')
  const headerGuard = io.toCSV([{ key: 'x', label: '=SUM(A1)' }], [{ x: 'ok' }])
  assert.equal(headerGuard, '"\'=SUM(A1)"\r\n"ok"')
})

check('JSON pretty, deterministic and public fields only', () => {
  const json = io.toJSON(columns, rows)
  assert.ok(json.startsWith('{\n  "columns": ['))
  assert.ok(json.includes('\n    {\n      "model": "DeepSeek"'))
  const parsed = JSON.parse(json)
  assert.deepEqual(parsed.columns, columns)
  assert.equal(parsed.rows.length, rows.length)
  assert.deepEqual(parsed.rows[0], {
    model: 'DeepSeek',
    note: '=cmd',
    number: 32945,
    missing: null,
    flag: true
  })
  assert.equal('private' in parsed.rows[0], false)
  assert.equal(parsed.rows[2].missing, null)
  assert.equal(parsed.rows[2].flag, null)
  assert.equal(parsed.rows[8].note, 'comma,value",quoted')
  const shuffled = [{
    flag: true,
    private: 'other',
    missing: null,
    number: 32945,
    note: '=cmd',
    model: 'DeepSeek'
  }]
  assert.equal(io.toJSON(columns, shuffled), io.toJSON(columns, rows.slice(0, 1)))
  assert.equal(io.toJSON(columns, rows), json)
  assert.equal(io.toJSON({ b: 2, a: 1 }), JSON.stringify({ b: 2, a: 1 }, null, 2))
  assert.ok(json.includes('"note": "=cmd"'))
  assert.ok(!json.includes('"\'=cmd"'))
  const dangerousCols = JSON.parse('{"key":"__proto__","label":"Proto"}')
  const safeJson = io.toJSON([dangerousCols, { key: 'ok', label: 'OK' }], [{ ok: 1 }])
  assert.deepEqual(JSON.parse(safeJson), {
    columns: [{ key: 'ok', label: 'OK' }],
    rows: [{ ok: 1 }]
  })
})

check('sanitizeFilename produces safe ASCII', () => {
  const cases = [
    ['../../secret/report.csv', 'secret-report.csv'],
    ['résumé 2026.csv', 'resume-2026.csv'],
    ['   ', 'export'],
    ['../../..', 'export'],
    ['CON.csv', '_CON.csv'],
    ['report', 'report']
  ]
  for (const [input, expected] of cases) {
    assert.equal(io.sanitizeFilename(input), expected)
  }
  for (const input of [
    'C:\\Users\\x\\My Report (final)?.csv',
    'a<b>c:d"e|f?g*h.csv',
    '..\\..\\private\\notes.txt',
    '名字.csv',
    'line\nbreak.csv'
  ]) {
    const safe = io.sanitizeFilename(input)
    assert.match(safe, /^[A-Za-z0-9._-]+$/)
    assert.ok(!safe.includes('..'))
    assert.ok(!/[\\/:*?"<>|\x00-\x1f]/.test(safe))
    assert.ok(safe.length > 0)
  }
  const long = io.sanitizeFilename('a'.repeat(200) + '.csv')
  assert.equal(long.length, 120)
  assert.ok(long.endsWith('.csv'))
  assert.match(long, /^[A-Za-z0-9._-]+$/)
  assert.equal(io.sanitizeFilename(undefined), 'export')
})

check('saveState/readState without sessionStorage and with storage', () => {
  const restoreMissing = setGlobal('sessionStorage', undefined)
  assert.equal(io.readState(), null)
  assert.equal(io.saveState({ scrollY: 10 }), false)
  restoreMissing()

  const store = new Map()
  const storage = {
    getItem(key) { return store.has(key) ? store.get(key) : null },
    setItem(key, value) { store.set(key, String(value)) },
    removeItem(key) { store.delete(key) }
  }
  const restoreStorage = setGlobal('sessionStorage', storage)
  const state = { hash: '#results/board/rona?metric=time', scrollY: 120, focusKey: 'board-table' }
  assert.equal(io.saveState(state), true)
  assert.equal(store.has('vea-results-state'), true)
  assert.deepEqual(io.readState(), state)
  assert.equal(io.saveState(undefined), true)
  assert.equal(io.readState(), null)
  store.set('vea-results-state', '{bad json')
  assert.equal(io.readState(), null)
  store.set('vea-results-state', 'null')
  assert.equal(io.readState(), null)
  const circular = {}
  circular.self = circular
  assert.equal(io.saveState(circular), false)
  restoreStorage()

  const restoreThrowing = setGlobal('sessionStorage', {
    getItem() { throw new Error('blocked') },
    setItem() { throw new Error('blocked') }
  })
  assert.equal(io.readState(), null)
  assert.equal(io.saveState({ scrollY: 1 }), false)
  restoreThrowing()
})

check('absoluteUrl uses current document URL without old hash', () => {
  const restoreLoc = setGlobal('location', { href: 'https://vea.manef.dev/index.html?x=1#results/old' })
  assert.equal(io.absoluteUrl('#results/board/rona?metric=time'),
    'https://vea.manef.dev/index.html?x=1#results/board/rona?metric=time')
  assert.equal(io.absoluteUrl({ name: 'board', id: 'rona', params: { arm: 'all' } }),
    'https://vea.manef.dev/index.html?x=1#results/board/rona')
  restoreLoc()
  const restoreNoLoc = setGlobal('location', undefined)
  assert.equal(io.absoluteUrl('#results/methodology'), '#results/methodology')
  assert.equal(io.absoluteUrl(''), '#results')
  restoreNoLoc()
})

function makeDialog(initiallyOpen) {
  const dialog = {
    open: !!initiallyOpen,
    modalCalls: 0,
    attributes: {},
    showModal() {
      this.modalCalls += 1
      this.open = true
    },
    hasAttribute(name) { return !!this.attributes[name] || (name === 'open' && this.open) },
    setAttribute(name, value) { this.attributes[name] = String(value) },
    querySelector(sel) { return sel === 'textarea' ? this.textarea : null }
  }
  dialog.textarea = {
    value: '',
    focused: false,
    selected: false,
    range: null,
    focus() { this.focused = true },
    select() { this.selected = true },
    setSelectionRange(a, b) { this.range = [a, b] }
  }
  return dialog
}

await checkAsync('copyLink success and clipboard failure fallback', async () => {
  const restoreLoc = setGlobal('location', { href: 'https://vea.manef.dev/index.html?x=1#results/old' })
  const written = []
  const restoreNav = setGlobal('navigator', {
    clipboard: {
      writeText(text) {
        written.push(text)
        return Promise.resolve()
      }
    }
  })
  const notified = []
  const routeObj = { name: 'board', id: 'rona', params: { metric: 'time', arm: 'all', q: 'a b' } }
  const promise = io.copyLink(routeObj, { notify: (m) => notified.push(m) })
  assert.equal(typeof promise.then, 'function')
  assert.equal(await promise, true)
  const expectedUrl = 'https://vea.manef.dev/index.html?x=1#results/board/rona?metric=time&q=a%20b'
  assert.deepEqual(written, [expectedUrl])
  assert.equal(notified.length, 1)
  assert.match(notified[0], /copied/i)
  restoreNav()

  const dialog = makeDialog(false)
  const restoreDoc = setGlobal('document', {
    getElementById(id) { return id === 'manual' ? dialog : null }
  })
  const restoreRejectNav = setGlobal('navigator', {
    clipboard: { writeText() { return Promise.reject(new Error('denied')) } }
  })
  const fallbackNotices = []
  assert.equal(await io.copyLink(routeObj, { notify: (m) => fallbackNotices.push(m) }), false)
  assert.equal(dialog.modalCalls, 1)
  assert.equal(dialog.textarea.value, expectedUrl)
  assert.equal(dialog.textarea.focused, true)
  assert.equal(dialog.textarea.selected, true)
  assert.deepEqual(dialog.textarea.range, [0, expectedUrl.length])
  assert.equal(fallbackNotices.length, 1)
  assert.match(fallbackNotices[0], /clipboard access is unavailable/i)
  restoreRejectNav()

  const restoreMissingClipboard = setGlobal('navigator', {})
  const openDialog = makeDialog(true)
  const restoreDoc2 = setGlobal('document', {
    getElementById(id) { return id === 'manual' ? openDialog : null }
  })
  const notices2 = []
  assert.equal(await io.copyLink(routeObj, { notify: (m) => notices2.push(m) }), false)
  assert.equal(openDialog.modalCalls, 0)
  assert.equal(openDialog.textarea.value, expectedUrl)
  assert.equal(openDialog.textarea.focused, true)
  assert.equal(notices2.length, 1)
  restoreDoc2()
  restoreMissingClipboard()
  restoreDoc()
  restoreLoc()
})

await checkAsync('exportFile CSV/JSON download, async revoke and invalid format', async () => {
  const restoreDoc0 = setGlobal('document', undefined)
  const offline = io.exportFile('csv', 'rona-board', columns, rows)
  assert.equal(offline.filename, 'rona-board.csv')
  assert.equal(offline.mime, 'text/csv;charset=utf-8')
  assert.equal(offline.content, io.toCSV(columns, rows))
  restoreDoc0()

  const created = []
  const revoked = []
  const timers = []
  const appended = []
  const removed = []
  const clicks = []
  const anchor = {
    style: {},
    href: '',
    download: '',
    rel: '',
    parentNode: null,
    click() {
      clicks.push({ href: this.href, download: this.download, rel: this.rel })
    }
  }
  const body = {
    appendChild(el) {
      appended.push(el)
      el.parentNode = body
    },
    removeChild(el) {
      removed.push(el)
      el.parentNode = null
    }
  }
  const doc = {
    body,
    createElement(tag) {
      assert.equal(tag, 'a')
      return anchor
    }
  }
  class FakeBlob {
    constructor(parts, options) {
      this.parts = parts
      this.options = options
    }
  }
  const restoreDoc = setGlobal('document', doc)
  const restoreBlob = setGlobal('Blob', FakeBlob)
  const restoreURL = setGlobal('URL', {
    createObjectURL(blob) {
      created.push(blob)
      return 'blob:test-1'
    },
    revokeObjectURL(url) {
      revoked.push(url)
    }
  })
  const restoreTimeout = setGlobal('setTimeout', (fn, ms) => {
    timers.push({ fn, ms })
    return 1
  })
  const beforeColumns = JSON.stringify(columns)
  const beforeRows = JSON.stringify(rows, (k, v) => v === undefined ? null : v)

  const csvOut = io.exportFile('csv', 'Rona Board (2026)', columns, rows)
  assert.equal(csvOut.filename, 'Rona-Board-2026.csv')
  assert.equal(csvOut.mime, 'text/csv;charset=utf-8')
  assert.equal(csvOut.content, io.toCSV(columns, rows))
  assert.equal(created.length, 1)
  assert.ok(created[0] instanceof FakeBlob)
  assert.deepEqual(created[0].parts, [csvOut.content])
  assert.deepEqual(created[0].options, { type: csvOut.mime })
  assert.deepEqual(clicks, [{ href: 'blob:test-1', download: 'Rona-Board-2026.csv', rel: 'noopener' }])
  assert.equal(appended.length, 1)
  assert.equal(removed.length, 1)
  assert.equal(anchor.parentNode, null)
  assert.equal(timers.length, 1)
  assert.equal(timers[0].ms, 0)
  assert.deepEqual(revoked, [])
  timers[0].fn()
  assert.deepEqual(revoked, ['blob:test-1'])

  const jsonOut = io.exportFile('JSON', 'rona.json', columns, rows)
  assert.equal(jsonOut.filename, 'rona.json')
  assert.equal(jsonOut.mime, 'application/json;charset=utf-8')
  assert.equal(jsonOut.content, io.toJSON(columns, rows))
  assert.equal(timers.length, 2)
  timers[1].fn()
  assert.deepEqual(revoked, ['blob:test-1', 'blob:test-1'])

  assert.equal(io.exportFile('xlsx', 'rona', columns, rows), null)
  assert.equal(io.exportFile('', 'rona', columns, rows), null)
  assert.equal(created.length, 2)
  assert.equal(JSON.stringify(columns), beforeColumns)
  assert.equal(JSON.stringify(rows, (k, v) => v === undefined ? null : v), beforeRows)

  restoreTimeout()
  restoreURL()
  restoreBlob()
  restoreDoc()
})

check('MCP recipe param roundtrip and validation', () => {
  const d = {
    studies: { mcp: { id: 'mcp', kind: 'replay', metrics: [{ id: 'calls' }], tasks: [{ id: 'website' }, { id: 'video' }] } },
    models: {}
  }
  const parsed = io.parseHash('#results/board/mcp?recipe=website', d)
  assert.equal(parsed.error, null)
  assert.equal(parsed.name, 'board')
  assert.equal(parsed.id, 'mcp')
  assert.deepEqual(parsed.params, { recipe: 'website' })
  assert.equal(parsed.canonicalHash, '#results/board/mcp?recipe=website')
  assert.equal(
    io.buildHash({ name: 'board', id: 'mcp', params: { recipe: 'website' } }),
    '#results/board/mcp?recipe=website'
  )
  const parsedUpper = io.parseHash('#results/board/mcp?recipe=WEBSITE', d)
  assert.equal(parsedUpper.params.recipe, 'website')
  assert.equal(parsedUpper.canonicalHash, '#results/board/mcp?recipe=website')
  const unknown = io.parseHash('#results/board/mcp?recipe=not-a-recipe', d)
  assert.equal(unknown.error, null)
  assert.deepEqual(unknown.params, {})
  assert.equal(unknown.canonicalHash, '#results/board/mcp')
})

check('non-model method keys cannot open a model profile', () => {
  const d = {
    studies: { mcp: { id: 'mcp', kind: 'replay', metrics: [] } },
    models: {
      classic: { key: 'classic', modelId: null, isModel: false },
      'deepseek-1214': { key: 'deepseek-1214', modelId: 'ollama-cloud/deepseek-v4.1-flash:1214', isModel: true }
    }
  }
  const fallback = io.parseHash('#results/model/classic', d)
  assertFallback(fallback, /model profile/i)
  const ok = io.parseHash('#results/model/deepseek-1214', d)
  assert.equal(ok.error, null)
  assert.equal(ok.name, 'model')
  assert.equal(ok.id, 'deepseek-1214')
})

console.log('results_io checks passed: ' + passed)
