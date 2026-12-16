'use strict';
(function(root){
  const hasOwn = Object.prototype.hasOwnProperty
  const MINUS = '\u2212'

  function isObject(v){ return v !== null && typeof v === 'object' && !Array.isArray(v) }
  function isFiniteNumber(v){ return typeof v === 'number' && Number.isFinite(v) }
  function numericOrNull(v){
    if (v === null || v === undefined || v === '') return null
    const n = typeof v === 'number' ? v : Number(v)
    return Number.isFinite(n) ? n : null
  }
  function copyMap(v){
    const out = {}
    if (!isObject(v)) return out
    for (const k of Object.keys(v)) out[k] = v[k]
    return out
  }
  function firstDefined(){
    for (let i = 0; i < arguments.length; i++) {
      if (arguments[i] !== undefined && arguments[i] !== null) return arguments[i]
    }
    return null
  }
  function compareText(a, b){
    const sa = a == null ? '' : String(a)
    const sb = b == null ? '' : String(b)
    const la = sa.toLowerCase()
    const lb = sb.toLowerCase()
    if (la < lb) return -1
    if (la > lb) return 1
    if (sa < sb) return -1
    if (sa > sb) return 1
    return 0
  }
  function compareIds(a, b){
    const sa = a == null ? '' : String(a)
    const sb = b == null ? '' : String(b)
    return sa < sb ? -1 : sa > sb ? 1 : 0
  }

  function getStudy(data, id){
    if (!data || !isObject(data.studies) || id === null || id === undefined) return null
    const key = String(id)
    return hasOwn.call(data.studies, key) ? data.studies[key] : null
  }

  function getModel(data, key){
    if (!data || !isObject(data.models) || key === null || key === undefined) return null
    const k = String(key)
    return hasOwn.call(data.models, k) ? data.models[k] : null
  }

  function studyIds(data){
    if (!data) return []
    const studies = isObject(data.studies) ? data.studies : {}
    if (Array.isArray(data.studyOrder) && data.studyOrder.length) {
      return data.studyOrder.filter(id => hasOwn.call(studies, String(id))).map(String)
    }
    return Object.keys(studies)
  }

  function selectableMetrics(study){
    const list = study && Array.isArray(study.metrics) ? study.metrics : []
    return list.filter(m => m && m.selectable !== false)
  }

  function metric(study, id){
    if (!study || !Array.isArray(study.metrics) || id === null || id === undefined) return null
    const wanted = String(id)
    for (const m of study.metrics) {
      if (m && String(m.id) === wanted) return m
    }
    return null
  }

  function defaultMetric(study){
    const selectable = selectableMetrics(study)
    for (const m of selectable) {
      if (m && m.default === true) return m
    }
    if (selectable.length) return selectable[0]
    const all = study && Array.isArray(study.metrics) ? study.metrics : []
    return all.length ? all[0] : null
  }

  function titleCase(key){
    if (key === null || key === undefined) return ''
    return String(key)
      .replace(/[-_]+/g, ' ')
      .split(/\s+/)
      .filter(Boolean)
      .map(w => w.charAt(0).toUpperCase() + w.slice(1))
      .join(' ')
  }

  function conditionLabel(study, condition){
    if (condition === null || condition === undefined) return ''
    const key = String(condition)
    if (study) {
      if (isObject(study.conditionLabels) && study.conditionLabels[key] !== undefined && study.conditionLabels[key] !== null) {
        return String(study.conditionLabels[key])
      }
      if (Array.isArray(study.conditions)) {
        for (const c of study.conditions) {
          if (typeof c === 'string' && c === key) return titleCase(key)
          if (isObject(c) && String(c.id) === key) {
            const label = c.label || c.title
            if (label !== undefined && label !== null && label !== '') return String(label)
          }
        }
      }
      const variants = Array.isArray(study.variants) ? study.variants : []
      for (const v of variants) {
        if (v && String(v.condition) === key) {
          const label = v.conditionLabel || v.conditionTitle
          if (label !== undefined && label !== null && label !== '') return String(label)
        }
      }
    }
    return titleCase(key)
  }

  function getValue(values, metricId){
    if (!isObject(values) || metricId === null || metricId === undefined) return null
    const id = String(metricId)
    if (!hasOwn.call(values, id)) return null
    return numericOrNull(values[id])
  }

  function rowProtocolVersion(raw, variant){
    return firstDefined(
      raw && raw.protocolVersion,
      variant && variant.protocolVersion,
      variant && variant.version,
      raw && raw.version
    )
  }

  function buildJoinedRows(study){
    const variants = study && Array.isArray(study.variants) ? study.variants : []
    const byVariantId = {}
    for (const v of variants) {
      if (v && v.id !== undefined && v.id !== null) byVariantId[String(v.id)] = v
    }
    const taskLabels = {}
    if (study && Array.isArray(study.tasks)) {
      for (const t of study.tasks) {
        if (t && t.id !== undefined && t.id !== null) taskLabels[String(t.id)] = t.label === undefined ? null : t.label
      }
    }
    let rawRows = []
    if (study && isObject(study.derived) && Array.isArray(study.derived.variantRows)) {
      rawRows = study.derived.variantRows
    } else if (variants.length) {
      rawRows = variants.map(v => ({
        variantId: v.id,
        modelKey: v.modelKey,
        values: v.values || {},
        missingReasons: v.missingReasons || {},
        checksPassed: v.checksPassed,
        checksTotal: v.checksTotal,
        n: v.n
      }))
    }
    return rawRows.map(raw => {
      raw = isObject(raw) ? raw : {}
      const variant = byVariantId[String(raw.variantId)] || {}
      const variantId = firstDefined(raw.variantId, variant.id)
      const modelKey = firstDefined(raw.modelKey, variant.modelKey)
      const label = firstDefined(raw.label, variant.label, modelKey)
      const modelLabel = firstDefined(raw.modelLabel, variant.modelLabel, label)
      const condition = firstDefined(raw.condition, variant.condition)
      const taskId = firstDefined(raw.taskId, variant.taskId)
      const taskLabel = firstDefined(
        raw.taskLabel,
        taskId !== null && hasOwn.call(taskLabels, String(taskId)) ? taskLabels[String(taskId)] : null
      )
      const notes = firstDefined(raw.notes, variant.notes, '')
      return {
        variantId: variantId,
        modelKey: modelKey,
        modelId: firstDefined(raw.modelId, variant.modelId),
        label: label,
        modelLabel: modelLabel,
        family: firstDefined(raw.family, variant.family),
        provider: firstDefined(raw.provider, variant.provider),
        runtime: firstDefined(raw.runtime, variant.runtime),
        effort: raw.effort !== undefined ? raw.effort : (variant.effort !== undefined ? variant.effort : null),
        protocolVersion: rowProtocolVersion(raw, variant),
        condition: condition,
        conditionLabel: conditionLabel(study, condition),
        status: firstDefined(raw.status, variant.status, 'measured'),
        statusReason: firstDefined(raw.statusReason, variant.statusReason),
        n: firstDefined(raw.n, variant.n, null),
        values: copyMap(raw.values),
        missingReasons: copyMap(raw.missingReasons),
        checksPassed: firstDefined(raw.checksPassed, variant.checksPassed),
        checksTotal: firstDefined(raw.checksTotal, variant.checksTotal),
        taskId: taskId,
        taskLabel: taskLabel,
        notes: notes === null ? '' : String(notes)
      }
    })
  }

  function filterRows(study, options){
    options = isObject(options) ? options : {}
    const allRows = buildJoinedRows(study)
    const totalCount = allRows.length

    const requestedMetric = options.metric === undefined || options.metric === null || options.metric === ''
      ? null : String(options.metric)
    const foundMetric = requestedMetric ? metric(study, requestedMetric) : defaultMetric(study)
    const unknownMetric = !!(requestedMetric && !foundMetric)

    const armRaw = options.arm === undefined || options.arm === null ? 'both' : String(options.arm).toLowerCase()
    const arm = armRaw === 'all' || armRaw === '' ? 'both' : armRaw
    const armApplies = allRows.some(r => r.condition === 'plain' || r.condition === 'guide')

    const conditionOpt = options.condition === undefined || options.condition === null ? '' : String(options.condition)
    const modelOpt = options.model === undefined || options.model === null ? '' : String(options.model)
    const effortOpt = options.effort === undefined || options.effort === null ? '' : String(options.effort)
    const versionOpt = options.version === undefined || options.version === null ? '' : String(options.version)
    const qOpt = options.q === undefined || options.q === null ? '' : String(options.q).trim()
    const qLower = qOpt.toLowerCase()
    const versionApplies = allRows.some(r => r.protocolVersion !== null && r.protocolVersion !== undefined && r.protocolVersion !== '')

    const activeFilters = []
    if (armApplies && (arm === 'plain' || arm === 'guide')) {
      activeFilters.push({key: 'arm', value: arm, label: 'Arm: ' + arm.charAt(0).toUpperCase() + arm.slice(1)})
    }
    if (conditionOpt !== '') {
      activeFilters.push({key: 'condition', value: conditionOpt, label: 'Condition: ' + conditionLabel(study, conditionOpt)})
    }
    if (modelOpt !== '') {
      let modelName = modelOpt
      for (const r of allRows) {
        if (String(r.modelKey) === modelOpt) {
          modelName = r.label || r.modelLabel || modelOpt
          break
        }
      }
      activeFilters.push({key: 'model', value: modelOpt, label: 'Model: ' + modelName})
    }
    if (effortOpt !== '') {
      activeFilters.push({
        key: 'effort',
        value: effortOpt,
        label: 'Effort: ' + (effortOpt === 'unreported' ? 'Not reported' : effortOpt)
      })
    }
    if (versionOpt !== '' && versionApplies) {
      activeFilters.push({key: 'version', value: versionOpt, label: 'Version: ' + versionOpt})
    }
    if (qOpt !== '') {
      activeFilters.push({key: 'q', value: qOpt, label: 'Search: "' + qOpt + '"'})
    }

    let rows = allRows.filter(r => {
      if (armApplies && (arm === 'plain' || arm === 'guide') && r.condition !== arm) return false
      if (conditionOpt !== '' && String(r.condition) !== conditionOpt) return false
      if (modelOpt !== '' && String(r.modelKey) !== modelOpt) return false
      if (effortOpt !== '') {
        if (effortOpt === 'unreported') {
          if (r.effort !== null && r.effort !== undefined) return false
        } else if (r.effort === null || r.effort === undefined || String(r.effort) !== effortOpt) {
          return false
        }
      }
      if (versionOpt !== '' && versionApplies) {
        if (r.protocolVersion === null || r.protocolVersion === undefined || String(r.protocolVersion) !== versionOpt) return false
      }
      if (qLower !== '') {
        const hay = [
          r.label, r.modelLabel, r.variantId, r.modelKey, r.modelId,
          r.condition, r.conditionLabel, r.notes, r.taskLabel, r.family, r.provider
        ].filter(v => v !== null && v !== undefined).join(' ').toLowerCase()
        if (hay.indexOf(qLower) === -1) return false
      }
      return true
    })

    const sort = options.sort === undefined || options.sort === null || options.sort === '' ? null : String(options.sort)
    const dir = options.dir !== undefined && String(options.dir).toLowerCase() === 'desc' ? 'desc' : 'asc'
    if (sort) {
      if (sort === 'model') {
        rows.sort((a, b) => {
          const c = compareText(a.label || a.modelLabel || a.modelKey, b.label || b.modelLabel || b.modelKey)
          return c !== 0 ? c : compareIds(a.variantId, b.variantId)
        })
      } else if (sort === 'condition') {
        rows.sort((a, b) => {
          const c = compareText(a.conditionLabel || a.condition, b.conditionLabel || b.condition)
          if (c !== 0) return c
          return compareIds(a.variantId, b.variantId)
        })
      } else {
        const knownMetric = metric(study, sort)
        const sortable = knownMetric !== null || (requestedMetric !== null && sort === requestedMetric)
        if (sortable) {
          rows.sort((a, b) => {
            const av = getValue(a.values, sort)
            const bv = getValue(b.values, sort)
            const aMissing = av === null
            const bMissing = bv === null
            if (aMissing && bMissing) return compareIds(a.variantId, b.variantId)
            if (aMissing) return 1
            if (bMissing) return -1
            if (av !== bv) return dir === 'desc' ? bv - av : av - bv
            return compareIds(a.variantId, b.variantId)
          })
        }
      }
    }

    return {
      rows: rows,
      totalCount: totalCount,
      filteredCount: rows.length,
      filterCount: activeFilters.length,
      activeFilters: activeFilters,
      unknownMetric: unknownMetric
    }
  }

  function pairedEffects(study, metricId, options){
    const opts = isObject(options) ? options : {}
    const id = metricId === undefined || metricId === null || metricId === '' ? null : String(metricId)
    const m = id ? metric(study, id) : null
    const effectiveMetricId = id || (defaultMetric(study) ? String(defaultMetric(study).id) : null)
    if (!study || effectiveMetricId === null) return []

    const filterOpts = Object.assign({}, opts, {
      metric: effectiveMetricId,
      arm: 'both',
      condition: ''
    })
    delete filterOpts.sort
    delete filterOpts.dir
    const rows = filterRows(study, filterOpts).rows

    const deltaMode = m ? m.deltaMode || null : null
    let denominatorValue = null
    if (opts.denominatorValue !== undefined && opts.denominatorValue !== null && opts.denominatorValue !== '') {
      denominatorValue = numericOrNull(opts.denominatorValue)
    } else if (opts.denominator !== undefined && opts.denominator !== null && opts.denominator !== '') {
      denominatorValue = numericOrNull(opts.denominator)
    } else if (m && m.denominatorValue !== undefined && m.denominatorValue !== null && m.denominatorValue !== '') {
      denominatorValue = numericOrNull(m.denominatorValue)
    }

    const groups = []
    const groupByKey = {}
    for (const row of rows) {
      if (row.condition !== 'plain' && row.condition !== 'guide') continue
      const key = row.modelKey === null || row.modelKey === undefined ? '' : String(row.modelKey)
      if (!hasOwn.call(groupByKey, key)) {
        const g = {modelKey: row.modelKey, plain: null, guide: null}
        groupByKey[key] = g
        groups.push(g)
      }
      if (row.condition === 'plain') groupByKey[key].plain = row
      else groupByKey[key].guide = row
    }

    const out = []
    for (const g of groups) {
      if (!g.plain || !g.guide) continue
      const plain = g.plain
      const guide = g.guide
      const base = getValue(plain.values, effectiveMetricId)
      const guided = getValue(guide.values, effectiveMetricId)
      let delta = null
      let deltaPct = null
      let deltaPoints = null
      let missingReason = null
      if (base !== null && guided !== null) {
        delta = guided - base
        if (base === 0) deltaPct = null
        else {
          const pct = 100 * (guided - base) / base
          deltaPct = Number.isFinite(pct) ? pct : null
        }
        if (deltaMode === 'percentage-points') {
          if (denominatorValue !== null && denominatorValue !== 0) {
            const pts = 100 * (guided - base) / denominatorValue
            deltaPoints = Number.isFinite(pts) ? pts : null
          }
        }
      } else {
        const reasons = []
        if (base === null) {
          const reason = firstDefined(
            plain.missingReasons && plain.missingReasons[effectiveMetricId],
            plain.status === 'not-measured' ? plain.statusReason : null,
            'missing plain value'
          )
          reasons.push(String(reason))
        }
        if (guided === null) {
          const reason = firstDefined(
            guide.missingReasons && guide.missingReasons[effectiveMetricId],
            guide.status === 'not-measured' ? guide.statusReason : null,
            'missing guide value'
          )
          reasons.push(String(reason))
        }
        missingReason = reasons.join('; ')
      }
      out.push({
        modelKey: guide.modelKey !== null && guide.modelKey !== undefined ? guide.modelKey : plain.modelKey,
        label: guide.label || plain.label,
        modelLabel: guide.modelLabel || plain.modelLabel || guide.label || plain.label,
        runtime: firstDefined(guide.runtime, plain.runtime),
        effort: guide.effort !== null && guide.effort !== undefined
          ? guide.effort
          : (plain.effort !== undefined ? plain.effort : null),
        metricId: effectiveMetricId,
        plainVariantId: plain.variantId,
        guideVariantId: guide.variantId,
        base: base,
        guided: guided,
        delta: delta,
        deltaPct: deltaPct,
        deltaPoints: deltaPoints,
        direction: m ? m.direction || null : null,
        deltaMode: deltaMode,
        denominatorValue: denominatorValue,
        plainChecks: plain.checksPassed === undefined ? null : plain.checksPassed,
        plainChecksTotal: plain.checksTotal === undefined ? null : plain.checksTotal,
        guideChecks: guide.checksPassed === undefined ? null : guide.checksPassed,
        guideChecksTotal: guide.checksTotal === undefined ? null : guide.checksTotal,
        missingReason: missingReason
      })
    }
    return out
  }

  function formatSignedNumber(value, precision, trimZero){
    const n = typeof value === 'number' ? value : Number(value)
    if (!Number.isFinite(n)) return 'N/A'
    const p = precision === undefined || precision === null ? 2 : Math.max(0, Math.min(6, Number(precision)))
    const factor = Math.pow(10, p)
    const rounded = Math.round((Math.abs(n) + Number.EPSILON) * factor) / factor
    const roundedSigned = n < 0 && rounded !== 0 ? -rounded : rounded
    const sign = roundedSigned < 0 ? MINUS : roundedSigned > 0 ? '+' : ''
    let text = rounded.toFixed(p)
    if (trimZero && text.indexOf('.') !== -1) {
      text = text.replace(/0+$/, '').replace(/\.$/, '')
    }
    return sign + text
  }

  function pluralUnit(unit, magnitude){
    const u = unit == null ? '' : String(unit)
    if (!u) return ''
    if (Math.abs(magnitude) === 1 && /s$/i.test(u)) return u.slice(0, -1)
    return u
  }

  function formatDelta(deltaInfo, metricObj, opts){
    opts = isObject(opts) ? opts : {}
    if (deltaInfo === null || deltaInfo === undefined) return 'N/A'
    const info = typeof deltaInfo === 'number' ? {delta: deltaInfo} : deltaInfo
    if (!isObject(info)) return 'N/A'
    const m = isObject(metricObj) ? metricObj : null

    let mode = opts.mode || null
    if (mode === 'percent') mode = 'relative-percent'
    else if (mode === 'points' || mode === 'pp') mode = 'percentage-points'
    if (!mode) {
      mode = (m && m.deltaMode) || info.deltaMode || null
    }
    if (!mode) {
      if (info.deltaPoints !== null && info.deltaPoints !== undefined) mode = 'percentage-points'
      else if (info.deltaPct !== null && info.deltaPct !== undefined) mode = 'relative-percent'
      else mode = 'relative-percent'
    }
    if (mode === 'percent') mode = 'relative-percent'
    if (mode === 'points' || mode === 'pp') mode = 'percentage-points'

    if (mode === 'relative-percent') {
      let pct
      if (hasOwn.call(info, 'deltaPct')) pct = info.deltaPct
      else if (isFiniteNumber(info.delta) && isFiniteNumber(info.base) && info.base !== 0) pct = 100 * info.delta / info.base
      else pct = null
      if (pct === null || pct === undefined) return 'N/A'
      const n = Number(pct)
      if (!Number.isFinite(n)) return 'N/A'
      const precision = opts.precision !== undefined && opts.precision !== null
        ? Number(opts.precision)
        : 1
      const trim = opts.trimZero === true
      return formatSignedNumber(n, precision, trim) + '%'
    }

    if (mode === 'percentage-points') {
      let delta
      if (hasOwn.call(info, 'delta')) delta = numericOrNull(info.delta)
      else if (numericOrNull(info.guided) !== null && numericOrNull(info.base) !== null) {
        delta = numericOrNull(info.guided) - numericOrNull(info.base)
      } else delta = null
      if (delta === null) return 'N/A'

      let unit
      if (m && String(m.id) === 'points') unit = 'checks'
      else if (opts.unit !== undefined && opts.unit !== null && opts.unit !== '') unit = String(opts.unit)
      else if (m && m.unit !== undefined && m.unit !== null && m.unit !== '') unit = String(m.unit)
      else unit = 'checks'
      const deltaPrecision = opts.deltaPrecision !== undefined && opts.deltaPrecision !== null
        ? Number(opts.deltaPrecision)
        : 0
      const trimmedDelta = Number(Math.abs(delta).toFixed(deltaPrecision)) === 0 ? 0 : delta
      const countText = formatSignedNumber(trimmedDelta, deltaPrecision, true)
      const countUnit = pluralUnit(unit, Number(delta.toFixed(deltaPrecision)))
      const countLabel = countUnit ? countText + ' ' + countUnit : countText

      let pts = info.deltaPoints
      if (pts === undefined) {
        const denom = numericOrNull(opts.denominatorValue !== undefined ? opts.denominatorValue : info.denominatorValue)
        if (denom !== null && denom !== 0 && delta !== null) pts = 100 * delta / denom
        else pts = null
      }
      if ((pts === null || pts === undefined) && opts.includePoints !== false) {
        const denom = numericOrNull(opts.denominatorValue !== undefined ? opts.denominatorValue : info.denominatorValue)
        if (denom !== null && denom !== 0) {
          const computed = 100 * delta / denom
          if (Number.isFinite(computed)) pts = computed
        }
      }
      if (opts.includePoints === false || pts === null || pts === undefined) return countLabel
      const ptsNum = Number(pts)
      if (!Number.isFinite(ptsNum)) return countLabel
      const ptsPrecision = opts.pointsPrecision !== undefined && opts.pointsPrecision !== null
        ? Number(opts.pointsPrecision)
        : 1
      const ptsText = formatSignedNumber(ptsNum, ptsPrecision, true)
      return countLabel + ' (' + ptsText + ' pp)'
    }

    if (mode === 'absolute') {
      let delta
      if (hasOwn.call(info, 'delta')) delta = numericOrNull(info.delta)
      else if (numericOrNull(info.guided) !== null && numericOrNull(info.base) !== null) {
        delta = numericOrNull(info.guided) - numericOrNull(info.base)
      } else delta = null
      if (delta === null) return 'N/A'
      const precision = opts.precision !== undefined && opts.precision !== null
        ? Number(opts.precision)
        : (m && m.precision !== undefined && m.precision !== null ? Number(m.precision) : 2)
      const trim = opts.trimZero === undefined ? true : !!opts.trimZero
      let unit = opts.unit !== undefined && opts.unit !== null && opts.unit !== ''
        ? String(opts.unit)
        : (m && m.unit ? String(m.unit) : '')
      if (unit) unit = pluralUnit(unit, Number(delta.toFixed(precision)))
      const numberText = formatSignedNumber(delta, precision, trim)
      return unit ? numberText + ' ' + unit : numberText
    }

    return 'N/A'
  }

  function topVariant(study, metricId, filter){
    if (!study) return null
    const id = metricId === undefined || metricId === null || metricId === '' ? null : String(metricId)
    const m = id ? metric(study, id) : defaultMetric(study)
    if (!m) return null
    const opts = Object.assign({}, isObject(filter) ? filter : {}, {
      metric: String(m.id),
      sort: null,
      dir: null
    })
    const rows = filterRows(study, opts).rows.filter(r => getValue(r.values, String(m.id)) !== null)
    if (!rows.length) return null
    const direction = m.direction || 'lower'
    if (direction !== 'lower' && direction !== 'higher') {
      rows.sort((a, b) => compareIds(a.variantId, b.variantId))
      return rows[0]
    }
    let best = null
    let bestValue = null
    for (const row of rows) {
      const v = getValue(row.values, String(m.id))
      if (best === null) {
        best = row
        bestValue = v
        continue
      }
      const better = direction === 'lower' ? v < bestValue : v > bestValue
      const tie = v === bestValue && compareIds(row.variantId, best.variantId) < 0
      if (better || tie) {
        best = row
        bestValue = v
      }
    }
    return best
  }

  function versionKeyForRow(row){
    if (row.protocolVersion !== null && row.protocolVersion !== undefined && row.protocolVersion !== '') {
      return String(row.protocolVersion)
    }
    const cond = row.condition === null || row.condition === undefined ? '' : String(row.condition)
    if (/^v\d+/i.test(cond)) return cond
    return null
  }

  function versionParts(key){
    const s = String(key)
    const vMatch = /^v(\d)(\d)$/i.exec(s)
    if (vMatch) return [Number(vMatch[1]), Number(vMatch[2])]
    const parts = s.split(/[^0-9]+/).filter(Boolean).map(Number)
    return parts.length ? parts : [0]
  }

  function compareVersion(a, b){
    const pa = versionParts(a)
    const pb = versionParts(b)
    const len = Math.max(pa.length, pb.length)
    for (let i = 0; i < len; i++) {
      const x = pa[i] === undefined ? 0 : pa[i]
      const y = pb[i] === undefined ? 0 : pb[i]
      if (x !== y) return x < y ? -1 : 1
    }
    return compareIds(a, b)
  }

  function withDeltaText(pair, m){
    if (!pair) return null
    const copy = Object.assign({}, pair)
    copy.deltaText = formatDelta(pair, m, {})
    return copy
  }

  function overviewHighlights(data){
    const unavailable = [
      {
        key: 'cost',
        id: 'cost',
        label: 'Cost',
        available: false,
        reason: 'Cost not measured (provider billing and token prices were not collected).'
      },
      {
        key: 'visualQuality',
        id: 'visual-quality',
        label: 'Visual quality',
        available: false,
        reason: 'No valid design quality rubric (functional checks only; no design quality claim).'
      },
      {
        key: 'crossTaskWinner',
        id: 'cross-task-winner',
        label: 'Cross-task winner',
        available: false,
        reason: 'Different tasks/rubrics not comparable (no overall champion).'
      }
    ]

    const highlights = {
      fastestRonaGuide: null,
      largestRonaTimeDrop: null,
      topThreeFilesGuide: null,
      largestThreeFilesGain: null,
      threeFilesRegression: null,
      guidesPerfect: [],
      unavailable: unavailable
    }

    const rona = getStudy(data, 'rona')
    if (rona) {
      const timeMetric = metric(rona, 'time') || defaultMetric(rona)
      if (timeMetric) {
        const timeId = String(timeMetric.id)
        const fastest = topVariant(rona, timeId, {condition: 'guide'})
        if (fastest) {
          highlights.fastestRonaGuide = {
            modelKey: fastest.modelKey,
            label: fastest.label,
            modelLabel: fastest.modelLabel,
            variantId: fastest.variantId,
            condition: fastest.condition,
            value: getValue(fastest.values, timeId),
            checksPassed: fastest.checksPassed,
            checksTotal: fastest.checksTotal,
            runtime: fastest.runtime,
            effort: fastest.effort,
            status: fastest.status
          }
        }
        const timePairs = pairedEffects(rona, timeId)
        let bestDrop = null
        for (const pair of timePairs) {
          if (pair.deltaPct === null || pair.deltaPct === undefined || !Number.isFinite(pair.deltaPct)) continue
          if (bestDrop === null || pair.deltaPct < bestDrop.deltaPct) bestDrop = pair
        }
        highlights.largestRonaTimeDrop = withDeltaText(bestDrop, timeMetric)
      }
    }

    const three = getStudy(data, 'three-files')
    if (three) {
      const pointsMetric = metric(three, 'points') || metric(three, 'score') || defaultMetric(three)
      if (pointsMetric) {
        const pointsId = String(pointsMetric.id)
        const pairs = pairedEffects(three, pointsId)
        const topGuide = topVariant(three, pointsId, {condition: 'guide'})
        if (topGuide) {
          const pair = pairs.find(p => String(p.modelKey) === String(topGuide.modelKey)) || null
          const base = pair ? pair.base : null
          const guided = pair ? pair.guided : getValue(topGuide.values, pointsId)
          highlights.topThreeFilesGuide = {
            modelKey: topGuide.modelKey,
            label: topGuide.label,
            modelLabel: topGuide.modelLabel,
            variantId: topGuide.variantId,
            condition: topGuide.condition,
            value: getValue(topGuide.values, pointsId),
            checksPassed: topGuide.checksPassed,
            checksTotal: topGuide.checksTotal,
            plainVariantId: pair ? pair.plainVariantId : null,
            guideVariantId: pair ? pair.guideVariantId : topGuide.variantId,
            base: base,
            guided: guided,
            delta: pair ? pair.delta : null,
            deltaPct: pair ? pair.deltaPct : null,
            deltaPoints: pair ? pair.deltaPoints : null,
            deltaText: pair ? formatDelta(pair, pointsMetric, {}) : 'N/A',
            plainChecks: pair ? pair.plainChecks : null,
            plainChecksTotal: pair ? pair.plainChecksTotal : null,
            guideChecks: pair ? pair.guideChecks : topGuide.checksPassed,
            guideChecksTotal: pair ? pair.guideChecksTotal : topGuide.checksTotal
          }
        }

        const direction = pointsMetric.direction === 'lower' ? 'lower' : 'higher'
        let gainPair = null
        let gainImprovement = 0
        let regressionPair = null
        let regressionBadness = 0
        for (const pair of pairs) {
          if (pair.delta === null || pair.delta === undefined) continue
          const improvement = direction === 'lower' ? -pair.delta : pair.delta
          const badness = -improvement
          if (improvement > gainImprovement) {
            gainImprovement = improvement
            gainPair = pair
          }
          if (badness > regressionBadness) {
            regressionBadness = badness
            regressionPair = pair
          }
        }
        highlights.largestThreeFilesGain = withDeltaText(gainPair, pointsMetric)
        highlights.threeFilesRegression = withDeltaText(regressionPair, pointsMetric)
      }
    }

    const guides = getStudy(data, 'guides')
    if (guides) {
      const scoreMetric = metric(guides, 'score') || metric(guides, 'points') || defaultMetric(guides)
      if (scoreMetric) {
        const scoreId = String(scoreMetric.id)
        const allRows = filterRows(guides, {metric: scoreId}).rows
        let total = numericOrNull(scoreMetric.denominatorValue)
        if (total === null) {
          for (const row of allRows) {
            const ct = numericOrNull(row.checksTotal)
            if (ct !== null && (total === null || ct > total)) total = ct
          }
        }
        if (total !== null) {
          const versions = {}
          for (const row of allRows) {
            const vk = versionKeyForRow(row)
            if (vk !== null) versions[vk] = true
          }
          const versionKeys = Object.keys(versions)
          let latest = null
          for (const vk of versionKeys) {
            if (latest === null || compareVersion(vk, latest) > 0) latest = vk
          }
          const seen = {}
          for (const row of allRows) {
            if (latest !== null && versionKeyForRow(row) !== latest) continue
            const key = String(row.modelKey)
            if (seen[key]) continue
            const value = getValue(row.values, scoreId)
            const checksPassed = numericOrNull(row.checksPassed !== undefined ? row.checksPassed : value)
            const checksTotal = numericOrNull(row.checksTotal !== undefined ? row.checksTotal : total)
            const perfect = (value !== null && value === total) ||
              (checksPassed !== null && checksTotal !== null && checksPassed === checksTotal && checksPassed === total)
            if (!perfect) continue
            seen[key] = true
            highlights.guidesPerfect.push({
              modelKey: row.modelKey,
              label: row.label,
              modelLabel: row.modelLabel,
              variantId: row.variantId,
              condition: row.condition,
              protocolVersion: row.protocolVersion,
              value: value,
              checksPassed: checksPassed,
              checksTotal: checksTotal,
              text: checksPassed + '/' + checksTotal
            })
          }
        }
      }
    }

    return highlights
  }

  function supportedForCompare(study){
    if (!study || !isObject(study)) return false
    if (String(study.id) === 'planner') return false
    if (study.compareSupported === false) return false
    const metrics = Array.isArray(study.metrics) ? study.metrics : []
    if (!metrics.length) return false
    const hasVariants = Array.isArray(study.variants) && study.variants.length > 0
    const hasRows = isObject(study.derived) && Array.isArray(study.derived.variantRows) && study.derived.variantRows.length > 0
    if (!hasVariants && !hasRows) return false
    return true
  }

  function studyModels(study){
    if (!study) return []
    const keys = []
    const seen = {}
    const add = key => {
      if (key === null || key === undefined) return
      const k = String(key)
      if (hasOwn.call(seen, k)) return
      seen[k] = true
      keys.push(k)
    }
    if (Array.isArray(study.variants)) {
      for (const v of study.variants) if (v) add(v.modelKey)
    }
    if (!keys.length && isObject(study.derived) && Array.isArray(study.derived.variantRows)) {
      for (const r of study.derived.variantRows) if (r) add(r.modelKey)
    }
    return keys
  }

  function compatibleModels(study){
    if (!supportedForCompare(study)) return []
    return studyModels(study)
  }

  function compareRows(study, modelKeys, options){
    const opts = isObject(options) ? options : {}
    const studyId = study && study.id !== undefined && study.id !== null ? study.id : null
    const metricId = opts.metric !== undefined && opts.metric !== null && opts.metric !== ''
      ? String(opts.metric)
      : (study && defaultMetric(study) ? String(defaultMetric(study).id) : null)

    if (!supportedForCompare(study)) {
      return {
        studyId: studyId,
        metricId: metricId,
        models: [],
        warnings: ['compare-not-supported'],
        warningDetails: [{code: 'compare-not-supported', message: 'This study cannot be compared by model.'}]
      }
    }

    const warnings = []
    const warningDetails = []
    const addWarning = (code, message) => {
      if (warnings.indexOf(code) === -1) warnings.push(code)
      warningDetails.push({code: code, message: message || code})
    }

    if (opts.metric !== undefined && opts.metric !== null && opts.metric !== '' && !metric(study, opts.metric)) {
      addWarning('unknown-metric', 'Metric "' + String(opts.metric) + '" is not defined by this study.')
    }

    const allRows = filterRows(study, {metric: metricId}).rows
    let requested
    if (Array.isArray(modelKeys) && modelKeys.length) {
      requested = []
      const seen = {}
      for (const rawKey of modelKeys) {
        if (rawKey === null || rawKey === undefined) continue
        const k = String(rawKey)
        if (hasOwn.call(seen, k)) continue
        seen[k] = true
        requested.push(k)
      }
    } else {
      requested = compatibleModels(study)
    }

    const knownModels = studyModels(study)
    const versionOpt = opts.version === undefined || opts.version === null ? '' : String(opts.version)
    let rowsForCompare = allRows
    if (versionOpt !== '') {
      rowsForCompare = filterRows(study, {metric: metricId, version: versionOpt}).rows
    }

    const models = []
    for (const key of requested) {
      if (knownModels.indexOf(key) === -1) {
        addWarning('model-not-found', 'Model "' + key + '" is not present in this study.')
        continue
      }
      const modelRows = rowsForCompare.filter(r => String(r.modelKey) === key)
      const fallbackVariant = (Array.isArray(study.variants) ? study.variants : []).find(v => v && String(v.modelKey) === key) || {}
      const firstRow = modelRows[0] || {}
      const label = firstRow.label || fallbackVariant.label || key
      const modelLabel = firstRow.modelLabel || fallbackVariant.modelLabel || label
      const runtime = firstRow.runtime !== undefined ? firstRow.runtime : (fallbackVariant.runtime !== undefined ? fallbackVariant.runtime : null)
      const effort = firstRow.effort !== undefined ? firstRow.effort : (fallbackVariant.effort !== undefined ? fallbackVariant.effort : null)
      const provider = firstRow.provider !== undefined ? firstRow.provider : (fallbackVariant.provider !== undefined ? fallbackVariant.provider : null)
      if (versionOpt !== '' && modelRows.length === 0) {
        addWarning('version-mismatch', 'Model "' + label + '" has no variant for version ' + versionOpt + '.')
      }
      models.push({
        modelKey: key,
        label: label,
        modelLabel: modelLabel,
        runtime: runtime,
        effort: effort,
        provider: provider,
        variants: modelRows.map(r => ({
          variantId: r.variantId,
          condition: r.condition,
          label: r.label,
          status: r.status,
          values: copyMap(r.values),
          checksPassed: r.checksPassed,
          checksTotal: r.checksTotal,
          missingReasons: copyMap(r.missingReasons)
        }))
      })
    }

    if (models.length > 1) {
      const runtimes = []
      const efforts = []
      const versionSigs = []
      for (const model of models) {
        const rt = model.runtime === undefined ? null : model.runtime
        if (!runtimes.some(v => v === rt)) runtimes.push(rt)
        const ef = model.effort === undefined ? null : model.effort
        if (!efforts.some(v => v === ef)) efforts.push(ef)
        const set = {}
        for (const v of model.variants) {
          const row = allRows.find(r => r.variantId === v.variantId)
          if (row && row.protocolVersion !== null && row.protocolVersion !== undefined && row.protocolVersion !== '') {
            set[String(row.protocolVersion)] = true
          }
        }
        const sig = Object.keys(set).sort().join(',')
        if (versionSigs.indexOf(sig) === -1) versionSigs.push(sig)
      }
      if (runtimes.length > 1) {
        addWarning('runtime-differs', 'Compared models ran on different runtimes: ' +
          runtimes.map(v => v === null ? 'not reported' : String(v)).join(', ') + '.')
      }
      if (efforts.length > 1) {
        addWarning('effort-differs', 'Compared models report different effort settings: ' +
          efforts.map(v => v === null ? 'not reported' : String(v)).join(', ') + '.')
      }
      if (versionOpt === '' && versionSigs.length > 1) {
        addWarning('version-mismatch', 'Compared models have different protocol versions.')
      }
    }

    return {
      studyId: studyId,
      metricId: metricId,
      models: models,
      warnings: warnings,
      warningDetails: warningDetails
    }
  }

  function searchStudies(data, query, kind){
    if (!data) return []
    const ids = studyIds(data)
    const q = query === null || query === undefined ? '' : String(query).trim().toLowerCase()
    const kindFilter = kind === null || kind === undefined || kind === '' || kind === 'all' ? '' : String(kind)
    const kindRank = {}
    let nextRank = 0
    for (const id of ids) {
      const s = getStudy(data, id)
      const k = s && s.kind !== undefined && s.kind !== null ? String(s.kind) : ''
      if (!hasOwn.call(kindRank, k)) kindRank[k] = nextRank++
    }
    const matches = []
    const originalIndex = {}
    ids.forEach((id, i) => { originalIndex[id] = i })
    for (const id of ids) {
      const study = getStudy(data, id)
      if (!study) continue
      if (kindFilter && String(study.kind) !== kindFilter) continue
      if (q !== '') {
        const terms = [
          study.id, study.title, study.shortTitle, study.question
        ]
        if (Array.isArray(study.recipeIds)) {
          for (const r of study.recipeIds) terms.push(r)
        }
        if (Array.isArray(study.variants)) {
          for (const v of study.variants) {
            if (!v) continue
            terms.push(v.label, v.modelLabel, v.modelId, v.modelKey)
          }
        }
        if (isObject(study.derived) && Array.isArray(study.derived.variantRows)) {
          for (const r of study.derived.variantRows) {
            if (!r) continue
            terms.push(r.label, r.modelLabel, r.modelId, r.modelKey)
          }
        }
        const modelKeys = studyModels(study)
        for (const mk of modelKeys) {
          const m = getModel(data, mk)
          if (m) {
            terms.push(m.label, m.modelLabel, m.modelId, m.key)
          }
        }
        const hay = terms.filter(v => v !== null && v !== undefined).join(' ').toLowerCase()
        if (hay.indexOf(q) === -1) continue
      }
      matches.push(id)
    }
    if (q === '') {
      matches.sort((a, b) => {
        const sa = getStudy(data, a)
        const sb = getStudy(data, b)
        const ka = sa && sa.kind !== undefined && sa.kind !== null ? String(sa.kind) : ''
        const kb = sb && sb.kind !== undefined && sb.kind !== null ? String(sb.kind) : ''
        const ra = hasOwn.call(kindRank, ka) ? kindRank[ka] : 0
        const rb = hasOwn.call(kindRank, kb) ? kindRank[kb] : 0
        if (ra !== rb) return ra - rb
        return originalIndex[a] - originalIndex[b]
      })
    }
    return matches
  }

  const api = {
    getStudy: getStudy,
    getModel: getModel,
    studyIds: studyIds,
    selectableMetrics: selectableMetrics,
    metric: metric,
    defaultMetric: defaultMetric,
    conditionLabel: conditionLabel,
    filterRows: filterRows,
    pairedEffects: pairedEffects,
    formatDelta: formatDelta,
    topVariant: topVariant,
    overviewHighlights: overviewHighlights,
    compareRows: compareRows,
    compatibleModels: compatibleModels,
    searchStudies: searchStudies,
    studyModels: studyModels
  }

  if (typeof module !== 'undefined' && module.exports) module.exports = api
  root.VEAR = root.VEAR || {}
  root.VEAR.core = api
})(typeof window !== 'undefined' ? window : globalThis)
