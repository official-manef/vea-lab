'use strict';
/*
 * Results overview (#results) and study directory (#results/all).
 * Classic browser script; depends only on window.VEAR.core / io / views and ctx from results.js.
 */
(function(){
  const V = window.VEAR = window.VEAR || {}
  V.views = V.views || {}

  const GOALS = [
    ['all', 'All goals'],
    ['speed', 'Less time'],
    ['score', 'Higher check score'],
    ['cost', 'Lowest cost'],
    ['visual', 'Visual quality'],
    ['cross', 'Cross-task winner']
  ]

  const UNAVAILABLE_GOAL = {
    cost: 'cost',
    visualQuality: 'visual',
    crossTaskWinner: 'cross'
  }

  const KIND_INFO = {
    pilot: {
      title: 'Pilot studies',
      note: 'Measured small-sample comparisons; descriptive, not a model ranking.'
    },
    diagnostic: {
      title: 'Diagnostic checks',
      note: 'Multiple-choice guide checks; separate from artifact quality.'
    },
    replay: {
      title: 'Deterministic replays',
      note: 'Offline structural or transport replay; not model quality.'
    },
    comparative: {
      title: 'Comparative pilot',
      note: 'Historical Study 01 routing snapshot; not cross-model parity.'
    }
  }

  const NUMBER_WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine']

  function esc(ctx, value){
    return ctx.esc(value === null || value === undefined ? '' : value)
  }

  function routeHref(ctx, routeObj, fallback){
    try {
      if (ctx.io && typeof ctx.io.buildHash === 'function') {
        const built = ctx.io.buildHash(routeObj)
        if (built) return built
      }
    } catch (e) {}
    return fallback || '#results'
  }

  function boardHref(ctx, id, params){
    return routeHref(ctx, {name: 'board', id: id, params: params || {}}, '#results/board/' + encodeURIComponent(String(id)))
  }

  function studyHref(ctx, id){
    return routeHref(ctx, {name: 'study', id: id, params: {}}, '#results/study/' + encodeURIComponent(String(id)))
  }

  function modelHref(ctx, key){
    return routeHref(ctx, {name: 'model', id: key, params: {}}, '#results/model/' + encodeURIComponent(String(key)))
  }

  function compareHref(ctx, id, models){
    const params = {study: id}
    if (models && models.length) params.models = models.join(',')
    return routeHref(ctx, {name: 'compare', id: null, params: params}, '#results/compare')
  }

  function methodologyHref(ctx){
    return routeHref(ctx, {name: 'methodology', id: null, params: {}}, '#results/methodology')
  }

  function changesHref(ctx){
    return routeHref(ctx, {name: 'changes', id: null, params: {}}, '#results/changes')
  }

  function directoryHref(ctx){
    return routeHref(ctx, {name: 'directory', id: null, params: {}}, '#results/all')
  }

  function overviewHref(ctx){
    return routeHref(ctx, {name: 'overview', id: null, params: {}}, '#results')
  }

  function titleCase(key){
    if (key === null || key === undefined) return ''
    return String(key)
      .replace(/[-_]+/g, ' ')
      .split(/\s+/)
      .filter(Boolean)
      .map(function(w){ return w.charAt(0).toUpperCase() + w.slice(1) })
      .join(' ')
  }

  function kindMeta(kind){
    const key = kind === null || kind === undefined ? '' : String(kind)
    if (Object.prototype.hasOwnProperty.call(KIND_INFO, key)) return KIND_INFO[key]
    return {
      title: titleCase(key || 'Other'),
      note: 'Evidence type: ' + (key || 'not reported') + '.'
    }
  }

  function formatMetric(ctx, metric, value){
    if (value === null || value === undefined || !Number.isFinite(Number(value))) return 'N/A'
    const precision = metric && metric.precision !== undefined && metric.precision !== null ? Number(metric.precision) : undefined
    const num = ctx.fmtNum(value, precision)
    const unit = metric && metric.unit ? String(metric.unit) : ''
    return unit ? num + ' ' + unit : num
  }

  function uniqueValues(values){
    const out = []
    for (let i = 0; i < values.length; i++) {
      const v = values[i]
      if (v === null || v === undefined || v === '') continue
      if (out.indexOf(v) === -1) out.push(v)
    }
    return out
  }

  function studySizeText(study){
    const observations = Array.isArray(study.observations) ? study.observations.length : 0
    const aggregates = Array.isArray(study.aggregates) ? study.aggregates.length : 0
    const tasks = Array.isArray(study.tasks) ? study.tasks.length : 0
    const cases = study.summary && Array.isArray(study.summary.cases) ? study.summary.cases.length : 0
    let size = 'size not reported'
    if (observations > 0) size = observations + (observations === 1 ? ' observation' : ' observations')
    else if (aggregates > 0) size = aggregates + (aggregates === 1 ? ' aggregate row' : ' aggregate rows')
    else if (cases > 0) size = cases + (cases === 1 ? ' example' : ' examples')
    else if (tasks > 0) size = tasks + (tasks === 1 ? ' task' : ' tasks')
    const unit = study.unit ? String(study.unit) : 'unit not reported'
    return size + ' \u00b7 ' + unit
  }

  function answerLinks(ctx, links){
    return links.map(function(l){ return ctx.link(l.href, l.label) }).join(' ')
  }

  function parseListText(items){
    const list = items.map(function(v){ return String(v === null || v === undefined ? '' : v) })
    if (!list.length) return ''
    if (list.length === 1) return list[0]
    if (list.length === 2) return list[0] + ' and ' + list[1]
    return list.slice(0, -1).join(', ') + ' and ' + list[list.length - 1]
  }

  function threeFilesTotal(ctx, study, highlight){
    const metric = ctx.core.metric(study, 'points') || ctx.core.metric(study, 'score') || ctx.core.defaultMetric(study)
    if (metric && metric.denominatorValue !== undefined && metric.denominatorValue !== null) return metric.denominatorValue
    if (highlight && highlight.checksTotal !== undefined && highlight.checksTotal !== null) return highlight.checksTotal
    return highlight && highlight.guided !== undefined && highlight.guided !== null ? highlight.guided : null
  }

  function threeFilesChangedTasks(study, modelKey){
    const variants = Array.isArray(study.variants) ? study.variants : []
    const plainVariant = variants.find(function(v){ return v && v.modelKey === modelKey && v.condition === 'plain' })
    const guideVariant = variants.find(function(v){ return v && v.modelKey === modelKey && v.condition === 'guide' })
    if (!plainVariant && !guideVariant) return []
    const labels = {}
    const tasks = Array.isArray(study.tasks) ? study.tasks : []
    for (const t of tasks) if (t && t.id) labels[String(t.id)] = t.label || t.id
    const byTask = {}
    const observations = Array.isArray(study.observations) ? study.observations : []
    for (const o of observations) {
      if (!o) continue
      const taskId = String(o.taskId)
      if (!byTask[taskId]) byTask[taskId] = {}
      if (plainVariant && o.variantId === plainVariant.id) byTask[taskId].plain = o
      if (guideVariant && o.variantId === guideVariant.id) byTask[taskId].guide = o
    }
    const out = []
    Object.keys(byTask).forEach(function(taskId){
      const pair = byTask[taskId]
      const p = pair.plain
      const g = pair.guide
      if (!p || !g) return
      if (p.checksPassed === g.checksPassed) return
      out.push({
        taskId: taskId,
        label: labels[taskId] || titleCase(taskId),
        plain: p.checksPassed,
        plainTotal: p.checksTotal,
        guide: g.checksPassed,
        guideTotal: g.checksTotal,
        guideChecks: Array.isArray(g.checks) ? g.checks.map(function(v){ return v ? '1' : '0' }).join('') : null
      })
    })
    return out
  }

  function threeFilesChangeText(ctx, changes){
    return changes.map(function(c){
      const bits = c.guideChecks ? ' [' + c.guideChecks + ']' : ''
      return esc(ctx, c.label) + ' ' + esc(ctx, c.plain) + '/' + esc(ctx, c.plainTotal) +
        ' \u2192 ' + esc(ctx, c.guide) + '/' + esc(ctx, c.guideTotal) + esc(ctx, bits)
    }).join('; ')
  }

  function ronaCheckText(study, fastest){
    const observations = Array.isArray(study.observations) ? study.observations : []
    const passed = fastest.checksPassed !== undefined && fastest.checksPassed !== null
      ? fastest.checksPassed
      : (observations[0] ? observations[0].checksPassed : null)
    const total = fastest.checksTotal !== undefined && fastest.checksTotal !== null
      ? fastest.checksTotal
      : (observations[0] ? observations[0].checksTotal : null)
    const allPassed = observations.length > 0 && passed !== null && total !== null &&
      observations.every(function(o){ return o && o.checksPassed === passed && o.checksTotal === total })
    const lengthFailure = observations.some(function(o){
      return o && Array.isArray(o.constraintFailures) && o.constraintFailures.indexOf('length_limit_14000') !== -1
    })
    const count = observations.length || (Array.isArray(study.variants) ? study.variants.length : 0)
    const countLabel = count >= 0 && count < NUMBER_WORDS.length ? NUMBER_WORDS[count] : String(count)
    let text = ''
    if (allPassed) {
      text = 'all ' + countLabel + ' variants passed ' + passed + '/' + total + ' functional checks'
    } else if (passed !== null && total !== null) {
      text = 'checks passed ' + passed + '/' + total
    } else {
      text = 'functional checks not reported'
    }
    if (lengthFailure) text += ' and failed the 14,000-character length limit'
    return text
  }

  function buildAnswers(ctx, data, highlights){
    const core = ctx.core
    const answers = []
    const rona = core.getStudy(data, 'rona')
    if (rona) {
      const fastest = highlights.fastestRonaGuide
      const timeMetric = core.metric(rona, 'time') || core.defaultMetric(rona)
      if (fastest) {
        const runtimes = uniqueValues((Array.isArray(rona.variants) ? rona.variants : []).map(function(v){ return v && v.runtime }))
        const runtimeText = runtimes.length > 1 ? runtimes.join(' vs ') : (runtimes[0] || 'runtime not reported')
        const taskLabel = Array.isArray(rona.tasks) && rona.tasks[0] ? (rona.tasks[0].label || rona.tasks[0].id) : 'the same brief'
        const variantCount = Array.isArray(rona.variants) ? rona.variants.length : 0
        const variantCountLabel = variantCount >= 0 && variantCount < NUMBER_WORDS.length ? NUMBER_WORDS[variantCount] : String(variantCount)
        const fastestValue = formatMetric(ctx, timeMetric, fastest.value)
        const drop = highlights.largestRonaTimeDrop
        let body = 'In the RONA booking-page pilot, <strong>' + esc(ctx, fastest.label) + '</strong>'
        if (fastest.modelLabel && fastest.modelLabel !== fastest.label) body += ' (' + esc(ctx, fastest.modelLabel) + ')'
        body += ' completed the guided page in <strong>' + esc(ctx, fastestValue) + '</strong>. '
        body += 'One brief (' + esc(ctx, taskLabel) + '), ' + esc(ctx, variantCountLabel) + ' variants, different runtimes (' +
          esc(ctx, runtimeText) + '); ' + esc(ctx, ronaCheckText(rona, fastest)) + '.'
        if (drop && drop.deltaText) {
          body += ' Within-model change: ' + esc(ctx, drop.label) + ' ' + esc(ctx, drop.deltaText) + ' time with VEA'
          if (drop.base !== null && drop.base !== undefined && drop.guided !== null && drop.guided !== undefined) {
            body += ' (' + esc(ctx, formatMetric(ctx, timeMetric, drop.base)) + ' \u2192 ' +
              esc(ctx, formatMetric(ctx, timeMetric, drop.guided)) + ')'
          }
          body += '.'
        }
        answers.push({
          id: 'rona-fastest',
          work: 'rona',
          goals: ['speed'],
          version: rona.veaVersion || null,
          kicker: (rona.shortTitle || rona.title || 'RONA') + ' \u00b7 ' + ((rona.validity && rona.validity.label) || 'Pilot'),
          title: fastest.label + ' fastest with VEA: ' + fastestValue,
          bodyHtml: body,
          tags: [
            {text: (rona.validity && rona.validity.label) || 'Pilot', cls: 'pilot'},
            {text: 'Raw restricted', cls: 'restricted'}
          ],
          meta: 'VEA ' + (rona.veaVersion || 'N/A') + ' \u00b7 one brief \u00b7 different runtimes',
          primaryHref: boardHref(ctx, 'rona', {metric: 'time', arm: 'both'}),
          links: [
            {href: studyHref(ctx, 'rona'), label: 'Study sheet'},
            {href: modelHref(ctx, fastest.modelKey), label: 'Model profile'}
          ]
        })
      }
    }

    const three = core.getStudy(data, 'three-files')
    if (three) {
      const top = highlights.topThreeFilesGuide
      if (top) {
        const total = threeFilesTotal(ctx, three, top)
        const plainTotal = top.plainChecksTotal !== undefined && top.plainChecksTotal !== null ? top.plainChecksTotal : total
        const guideChecks = top.guideChecks !== undefined && top.guideChecks !== null ? top.guideChecks : top.value
        const guideTotal = top.guideChecksTotal !== undefined && top.guideChecksTotal !== null ? top.guideChecksTotal : total
        const plainChecks = top.plainChecks !== undefined && top.plainChecks !== null ? top.plainChecks : top.base
        const artifactCount = Array.isArray(three.tasks) ? three.tasks.length : 0
        const perArtifact = artifactCount > 0 && total !== null ? Math.round(Number(total) / artifactCount) : null
        let body = 'With the VEA guide, <strong>' + esc(ctx, top.label) + '</strong> passed <strong>' +
          esc(ctx, guideChecks) + '/' + esc(ctx, guideTotal) + '</strong> static checks'
        if (plainChecks !== null && plainChecks !== undefined) {
          body += ' and also scored ' + esc(ctx, plainChecks) + '/' + esc(ctx, plainTotal) + ' without the guide'
        }
        if (top.deltaText) body += ' (' + esc(ctx, top.deltaText) + ')'
        body += '. '
        if (artifactCount > 0 && perArtifact !== null) {
          const artifactWord = artifactCount >= 0 && artifactCount < NUMBER_WORDS.length ? NUMBER_WORDS[artifactCount] : String(artifactCount)
          const checkWord = perArtifact >= 0 && perArtifact < NUMBER_WORDS.length ? NUMBER_WORDS[perArtifact] : String(perArtifact)
          body += esc(ctx, artifactWord) + ' artifacts \u00d7 ' + esc(ctx, checkWord) + ' checks per condition'
        }
        body += '; n=1 per condition, so this static-score pilot cannot rank models.'
        answers.push({
          id: 'three-files-top',
          work: 'three-files',
          goals: ['score'],
          version: three.veaVersion || null,
          kicker: (three.shortTitle || three.title || 'Three files') + ' \u00b7 ' + ((three.validity && three.validity.label) || 'Pilot'),
          title: top.label + ' top static score with guide: ' + guideChecks + '/' + guideTotal,
          bodyHtml: body,
          tags: [{text: (three.validity && three.validity.label) || 'Pilot', cls: 'pilot'}],
          meta: 'VEA ' + (three.veaVersion || 'N/A') + ' \u00b7 static checks \u00b7 n=1 per condition',
          primaryHref: boardHref(ctx, 'three-files', {model: top.modelKey}),
          links: [
            {href: studyHref(ctx, 'three-files'), label: 'Study sheet'},
            {href: modelHref(ctx, top.modelKey), label: 'Model profile'}
          ]
        })
      }

      const gain = highlights.largestThreeFilesGain
      if (gain) {
        const total = threeFilesTotal(ctx, three, gain)
        const changes = threeFilesChangedTasks(three, gain.modelKey)
        let body = '<strong>' + esc(ctx, gain.label) + '</strong> improved from <strong>' + esc(ctx, gain.base) + '/' +
          esc(ctx, total) + '</strong> without VEA to <strong>' + esc(ctx, gain.guided) + '/' + esc(ctx, total) +
          '</strong> with the guide'
        if (gain.deltaText) body += ' (<strong>' + esc(ctx, gain.deltaText) + '</strong>)'
        body += '.'
        if (changes.length) body += ' Changed artifacts: ' + threeFilesChangeText(ctx, changes) + '.'
        body += ' Primary totals use n=1 per condition.'
        answers.push({
          id: 'three-files-gain',
          work: 'three-files',
          goals: ['score'],
          version: three.veaVersion || null,
          kicker: (three.shortTitle || three.title || 'Three files') + ' \u00b7 largest guide gain',
          title: gain.label + ' largest gain with guide: ' + gain.base + '\u2192' + gain.guided + ' of ' + total +
            (gain.deltaText ? ' \u2014 ' + gain.deltaText : ''),
          bodyHtml: body,
          tags: [{text: 'Gain', cls: 'public'}],
          meta: 'VEA ' + (three.veaVersion || 'N/A') + ' \u00b7 checks out of ' + total,
          primaryHref: boardHref(ctx, 'three-files', {model: gain.modelKey}),
          links: [
            {href: studyHref(ctx, 'three-files'), label: 'Study sheet'},
            {href: modelHref(ctx, gain.modelKey), label: 'Model profile'}
          ]
        })
      }

      const regression = highlights.threeFilesRegression
      if (regression) {
        const total = threeFilesTotal(ctx, three, regression)
        const changes = threeFilesChangedTasks(three, regression.modelKey)
        let body = '<strong>' + esc(ctx, regression.label) + '</strong> regressed from <strong>' + esc(ctx, regression.base) + '/' +
          esc(ctx, total) + '</strong> without VEA to <strong>' + esc(ctx, regression.guided) + '/' + esc(ctx, total) +
          '</strong> with the guide'
        if (regression.deltaText) body += ' (<strong>' + esc(ctx, regression.deltaText) + '</strong>)'
        body += '.'
        if (changes.length) body += ' Changed artifacts: ' + threeFilesChangeText(ctx, changes) + '.'
        const notes = Array.isArray(three.notes) ? three.notes : []
        const fenceNote = notes.some(function(n){ return /markdown fence/i.test(String(n || '')) })
        if (fenceNote) body += ' The study notes attribute the lost point to a Markdown fence on the HTML form.'
        body += ' Regressions are shown, not hidden.'
        answers.push({
          id: 'three-files-regression',
          work: 'three-files',
          goals: ['score'],
          version: three.veaVersion || null,
          kicker: (three.shortTitle || three.title || 'Three files') + ' \u00b7 regression reported',
          title: regression.label + ' regressed with guide: ' + regression.base + '\u2192' + regression.guided + ' of ' + total +
            (regression.deltaText ? ' \u2014 ' + regression.deltaText : ''),
          bodyHtml: body,
          tags: [{text: 'Regression', cls: 'pilot'}],
          meta: 'VEA ' + (three.veaVersion || 'N/A') + ' \u00b7 failures shown',
          primaryHref: boardHref(ctx, 'three-files', {model: regression.modelKey}),
          links: [
            {href: studyHref(ctx, 'three-files'), label: 'Study sheet'},
            {href: modelHref(ctx, regression.modelKey), label: 'Model profile'}
          ]
        })
      }
    }

    const guides = core.getStudy(data, 'guides')
    if (guides) {
      const perfect = Array.isArray(highlights.guidesPerfect) ? highlights.guidesPerfect : []
      if (perfect.length) {
        const labels = perfect.map(function(g){ return g.label || g.modelLabel || g.modelKey })
        const labelText = parseListText(labels)
        const bothWord = perfect.length === 2 ? 'both' : (perfect.length > 1 ? 'all' : '')
        const text = (perfect[0] && perfect[0].text) || (perfect[0] ? perfect[0].value + '/' + perfect[0].checksTotal : '48/48')
        const total = perfect[0] && perfect[0].checksTotal ? perfect[0].checksTotal : 48
        const protocolVersions = uniqueValues(perfect.map(function(g){ return g.protocolVersion }))
        const firstProtocol = protocolVersions.length ? protocolVersions[0] : null
        const links = [{href: studyHref(ctx, 'guides'), label: 'Study sheet'}]
        const seenModels = {}
        perfect.forEach(function(g){
          if (!g.modelKey || seenModels[g.modelKey]) return
          seenModels[g.modelKey] = true
          links.push({href: modelHref(ctx, g.modelKey), label: 'Model profile: ' + (g.label || g.modelKey)})
        })
        const params = firstProtocol && firstProtocol !== 'none' ? {version: String(firstProtocol)} : {}
        const title = labelText + ' ' + (bothWord ? bothWord + ' ' : '') + text + ' on 48-guide multiple-choice checks'
        const body = '<strong>' + esc(ctx, labelText) + '</strong> ' + esc(ctx, bothWord ? bothWord + ' scored ' : 'scored ') +
          '<strong>' + esc(ctx, text) + '</strong> on the 48-item multiple-choice guide diagnostic' +
          (protocolVersions.length ? ' (protocol version ' + esc(ctx, protocolVersions.join(', ')) + ')' : '') +
          '. This measures guide question accuracy and is separate from Three files artifact quality; ' +
          'the post hoc follow-up is kept separate from primary n=1 results.'
        answers.push({
          id: 'guides-perfect',
          work: 'guides',
          goals: ['score'],
          version: guides.veaVersion || null,
          kicker: (guides.shortTitle || guides.title || 'Guides') + ' \u00b7 ' + ((guides.validity && guides.validity.label) || 'Diagnostic'),
          title: title,
          bodyHtml: body,
          tags: [
            {text: (guides.validity && guides.validity.label) || 'Diagnostic', cls: 'pilot'},
            {text: 'Separate from artifacts', cls: 'public'}
          ],
          meta: 'VEA ' + (guides.veaVersion || 'N/A') + ' \u00b7 unit ' + esc(ctx, total) + ' multiple-choice points',
          primaryHref: boardHref(ctx, 'guides', params),
          links: links
        })
      }
    }

    const unavailable = Array.isArray(highlights.unavailable) ? highlights.unavailable : []
    unavailable.forEach(function(u){
      const key = u && u.key ? String(u.key) : ''
      const goal = UNAVAILABLE_GOAL[key] || 'all'
      const prefix = key === 'cost' ? 'Lowest cost' : key === 'visualQuality' ? 'Best visual quality' : key === 'crossTaskWinner' ? 'Cross-task winner' : (u.label || 'Answer')
      const reason = u && u.reason ? String(u.reason) : 'Not measured.'
      answers.push({
        id: 'unavailable-' + (key || 'item'),
        work: 'all',
        goals: [goal],
        version: null,
        kicker: 'Unavailable answer',
        title: prefix + ': not available',
        bodyHtml: '<strong>' + esc(ctx, prefix) + '</strong> is not available: ' + esc(ctx, reason) +
          ' This is not zero and not a tie; no winner is inferred.',
        tags: [{text: 'Not available', cls: ''}],
        meta: 'Not measured \u00b7 not zero',
        primaryHref: methodologyHref(ctx),
        links: [
          {href: methodologyHref(ctx), label: 'Methodology'},
          {href: changesHref(ctx), label: 'Changes'}
        ]
      })
    })

    return answers
  }

  function renderAnswerRow(ctx, answer){
    const tags = (answer.tags || []).map(function(t){
      return '<span class="status-tag' + (t.cls ? ' ' + t.cls : '') + '">' + esc(ctx, t.text) + '</span>'
    }).join(' ')
    return '<article class="answer-row" data-answer-id="' + esc(ctx, answer.id) + '" data-href="' + esc(ctx, answer.primaryHref) + '">' +
      '<div class="answer-main">' +
        '<p class="kicker">' + esc(ctx, answer.kicker) + '</p>' +
        '<h3><a class="textlink" href="' + esc(ctx, answer.primaryHref) + '">' + esc(ctx, answer.title) + '</a></h3>' +
        '<p>' + answer.bodyHtml + '</p>' +
      '</div>' +
      '<div class="answer-meta">' +
        tags +
        (answer.meta ? ' <span>' + esc(ctx, answer.meta) + '</span>' : '') +
        ' ' + answerLinks(ctx, answer.links || []) +
      '</div>' +
    '</article>'
  }

  function renderStudyTable(ctx, data, studies){
    if (!studies.length) {
      return '<div class="empty-state"><p>No study matches the current work and version selectors.</p></div>'
    }
    const rows = studies.map(function(study){
      const compat = ctx.core.compatibleModels(study) || []
      const links = [
        ctx.link(boardHref(ctx, study.id), 'Board'),
        ctx.link(studyHref(ctx, study.id), 'Study sheet')
      ]
      if (compat.length >= 2) links.push(ctx.link(compareHref(ctx, study.id, compat.slice(0, 2)), 'Compare'))
      const validity = study.validity || {}
      const access = study.access || {}
      const validityText = validity.label
        ? validity.label + ' \u00b7 ' + (validity.passed ? 'requirements passed' : 'requirements not met')
        : 'Validity not reported'
      const validityClass = validity.passed ? 'public' : 'pilot'
      const dates = []
      if (study.publishedAt) dates.push('Published ' + study.publishedAt)
      if (study.measuredAt) dates.push('Measured ' + study.measuredAt)
      else dates.push('Measured date not verified')
      return '<tr>' +
        '<th scope="row">' +
          '<a class="textlink" href="' + esc(ctx, studyHref(ctx, study.id)) + '">' + esc(ctx, study.title || study.id) + '</a>' +
          '<br><small>' + esc(ctx, kindMeta(study.kind).title + ' \u00b7 ' + dates.join(' \u00b7 ')) + '</small>' +
        '</th>' +
        '<td>' + esc(ctx, study.question || '') + '</td>' +
        '<td>' + esc(ctx, studySizeText(study)) + '</td>' +
        '<td>VEA ' + esc(ctx, study.veaVersion || 'N/A') + '<br>Guide ' + esc(ctx, study.guideVersion || 'N/A') +
          (study.rubricVersion ? '<br><small>' + esc(ctx, study.rubricVersion) + '</small>' : '') + '</td>' +
        '<td><span class="status-tag ' + validityClass + '" title="' + esc(ctx, validity.note || '') + '">' +
          esc(ctx, validityText) + '</span></td>' +
        '<td><span class="status-tag public">' + esc(ctx, access.level || 'access not reported') + '</span>' +
          (access.raw ? ' <span class="status-tag restricted">raw ' + esc(ctx, access.raw) + '</span>' : '') + '</td>' +
        '<td class="table-links">' + links.join(' ') + '</td>' +
      '</tr>'
    }).join('')
    return '<div class="table-wrap" role="region" aria-label="Study summary table" tabindex="0">' +
      '<table class="data">' +
        '<caption class="sr-only">Study summary table</caption>' +
        '<thead><tr>' +
          '<th scope="col">Study</th>' +
          '<th scope="col">Question</th>' +
          '<th scope="col">Size / unit</th>' +
          '<th scope="col">Versions</th>' +
          '<th scope="col">Validity</th>' +
          '<th scope="col">Access</th>' +
          '<th scope="col">Links</th>' +
        '</tr></thead>' +
        '<tbody>' + rows + '</tbody>' +
      '</table>' +
    '</div>'
  }

  function renderScopeNote(ctx, data, studies){
    const ids = studies.map(function(s){ return s.id })
    const obs = studies.reduce(function(n, s){ return n + (Array.isArray(s.observations) ? s.observations.length : 0) }, 0)
    const aggs = studies.reduce(function(n, s){ return n + (Array.isArray(s.aggregates) ? s.aggregates.length : 0) }, 0)
    const passed = studies.filter(function(s){ return s.validity && s.validity.passed === true }).length
    const kinds = uniqueValues(studies.map(function(s){ return s.kind }))
    let modelKeys = uniqueValues(studies.reduce(function(acc, s){
      const keys = (Array.isArray(s.variants) ? s.variants : []).map(function(v){ return v && v.modelKey })
      return acc.concat(keys)
    }, []))
    if (Array.isArray(data.modelOrder) && data.modelOrder.length) {
      modelKeys = data.modelOrder.slice()
    } else if (data.models && typeof data.models === 'object') {
      const modelIds = Object.keys(data.models).filter(function(k){
        const m = data.models[k]
        return m && (m.isModel === true || (m.isModel !== false && m.modelId))
      })
      if (modelIds.length) modelKeys = modelIds
    }
    const unverified = studies.filter(function(s){ return s.measuredAt === null || s.measuredAt === undefined }).length
    let latestDate = null
    studies.forEach(function(s){
      if (!s.publishedAt) return
      if (latestDate === null || String(s.publishedAt) > String(latestDate)) latestDate = s.publishedAt
    })
    const latestLinks = studies.filter(function(s){ return s.publishedAt && String(s.publishedAt) === String(latestDate) }).map(function(s){
      return '<a class="textlink" href="' + esc(ctx, studyHref(ctx, s.id)) + '">' + esc(ctx, s.title || s.id) +
        ' study sheet</a> (<a class="textlink" href="' + esc(ctx, boardHref(ctx, s.id)) + '">board</a>)'
    })
    let html = '<p class="scope-note">' +
      '<strong>Scope and coverage:</strong> ' + esc(ctx, studies.length) + ' studies \u00b7 ' +
      esc(ctx, modelKeys.length) + ' models \u00b7 ' + esc(ctx, kinds.length) + ' evidence types \u00b7 ' +
      esc(ctx, obs) + ' observation rows \u00b7 ' + esc(ctx, aggs) + ' aggregate rows \u00b7 ' +
      esc(ctx, passed) + ' of ' + esc(ctx, studies.length) + ' studies passed validity checks (offline/replay only). '
    if (unverified > 0) html += 'Measured date not verified for ' + esc(ctx, unverified) + ' studies. '
    html += 'Results are descriptive, not an overall champion; tasks, rubrics and runtimes differ, and missing cost or visual quality is not zero.'
    if (latestDate && latestLinks.length) {
      html += ' <strong>Latest results (' + esc(ctx, latestDate) + '):</strong> ' + latestLinks.join(', ') + '.'
    }
    html += '</p>'
    return html
  }

  function renderShortcuts(ctx, data, studyOrder){
    const boardLinks = studyOrder.map(function(id){
      const study = ctx.core.getStudy(data, id)
      const label = (study && (study.shortTitle || study.title)) || id
      return '<a class="outline" href="' + esc(ctx, boardHref(ctx, id)) + '">' + esc(ctx, label) + ' board</a>'
    }).join('')
    return '<nav class="board-links" aria-label="Study boards and reference links">' +
      boardLinks +
      '<a class="textlink" href="' + esc(ctx, methodologyHref(ctx)) + '">Methodology</a>' +
      '<a class="textlink" href="' + esc(ctx, changesHref(ctx)) + '">Changes</a>' +
      '<a class="textlink" href="' + esc(ctx, directoryHref(ctx)) + '">All studies</a>' +
    '</nav>'
  }

  function renderOverview(root, ctx){
    const data = ctx.data
    const core = ctx.core
    const studyOrder = core.studyIds(data)
    const studies = studyOrder.map(function(id){ return core.getStudy(data, id) }).filter(Boolean)
    const highlights = core.overviewHighlights(data)
    const answers = buildAnswers(ctx, data, highlights)

    const workOptions = ['<option value="all">All work (' + esc(ctx, studies.length) + ' studies)</option>'].concat(studies.map(function(s){
      return '<option value="' + esc(ctx, s.id) + '">' + esc(ctx, s.title || s.id) + '</option>'
    })).join('')
    const goalsOptions = GOALS.map(function(g){
      return '<option value="' + esc(ctx, g[0]) + '">' + esc(ctx, g[1]) + '</option>'
    }).join('')
    const versions = uniqueValues(studies.map(function(s){ return s.veaVersion })).sort(function(a, b){
      const pa = String(a).split('.').map(Number)
      const pb = String(b).split('.').map(Number)
      const len = Math.max(pa.length, pb.length)
      for (let i = 0; i < len; i++) {
        const x = pa[i] || 0
        const y = pb[i] || 0
        if (x !== y) return y - x
      }
      return String(b).localeCompare(String(a))
    })
    const versionOptions = ['<option value="all">All versions</option>'].concat(versions.map(function(v){
      return '<option value="' + esc(ctx, v) + '">VEA ' + esc(ctx, v) + '</option>'
    })).join('')

    root.innerHTML = '<div class="results-overview">' +
      '<header class="intro">' +
        '<div>' +
          '<p class="kicker">Results \u00b7 Evidence overview</p>' +
          '<h1 class="results-question">Which model worked best with VEA?</h1>' +
          '<p class="sub">There is no overall champion: tasks, rubrics and runtimes differ. Narrow by work, goal and version to see the supported answers and the gaps.</p>' +
        '</div>' +
        '<div class="buttons"><a class="solid" href="#results/rankings">Model rankings</a><a class="outline" href="' + esc(ctx, directoryHref(ctx)) + '">All studies</a></div>' +
      '</header>' +
      '<form class="overview-selectors" id="overview-selectors" aria-label="Narrow supported answers">' +
        '<div class="control-field"><label for="overview-work">Work</label>' +
          '<select id="overview-work" name="work">' + workOptions + '</select></div>' +
        '<div class="control-field"><label for="overview-goal">Goal</label>' +
          '<select id="overview-goal" name="goal">' + goalsOptions + '</select></div>' +
        '<div class="control-field"><label for="overview-version">VEA version</label>' +
          '<select id="overview-version" name="version">' + versionOptions + '</select></div>' +
        '<button type="button" class="outline" id="overview-reset">Reset</button>' +
      '</form>' +
      '<p id="overview-answer-status" class="sub" aria-live="polite"></p>' +
      '<section aria-labelledby="overview-answers-heading">' +
        '<h2 id="overview-answers-heading">Supported answers</h2>' +
        '<div id="overview-answers" class="answer-rows"></div>' +
      '</section>' +
      renderScopeNote(ctx, data, studies) +
      '<section aria-labelledby="overview-studies-heading">' +
        '<h2 id="overview-studies-heading">Study summary table</h2>' +
        '<div id="overview-table"></div>' +
      '</section>' +
      renderShortcuts(ctx, data, studyOrder) +
    '</div>'

    const form = root.querySelector('#overview-selectors')
    const workSel = root.querySelector('#overview-work')
    const goalSel = root.querySelector('#overview-goal')
    const versionSel = root.querySelector('#overview-version')
    const resetBtn = root.querySelector('#overview-reset')
    const answersEl = root.querySelector('#overview-answers')
    const tableEl = root.querySelector('#overview-table')
    const statusEl = root.querySelector('#overview-answer-status')
    if (!form || !workSel || !goalSel || !versionSel || !answersEl || !tableEl || !statusEl) return

    function filteredAnswers(){
      const work = workSel.value
      const goal = goalSel.value
      const version = versionSel.value
      return answers.filter(function(a){
        if (goal !== 'all' && a.goals.indexOf(goal) === -1) return false
        if (work !== 'all' && a.work !== 'all' && a.work !== work) return false
        if (version !== 'all' && a.version !== null && a.version !== undefined && String(a.version) !== version) return false
        return true
      })
    }
    function filteredStudies(){
      const work = workSel.value
      const version = versionSel.value
      return studies.filter(function(s){
        if (work !== 'all' && String(s.id) !== work) return false
        if (version !== 'all' && String(s.veaVersion) !== version) return false
        return true
      })
    }
    function refresh(){
      const list = filteredAnswers()
      const studyList = filteredStudies()
      if (list.length) {
        answersEl.innerHTML = list.map(function(a){ return renderAnswerRow(ctx, a) }).join('')
      } else {
        answersEl.innerHTML = '<div class="notice" role="status">No supported answer matches these selectors. ' +
          'The selected version or work may only have unavailable answers; reset or choose another selector.</div>'
      }
      tableEl.innerHTML = renderStudyTable(ctx, data, studyList)
      const labels = {
        work: workSel.options[workSel.selectedIndex] ? workSel.options[workSel.selectedIndex].text : workSel.value,
        goal: goalSel.options[goalSel.selectedIndex] ? goalSel.options[goalSel.selectedIndex].text : goalSel.value,
        version: versionSel.options[versionSel.selectedIndex] ? versionSel.options[versionSel.selectedIndex].text : versionSel.value
      }
      statusEl.textContent = 'Showing ' + list.length + ' supported answer' + (list.length === 1 ? '' : 's') +
        ' for ' + labels.work + ', ' + labels.goal + ', ' + labels.version + '. ' +
        studyList.length + ' of ' + studies.length + ' studies in table.'
    }
    form.addEventListener('submit', function(e){ e.preventDefault() })
    ;[workSel, goalSel, versionSel].forEach(function(sel){ sel.addEventListener('change', refresh) })
    resetBtn.addEventListener('click', function(){
      workSel.value = 'all'
      goalSel.value = 'all'
      versionSel.value = 'all'
      refresh()
      try { workSel.focus() } catch (e) {}
    })
    refresh()

    root.addEventListener('click', function(e){
      const target = e.target
      if (!target || !target.closest) return
      if (e.defaultPrevented) return
      if (e.button !== undefined && e.button !== 0) return
      const row = target.closest('.answer-row')
      if (!row || !root.contains(row)) return
      if (target.closest('a,button,input,select,textarea,label,summary')) return
      const href = row.getAttribute('data-href')
      if (href) ctx.go(href)
    })
  }

  function readDirectoryQuery(ctx){
    const params = ctx.route && ctx.route.params ? ctx.route.params : {}
    const raw = params.q !== undefined && params.q !== null ? params.q : ''
    return String(raw).trim()
  }

  function renderDirectoryGroup(ctx, data, kind, items){
    const meta = kindMeta(kind)
    const headingId = 'directory-group-' + String(kind || 'other').replace(/[^a-zA-Z0-9_-]/g, '-')
    return '<section class="directory-group" aria-labelledby="' + esc(ctx, headingId) + '">' +
      '<div class="directory-group-head">' +
        '<h2 id="' + esc(ctx, headingId) + '">' + esc(ctx, meta.title) + ' <small>(' + items.length + ')</small></h2>' +
        '<p class="sub">' + esc(ctx, meta.note) + '</p>' +
      '</div>' +
      items.map(function(study){ return renderDirectoryRow(ctx, data, study) }).join('') +
    '</section>'
  }

  function renderDirectoryRow(ctx, data, study){
    const compat = ctx.core.compatibleModels(study) || []
    const links = [
      ctx.link(boardHref(ctx, study.id), 'Board'),
      ctx.link(studyHref(ctx, study.id), 'Study sheet')
    ]
    if (compat.length >= 2) links.push(ctx.link(compareHref(ctx, study.id, compat.slice(0, 2)), 'Compare'))
    const validity = study.validity || {}
    const access = study.access || {}
    const validityText = validity.label
      ? validity.label + ' \u00b7 ' + (validity.passed ? 'requirements passed' : 'requirements not met')
      : 'Validity not reported'
    const validityClass = validity.passed ? 'public' : 'pilot'
    const kind = kindMeta(study.kind)
    const dates = []
    if (study.publishedAt) dates.push('published ' + study.publishedAt)
    dates.push(study.measuredAt ? 'measured ' + study.measuredAt : 'measured date not verified')
    const versions = 'VEA ' + (study.veaVersion || 'N/A') + ' \u00b7 guide ' + (study.guideVersion || 'N/A') +
      (study.rubricVersion ? ' \u00b7 rubric ' + study.rubricVersion : '')
    return '<article class="directory-row" data-study-id="' + esc(ctx, study.id) + '">' +
      '<p class="kicker">' + esc(ctx, kind.title + ' \u00b7 ' + dates.join(' \u00b7 ')) + '</p>' +
      '<h3><a class="textlink" href="' + esc(ctx, studyHref(ctx, study.id)) + '">' + esc(ctx, study.title || study.id) + '</a></h3>' +
      '<p>' + esc(ctx, study.question || study.summary || '') + '</p>' +
      '<div class="answer-meta">' +
        '<span><strong>Size / unit:</strong> ' + esc(ctx, studySizeText(study)) + '</span>' +
        '<span><strong>Versions:</strong> ' + esc(ctx, versions) + '</span>' +
        '<span><span class="status-tag ' + validityClass + '" title="' + esc(ctx, validity.note || '') + '">' +
          esc(ctx, validityText) + '</span></span>' +
        '<span><span class="status-tag public" title="' + esc(ctx, access.note || '') + '">Access: ' +
          esc(ctx, access.level || 'not reported') + '</span></span>' +
        (access.raw ? '<span><span class="status-tag restricted">Raw: ' + esc(ctx, access.raw) + '</span></span>' : '') +
      '</div>' +
      '<div class="buttons directory-links">' + links.join(' ') + '</div>' +
    '</article>'
  }

  function renderDirectory(root, ctx){
    const data = ctx.data
    const core = ctx.core
    const q = readDirectoryQuery(ctx)
    const ids = core.searchStudies(data, q)
    const studies = ids.map(function(id){ return core.getStudy(data, id) }).filter(Boolean)
    const groups = []
    const groupIndex = {}
    studies.forEach(function(study){
      const kind = study.kind === null || study.kind === undefined ? 'other' : String(study.kind)
      if (!Object.prototype.hasOwnProperty.call(groupIndex, kind)) {
        groupIndex[kind] = groups.length
        groups.push({kind: kind, items: []})
      }
      groups[groupIndex[kind]].items.push(study)
    })
    const totalStudies = core.studyIds(data).length
    const statusText = q
      ? (studies.length === 0
          ? 'No studies match "' + q + '".'
          : studies.length + ' study' + (studies.length === 1 ? '' : 'ies') + ' match' + (studies.length === 1 ? 'es' : '') +
            ' "' + q + '" across ' + groups.length + ' evidence type' + (groups.length === 1 ? '' : 's') + '.')
      : totalStudies + ' studies in ' + groups.length + ' evidence type' + (groups.length === 1 ? '' : 's') + '.'
    let content
    if (!studies.length) {
      content = '<div class="directory-empty">' +
        '<h2>No studies match</h2>' +
        '<p>No study matches <strong>' + esc(ctx, q) + '</strong> by model, recipe or study. ' +
          'Try a model name, a recipe such as website, or a study title.</p>' +
        '<button type="button" class="outline" data-directory-reset>Reset search</button>' +
      '</div>'
    } else {
      content = groups.map(function(g){ return renderDirectoryGroup(ctx, data, g.kind, g.items) }).join('')
    }
    root.innerHTML = '<div class="directory">' +
      '<header class="intro">' +
        '<div>' +
          '<p class="kicker">Results \u00b7 Study directory</p>' +
          '<h1>All studies</h1>' +
          '<p class="sub">Search by model, recipe or study. Entries are grouped by study kind and evidence type, one row per study rather than per board view.</p>' +
        '</div>' +
        '<a class="outline" href="' + esc(ctx, overviewHref(ctx)) + '">Overview</a>' +
      '</header>' +
      '<form class="directory-search" id="directory-search-form" role="search" aria-label="Search studies">' +
        '<label for="directory-q">Search by model, recipe or study</label>' +
        '<input id="directory-q" name="q" type="search" value="' + esc(ctx, q) + '" ' +
          'placeholder="e.g. DeepSeek, website, funnel, RONA" autocomplete="off" data-focus-key="directory-q">' +
        '<button type="submit" class="solid">Search</button>' +
        (q ? '<button type="button" class="outline" data-directory-reset>Clear</button>' : '') +
      '</form>' +
      '<p id="directory-status" class="sub" aria-live="polite">' + esc(ctx, statusText) + '</p>' +
      '<div id="directory-groups">' + content + '</div>' +
    '</div>'

    const form = root.querySelector('#directory-search-form')
    const input = root.querySelector('#directory-q')
    const current = q

    function apply(value){
      const v = String(value === null || value === undefined ? '' : value).trim()
      if (v === current) return
      const params = {}
      const existing = ctx.route && ctx.route.params ? ctx.route.params : {}
      Object.keys(existing).forEach(function(k){
        if (k !== 'q') params[k] = existing[k]
      })
      if (v !== '') params.q = v
      setTimeout(function(){
        ctx.applyRoute({name: 'directory', id: null, params: params}, {replace: true, rerender: true})
        const next = document.getElementById('directory-q')
        if (next && typeof next.focus === 'function') {
          try { next.focus({preventScroll: true}) } catch (e) { try { next.focus() } catch (e2) {} }
          try {
            const len = String(next.value || '').length
            next.setSelectionRange(len, len)
          } catch (e3) {}
        }
      }, 0)
    }

    if (form) {
      form.addEventListener('submit', function(e){
        e.preventDefault()
        apply(input ? input.value : '')
      })
    }
    if (input) {
      input.addEventListener('change', function(){ apply(input.value) })
      input.addEventListener('search', function(){ if (!input.value) apply('') })
    }
    root.addEventListener('click', function(e){
      const target = e.target
      if (!target || !target.closest) return
      const btn = target.closest('[data-directory-reset]')
      if (!btn || !root.contains(btn)) return
      e.preventDefault()
      if (input) input.value = ''
      if (current === '') {
        const next = document.getElementById('directory-q')
        if (next && typeof next.focus === 'function') {
          try { next.focus() } catch (e2) {}
        }
        return
      }
      apply('')
    })
  }

  V.views.overview = renderOverview
  V.views.directory = renderDirectory
})()
