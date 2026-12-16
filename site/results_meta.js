'use strict';
(function(){
  const V = window.VEAR = window.VEAR || {}
  V.views = V.views || {}

  const MINUS = '\u2212'
  const PUBLIC_HOSTS = { 'vea.manef.dev': true }

  function isObject(value){
    return value !== null && typeof value === 'object' && !Array.isArray(value)
  }
  function text(value){
    return value === null || value === undefined ? '' : String(value)
  }
  function nonEmpty(value){
    const s = text(value).trim()
    return s ? s : null
  }
  function num(value){
    if (value === null || value === undefined || value === '') return null
    const n = typeof value === 'number' ? value : Number(value)
    return Number.isFinite(n) ? n : null
  }
  function esc(ctx, value){
    if (ctx && typeof ctx.esc === 'function') return ctx.esc(value === null || value === undefined ? '' : value)
    return text(value).replace(/[&<>"']/g, function(c){
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
    })
  }
  function fmtNum(ctx, value, precision){
    const n = num(value)
    if (n === null) return 'N/A'
    if (ctx && typeof ctx.fmtNum === 'function') return ctx.fmtNum(n, precision)
    const p = precision === undefined || precision === null ? 0 : Math.max(0, Math.min(6, Number(precision)))
    return n.toLocaleString('en-US', { minimumFractionDigits: p, maximumFractionDigits: p })
  }
  function fmtSigned(ctx, value, precision){
    const n = num(value)
    if (n === null) return 'N/A'
    if (ctx && typeof ctx.fmtSigned === 'function') return ctx.fmtSigned(n, precision)
    const p = precision === undefined || precision === null ? 2 : Math.max(0, Math.min(6, Number(precision)))
    const sign = n < 0 ? MINUS : n > 0 ? '+' : ''
    return sign + Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: p, maximumFractionDigits: p })
  }
  function anchor(ctx, href, label, className){
    const safeHref = text(href)
    const external = /^https?:\/\//i.test(safeHref)
    const cls = className || 'textlink'
    const textLabel = nonEmpty(label) || safeHref
    return '<a class="' + esc(ctx, cls) + '" href="' + esc(ctx, safeHref) + '"' +
      (external ? ' target="_blank" rel="noopener noreferrer"' : '') + '>' +
      esc(ctx, textLabel) + (external ? ' ↗' : '') + '</a>'
  }
  function statusTag(ctx, label, modifier){
    const cls = 'status-tag' + (modifier ? ' ' + modifier : '')
    return '<span class="' + cls + '">' + esc(ctx, label) + '</span>'
  }
  function titleCase(value){
    return text(value).replace(/[-_]+/g, ' ').split(/\s+/).filter(Boolean)
      .map(function(w){ return w.charAt(0).toUpperCase() + w.slice(1) }).join(' ')
  }

  function safePublicUrl(raw){
    const s = text(raw)
    if (!/^https:\/\//i.test(s)) return false
    let u
    try { u = new URL(s) } catch (err) { return false }
    if (u.protocol !== 'https:' || u.username || u.password) return false
    const host = u.hostname.toLowerCase()
    if (host === 'github.com') {
      const path = u.pathname || ''
      return /^\/official-manef\/vea-lab(?:\/|$)/.test(path) || /^\/rahmanef63\/vea(?:\/|$)/.test(path)
    }
    return PUBLIC_HOSTS[host] === true
  }
  function renderSources(ctx, sources){
    if (!Array.isArray(sources) || !sources.length) return '<p class="sub">No public sources listed.</p>'
    const items = sources.filter(isObject).map(function(source){
      const label = nonEmpty(source.label) || nonEmpty(source.url) || 'Source'
      const url = nonEmpty(source.url)
      if (url && safePublicUrl(url)) {
        return '<li>' + anchor(ctx, url, label) + '</li>'
      }
      return '<li>' + esc(ctx, label) + ' <span class="sub">(link omitted: not a safe public HTTPS URL)</span></li>'
    })
    if (!items.length) return '<p class="sub">No public sources listed.</p>'
    return '<ul class="source-list">' + items.join('') + '</ul>'
  }

  function hashFor(ctx, name, id, params){
    if (ctx && ctx.io && typeof ctx.io.buildHash === 'function') {
      try {
        const built = ctx.io.buildHash({ name: name, id: id === undefined ? null : id, params: params || {} })
        if (typeof built === 'string' && built.charAt(0) === '#') return built
      } catch (err) {}
    }
    const segments = {
      overview: '', directory: '/all', board: '/board', study: '/study', compare: '/compare',
      methodology: '/methodology', changes: '/changes', model: '/model'
    }
    let hash = '#results' + (Object.prototype.hasOwnProperty.call(segments, name) ? segments[name] : '/' + encodeURIComponent(text(name)))
    if (id !== undefined && id !== null && id !== '') hash += '/' + encodeURIComponent(text(id))
    const keys = Object.keys(params || {}).filter(function(k){
      return params[k] !== undefined && params[k] !== null && params[k] !== ''
    }).sort()
    if (keys.length) {
      hash += '?' + keys.map(function(k){
        return encodeURIComponent(k) + '=' + encodeURIComponent(text(params[k]))
      }).join('&')
    }
    return hash
  }

  function resolveStudy(data, id){
    if (!isObject(data) || !isObject(data.studies) || id === null || id === undefined || id === '') return null
    const key = text(id)
    return Object.prototype.hasOwnProperty.call(data.studies, key) ? data.studies[key] : null
  }
  function resolveData(ctx){
    return ctx && isObject(ctx.data) ? ctx.data : {}
  }
  function studyTitle(study, fallback){
    return nonEmpty(study && study.title) || nonEmpty(study && study.shortTitle) || nonEmpty(fallback) || 'Study'
  }

  function variantMetaMap(study){
    const map = {}
    const variants = study && Array.isArray(study.variants) ? study.variants : []
    for (const variant of variants) {
      if (variant && variant.id !== undefined && variant.id !== null) map[text(variant.id)] = variant
    }
    return map
  }
  function taskLabelsMap(study){
    const map = {}
    const tasks = study && Array.isArray(study.tasks) ? study.tasks : []
    for (const task of tasks) {
      if (task && task.id !== undefined && task.id !== null) {
        map[text(task.id)] = nonEmpty(task.label) || text(task.id)
      }
    }
    return map
  }
  function conditionText(ctx, study, condition, variant){
    const key = text(condition)
    if (!key) return 'Not reported'
    if (study && text(study.id) === 'guides') {
      if (key === 'none') return 'No guide'
      const m = /^v(\d)(\d)$/i.exec(key)
      if (m) return 'Guide ' + m[1] + '.' + m[2]
    }
    if (variant) {
      const custom = nonEmpty(variant.conditionLabel) || nonEmpty(variant.conditionTitle)
      if (custom) return custom
    }
    if (ctx && ctx.core && typeof ctx.core.conditionLabel === 'function') {
      try {
        const label = nonEmpty(ctx.core.conditionLabel(study, key))
        if (label) return label
      } catch (err) {}
    }
    return titleCase(key)
  }

  function joinRow(study, rawRow, vmap, taskLabels){
    const raw = isObject(rawRow) ? rawRow : {}
    const variant = raw.variantId !== undefined && raw.variantId !== null && vmap[text(raw.variantId)] ? vmap[text(raw.variantId)] : {}
    const variantId = raw.variantId !== undefined && raw.variantId !== null ? raw.variantId : variant.id
    const condition = raw.condition !== undefined ? raw.condition : variant.condition
    const taskId = raw.taskId !== undefined ? raw.taskId : (variant.taskId !== undefined ? variant.taskId : null)
    const taskLabel = nonEmpty(raw.taskLabel) ||
      (taskId !== null && taskId !== undefined && taskLabels[text(taskId)] ? taskLabels[text(taskId)] : null)
    return {
      variantId: variantId,
      modelKey: raw.modelKey !== undefined && raw.modelKey !== null ? raw.modelKey : variant.modelKey,
      modelId: raw.modelId !== undefined && raw.modelId !== null ? raw.modelId : variant.modelId,
      label: nonEmpty(raw.label) || nonEmpty(variant.label) || nonEmpty(raw.modelLabel) || nonEmpty(variant.modelLabel) || nonEmpty(raw.modelKey) || nonEmpty(variant.modelKey) || nonEmpty(variantId) || 'Unnamed',
      modelLabel: nonEmpty(raw.modelLabel) || nonEmpty(variant.modelLabel) || nonEmpty(raw.label) || nonEmpty(variant.label) || nonEmpty(raw.modelKey) || nonEmpty(variant.modelKey) || '',
      family: raw.family !== undefined ? raw.family : variant.family,
      provider: raw.provider !== undefined ? raw.provider : variant.provider,
      runtime: raw.runtime !== undefined ? raw.runtime : variant.runtime,
      effort: raw.effort !== undefined ? raw.effort : (variant.effort !== undefined ? variant.effort : null),
      protocolVersion: raw.protocolVersion !== undefined ? raw.protocolVersion : (variant.protocolVersion !== undefined ? variant.protocolVersion : (variant.version !== undefined ? variant.version : null)),
      condition: condition,
      conditionLabel: nonEmpty(raw.conditionLabel) || nonEmpty(variant.conditionLabel) || nonEmpty(variant.conditionTitle) || '',
      status: nonEmpty(raw.status) || nonEmpty(variant.status) || 'measured',
      statusReason: raw.statusReason !== undefined ? raw.statusReason : variant.statusReason,
      n: raw.n !== undefined ? raw.n : (variant.n !== undefined ? variant.n : null),
      values: isObject(raw.values) ? raw.values : (isObject(variant.values) ? variant.values : {}),
      missingReasons: isObject(raw.missingReasons) ? raw.missingReasons : (isObject(variant.missingReasons) ? variant.missingReasons : {}),
      checksPassed: raw.checksPassed !== undefined ? raw.checksPassed : variant.checksPassed,
      checksTotal: raw.checksTotal !== undefined ? raw.checksTotal : variant.checksTotal,
      taskId: taskId,
      taskLabel: taskLabel,
      notes: raw.notes !== undefined ? raw.notes : variant.notes,
      constraintFailures: Array.isArray(raw.constraintFailures) ? raw.constraintFailures : (Array.isArray(variant.constraintFailures) ? variant.constraintFailures : []),
      invalidCount: num(raw.invalidCount !== undefined ? raw.invalidCount : raw.invalid) || 0
    }
  }

  function rowsFromAggregates(study, variants, vmap, taskLabels){
    const aggregates = Array.isArray(study.aggregates) ? study.aggregates.filter(isObject) : []
    const grouped = {}
    const order = []
    for (const variant of variants) {
      if (!variant || variant.id === undefined || variant.id === null) continue
      const key = text(variant.id)
      grouped[key] = { variant: variant, rows: [] }
      order.push(key)
    }
    for (const agg of aggregates) {
      const key = text(agg.variantId)
      if (!Object.prototype.hasOwnProperty.call(grouped, key)) continue
      grouped[key].rows.push(agg)
    }
    const metricIds = []
    if (Array.isArray(study.metrics)) {
      for (const metric of study.metrics) {
        if (metric && metric.id !== undefined && metric.id !== null) metricIds.push(text(metric.id))
      }
    }
    for (const key of order) {
      for (const agg of grouped[key].rows) {
        if (isObject(agg.values)) {
          for (const metricId of Object.keys(agg.values)) {
            if (metricIds.indexOf(metricId) === -1) metricIds.push(metricId)
          }
        }
      }
    }
    return order.map(function(key){
      const entry = grouped[key]
      const variant = entry.variant
      const list = entry.rows
      const values = {}
      const missingReasons = {}
      for (const metricId of metricIds) {
        let sum = null
        let missing = null
        for (const agg of list) {
          const value = isObject(agg.values) && Object.prototype.hasOwnProperty.call(agg.values, metricId) ? num(agg.values[metricId]) : null
          if (value === null) {
            if (missing === null && isObject(agg.missingReasons) && nonEmpty(agg.missingReasons[metricId])) {
              missing = text(agg.missingReasons[metricId])
            }
          } else {
            sum = sum === null ? value : sum + value
          }
        }
        values[metricId] = sum
        if (sum === null && missing !== null) missingReasons[metricId] = missing
        if (sum === null && missing === null && variant.status === 'not-measured' && nonEmpty(variant.statusReason)) {
          missingReasons[metricId] = text(variant.statusReason)
        }
      }
      let n = null
      for (const agg of list) {
        const an = num(agg.n)
        if (an !== null) n = n === null ? an : n + an
      }
      return joinRow(study, {
        variantId: variant.id, modelKey: variant.modelKey, label: variant.label, modelLabel: variant.modelLabel,
        condition: variant.condition, status: variant.status || 'measured', statusReason: variant.statusReason,
        n: n, values: values, missingReasons: missingReasons
      }, vmap, taskLabels)
    })
  }

  function rowsFromObservations(study, variants, vmap, taskLabels){
    const observations = Array.isArray(study.observations) ? study.observations.filter(isObject) : []
    const grouped = {}
    for (const obs of observations) {
      const key = text(obs.variantId)
      if (!grouped[key]) grouped[key] = []
      grouped[key].push(obs)
    }
    const metrics = Array.isArray(study.metrics) ? study.metrics.filter(isObject) : []
    return variants.filter(function(v){ return v && v.id !== undefined && v.id !== null }).map(function(variant){
      const list = grouped[text(variant.id)] || []
      const values = {}
      const missingReasons = {}
      if (!list.length) {
        for (const metric of metrics) {
          const id = text(metric.id)
          if (!id) continue
          values[id] = null
          missingReasons[id] = nonEmpty(variant.statusReason) || 'not measured'
        }
      } else {
        for (const metric of metrics) {
          const id = text(metric.id)
          if (!id) continue
          let out = null
          let missing = null
          if (id === 'time') {
            const vals = []
            for (const obs of list) {
              const ms = num(obs.elapsedMs)
              if (ms === null) {
                if (missing === null && isObject(obs.missingReasons) && nonEmpty(obs.missingReasons.elapsedMs)) missing = text(obs.missingReasons.elapsedMs)
              } else vals.push(ms / 1000)
            }
            if (vals.length) out = vals.length === 1 ? vals[0] : vals.reduce(function(a, b){ return a + b }, 0) / vals.length
          } else if (id === 'volume') {
            let sum = null
            let count = 0
            for (const obs of list) {
              let volume = num(obs.volume)
              if (volume === null) {
                const providerTotal = num(obs.providerTotal)
                if (providerTotal !== null) {
                  const cacheExtra = num(obs.cacheReadExtra)
                  volume = providerTotal + (cacheExtra === null ? 0 : cacheExtra)
                }
              }
              if (volume === null) {
                if (missing === null && isObject(obs.missingReasons)) {
                  missing = nonEmpty(obs.missingReasons.volume) || nonEmpty(obs.missingReasons.providerTotal)
                }
              } else {
                sum = sum === null ? volume : sum + volume
                count++
              }
            }
            if (count) out = sum
          } else if (id === 'points' || id === 'score') {
            let sum = null
            for (const obs of list) {
              const passed = num(obs.checksPassed)
              if (passed === null) {
                if (missing === null && isObject(obs.missingReasons) && nonEmpty(obs.missingReasons.checksPassed)) {
                  missing = text(obs.missingReasons.checksPassed)
                }
              } else {
                sum = sum === null ? passed : sum + passed
              }
            }
            out = sum
          } else {
            let sum = null
            let count = 0
            for (const obs of list) {
              let value = num(obs[id])
              if (value === null && id === 'checksPassed') value = num(obs.checksPassed)
              if (value === null) {
                if (missing === null && isObject(obs.missingReasons) && nonEmpty(obs.missingReasons[id])) {
                  missing = text(obs.missingReasons[id])
                }
              } else {
                sum = sum === null ? value : sum + value
                count++
              }
            }
            if (count) out = sum
          }
          values[id] = out
          if (out === null) missingReasons[id] = missing || 'not reported publicly'
        }
      }
      let checksPassed = null
      let checksTotal = null
      if (list.length) {
        let passedSum = 0
        let totalSum = 0
        let passedOk = true
        let totalOk = true
        for (const obs of list) {
          const passed = num(obs.checksPassed)
          const total = num(obs.checksTotal)
          if (passed === null) passedOk = false
          else passedSum += passed
          if (total === null) totalOk = false
          else totalSum += total
        }
        if (passedOk) checksPassed = passedSum
        if (totalOk) checksTotal = totalSum
      } else if (variant.checksPassed !== undefined) {
        checksPassed = num(variant.checksPassed)
        checksTotal = num(variant.checksTotal)
      }
      const constraintFailures = []
      let invalidCount = 0
      for (const obs of list) {
        if (Array.isArray(obs.constraintFailures)) {
          for (const failure of obs.constraintFailures) constraintFailures.push(failure)
        }
        const invalid = num(obs.invalidCount !== undefined ? obs.invalidCount : obs.invalid)
        if (invalid !== null) invalidCount += invalid
      }
      return joinRow(study, {
        variantId: variant.id, modelKey: variant.modelKey, label: variant.label, modelLabel: variant.modelLabel,
        condition: variant.condition, status: list.length ? (variant.status || 'measured') : (variant.status || 'not-measured'),
        statusReason: variant.statusReason, n: list.length || null, values: values, missingReasons: missingReasons,
        checksPassed: checksPassed, checksTotal: checksTotal, constraintFailures: constraintFailures, invalidCount: invalidCount
      }, vmap, taskLabels)
    })
  }

  function matrixRows(study, ctx){
    if (!isObject(study)) return []
    const derived = isObject(study.derived) ? study.derived : {}
    const variants = Array.isArray(study.variants) ? study.variants.filter(isObject) : []
    const vmap = variantMetaMap(study)
    const taskLabels = taskLabelsMap(study)
    if (Array.isArray(derived.variantRows) && derived.variantRows.length) {
      if (ctx && ctx.core && typeof ctx.core.filterRows === 'function') {
        try {
          const result = ctx.core.filterRows(study, {})
          if (result && Array.isArray(result.rows) && result.rows.length) {
            return result.rows.map(function(row){ return joinRow(study, row, vmap, taskLabels) })
          }
        } catch (err) {}
      }
      return derived.variantRows.filter(isObject).map(function(row){ return joinRow(study, row, vmap, taskLabels) })
    }
    if (Array.isArray(derived.taskRows) && derived.taskRows.length) {
      return derived.taskRows.filter(isObject).map(function(row){ return joinRow(study, row, vmap, taskLabels) })
    }
    if (Array.isArray(study.aggregates) && study.aggregates.length && variants.length) {
      return rowsFromAggregates(study, variants, vmap, taskLabels)
    }
    if (Array.isArray(study.observations) && study.observations.length && variants.length) {
      return rowsFromObservations(study, variants, vmap, taskLabels)
    }
    if (variants.length) {
      return variants.map(function(variant){ return joinRow(study, {}, vmap, taskLabels) })
    }
    return []
  }

  function computeCaseCounts(study){
    if (!isObject(study)) return null
    const derived = isObject(study.derived) ? study.derived : {}
    const observations = Array.isArray(study.observations) ? study.observations.filter(isObject) : []
    const taskRows = Array.isArray(derived.taskRows) ? derived.taskRows.filter(isObject) : []
    const variantRows = Array.isArray(derived.variantRows) ? derived.variantRows.filter(isObject) : []
    const aggregates = Array.isArray(study.aggregates) ? study.aggregates.filter(isObject) : []
    const summary = isObject(study.summary) ? study.summary : {}
    const summaryCases = Array.isArray(summary.cases) ? summary.cases.filter(isObject) : []
    const vmap = variantMetaMap(study)
    let source = null
    let rows = []
    if (observations.length) {
      source = 'observations'
      rows = observations
    } else if (taskRows.length) {
      source = 'task rows'
      rows = taskRows
    } else if (variantRows.length) {
      source = 'variant rows'
      rows = variantRows
    } else if (aggregates.length) {
      source = 'aggregate rows'
      rows = aggregates
    } else if (summaryCases.length) {
      source = 'planner example cases'
      rows = summaryCases
    }
    function statusOf(row){
      const direct = nonEmpty(row && row.status)
      if (direct) return direct
      const variantId = row && row.variantId !== undefined && row.variantId !== null ? text(row.variantId) : ''
      if (variantId && vmap[variantId] && nonEmpty(vmap[variantId].status)) return text(vmap[variantId].status)
      return 'measured'
    }
    function hasResult(row){
      if (!isObject(row)) return false
      if (statusOf(row) === 'not-measured') return false
      if (source === 'planner example cases') {
        return row.planId !== undefined && row.planId !== null || row.recipeId !== undefined && row.recipeId !== null ||
          num(row.stages) !== null || num(row.skills) !== null
      }
      const passed = num(row.checksPassed)
      if (passed !== null) {
        const total = num(row.checksTotal)
        if (total === null || total > 0) return true
      }
      if (isObject(row.values)) {
        for (const key of Object.keys(row.values)) {
          if (num(row.values[key]) !== null) return true
        }
      }
      if (source === 'observations') {
        if (num(row.elapsedMs) !== null || num(row.volume) !== null || num(row.providerTotal) !== null) return true
      }
      return false
    }
    let valid = 0
    let failed = 0
    for (const row of rows) {
      if (hasResult(row)) valid++
      else failed++
    }
    if (source === 'observations') {
      const seen = {}
      for (const obs of observations) seen[text(obs.variantId)] = true
      const variants = Array.isArray(study.variants) ? study.variants : []
      for (const variant of variants) {
        if (!variant || variant.id === undefined || variant.id === null) continue
        if (text(variant.status) === 'not-measured' && !seen[text(variant.id)]) failed++
      }
    }
    const constraintCodes = []
    let constraintFailures = 0
    const failureRows = observations.length ? observations : (taskRows.length ? taskRows : variantRows)
    for (const row of failureRows) {
      if (Array.isArray(row.constraintFailures) && row.constraintFailures.length) {
        constraintFailures++
        for (const failure of row.constraintFailures) {
          const code = nonEmpty(failure)
          if (code && constraintCodes.indexOf(code) === -1) constraintCodes.push(code)
        }
      }
    }
    let invalidCount = 0
    let hasInvalid = false
    for (const row of failureRows) {
      const inv = num(row.invalidCount !== undefined ? row.invalidCount : row.invalid)
      if (inv !== null) {
        hasInvalid = true
        invalidCount += inv
      }
    }
    const hasRows = rows.length > 0
    return {
      source: source,
      total: hasRows ? rows.length : null,
      valid: hasRows ? valid : null,
      failed: hasRows ? failed : null,
      constraintFailures: constraintFailures,
      constraintCodes: constraintCodes,
      invalidCount: hasInvalid ? invalidCount : null,
      summary: summary,
      hasSummaryCases: summaryCases.length > 0
    }
  }

  function renderCaseCounts(ctx, study){
    const counts = computeCaseCounts(study)
    const summary = counts && counts.summary ? counts.summary : (isObject(study && study.summary) ? study.summary : {})
    const parts = []
    if (counts && counts.total !== null) {
      parts.push('<p><strong>Valid cases:</strong> ' + esc(ctx, fmtNum(ctx, counts.valid, 0)) +
        ' · <strong>Failed / not-measured cases:</strong> ' + esc(ctx, fmtNum(ctx, counts.failed, 0)) +
        ' · <strong>Total rows:</strong> ' + esc(ctx, fmtNum(ctx, counts.total, 0)) + '</p>')
      parts.push('<p class="sub">Counted from ' + esc(ctx, fmtNum(ctx, counts.total, 0)) + ' ' + esc(ctx, counts.source || 'rows') +
        '. A valid case is a measured row with at least one reported result; failed/not-measured cases are marked not-measured or have no reported result. Missing metric values stay N/A and are never counted as zero.</p>')
    } else {
      parts.push('<p><strong>Valid cases:</strong> Not reported · <strong>Failed / not-measured cases:</strong> Not reported</p>')
      parts.push('<p class="sub">No row-level case rows are published for this study; missing is not zero.</p>')
    }
    if (counts && counts.constraintFailures > 0) {
      parts.push('<p><strong>Constraint failures:</strong> ' + esc(ctx, fmtNum(ctx, counts.constraintFailures, 0)) +
        (counts.constraintCodes.length ? ' (' + counts.constraintCodes.map(function(c){ return esc(ctx, c) }).join(', ') + ')' : '') +
        '. Constraint failures are shown separately and are not hidden or treated as zero.</p>')
    }
    if (counts && counts.invalidCount !== null && counts.invalidCount > 0) {
      parts.push('<p><strong>Invalid items reported:</strong> ' + esc(ctx, fmtNum(ctx, counts.invalidCount, 0)) + '</p>')
    }
    if (num(summary.replays) !== null || num(summary.blocked) !== null) {
      const bits = []
      if (num(summary.replays) !== null) bits.push(esc(ctx, fmtNum(ctx, summary.replays, 0)) + ' deterministic replays')
      if (num(summary.examples) !== null) bits.push(esc(ctx, fmtNum(ctx, summary.examples, 0)) + ' example recipes')
      if (num(summary.blocked) !== null) bits.push(esc(ctx, fmtNum(ctx, summary.blocked, 0)) + ' invalid requests blocked')
      if (num(summary.skills) !== null) bits.push(esc(ctx, fmtNum(ctx, summary.skills, 0)) + ' skills')
      parts.push('<p><strong>Planner summary:</strong> ' + bits.join(' · ') + '. Offline deterministic structural checks, not model quality.</p>')
    }
    return '<div class="case-counts">' + parts.join('') + '</div>'
  }

  function directionLabel(direction){
    if (direction === 'lower') return 'lower is better'
    if (direction === 'higher') return 'higher is better'
    if (direction === 'neutral') return 'neutral (not optimized)'
    return nonEmpty(direction) || 'not reported'
  }
  function metricCell(ctx, row, metric){
    const metricId = text(metric.id)
    const value = isObject(row.values) && Object.prototype.hasOwnProperty.call(row.values, metricId) ? num(row.values[metricId]) : null
    if (value === null) {
      const reason = isObject(row.missingReasons) ? nonEmpty(row.missingReasons[metricId]) : null
      return '<td><span class="muted">N/A</span>' + (reason ? '<br><small>' + esc(ctx, reason) + '</small>' : '') + '</td>'
    }
    let valueText = fmtNum(ctx, value, metric.precision)
    const idLower = metricId.toLowerCase()
    const showFraction = idLower === 'points' || idLower === 'score' || idLower === 'taskspassed' || idLower === 'exactmatches' ||
      (metric.deltaMode === 'percentage-points' && num(metric.denominatorValue) !== null)
    if (showFraction) {
      let denominator = num(metric.denominatorValue)
      if ((idLower === 'points' || idLower === 'score') && num(row.checksTotal) !== null) denominator = num(row.checksTotal)
      if (denominator !== null) valueText += ' / ' + fmtNum(ctx, denominator, 0)
    }
    const unit = nonEmpty(metric.unit)
    return '<td>' + esc(ctx, valueText + (unit ? ' ' + unit : '')) + '</td>'
  }
  function renderMatrix(ctx, study){
    const rows = matrixRows(study, ctx)
    let metrics = Array.isArray(study.metrics) ? study.metrics.filter(isObject) : []
    if (!rows.length) {
      if (isObject(study.summary) && Array.isArray(study.summary.cases) && study.summary.cases.length) {
        return renderPlannerCases(ctx, study)
      }
      return '<p class="sub">No row-level results matrix is published for this study. Missing values are reported as N/A, never zero.</p>'
    }
    if (!metrics.length) {
      const seen = {}
      for (const row of rows) {
        if (!isObject(row.values)) continue
        for (const key of Object.keys(row.values)) {
          if (!seen[key]) {
            seen[key] = true
            metrics.push({ id: key, label: key, unit: '', precision: null, direction: null, denominator: null, missing: 'N/A' })
          }
        }
      }
    }
    if (!metrics.length) return '<p class="sub">This study defines no numeric metrics; see the board for structural details.</p>'
    const showTask = rows.some(function(row){ return row.taskId !== null && row.taskId !== undefined && text(row.taskId) !== '' })
    const caption = studyTitle(study) + ' — results matrix by model/approach and condition (units in headers; denominators in notes)'
    const header = '<tr><th scope="col">Model / approach</th><th scope="col">Condition</th>' +
      (showTask ? '<th scope="col">Task</th>' : '') +
      '<th scope="col">n</th>' +
      metrics.map(function(metric){
        const label = nonEmpty(metric.label) || nonEmpty(metric.id) || 'Metric'
        const unit = nonEmpty(metric.unit)
        return '<th scope="col">' + esc(ctx, label) +
          '<br><span class="sub">' + esc(ctx, (unit ? unit + ', ' : '') + directionLabel(metric.direction)) + '</span></th>'
      }).join('') + '</tr>'
    const body = rows.map(function(row){
      const label = nonEmpty(row.label) || nonEmpty(row.modelLabel) || nonEmpty(row.modelKey) || 'Not reported'
      const sub = nonEmpty(row.modelLabel) && nonEmpty(row.modelLabel) !== label ? row.modelLabel : (nonEmpty(row.modelId) || null)
      const cond = study && text(study.id) === 'guides'
        ? conditionText(ctx, study, row.condition, null)
        : (nonEmpty(row.conditionLabel) || conditionText(ctx, study, row.condition, null))
      const runtime = nonEmpty(row.runtime)
      const modelCell = '<th scope="row">' + esc(ctx, label) +
        (sub ? '<br><small>' + esc(ctx, sub) + '</small>' : '') +
        (runtime ? '<br><small>' + esc(ctx, runtime) + '</small>' : '') + '</th>'
      const condCell = '<td>' + esc(ctx, cond) +
        (nonEmpty(row.status) && row.status !== 'measured' ? ' ' + statusTag(ctx, row.status, 'pilot') : '') + '</td>'
      const taskCell = showTask ? '<td>' + esc(ctx, nonEmpty(row.taskLabel) || nonEmpty(row.taskId) || 'Not reported') + '</td>' : ''
      const nCell = '<td>' + esc(ctx, row.n === null || row.n === undefined ? 'N/A' : fmtNum(ctx, row.n, 0)) + '</td>'
      return '<tr>' + modelCell + condCell + taskCell + nCell +
        metrics.map(function(metric){ return metricCell(ctx, row, metric) }).join('') + '</tr>'
    }).join('')
    const notes = metrics.map(function(metric){
      const label = nonEmpty(metric.label) || nonEmpty(metric.id) || 'Metric'
      const id = nonEmpty(metric.id)
      const unit = nonEmpty(metric.unit) || 'not reported'
      const denominator = nonEmpty(metric.denominator) ||
        (num(metric.denominatorValue) !== null ? 'denominator value ' + fmtNum(ctx, metric.denominatorValue, 0) : 'not reported')
      const denomValue = num(metric.denominatorValue) !== null && nonEmpty(metric.denominator) ? ' (value ' + fmtNum(ctx, metric.denominatorValue, 0) + ')' : ''
      const aggregation = nonEmpty(metric.aggregation) || 'not reported'
      const missing = nonEmpty(metric.missing) || 'N/A'
      const comparability = nonEmpty(metric.comparability) || 'not reported'
      return '<li><strong>' + esc(ctx, label) + (id ? ' <code>' + esc(ctx, id) + '</code>' : '') + '</strong> — unit: ' +
        esc(ctx, unit) + '; direction: ' + esc(ctx, directionLabel(metric.direction)) + '; aggregation: ' + esc(ctx, aggregation) +
        '; denominator: ' + esc(ctx, denominator + denomValue) + '; missing policy: ' + esc(ctx, missing) +
        '; comparability: ' + esc(ctx, comparability) + '.</li>'
    }).join('')
    return '<p class="sub">Values are rounded for display only; paired changes are calculated from unrounded values. Missing values are N/A, not zero. Semantic table equivalent to any board chart.</p>' +
      '<div class="table-wrap" role="region" aria-label="' + esc(ctx, caption) + '" tabindex="0">' +
      '<table class="evidence-matrix"><caption>' + esc(ctx, caption) + '</caption>' +
      '<thead>' + header + '</thead><tbody>' + body + '</tbody></table></div>' +
      '<ul class="matrix-notes">' + notes + '</ul>'
  }
  function renderPlannerCases(ctx, study){
    const summary = isObject(study.summary) ? study.summary : {}
    const cases = Array.isArray(summary.cases) ? summary.cases.filter(isObject) : []
    if (!cases.length) return '<p class="sub">No planner example cases are published in this summary.</p>'
    const caption = studyTitle(study) + ' — planner example recipes (offline structural summary)'
    const rows = cases.map(function(item){
      const recipeId = nonEmpty(item.recipeId) || 'Not reported'
      const stages = num(item.stages) === null ? 'N/A' : fmtNum(ctx, item.stages, 0)
      const skills = num(item.skills) === null ? 'N/A' : fmtNum(ctx, item.skills, 0)
      const tokens = num(item.estimatedTokens) === null ? 'N/A' : fmtNum(ctx, item.estimatedTokens, 0)
      const planId = nonEmpty(item.planId) || 'N/A'
      return '<tr><th scope="row">' + esc(ctx, recipeId) + '</th><td>' + esc(ctx, stages) + '</td><td>' + esc(ctx, skills) +
        '</td><td>' + esc(ctx, tokens) + '</td><td><code>' + esc(ctx, planId) + '</code></td></tr>'
    }).join('')
    return '<div class="table-wrap" role="region" aria-label="' + esc(ctx, caption) + '" tabindex="0">' +
      '<table class="evidence-matrix"><caption>' + esc(ctx, caption) + '</caption>' +
      '<thead><tr><th scope="col">Recipe</th><th scope="col">Stages</th><th scope="col">Skills</th>' +
      '<th scope="col">Estimated tokens</th><th scope="col">Plan ID</th></tr></thead><tbody>' + rows + '</tbody></table></div>'
  }

  function renderFollowup(ctx, study){
    const followup = study && isObject(study.followup) ? study.followup : null
    if (!followup) return ''
    const title = nonEmpty(followup.title) || 'Post hoc follow-up'
    const results = Array.isArray(followup.results) ? followup.results.filter(isObject) : []
    const vmap = variantMetaMap(study)
    let html = '<section class="method-section" aria-labelledby="study-followup-h">' +
      '<h2 id="study-followup-h">' + esc(ctx, title) + ' (separate, not merged into primary)</h2>' +
      '<div class="notice">' +
      (followup.postHoc === true ? '<p><strong>Post hoc:</strong> reported separately from primary results.</p>' : '') +
      (followup.mergedIntoPrimary === true ? '<p>Marked as merged into primary by the data source.</p>' : '<p>Not merged into primary n; primary results stand unchanged.</p>') +
      (nonEmpty(followup.note) ? '<p>' + esc(ctx, followup.note) + '</p>' : '') +
      '</div>' +
      (nonEmpty(followup.protocol) ? '<p><strong>Protocol:</strong> ' + esc(ctx, followup.protocol) + '</p>' : '')
    if (results.length) {
      const caption = title + ' — separate follow-up results'
      const dataModels = ctx && ctx.data && isObject(ctx.data.models) ? ctx.data.models : {}
      const rows = results.map(function(result){
        const modelKey = text(result.modelKey)
        const variant = vmap[modelKey] || {}
        const modelEntry = dataModels[modelKey] || {}
        const label = nonEmpty(result.label) || nonEmpty(modelEntry.label) || nonEmpty(modelEntry.modelLabel) || nonEmpty(variant.label) || nonEmpty(modelKey) || 'Not reported'
        const cond = conditionText(ctx, study, result.condition, variant)
        const taskId = nonEmpty(result.taskId)
        const status = nonEmpty(result.status) || 'measured'
        const passed = num(result.checksPassed)
        const total = num(result.checksTotal)
        const checks = passed === null ? 'N/A' : fmtNum(ctx, passed, 0) + (total !== null ? ' / ' + fmtNum(ctx, total, 0) : '')
        const missing = isObject(result.missingReasons) ? Object.keys(result.missingReasons)
          .map(function(k){ return text(result.missingReasons[k]) }).filter(Boolean).join('; ') : ''
        const note = nonEmpty(result.note) || ''
        return '<tr><th scope="row">' + esc(ctx, label) + '</th><td>' + esc(ctx, cond) + '</td><td>' +
          esc(ctx, taskId || 'N/A') + '</td><td>' + esc(ctx, status) +
          (status === 'not-measured' ? ' ' + statusTag(ctx, 'not measured', 'pilot') : '') + '</td><td>' +
          esc(ctx, checks) + (missing ? '<br><small>' + esc(ctx, missing) + '</small>' : '') + '</td><td>' +
          esc(ctx, note) + '</td></tr>'
      }).join('')
      html += '<div class="table-wrap" role="region" aria-label="' + esc(ctx, caption) + '" tabindex="0">' +
        '<table class="evidence-matrix"><caption>' + esc(ctx, caption) + '</caption>' +
        '<thead><tr><th scope="col">Model</th><th scope="col">Condition</th><th scope="col">Task</th>' +
        '<th scope="col">Status</th><th scope="col">Checks</th><th scope="col">Note</th></tr></thead><tbody>' +
        rows + '</tbody></table></div>'
    }
    html += '</section>'
    return html
  }

  function renderStudy(ctx, study, routeId){
    const data = resolveData(ctx)
    const studyId = nonEmpty(study.id) || nonEmpty(routeId) || ''
    const title = studyTitle(study, studyId)
    const kind = nonEmpty(study.kind) || 'Unclassified'
    const validity = isObject(study.validity) ? study.validity : {}
    const validityLabel = nonEmpty(validity.label) || 'Unclassified'
    const validityPassed = validity.passed === true
    const requires = Array.isArray(validity.requires) ? validity.requires.map(function(r){ return nonEmpty(r) }).filter(Boolean) : []
    const access = isObject(study.access) ? study.access : {}
    const rawAccess = nonEmpty(access.raw) || 'not reported'
    const accessLevel = nonEmpty(access.level) || 'not reported'
    const rawRestricted = rawAccess.toLowerCase() === 'restricted'
    const measuredAt = nonEmpty(study.measuredAt)
    const publishedAt = nonEmpty(study.publishedAt)
    const recipeIds = Array.isArray(study.recipeIds) ? study.recipeIds.map(function(r){ return nonEmpty(r) }).filter(Boolean) : []
    const recipeVersions = []
    const variantList = Array.isArray(study.variants) ? study.variants : []
    for (const variant of variantList) {
      const version = variant && nonEmpty(variant.recipeVersion)
      if (version && recipeVersions.indexOf(version) === -1) recipeVersions.push(version)
    }
    const question = nonEmpty(study.question)
    const summary = nonEmpty(study.summary)
    const protocol = nonEmpty(study.protocol)
    const unit = nonEmpty(study.unit)
    const notes = Array.isArray(study.notes) ? study.notes.map(function(n){ return nonEmpty(n) }).filter(Boolean) : []
    const limits = Array.isArray(study.limits) ? study.limits.map(function(l){ return nonEmpty(l) }).filter(Boolean) : []
    const boardHash = hashFor(ctx, 'board', studyId, {})
    const methodologyHash = hashFor(ctx, 'methodology', null, {})
    const changesHash = hashFor(ctx, 'changes', null, {})
    const directoryHash = hashFor(ctx, 'directory', null, {})
    let compatible = []
    if (ctx && ctx.core && typeof ctx.core.compatibleModels === 'function') {
      try {
        const raw = ctx.core.compatibleModels(study)
        if (Array.isArray(raw)) {
          const seen = {}
          compatible = raw.filter(function(key){
            const k = nonEmpty(key)
            if (!k || seen[k]) return false
            seen[k] = true
            return true
          }).sort()
        }
      } catch (err) {}
    }
    const compareHash = compatible.length >= 2
      ? hashFor(ctx, 'compare', null, { study: studyId, models: compatible.slice(0, 4).join(',') })
      : null
    const validityNotice = validity.passed === false
      ? '<div class="notice notice-warn" role="note">' +
        '<p><strong>Pilot warning:</strong> ' + esc(ctx, validityLabel) + ' — validity requirements are not yet met.</p>' +
        (requires.length ? '<p><strong>Requires:</strong> ' + requires.map(function(r){ return esc(ctx, r) }).join('; ') + '</p>' : '') +
        (nonEmpty(validity.note) ? '<p>' + esc(ctx, validity.note) + '</p>' : '') +
        '</div>'
      : validity.passed === true
        ? '<div class="notice" role="note"><p><strong>Validity passed:</strong> ' + esc(ctx, validityLabel) +
          (nonEmpty(validity.note) ? ' — ' + esc(ctx, validity.note) : '') + '</p></div>'
        : '<div class="notice" role="note"><p>Validity is not reported for this study.</p></div>'
    const metaRows = [
      ['Kind', statusTag(ctx, kind, '')],
      ['Status', esc(ctx, validity.passed === false ? 'Pilot — validity requirements not met' : validity.passed === true ? 'Validity requirements met' : 'Validity not reported')],
      ['Validity', statusTag(ctx, validityLabel + (validityPassed ? ' · validity passed' : validity.passed === false ? ' · validity requirements not met' : ' · not reported'), validityPassed ? 'public' : validity.passed === false ? 'pilot' : '')],
      ['Measured date', measuredAt ? esc(ctx, measuredAt) : 'Measured date not verified'],
      ['Published date', publishedAt ? esc(ctx, publishedAt) : 'Not reported'],
      ['VEA version', esc(ctx, nonEmpty(study.veaVersion) || 'Not reported')],
      ['Guide version', esc(ctx, nonEmpty(study.guideVersion) || 'Not reported')],
      ['Rubric version', esc(ctx, nonEmpty(study.rubricVersion) || 'Not reported')],
      ['Recipes', recipeIds.length ? recipeIds.map(function(r){ return esc(ctx, r) }).join(', ') : 'None listed'],
      ['Recipe versions', recipeVersions.length ? recipeVersions.map(function(v){ return esc(ctx, v) }).join(', ') : 'Not reported'],
      ['Protocol', esc(ctx, protocol || 'Not reported')],
      ['Unit / statistical unit', esc(ctx, unit || 'Not reported')]
    ].map(function(pair){
      return '<div><dt>' + esc(ctx, pair[0]) + '</dt><dd>' + pair[1] + '</dd></div>'
    }).join('')
    const links = [
      '<a class="outline" href="' + esc(ctx, boardHash) + '">Open board</a>',
      compareHash ? '<a class="outline" href="' + esc(ctx, compareHash) + '">Compare models</a>' : '',
      '<a class="outline" href="' + esc(ctx, methodologyHash) + '">Methodology</a>',
      '<a class="outline" href="' + esc(ctx, changesHash) + '">Changes</a>',
      '<a class="textlink" href="' + esc(ctx, directoryHash) + '">All studies</a>'
    ].filter(Boolean).join('')
    const accessBlock = '<div class="limited-access">' +
      '<p>' + (rawRestricted ? statusTag(ctx, 'raw restricted', 'restricted') : statusTag(ctx, rawAccess, 'restricted')) +
      ' ' + statusTag(ctx, 'access: ' + accessLevel, accessLevel === 'public-summary' ? 'public' : '') + '</p>' +
      ((rawRestricted || accessLevel === 'public-summary') ? '<p>Only summary results are public.</p>' : '') +
      (nonEmpty(access.note) ? '<p>' + esc(ctx, access.note) + '</p>' : '') +
      '<p class="sub">Raw material: ' + esc(ctx, rawAccess) + '. Access level: ' + esc(ctx, accessLevel) + '.</p>' +
      '</div>'
    const sourcesBlock = renderSources(ctx, study.sources)
    const limitsBlock = limits.length
      ? '<ul>' + limits.map(function(item){ return '<li>' + esc(ctx, item) + '</li>' }).join('') + '</ul>'
      : '<p class="sub">No limits listed in the public data.</p>'
    const notesBlock = notes.length
      ? '<section class="method-section" aria-labelledby="study-notes-h"><h2 id="study-notes-h">Notes</h2><ul>' +
        notes.map(function(item){ return '<li>' + esc(ctx, item) + '</li>' }).join('') + '</ul></section>'
      : ''
    return '<article class="study-sheet">' +
      '<div class="intro"><div>' +
      '<p class="kicker">Evidence sheet · ' + esc(ctx, kind) + ' · <code>' + esc(ctx, studyId) + '</code></p>' +
      '<h1>' + esc(ctx, title) + '</h1>' +
      (question ? '<p class="sub">' + esc(ctx, question) + '</p>' : '') +
      '</div><div class="buttons">' + links + '</div></div>' +
      validityNotice +
      '<section class="method-section" aria-labelledby="study-summary-h">' +
      '<h2 id="study-summary-h">Question and summary</h2>' +
      '<p><strong>Question:</strong> ' + esc(ctx, question || 'Not reported') + '</p>' +
      '<p><strong>Summary:</strong> ' + esc(ctx, summary || 'Not reported') + '</p>' +
      '</section>' +
      '<section class="method-section" aria-labelledby="study-details-h">' +
      '<h2 id="study-details-h">Study details</h2>' +
      '<dl class="study-meta">' + metaRows + '</dl>' +
      '</section>' +
      '<section class="method-section" aria-labelledby="study-cases-h">' +
      '<h2 id="study-cases-h">Valid and failed cases</h2>' +
      renderCaseCounts(ctx, study) +
      '</section>' +
      '<section class="method-section" aria-labelledby="study-matrix-h">' +
      '<h2 id="study-matrix-h">Results matrix</h2>' +
      renderMatrix(ctx, study) +
      '</section>' +
      renderFollowup(ctx, study) +
      '<section class="method-section" aria-labelledby="study-sources-h">' +
      '<h2 id="study-sources-h">Sources</h2>' + sourcesBlock + '</section>' +
      '<section class="method-section" aria-labelledby="study-limits-h">' +
      '<h2 id="study-limits-h">Limits</h2>' + limitsBlock + '</section>' +
      notesBlock +
      '<section class="method-section" aria-labelledby="study-access-h">' +
      '<h2 id="study-access-h">Access</h2>' + accessBlock + '</section>' +
      '</article>'
  }

  V.views.study = function(host, ctx){
    if (!host) return
    ctx = ctx || {}
    const routeId = ctx.route && (ctx.route.id !== undefined && ctx.route.id !== null
      ? ctx.route.id
      : (isObject(ctx.route.params) ? ctx.route.params.study : null))
    const data = resolveData(ctx)
    const study = resolveStudy(data, routeId)
    if (!study) {
      const directoryHash = '#results/all'
      const displayId = nonEmpty(routeId) || 'unknown'
      host.innerHTML = '<div class="study-sheet"><div class="empty-state">' +
        '<p class="kicker">Evidence sheet</p>' +
        '<h1>Study not found</h1>' +
        '<p>No evidence sheet exists for <code>' + esc(ctx, displayId) + '</code>.</p>' +
        '<p>' + anchor(ctx, directoryHash, 'Browse all studies') + '</p>' +
        '</div></div>'
      return
    }
    host.innerHTML = renderStudy(ctx, study, routeId)
  }

  function metricDefinitions(ctx, data){
    const core = ctx && ctx.core ? ctx.core : {}
    let ids = []
    if (typeof core.studyIds === 'function') {
      try { ids = core.studyIds(data) } catch (err) { ids = [] }
    }
    if (!ids.length && Array.isArray(data.studyOrder)) ids = data.studyOrder.slice()
    if (!ids.length && isObject(data.studies)) ids = Object.keys(data.studies)
    let html = ''
    for (const id of ids) {
      const study = resolveStudy(data, id)
      if (!study) continue
      const title = studyTitle(study, id)
      const metrics = Array.isArray(study.metrics) ? study.metrics.filter(isObject) : []
      html += '<h3>' + esc(ctx, title) + ' <code>' + esc(ctx, id) + '</code></h3>'
      if (!metrics.length) {
        if (text(study.id) === 'planner' || text(id) === 'planner' || isObject(study.summary)) {
          html += plannerDefinitions(ctx, study)
        } else {
          html += '<p class="sub">No numeric metric is defined for this study.</p>'
        }
        continue
      }
      const rows = metrics.map(function(metric){
        const metricId = nonEmpty(metric.id) || ''
        let label = nonEmpty(metric.label) || metricId || 'Metric'
        const idLower = metricId.toLowerCase()
        if (idLower === 'volume') label = 'Volume including cache (tokens) — ' + label
        else if (idLower === 'score' && (text(study.id) === 'guides' || num(metric.denominatorValue) === 48)) {
          label = 'Guide score / 48 — ' + label
        } else if (idLower === 'points') label = 'Points / checks — ' + label
        else if (idLower === 'taskspassed') label = 'Tasks passed — ' + label
        else if (idLower === 'exactmatches') label = 'Exact matches — ' + label
        const unit = nonEmpty(metric.unit) || 'not reported'
        const direction = directionLabel(metric.direction)
        const aggregation = nonEmpty(metric.aggregation) || 'not reported'
        let denominator = nonEmpty(metric.denominator) || 'not reported'
        if (num(metric.denominatorValue) !== null) {
          denominator += ' (denominator value ' + fmtNum(ctx, metric.denominatorValue, 0) + ')'
        }
        const missing = nonEmpty(metric.missing) || 'N/A'
        const comparability = nonEmpty(metric.comparability) || 'not reported'
        return '<tr><th scope="row">' + esc(ctx, label) + (metricId ? ' <code>' + esc(ctx, metricId) + '</code>' : '') +
          '</th><td>' + esc(ctx, unit) + '</td><td>' + esc(ctx, direction) + '</td><td>' + esc(ctx, aggregation) +
          '</td><td>' + esc(ctx, denominator) + '</td><td>' + esc(ctx, missing) + '</td><td>' + esc(ctx, comparability) + '</td></tr>'
      }).join('')
      html += '<div class="table-wrap" role="region" aria-label="' + esc(ctx, 'Metric definitions for ' + title) + '" tabindex="0">' +
        '<table class="evidence-matrix"><caption>' + esc(ctx, 'Metric definitions — ' + title) + '</caption>' +
        '<thead><tr><th scope="col">Metric</th><th scope="col">Unit</th><th scope="col">Direction</th>' +
        '<th scope="col">Aggregation</th><th scope="col">Denominator</th><th scope="col">Missing policy</th>' +
        '<th scope="col">Comparability</th></tr></thead><tbody>' + rows + '</tbody></table></div>'
    }
    return html
  }
  function plannerDefinitions(ctx, study){
    const summary = isObject(study.summary) ? study.summary : {}
    const replays = num(summary.replays)
    const blocked = num(summary.blocked)
    const examples = num(summary.examples)
    const skills = num(summary.skills)
    const version = nonEmpty(summary.version) || nonEmpty(study.veaVersion) || 'reported'
    const aggregationBits = []
    if (replays !== null) aggregationBits.push(fmtNum(ctx, replays, 0) + ' replays')
    if (examples !== null) aggregationBits.push(fmtNum(ctx, examples, 0) + ' example recipes × 10')
    if (blocked !== null) aggregationBits.push(fmtNum(ctx, blocked, 0) + ' invalid requests blocked')
    if (skills !== null) aggregationBits.push(fmtNum(ctx, skills, 0) + ' workflow skills resolved')
    const aggregation = aggregationBits.length ? aggregationBits.join('; ') : 'Not reported'
    const denominator = (examples !== null ? fmtNum(ctx, examples, 0) + ' example recipes × 10 reruns' : 'Not reported') +
      (blocked !== null ? '; ' + fmtNum(ctx, blocked, 0) + ' invalid request fixtures' : '') +
      (skills !== null ? '; ' + fmtNum(ctx, skills, 0) + ' workflow IDs' : '')
    const comparability = 'Pinned VEA ' + version + ' graph / pinned core checkout; offline deterministic structural checks only, not model quality, plan quality, provider cost or user outcomes'
    const row = '<tr><th scope="row">Planner replays / blocked <code>replays</code> <code>blocked</code></th>' +
      '<td>replays; invalid requests</td><td>Deterministic equality; all invalid requests blocked (not a ranking)</td>' +
      '<td>' + esc(ctx, aggregation) + '</td><td>' + esc(ctx, denominator) + '</td><td>N/A</td>' +
      '<td>' + esc(ctx, comparability) + '</td></tr>'
    return '<div class="table-wrap" role="region" aria-label="' + esc(ctx, 'Planner replay definitions') + '" tabindex="0">' +
      '<table class="evidence-matrix"><caption>Planner replay and blocked-request definitions — ' + esc(ctx, studyTitle(study, 'planner')) + '</caption>' +
      '<thead><tr><th scope="col">Metric</th><th scope="col">Unit</th><th scope="col">Direction</th>' +
      '<th scope="col">Aggregation</th><th scope="col">Denominator</th><th scope="col">Missing policy</th>' +
      '<th scope="col">Comparability</th></tr></thead><tbody>' + row + '</tbody></table></div>'
  }
  function renderStudyLinks(ctx, data){
    const core = ctx && ctx.core ? ctx.core : {}
    let ids = []
    if (typeof core.studyIds === 'function') {
      try { ids = core.studyIds(data) } catch (err) { ids = [] }
    }
    if (!ids.length && Array.isArray(data.studyOrder)) ids = data.studyOrder.slice()
    if (!ids.length && isObject(data.studies)) ids = Object.keys(data.studies)
    const items = ids.map(function(id){
      const study = resolveStudy(data, id)
      if (!study) return ''
      const title = studyTitle(study, id)
      return '<li>' + anchor(ctx, hashFor(ctx, 'study', id, {}), title + ' evidence sheet') +
        ' · ' + anchor(ctx, hashFor(ctx, 'board', id, {}), title + ' board') + '</li>'
    }).filter(Boolean)
    return '<ul class="study-links">' + items.join('') +
      '<li>' + anchor(ctx, hashFor(ctx, 'changes', null, {}), 'Changes and version history') + '</li></ul>'
  }

  function renderMethodology(ctx){
    const data = resolveData(ctx)
    const overviewHash = hashFor(ctx, 'overview', null, {})
    const changesHash = hashFor(ctx, 'changes', null, {})
    const directoryHash = hashFor(ctx, 'directory', null, {})
    const studies = isObject(data.studies) ? data.studies : {}
    const studyOrder = Array.isArray(data.studyOrder) ? data.studyOrder.slice() : Object.keys(studies)
    const pilotStudies = []
    for (const id of studyOrder) {
      const study = resolveStudy(data, id)
      if (!study) continue
      const validity = isObject(study.validity) ? study.validity : {}
      if (validity.passed === false) {
        pilotStudies.push(studyTitle(study, id) + ' (' + (nonEmpty(validity.label) || 'unclassified') + ')')
      }
    }
    const unitRows = studyOrder.map(function(id){
      const study = resolveStudy(data, id)
      if (!study) return ''
      return '<tr><th scope="row">' + esc(ctx, studyTitle(study, id)) + '</th><td>' +
        esc(ctx, nonEmpty(study.unit) || 'Not reported') + '</td><td>' +
        esc(ctx, nonEmpty(study.kind) || 'Not reported') + '</td></tr>'
    }).filter(Boolean).join('')
    const unitTable = unitRows
      ? '<div class="table-wrap" role="region" aria-label="Statistical unit by study" tabindex="0">' +
        '<table class="evidence-matrix"><caption>Statistical unit by study (from site/evidence)</caption>' +
        '<thead><tr><th scope="col">Study</th><th scope="col">Unit / aggregation</th><th scope="col">Kind</th></tr></thead>' +
        '<tbody>' + unitRows + '</tbody></table></div>'
      : ''
    const pilotNote = pilotStudies.length
      ? '<p class="sub">Studies with validity requirements not met (Pilot warning): ' + pilotStudies.map(function(s){ return esc(ctx, s) }).join('; ') + '.</p>'
      : ''
    return '<div class="methodology">' +
      '<div class="intro"><div><p class="kicker">Results · Methodology</p><h1>Methodology</h1>' +
      '<p class="sub">Metric definitions, worked calculations, statistical limits, failure handling and recommendation rules across all VEA Lab studies.</p>' +
      '</div><div class="buttons">' +
      '<a class="outline" href="' + esc(ctx, overviewHash) + '">Overview</a>' +
      '<a class="outline" href="' + esc(ctx, directoryHash) + '">All studies</a>' +
      '<a class="outline" href="' + esc(ctx, changesHash) + '">Changes</a>' +
      '</div></div>' +

      '<section class="method-section" aria-labelledby="metric-definitions-h">' +
      '<h2 id="metric-definitions-h">Metric definitions</h2>' +
      '<p>Every metric used across studies is defined with its unit, direction, aggregation, denominator, missing policy and comparability. Missing values are N/A, never zero; lower/higher direction is shown so a decrease is not assumed to be good.</p>' +
      metricDefinitions(ctx, data) +
      '</section>' +

      '<section class="method-section" aria-labelledby="worked-examples-h">' +
      '<h2 id="worked-examples-h">Worked examples</h2>' +
      '<div class="calc-example"><h3>RONA time change (relative percent)</h3>' +
      '<p><code>100*(82.674' + MINUS + '108.284)/108.284 = ' + MINUS + '23.7%</code></p>' +
      '<p>DeepSeek 1214 took 108.284 s plain and 82.674 s with the VEA website guide. Negative means less time (lower is better). The change is calculated from unrounded values before display rounding.</p></div>' +
      '<div class="calc-example"><h3>RONA volume change including cache (relative percent)</h3>' +
      '<p><code>100*(30,829' + MINUS + '32,945)/32,945 = ' + MINUS + '6.4%</code></p>' +
      '<p>DeepSeek 1214 used 32,945 tokens plain and 30,829 tokens with VEA. Volume includes the API total plus separately reported cache reads, counted once.</p>' +
      '<p>Gemini 4 Neon High with VEA reported 20,631 provider tokens plus 17,185 cache reads: <code>20,631 + 17,185 = 37,816</code> (also written 20,631+17,185=37,816). Cache reads are included once, not double counted; plain 35,179 to guided 37,816 is +7.5%.</p></div>' +
      '<div class="calc-example"><h3>Three files checks (percentage points, not relative percent)</h3>' +
      '<p><code>11/15 → 14/15 = +3 checks or +20 percentage points (not +20% relative)</code></p>' +
      '<p>DeepSeek 1017 moved from 11/15 to 14/15 checks. Absolute change is 14 ' + MINUS + ' 11 = +3 checks. Percentage points are 100*(14' + MINUS + '11)/15 = +20 pp. This is not +20% relative; a relative change of 3/11 is +27.3% and is misleading for a bounded checklist score.</p></div>' +
      '<div class="calc-example"><h3>Zero baseline, missing values and ties</h3>' +
      '<p><code>baseline 0 → guided 5: relative change = N/A (not Infinity)</code></p>' +
      '<p><code>missing baseline → guided 5: N/A</code></p>' +
      '<p>Division by a zero baseline is undefined, so relative change is N/A, never Infinity. A missing value stays N/A and is never converted to zero. A tie (delta 0) is neither a win nor a regression, so ties declare no winner.</p></div>' +
      '</section>' +

      '<section class="method-section" aria-labelledby="units-h">' +
      '<h2 id="units-h">Statistical unit, sample selection and Pilot label</h2>' +
      '<p><strong>Statistical unit:</strong> each study defines its own observation unit and aggregation; the table below is derived from the evidence data.</p>' +
      unitTable +
      '<p><strong>Sample selection:</strong> published public summaries only; no synthetic observations are invented from aggregates. RONA and Three files have one run per condition (n=1) per model; Guides has one primary run per model × condition; MCP and Routing are published arm/recipe aggregates; Planner is an offline deterministic structural replay. Raw pages, raw model outputs, logs and answer strings are not included.</p>' +
      '<p><strong>One run per condition and Pilot label:</strong> where validity.passed is false, the study carries a Pilot warning and results are descriptive only. No confidence intervals, repeat variance or consistent improvement claim is available when n=1 per condition.</p>' +
      pilotNote +
      '</section>' +

      '<section class="method-section" aria-labelledby="failure-handling-h">' +
      '<h2 id="failure-handling-h">Failure handling</h2>' +
      '<ul>' +
      '<li><strong>Initial CLI failures are separated:</strong> in Three files, the first six DeepSeek guide CLI invocations failed before inference because the leading front matter delimiter was parsed as a CLI option. They were re-run after baselines using the end-of-options delimiter and only missing rows were filled; no malformed model output was replaced. The failed invocations are not counted as model failures, successes or extra observations.</li>' +
      '<li><strong>Transport failures are not valid answers:</strong> in the Three files guard follow-up, DeepSeek 1017 returned INVALID_TOOL with no usable document; this is a transport failure and is shown as N/A (not-measured), not scored as a valid model answer or as zero. DeepSeek 1214 returned plain HTML and passed 5/5; both follow-up observations remain separate from primary n=1.</li>' +
      '<li><strong>Failed functional and length conditions are shown:</strong> all four RONA pages passed 4/4 functional checks but all four also exceeded the 14,000-character limit (constraint failure length_limit_14000). Three files guide forms fenced in Markdown lost one check (01111), the DeepSeek 1017 plain funnel count error scored 1/5, and the 1017 v3.2 guide batch had 6 invalid items from one malformed batch; these remain visible as constraint failures or invalid counts rather than being hidden.</li>' +
      '<li><strong>No design-quality claim:</strong> functional and static checks do not evaluate design quality, aesthetics, rendering, keyboard behavior or user outcomes; a faster or higher-scoring page is not claimed to be better designed.</li>' +
      '<li><strong>Missing is not zero:</strong> a missing value is N/A with its reason and is never replaced by zero or treated as a win, loss or dominance.</li>' +
      '</ul></section>' +

      '<section class="method-section" aria-labelledby="cache-cost-h">' +
      '<h2 id="cache-cost-h">Cache, reasoning tokens and cost</h2>' +
      '<ul>' +
      '<li><strong>Counted once:</strong> RONA volume includes API/provider total plus separately reported cache reads, and reasoning tokens are counted once. Only Gemini 4 Neon High with VEA reported cache separately: 20,631 + 17,185 = 37,816; the provider total and cache reads are not added twice.</li>' +
      '<li><strong>Cost is not inferred from tokens:</strong> token or byte counts are never converted into billing estimates. Provider billing was not measured, so cost is unavailable (N/A) rather than guessed.</li>' +
      '<li><strong>Other studies:</strong> Guides runtime token counters include variable cached context and are excluded from any cost or speed claim; MCP bytes count serialized UTF-8 JSON request and response bodies only, not provider tokens, latency or billing.</li>' +
      '</ul></section>' +

      '<section class="method-section" aria-labelledby="recommendation-rules-h">' +
      '<h2 id="recommendation-rules-h">Recommendation rules</h2>' +
      '<ol>' +
      '<li><strong>Explicit filters and mandatory requirements first:</strong> filter to the user’s task, recipe, runtime, effort, version and equivalent condition. Discard options that fail mandatory requirements or comparability checks before optimizing any metric.</li>' +
      '<li><strong>Descriptive Pilot evidence:</strong> with n=1 per condition (Pilot), describe observations only. Do not declare a champion, percentile rank, composite score, trend line across non-comparable versions, or confidence interval when n=1.</li>' +
      '<li><strong>Top with VEA is separate from largest paired gain:</strong> the top (for example fastest) guide arm and the largest within-model paired change answer different questions and may identify different models; report both without merging them.</li>' +
      '<li><strong>Optimize after mandatory pass:</strong> mandatory functional and constraint checks (for example 4/4 RONA functional checks, the 14,000-character limit, and the 15-check artifact score) come before optimizing time or tokens. A faster result that fails a mandatory check is not preferred.</li>' +
      '<li><strong>Dominance:</strong> option A dominates option B only when quality is greater than or equal to B’s quality and burden is less than or equal to B’s burden, with at least one strict inequality (one strict improvement). Ties are not dominance; missing values cannot create dominance.</li>' +
      '<li><strong>No frontier when a mandatory check fails:</strong> an option that fails a mandatory check or lacks a required value is excluded from any efficiency frontier claim.</li>' +
      '<li><strong>No Elo, Bradley–Terry or voting:</strong> no Elo rating, Bradley–Terry model, pairwise voting, composite index or percentile voting is used anywhere on Results.</li>' +
      '</ol></section>' +

      '<section class="method-section" aria-labelledby="next-protocol-h">' +
      '<h2 id="next-protocol-h">Next research protocol (not run now)</h2>' +
      '<div class="notice"><p><strong>Status:</strong> proposed protocol only; it has not been run for these results and no new model inference was performed here.</p></div>' +
      '<ol>' +
      '<li><strong>Freeze before inference:</strong> fix the brief, checker and practical threshold before any inference, and precommit the analysis plan.</li>' +
      '<li><strong>Suggested pilot budget:</strong> 10 briefs × 3 repeats × 2 conditions × 2 models = 120 runs.</li>' +
      '<li><strong>Balanced paired random order:</strong> randomize baseline/guide order within each pair, balanced so each condition appears first equally often.</li>' +
      '<li><strong>Same runtime and limits:</strong> use the same runtime, tools and limits for both conditions; record every failure rather than silently dropping it.</li>' +
      '<li><strong>Separate cold and warm cache:</strong> run and report cold-cache and warm-cache conditions separately; count cache reads once.</li>' +
      '<li><strong>Repeat-average per brief:</strong> average repeats within each brief and give every brief equal weight; brief is the statistical unit.</li>' +
      '<li><strong>Paired bootstrap at brief level:</strong> use a fixed seed, report a 95% confidence interval and n at the brief level.</li>' +
      '<li><strong>Multiplicity and sample size:</strong> apply multiplicity correction when comparing many models and choose sample size based on estimated variance.</li>' +
      '<li><strong>Inconclusive rule:</strong> report inconclusive if the confidence interval crosses the precommitted practical threshold.</li>' +
      '</ol>' +
      '<div class="calc-example"><p><code>10 briefs × 3 repeats × 2 conditions × 2 models = 120 runs</code></p></div>' +
      '</section>' +

      '<section class="method-section" aria-labelledby="method-links-h">' +
      '<h2 id="method-links-h">Study sheets, boards and changes</h2>' +
      renderStudyLinks(ctx, data) +
      '</section>' +
      '</div>'
  }

  V.views.methodology = function(host, ctx){
    if (!host) return
    ctx = ctx || {}
    host.innerHTML = renderMethodology(ctx)
  }

  function kindLabel(kind){
    const key = text(kind).toLowerCase()
    if (key === 'data') return 'Data release'
    if (key === 'scorer') return 'Scorer'
    if (key === 'correction') return 'Correction'
    if (key === 'withdrawal') return 'Withdrawal'
    return titleCase(key) || 'Change'
  }
  function sortedChanges(data){
    const list = Array.isArray(data.changes) ? data.changes : []
    return list.map(function(change, index){ return { change: change, index: index } })
      .filter(function(item){ return isObject(item.change) })
      .sort(function(a, b){
        const da = text(a.change.date)
        const db = text(b.change.date)
        if (da !== db) return db < da ? -1 : 1
        return a.index - b.index
      })
      .map(function(item){ return item.change })
  }
  function trendBreakExplanation(ctx, data, changes){
    const items = []
    const hasStudy = function(id){ return isObject(data.studies) && Object.prototype.hasOwnProperty.call(data.studies, id) }
    const hasBreak = function(id){ return changes.some(function(change){ return text(change.studyId) === id && change.breaksTrend === true }) }
    if (hasStudy('guides') || hasBreak('guides')) {
      items.push('<li><strong>3.1 vs 3.2 guide prompts:</strong> guide prompt versions changed between 3.1 and 3.2, so guide-diagnostic scores across those prompt versions are not comparable as a trend. ' +
        anchor(ctx, hashFor(ctx, 'study', 'guides', {}), 'View Guides study sheet') + '</li>')
    }
    if (hasStudy('three-files') || hasBreak('three-files')) {
      items.push('<li><strong>3.2 vs 3.3 artifacts/scorer:</strong> the 3.2 guide diagnostic and 3.3 artifact brief set and scorer differ, so their results are not comparable as a trend. ' +
        anchor(ctx, hashFor(ctx, 'study', 'three-files', {}), 'View Three files study sheet') + '</li>')
    }
    const otherStudies = []
    for (const change of changes) {
      if (change.breaksTrend !== true) continue
      const studyId = nonEmpty(change.studyId)
      if (!studyId || studyId === 'guides' || studyId === 'three-files') continue
      if (otherStudies.indexOf(studyId) === -1) otherStudies.push(studyId)
    }
    for (const studyId of otherStudies) {
      const study = resolveStudy(data, studyId)
      const title = study ? studyTitle(study, studyId) : studyId
      items.push('<li><strong>' + esc(ctx, title) + ':</strong> marked as a trend break in Changes. ' +
        anchor(ctx, hashFor(ctx, 'study', studyId, {}), 'View study sheet') + '</li>')
    }
    return items.length ? '<ul>' + items.join('') + '</ul>' : ''
  }
  function renderChangeRow(ctx, change, data){
    const date = nonEmpty(change.date) || 'Date not reported'
    const title = nonEmpty(change.title) || 'Untitled change'
    const summary = nonEmpty(change.summary)
    const kind = nonEmpty(change.kind) || 'change'
    const studyId = nonEmpty(change.studyId)
    const breaks = change.breaksTrend === true
    let studyLink = ''
    if (studyId) {
      const study = resolveStudy(data, studyId)
      const label = study ? studyTitle(study, studyId) : studyId
      studyLink = '<p class="sub"><strong>Study:</strong> ' + anchor(ctx, hashFor(ctx, 'study', studyId, {}), label) + '</p>'
    }
    const sources = renderSources(ctx, change.sources)
    const breakMarker = breaks
      ? '<div class="trend-break" role="note"><strong>Trend break</strong> — not comparable with versions before or after this change; starts a new series.</div>'
      : ''
    return '<article class="change-row">' +
      '<time class="date" datetime="' + esc(ctx, date) + '">' + esc(ctx, date) + '</time>' +
      '<div class="change-body">' +
      '<p class="kicker">' + statusTag(ctx, kindLabel(kind), '') + '</p>' +
      '<h3>' + esc(ctx, title) + '</h3>' +
      (summary ? '<p>' + esc(ctx, summary) + '</p>' : '') +
      studyLink +
      '<div class="change-sources"><p class="sub"><strong>Sources</strong></p>' + sources + '</div>' +
      breakMarker +
      '</div>' +
      '</article>'
  }
  function renderChanges(ctx){
    const data = resolveData(ctx)
    const changes = sortedChanges(data)
    const methodologyHash = hashFor(ctx, 'methodology', null, {})
    const overviewHash = hashFor(ctx, 'overview', null, {})
    const directoryHash = hashFor(ctx, 'directory', null, {})
    const breakCount = changes.filter(function(change){ return change.breaksTrend === true }).length
    const rows = changes.length
      ? changes.map(function(change){ return renderChangeRow(ctx, change, data) }).join('')
      : '<div class="empty-state"><p>No changes are recorded in the evidence data yet.</p></div>'
    return '<div class="intro"><div><p class="kicker">Results · Changes</p><h1>Changes</h1>' +
      '<p class="sub">Data releases, scorer versions and corrections, newest first. ' + esc(ctx, fmtNum(ctx, changes.length, 0)) + ' entries · ' + esc(ctx, fmtNum(ctx, breakCount, 0)) + ' trend breaks.</p>' +
      '</div><div class="buttons">' +
      '<a class="outline" href="' + esc(ctx, methodologyHash) + '">Methodology</a>' +
      '<a class="outline" href="' + esc(ctx, directoryHash) + '">All studies</a>' +
      '<a class="outline" href="' + esc(ctx, overviewHash) + '">Overview</a>' +
      '</div></div>' +
      '<div class="notice notice-warn" role="note">' +
      '<p><strong>Version changes that are not comparable break the trend line.</strong> Do not connect results across a marked break as if they shared the same prompts, briefs or scorer.</p>' +
      '<p>Non-comparable version changes in this data:</p>' +
      trendBreakExplanation(ctx, data, changes) +
      '</div>' +
      '<div class="changes-list">' + rows + '</div>'
  }

  V.views.changes = function(host, ctx){
    if (!host) return
    ctx = ctx || {}
    host.innerHTML = renderChanges(ctx)
  }
})();
