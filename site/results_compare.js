'use strict';
(function(){
  const V = window.VEAR = window.VEAR || {};
  V.views = V.views || {};

  const MIN_COMPARE = 2;
  const MAX_COMPARE = 4;

  function escText(ctx, value){
    const text = value === null || value === undefined ? '' : String(value);
    if (ctx && typeof ctx.esc === 'function') return String(ctx.esc(text));
    return text.replace(/[&<>"']/g, c => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));
  }

  function numOrNull(v){
    if (v === null || v === undefined || v === '') return null;
    const n = typeof v === 'number' ? v : Number(v);
    return Number.isFinite(n) ? n : null;
  }

  function uniqueStrings(list){
    const out = [];
    for (const item of list) {
      if (item === null || item === undefined || item === '') continue;
      const s = String(item);
      if (out.indexOf(s) === -1) out.push(s);
    }
    return out;
  }

  function parseList(raw){
    if (raw === null || raw === undefined) return [];
    const source = Array.isArray(raw) ? raw.join(',') : String(raw);
    return uniqueStrings(source.split(',').map(part => part.trim()).filter(Boolean));
  }

  function fmtEffort(value){
    if (value === null || value === undefined || value === '') return 'Not reported';
    return String(value);
  }

  function fmtMetricNumber(ctx, value, metric){
    if (value === null || value === undefined || !Number.isFinite(Number(value))) return 'N/A';
    const precision = metric && metric.precision !== undefined && metric.precision !== null
      ? Number(metric.precision) : undefined;
    return typeof ctx.fmtNum === 'function' ? ctx.fmtNum(Number(value), precision) : String(Number(value));
  }

  function fmtObserved(ctx, value, metric, checksPassed, checksTotal){
    const n = numOrNull(value);
    if (n === null) return 'N/A';
    let text = fmtMetricNumber(ctx, n, metric);
    const unit = metric && metric.unit ? String(metric.unit) : '';
    if (unit) text += ' ' + unit;
    const cp = numOrNull(checksPassed);
    const ct = numOrNull(checksTotal);
    const metricId = metric && metric.id !== undefined && metric.id !== null ? String(metric.id) : '';
    if (cp !== null && ct !== null && (metricId === 'points' || metricId === 'score')) {
      text += ' (' + cp + '/' + ct + ')';
    }
    return text;
  }

  function classifyDelta(delta, metric, deltaText){
    if (deltaText === 'N/A' || delta === null || delta === undefined || !Number.isFinite(Number(delta))) {
      return {key: 'na', label: 'N/A', cls: 'delta-neutral'};
    }
    const n = Number(delta);
    if (n === 0) return {key: 'tie', label: 'tie', cls: 'delta-neutral'};
    const direction = metric && metric.direction ? String(metric.direction) : '';
    if (direction === 'lower') {
      return n < 0
        ? {key: 'improvement', label: 'improvement', cls: 'delta-good'}
        : {key: 'regression', label: 'regression', cls: 'delta-bad'};
    }
    if (direction === 'higher') {
      return n > 0
        ? {key: 'improvement', label: 'improvement', cls: 'delta-good'}
        : {key: 'regression', label: 'regression', cls: 'delta-bad'};
    }
    return {key: 'change', label: 'change', cls: 'delta-neutral'};
  }

  function deltaTextFor(pair, metric, core){
    if (!pair) return 'N/A';
    if (typeof core.formatDelta === 'function') return String(core.formatDelta(pair, metric, {}));
    return 'N/A';
  }

  function hashFor(ctx, routeObj){
    if (ctx && ctx.io && typeof ctx.io.buildHash === 'function') {
      return ctx.io.buildHash(routeObj);
    }
    const name = routeObj && routeObj.name ? String(routeObj.name) : 'overview';
    if (name === 'overview') return '#results';
    if (name === 'directory') return '#results/all';
    if (name === 'methodology') return '#results/methodology';
    if (name === 'changes') return '#results/changes';
    if (name === 'board' || name === 'study' || name === 'model') {
      return '#results/' + name + '/' + encodeURIComponent(routeObj.id === null || routeObj.id === undefined ? '' : String(routeObj.id));
    }
    if (name === 'compare') {
      const params = routeObj.params || {};
      const keys = Object.keys(params).filter(k => params[k] !== null && params[k] !== undefined && params[k] !== '').sort();
      if (!keys.length) return '#results/compare';
      return '#results/compare?' + keys.map(k => encodeURIComponent(k) + '=' + encodeURIComponent(String(params[k]))).join('&');
    }
    return '#results';
  }

  function linkFor(ctx, routeObj, label){
    const href = hashFor(ctx, routeObj);
    if (typeof ctx.link === 'function') return ctx.link(href, label);
    return '<a class="textlink" href="' + escText(ctx, href) + '">' + escText(ctx, label) + '</a>';
  }

  function applyRoute(ctx, routeObj){
    if (ctx && typeof ctx.applyRoute === 'function') {
      ctx.applyRoute(routeObj, {replace: true, rerender: true});
    } else if (ctx && typeof ctx.go === 'function') {
      ctx.go(hashFor(ctx, routeObj));
    }
  }

  function notify(ctx, message){
    if (ctx && typeof ctx.notify === 'function') ctx.notify(message);
  }

  function studyReasonUnsupported(study){
    if (study && String(study.id) === 'planner') {
      return 'Offline deterministic planner checks have no model variants or comparable metrics.';
    }
    return 'This study has no compatible model variants or selectable comparison metrics.';
  }

  function getConditionLabel(core, study, condition){
    if (typeof core.conditionLabel === 'function') return String(core.conditionLabel(study, condition));
    return condition === null || condition === undefined ? '' : String(condition);
  }

  function conditionDisplay(core, study, condition){
    const key = condition === null || condition === undefined ? '' : String(condition);
    if (!key) return 'N/A';
    const known = {none: 'No guide', v31: 'Guide 3.1', v32: 'Guide 3.2', plain: 'Plain', guide: 'Guide'};
    const label = known[key.toLowerCase()] || getConditionLabel(core, study, key);
    return label || key;
  }

  function modelMetaForStudy(core, data, study, metricId){
    const meta = {};
    let rows = [];
    try {
      rows = core.filterRows(study, {metric: metricId}).rows || [];
    } catch (e) { rows = []; }
    const consider = row => {
      if (!row || row.modelKey === null || row.modelKey === undefined) return;
      const key = String(row.modelKey);
      if (meta[key]) return;
      meta[key] = {
        modelKey: key,
        label: row.label || row.modelLabel || key,
        modelLabel: row.modelLabel || row.label || key,
        modelId: row.modelId || null,
        runtime: row.runtime === undefined ? null : row.runtime,
        provider: row.provider === undefined ? null : row.provider,
        effort: row.effort === undefined ? null : row.effort
      };
    };
    for (const row of rows) consider(row);
    if (Array.isArray(study.variants)) {
      for (const v of study.variants) {
        if (!v) continue;
        consider({
          modelKey: v.modelKey, label: v.label, modelLabel: v.modelLabel,
          modelId: v.modelId, runtime: v.runtime, provider: v.provider, effort: v.effort
        });
      }
    }
    for (const key of Object.keys(meta)) {
      const model = core.getModel(data, key);
      if (model) {
        meta[key].modelId = meta[key].modelId || model.modelId || null;
        if (!meta[key].label) meta[key].label = model.label || model.modelLabel || key;
        if (!meta[key].modelLabel) meta[key].modelLabel = model.modelLabel || meta[key].label;
      }
    }
    return meta;
  }

  function collectVersionValues(study, core, metricId){
    let rows = [];
    try {
      rows = core.filterRows(study, {metric: metricId}).rows || [];
    } catch (e) { rows = []; }
    const isVersionValue = value => {
      if (value === null || value === undefined || value === '') return false;
      const text = String(value).trim();
      if (!text || /^none$/i.test(text) || /^baseline$/i.test(text)) return false;
      return /^v?\d+(?:\.\d+)*$/i.test(text);
    };
    const versions = uniqueStrings(rows.map(r => r.protocolVersion).filter(isVersionValue));
    if (versions.length < 2 && Array.isArray(study.variants)) {
      for (const v of study.variants) {
        if (!v) continue;
        const pv = v.protocolVersion !== undefined ? v.protocolVersion : v.version;
        if (isVersionValue(pv) && versions.indexOf(String(pv)) === -1) versions.push(String(pv));
      }
    }
    versions.sort((a, b) => {
      const na = Number(a);
      const nb = Number(b);
      if (Number.isFinite(na) && Number.isFinite(nb) && na !== nb) return nb - na;
      return String(b).localeCompare(String(a), undefined, {numeric: true});
    });
    return versions;
  }

  function makeRouteParams(studyId, modelKeys, metricId, version){
    const params = {study: String(studyId)};
    if (modelKeys && modelKeys.length) params.models = modelKeys.map(String).join(',');
    if (metricId !== null && metricId !== undefined && metricId !== '') params.metric = String(metricId);
    if (version !== null && version !== undefined && version !== '') params.version = String(version);
    return params;
  }

  function buildCompareRoute(studyId, modelKeys, metricId, version){
    return {name: 'compare', id: null, params: makeRouteParams(studyId, modelKeys, metricId, version)};
  }

  function buildBaseEntry(ctx, core, study, model, metric, meta, pairsByModel, rowsByModelCondition, version){
    const E = value => escText(ctx, value);
    const modelKey = String(model.modelKey);
    const m = meta[modelKey] || {};
    const label = model.modelLabel || model.label || m.modelLabel || m.label || modelKey;
    const shortLabel = model.label || m.label || label;
    const runtime = model.runtime !== undefined && model.runtime !== null ? model.runtime : (m.runtime === undefined ? null : m.runtime);
    const provider = model.provider !== undefined && model.provider !== null ? model.provider : (m.provider === undefined ? null : m.provider);
    const effort = model.effort !== undefined ? model.effort : (m.effort === undefined ? null : m.effort);
    const modelId = m.modelId || null;
    const metricId = String(metric.id);
    const pair = pairsByModel[modelKey] || null;
    const conditions = [];
    const variantList = Array.isArray(model.variants) ? model.variants : [];
    const allConditionRows = rowsByModelCondition[modelKey] || [];

    function variantValue(variant){
      if (!variant || !variant.values) return null;
      return numOrNull(variant.values[metricId]);
    }

    let mode = 'observed';
    let base = null;
    let result = null;
    let missingReason = '';
    let pairedPair = null;
    let perTask = [];

    if (pair) {
      mode = 'paired';
      pairedPair = pair;
      const baseMissing = pair.base === null || pair.base === undefined
        ? (pair.missingReason || 'missing plain value') : '';
      const resultMissing = pair.guided === null || pair.guided === undefined
        ? (pair.missingReason || 'missing guide value') : '';
      base = {
        condition: 'plain',
        label: getConditionLabel(core, study, 'plain'),
        value: numOrNull(pair.base),
        text: fmtObserved(ctx, pair.base, metric, pair.plainChecks, pair.plainChecksTotal),
        checksPassed: numOrNull(pair.plainChecks),
        checksTotal: numOrNull(pair.plainChecksTotal),
        missingReason: baseMissing
      };
      result = {
        condition: 'guide',
        label: getConditionLabel(core, study, 'guide'),
        value: numOrNull(pair.guided),
        text: fmtObserved(ctx, pair.guided, metric, pair.guideChecks, pair.guideChecksTotal),
        checksPassed: numOrNull(pair.guideChecks),
        checksTotal: numOrNull(pair.guideChecksTotal),
        missingReason: resultMissing
      };
      missingReason = pair.missingReason || '';
    } else if (version !== null && version !== undefined && version !== '') {
      mode = 'version';
      const baseRow = rowsByModelCondition[modelKey] && rowsByModelCondition[modelKey].find
        ? rowsByModelCondition[modelKey].find(r => String(r.condition) === 'none')
        : null;
      const resultVariant = variantList.length ? variantList[0] : null;
      const baseVal = baseRow ? numOrNull(baseRow.values && baseRow.values[metricId]) : null;
      const resultVal = resultVariant ? variantValue(resultVariant) : null;
      const baseLabel = conditionDisplay(core, study, 'none');
      const resultCondition = resultVariant && resultVariant.condition !== undefined && resultVariant.condition !== null
        ? String(resultVariant.condition) : ('v' + String(version).replace('.', ''));
      const resultLabel = conditionDisplay(core, study, resultCondition);
      const baseChecks = baseRow ? baseRow.checksPassed : null;
      const baseChecksTotal = baseRow ? baseRow.checksTotal : null;
      const resultChecks = resultVariant ? resultVariant.checksPassed : null;
      const resultChecksTotal = resultVariant ? resultVariant.checksTotal : null;
      const baseMissing = baseRow && baseVal === null
        ? String((baseRow.missingReasons && baseRow.missingReasons[metricId]) || 'missing baseline value')
        : (!baseRow ? 'missing baseline condition none' : '');
      const resultMissing = resultVal === null
        ? String((resultVariant && resultVariant.missingReasons && resultVariant.missingReasons[metricId]) || (resultVariant ? 'missing value' : 'missing version variant'))
        : '';
      base = {
        condition: 'none',
        label: baseLabel,
        value: baseVal,
        text: fmtObserved(ctx, baseVal, metric, baseChecks, baseChecksTotal),
        checksPassed: numOrNull(baseChecks),
        checksTotal: numOrNull(baseChecksTotal),
        missingReason: baseMissing
      };
      result = {
        condition: resultCondition,
        label: resultLabel,
        value: resultVal,
        text: fmtObserved(ctx, resultVal, metric, resultChecks, resultChecksTotal),
        checksPassed: numOrNull(resultChecks),
        checksTotal: numOrNull(resultChecksTotal),
        missingReason: resultMissing
      };
      missingReason = [baseMissing, resultMissing].filter(Boolean).join('; ');
      if (baseRow) {
        const p = {base: base.value, guided: result.value, delta: null, deltaPct: null, deltaPoints: null};
        if (p.base !== null && p.guided !== null) {
          p.delta = p.guided - p.base;
          if (p.base !== 0) {
            const pct = 100 * p.delta / p.base;
            p.deltaPct = Number.isFinite(pct) ? pct : null;
          }
          if (String(metric.deltaMode) === 'percentage-points') {
            const denom = numOrNull(metric.denominatorValue);
            if (denom !== null && denom !== 0) {
              const pts = 100 * p.delta / denom;
              p.deltaPoints = Number.isFinite(pts) ? pts : null;
            }
          }
        }
        const text = deltaTextFor(p, metric, core);
        pairedPair = p;
        result.deltaText = text;
        result.deltaValue = p.delta;
        result.deltaPct = p.deltaPct;
        result.deltaPoints = p.deltaPoints;
      }
    } else {
      mode = 'observed';
      const firstVariant = variantList.length ? variantList[0] : null;
      if (firstVariant) {
        const val = variantValue(firstVariant);
        const missing = val === null
          ? String((firstVariant.missingReasons && firstVariant.missingReasons[metricId]) || (firstVariant.status === 'not-measured' ? 'not measured' : 'missing value'))
          : '';
        base = {
          condition: null,
          label: 'No paired condition',
          value: null,
          text: 'N/A',
          checksPassed: null,
          checksTotal: null,
          missingReason: 'No paired condition'
        };
        result = {
          condition: firstVariant.condition !== undefined && firstVariant.condition !== null ? String(firstVariant.condition) : null,
          label: conditionDisplay(core, study, firstVariant.condition),
          value: val,
          text: fmtObserved(ctx, val, metric, firstVariant.checksPassed, firstVariant.checksTotal),
          checksPassed: numOrNull(firstVariant.checksPassed),
          checksTotal: numOrNull(firstVariant.checksTotal),
          missingReason: missing
        };
        missingReason = missing;
      } else {
        base = {
          condition: null, label: 'No paired condition', value: null, text: 'N/A',
          checksPassed: null, checksTotal: null, missingReason: ''
        };
        result = {
          condition: null, label: 'Result', value: null, text: 'N/A',
          checksPassed: null, checksTotal: null,
          missingReason: 'No variant matched the selected conditions'
        };
        missingReason = result.missingReason;
      }
    }

    if (mode === 'paired' && variantList.length) {
      for (const v of variantList) {
        const val = variantValue(v);
        const condKey = v.condition === undefined || v.condition === null ? '' : String(v.condition);
        const condMissing = val === null
          ? String((v.missingReasons && v.missingReasons[metricId]) || (v.status === 'not-measured' ? 'not measured' : 'missing value'))
          : '';
        conditions.push({
          condition: condKey,
          label: conditionDisplay(core, study, condKey),
          text: fmtObserved(ctx, val, metric, v.checksPassed, v.checksTotal),
          checksPassed: numOrNull(v.checksPassed),
          checksTotal: numOrNull(v.checksTotal),
          missingReason: condMissing
        });
      }
    } else if (version !== null && version !== undefined && version !== '') {
      for (const row of allConditionRows) {
        const val = numOrNull(row.values && row.values[metricId]);
        const condKey = row.condition === undefined || row.condition === null ? '' : String(row.condition);
        const condMissing = val === null
          ? String((row.missingReasons && row.missingReasons[metricId]) || 'missing value')
          : '';
        conditions.push({
          condition: condKey,
          label: conditionDisplay(core, study, condKey),
          text: fmtObserved(ctx, val, metric, row.checksPassed, row.checksTotal),
          checksPassed: numOrNull(row.checksPassed),
          checksTotal: numOrNull(row.checksTotal),
          missingReason: condMissing
        });
      }
    } else if (variantList.length) {
      for (const v of variantList) {
        const val = variantValue(v);
        const condKey = v.condition === undefined || v.condition === null ? '' : String(v.condition);
        const condMissing = val === null
          ? String((v.missingReasons && v.missingReasons[metricId]) || (v.status === 'not-measured' ? 'not measured' : 'missing value'))
          : '';
        conditions.push({
          condition: condKey,
          label: conditionDisplay(core, study, condKey),
          text: fmtObserved(ctx, val, metric, v.checksPassed, v.checksTotal),
          checksPassed: numOrNull(v.checksPassed),
          checksTotal: numOrNull(v.checksTotal),
          missingReason: condMissing
        });
      }
    }

    let deltaText = 'N/A';
    let deltaKind = {key: 'na', label: 'N/A', cls: 'delta-neutral'};
    if (mode === 'paired' && pairedPair) {
      deltaText = deltaTextFor(pairedPair, metric, core);
      deltaKind = classifyDelta(pairedPair.delta, metric, deltaText);
    } else if (mode !== 'observed' && result && result.deltaText !== undefined) {
      deltaText = result.deltaText;
      deltaKind = classifyDelta(result.deltaValue, metric, deltaText);
    } else if (result && result.value !== null && base && base.value !== null && mode !== 'observed') {
      const p = {base: base.value, guided: result.value};
      p.delta = p.guided - p.base;
      p.deltaPct = p.base !== 0 ? Number((100 * p.delta / p.base).toFixed(12)) : null;
      p.deltaPoints = null;
      if (String(metric.deltaMode) === 'percentage-points' && numOrNull(metric.denominatorValue)) {
        p.deltaPoints = 100 * p.delta / numOrNull(metric.denominatorValue);
      }
      deltaText = deltaTextFor(p, metric, core);
      deltaKind = classifyDelta(p.delta, metric, deltaText);
    }

    if (String(study.id) === 'three-files' && pair) {
      perTask = buildThreeFilesTaskRows(ctx, core, study, pair, metric);
    }

    const conditionText = conditions.map(c => {
      const key = c.condition === null || c.condition === undefined ? '' : String(c.condition);
      const label = c.label === null || c.label === undefined ? '' : String(c.label);
      if (key && label && key.toLowerCase() !== label.toLowerCase()) return key + ' \u00b7 ' + label;
      return label || key;
    }).join('; ');
    return {
      modelKey: modelKey,
      label: shortLabel,
      modelLabel: label,
      modelId: modelId,
      runtime: runtime,
      provider: provider,
      effort: effort,
      mode: mode,
      base: base,
      result: result,
      delta: {
        text: deltaText,
        kind: deltaKind,
        value: pairedPair ? pairedPair.delta : (result && result.deltaValue !== undefined ? result.deltaValue : null),
        pct: pairedPair ? pairedPair.deltaPct : (result && result.deltaPct !== undefined ? result.deltaPct : null),
        points: pairedPair ? pairedPair.deltaPoints : (result && result.deltaPoints !== undefined ? result.deltaPoints : null)
      },
      conditions: conditions,
      missingReason: missingReason || '',
      perTask: perTask,
      conditionText: conditionText
    };
  }

  function buildThreeFilesTaskRows(ctx, core, study, pair, metric){
    const obs = Array.isArray(study.observations) ? study.observations : [];
    if (!obs.length) return [];
    const tasks = Array.isArray(study.tasks) && study.tasks.length
      ? study.tasks
      : uniqueStrings(obs.map(o => o.taskId)).map(id => ({id: id, label: id}));
    const plainId = pair.plainVariantId;
    const guideId = pair.guideVariantId;
    const rows = [];
    for (const task of tasks) {
      if (!task) continue;
      const taskId = String(task.id === undefined || task.id === null ? '' : task.id);
      const plainObs = obs.find(o => String(o.variantId) === String(plainId) && String(o.taskId) === taskId);
      const guideObs = obs.find(o => String(o.variantId) === String(guideId) && String(o.taskId) === taskId);
      if (!plainObs && !guideObs) continue;
      const plainChecks = plainObs ? numOrNull(plainObs.checksPassed) : null;
      const guideChecks = guideObs ? numOrNull(guideObs.checksPassed) : null;
      const total = numOrNull((plainObs && plainObs.checksTotal) || (guideObs && guideObs.checksTotal)) || 5;
      let delta = null;
      let deltaPoints = null;
      if (plainChecks !== null && guideChecks !== null) {
        delta = guideChecks - plainChecks;
        deltaPoints = total ? 100 * delta / total : null;
      }
      const deltaText = delta === null
        ? 'N/A'
        : deltaTextFor({base: plainChecks, guided: guideChecks, delta: delta, deltaPoints: deltaPoints, deltaMode: 'percentage-points', denominatorValue: total}, metric, core);
      const kind = classifyDelta(delta, metric, deltaText);
      rows.push({
        taskId: taskId,
        taskLabel: task.label || taskId,
        baseText: plainObs ? plainChecks + '/' + plainObs.checksTotal : 'N/A',
        resultText: guideObs ? guideChecks + '/' + guideObs.checksTotal : 'N/A',
        deltaText: deltaText,
        deltaKind: kind,
        base: plainChecks,
        result: guideChecks
      });
    }
    return rows;
  }

  function renderCompareEmpty(ctx, message, linksHtml){
    const E = value => escText(ctx, value);
    return '<section class="compare">' +
      '<div class="intro"><div><p class="kicker">Compare models</p><h1>Compare <i>models</i></h1>' +
      '<p class="sub">Choose a comparable study, a supported metric and 2\u20134 models. Comparisons stay within the studied conditions.</p></div></div>' +
      '<div class="empty-state"><p>' + E(message) + '</p>' + (linksHtml ? '<div class="buttons">' + linksHtml + '</div>' : '') + '</div>' +
      '</section>';
  }

  function studySelectHtml(ctx, core, data, studyOptions, selectedId, supportedSet){
    const E = value => escText(ctx, value);
    const parts = [];
    for (const s of studyOptions) {
      if (!s) continue;
      const id = String(s.id);
      const label = String(s.shortTitle || s.title || id);
      const supported = supportedSet.indexOf(id) !== -1;
      const suffix = supported ? '' : ' \u2014 not comparable: ' + studyReasonUnsupported(s);
      parts.push('<option value="' + E(id) + '"' + (id === String(selectedId) ? ' selected' : '') + (supported ? '' : ' disabled') + '>' +
        E(label + suffix) + '</option>');
    }
    return '<div class="control-field"><label for="compare-study">Study</label>' +
      '<select id="compare-study" data-compare-control="study">' + parts.join('') + '</select></div>';
  }

  function renderCompareNotices(ctx, notices){
    if (!notices || !notices.length) return '';
    return '<div class="notice notice-warn" role="status"><strong>Context warnings</strong><ul>' +
      notices.map(n => '<li>' + escText(ctx, n) + '</li>').join('') + '</ul></div>';
  }

  function compareNotesHtml(ctx, study, metric, entries){
    const E = value => escText(ctx, value);
    const notes = [];
    const access = study.access || null;
    if (metric.comparability) {
      notes.push('<p class="compare-note"><strong>Comparability.</strong> ' + E(metric.comparability) + '</p>');
    }
    notes.push('<p class="compare-note"><strong>Reading the delta.</strong> Result minus base. For lower-is-better metrics (time, tokens, bytes, calls), a negative change is an improvement and a positive change is a regression. For higher-is-better metrics (checks, points, score, tasks passed), a positive change is an improvement and a negative change is a regression. A zero delta is a tie, not a win. N/A means the value is missing or the relative baseline is zero; values are never non-finite.</p>');
    notes.push('<p class="compare-note"><strong>No overall champion.</strong> Values stay within this study, metric and condition. Different tasks, rubrics and protocols are not combined into a composite, Elo rating, percentile or confidence interval (n=1 per condition where applicable).</p>');
    const unknownEffort = entries.filter(e => e.effort === null || e.effort === undefined || e.effort === '').map(e => e.modelLabel || e.modelKey);
    if (unknownEffort.length) {
      notes.push('<p class="compare-note"><strong>Effort context.</strong> Effort is not reported for ' + unknownEffort.map(name => escText(ctx, name)).join(', ') + '; it is shown as “Not reported” and never assumed.</p>');
    }
    if (String(study.id) === 'rona') {
      notes.push('<p class="compare-note">Time includes network latency and excludes guide preparation. Volume includes API totals plus separately reported cache reads without double counting; billing and cost were not measured.</p>');
    } else if (String(study.id) === 'three-files') {
      notes.push('<p class="compare-note">Checks are summed out of 15 total (3 artifacts \u00d7 5 checks); per-artifact changes use denominator 5 and show percentage points. Markdown fences and call-order fixes are described on the board; raw HTML is not embedded.</p>');
    } else if (String(study.id) === 'guides') {
      notes.push('<p class="compare-note">Primary scores are points out of 48 multiple-choice items; the post hoc follow-up is separate and not merged. Guide 3.1 and 3.2 prompts changed and are not a direct trend.</p>');
    } else if (String(study.id) === 'mcp') {
      notes.push('<p class="compare-note">Transport replay only: calls and serialized bytes for identical instructions. Website and all-recipe totals stay separate; no provider, speed, token or cost savings are inferred.</p>');
    } else if (String(study.id) === 'routing') {
      notes.push('<p class="compare-note">Old Study 01 five approaches: descriptive only, not a general winner or cross-model parity claim. Fixed methods have no routing selection, so exact matches are N/A, not zero; README totals and per-call averages are different bases.</p>');
    }
    const limited = access && (access.raw === 'restricted' || access.level === 'public-summary');
    if (limited) {
      notes.push('<p class="compare-note limited-access"><strong>Limited access.</strong> ' +
        E(access.note || 'Only public summary values are shown.') +
        ' Raw restricted pages, HTML, logs and answer text are not embedded here. Visual comparison is not offered: there is no approved design-quality rubric or public artifact set, and no disabled placeholder button is shown.</p>');
    } else {
      notes.push('<p class="compare-note limited-access"><strong>Visual comparison.</strong> Not offered because there is no approved design-quality rubric or public artifact set; functional checks only.</p>');
    }
    if (entries.length > 2) {
      notes.push('<p class="compare-note">On narrow screens the cards stay at most two columns side by side; the semantic table below scrolls horizontally and keeps all ' + entries.length + ' models available.</p>');
    }
    return notes.join('');
  }

  function exportCompareData(ctx, core, study, metric, version, entries){
    const columns = [
      {key: 'study_id', label: 'study_id'},
      {key: 'study_title', label: 'study_title'},
      {key: 'metric_id', label: 'metric_id'},
      {key: 'metric_label', label: 'metric_label'},
      {key: 'unit', label: 'unit'},
      {key: 'denominator', label: 'denominator'},
      {key: 'model_key', label: 'model_key'},
      {key: 'model_label', label: 'model_label'},
      {key: 'model_id', label: 'model_id'},
      {key: 'runtime', label: 'runtime'},
      {key: 'provider', label: 'provider'},
      {key: 'effort', label: 'effort'},
      {key: 'conditions', label: 'conditions'},
      {key: 'base_label', label: 'base_label'},
      {key: 'base_value', label: 'base_value'},
      {key: 'result_label', label: 'result_label'},
      {key: 'result_value', label: 'result_value'},
      {key: 'delta', label: 'delta'},
      {key: 'delta_pct', label: 'delta_pct'},
      {key: 'delta_points', label: 'delta_points'},
      {key: 'delta_text', label: 'delta_text'},
      {key: 'delta_classification', label: 'delta_classification'},
      {key: 'checks_passed', label: 'checks_passed'},
      {key: 'checks_total', label: 'checks_total'},
      {key: 'missing_reason', label: 'missing_reason'}
    ];
    const rows = entries.map(entry => ({
      study_id: String(study.id),
      study_title: String(study.title || study.shortTitle || study.id),
      metric_id: String(metric.id),
      metric_label: String(metric.label || metric.id),
      unit: metric.unit || '',
      denominator: metric.denominator || '',
      model_key: entry.modelKey,
      model_label: entry.modelLabel,
      model_id: entry.modelId || '',
      runtime: entry.runtime === null || entry.runtime === undefined ? 'Not reported' : String(entry.runtime),
      provider: entry.provider === null || entry.provider === undefined ? 'Not reported' : String(entry.provider),
      effort: fmtEffort(entry.effort),
      conditions: entry.conditions.map(c => (c.condition ? c.condition + ' | ' : '') + c.label + ' = ' + c.text).join('; '),
      base_label: entry.base ? entry.base.label : '',
      base_value: entry.base ? entry.base.value : null,
      result_label: entry.result ? entry.result.label : '',
      result_value: entry.result ? entry.result.value : null,
      delta: entry.delta.value,
      delta_pct: entry.delta.pct,
      delta_points: entry.delta.points,
      delta_text: entry.delta.text,
      delta_classification: entry.delta.kind.label,
      checks_passed: entry.result ? entry.result.checksPassed : null,
      checks_total: entry.result ? entry.result.checksTotal : null,
      missing_reason: entry.missingReason || ''
    }));
    return {columns: columns, rows: rows};
  }

  function wireCompare(root, ctx, state){
    const E = value => escText(ctx, value);
    const core = ctx.core;
    const study = state.study;
    const metricObj = state.metricObj;
    const version = state.version;
    const versions = state.versions || [];
    const compatible = state.compatible || [];
    const selected = state.selected || [];
    const entries = state.entries || [];
    const exportData = state.exportData;

    const routeFor = (studyId, models, metricId, ver) => buildCompareRoute(studyId, models, metricId, ver);

    const studySelect = root.querySelector ? root.querySelector('[data-compare-control="study"]') : null;
    if (studySelect && typeof studySelect.addEventListener === 'function') {
      studySelect.addEventListener('change', () => {
        const nextId = studySelect.value;
        const nextStudy = core.getStudy(ctx.data, nextId);
        if (!nextStudy) return;
        const nextCompat = core.compatibleModels(nextStudy);
        if (!nextCompat.length) {
          applyRoute(ctx, {name: 'compare', id: null, params: {study: String(nextId)}});
          return;
        }
        const count = Math.min(MIN_COMPARE, nextCompat.length);
        const nextModels = nextCompat.slice(0, count);
        applyRoute(ctx, routeFor(nextId, nextModels, null, null));
      });
    }

    const metricSelect = root.querySelector ? root.querySelector('[data-compare-control="metric"]') : null;
    if (metricSelect && typeof metricSelect.addEventListener === 'function') {
      metricSelect.addEventListener('change', () => {
        const ver = versions.length > 1 ? version : null;
        applyRoute(ctx, routeFor(study.id, selected, metricSelect.value, ver));
      });
    }

    const versionSelect = root.querySelector ? root.querySelector('[data-compare-control="version"]') : null;
    if (versionSelect && typeof versionSelect.addEventListener === 'function') {
      versionSelect.addEventListener('change', () => {
        applyRoute(ctx, routeFor(study.id, selected, metricObj.id, versionSelect.value));
      });
    }

    const statusNode = root.querySelector ? root.querySelector('#compare-status') : null;
    const checkboxes = root.querySelectorAll ? Array.prototype.slice.call(root.querySelectorAll('[data-compare-model]')) : [];
    const minModels = Math.min(MIN_COMPARE, compatible.length);
    const maxModels = Math.min(MAX_COMPARE, compatible.length);
    for (const box of checkboxes) {
      if (typeof box.addEventListener !== 'function') continue;
      box.addEventListener('change', () => {
        let checked = checkboxes.filter(cb => cb.checked).map(cb => String(cb.value));
        if (checked.length < minModels) {
          if (box.checked) box.checked = false; else box.checked = true;
          const message = minModels === 1
            ? 'Select at least 1 model to compare.'
            : 'Select at least ' + minModels + ' models to compare.';
          if (statusNode) statusNode.textContent = message;
          notify(ctx, message);
          return;
        }
        if (checked.length > maxModels) {
          if (box.checked) box.checked = false; else box.checked = true;
          const message = 'Compare up to ' + maxModels + ' models at a time.';
          if (statusNode) statusNode.textContent = message;
          notify(ctx, message);
          return;
        }
        checked = compatible.filter(key => checked.indexOf(key) !== -1);
        if (statusNode) statusNode.textContent = 'Comparing ' + checked.length + ' models.';
        const ver = versions.length > 1 ? version : null;
        applyRoute(ctx, routeFor(study.id, checked, metricObj.id, ver));
      });
    }

    const copyBtn = root.querySelector ? root.querySelector('[data-action="copy-compare-link"]') : null;
    if (copyBtn && typeof copyBtn.addEventListener === 'function') {
      copyBtn.addEventListener('click', () => {
        const ver = versions.length > 1 ? version : null;
        const routeObj = routeFor(study.id, selected, metricObj.id, ver);
        if (ctx && typeof ctx.copyLink === 'function') {
          ctx.copyLink(routeObj);
        } else {
          notify(ctx, 'Link copying is unavailable');
        }
      });
    }

    const exportCsvBtn = root.querySelector ? root.querySelector('[data-action="export-csv"]') : null;
    const exportJsonBtn = root.querySelector ? root.querySelector('[data-action="export-json"]') : null;
    const baseName = 'vea-compare-' + String(study.id).replace(/[^a-zA-Z0-9]+/g, '-').toLowerCase() +
      '-' + String(metricObj.id).replace(/[^a-zA-Z0-9]+/g, '-').toLowerCase() +
      (versions.length > 1 && version ? '-' + String(version).replace(/[^a-zA-Z0-9]+/g, '-').toLowerCase() : '');
    function runExport(format, filename){
      if (!exportData) return;
      if (ctx && typeof ctx.exportFile === 'function') {
        ctx.exportFile(format, filename, exportData.columns, exportData.rows);
      } else {
        notify(ctx, 'Export is unavailable');
      }
    }
    if (exportCsvBtn && typeof exportCsvBtn.addEventListener === 'function') {
      exportCsvBtn.addEventListener('click', () => runExport('csv', baseName + '.csv'));
    }
    if (exportJsonBtn && typeof exportJsonBtn.addEventListener === 'function') {
      exportJsonBtn.addEventListener('click', () => runExport('json', baseName + '.json'));
    }
  }

  function compareView(root, ctx){
    const core = ctx && ctx.core;
    const data = ctx && ctx.data;
    if (!root || !core || !data) return;
    const route = ctx.route || {};
    const params = route.params || {};
    const E = value => escText(ctx, value);

    const studyOptions = core.studyIds(data).map(id => core.getStudy(data, id)).filter(Boolean);
    const supportedIds = [];
    const compatibleCache = {};
    for (const s of studyOptions) {
      const id = String(s.id);
      let compat = [];
      try { compat = core.compatibleModels(s) || []; } catch (e) { compat = []; }
      compatibleCache[id] = compat;
      if (compat.length) supportedIds.push(id);
    }

    let requestedStudyId = params.study !== undefined && params.study !== null && params.study !== '' ? String(params.study).trim().toLowerCase() : '';
    let study = requestedStudyId ? core.getStudy(data, requestedStudyId) : null;
    const notices = [];
    if (!study && requestedStudyId) {
      notices.push('Study "' + requestedStudyId + '" was not found; showing ' + (supportedIds[0] || 'the first study') + '.');
    }
    if (!study) {
      requestedStudyId = supportedIds[0] || (studyOptions[0] ? String(studyOptions[0].id) : '');
      study = requestedStudyId ? core.getStudy(data, requestedStudyId) : null;
    }
    if (!study) {
      root.innerHTML = renderCompareEmpty(ctx, 'No studies are available to compare.', '');
      return;
    }
    const studyId = String(study.id);
    const compatible = compatibleCache[studyId] || [];

    if (!compatible.length) {
      const controls = '<div class="compare-controls" role="group" aria-label="Comparison controls">' +
        studySelectHtml(ctx, core, data, studyOptions, studyId, supportedIds) + '</div>';
      const boardLink = linkFor(ctx, {name: 'board', id: studyId, params: {}}, 'Open ' + (study.shortTitle || study.title || studyId) + ' board');
      const sheetLink = linkFor(ctx, {name: 'study', id: studyId, params: {}}, 'Evidence sheet');
      const dirLink = linkFor(ctx, {name: 'directory', id: null, params: {}}, 'All studies');
      const reason = studyReasonUnsupported(study);
      const detailText = studyId === 'planner'
        ? 'Planner is a deterministic offline check with 130 replays, not a model comparison. No metric or model controls are shown because none are comparable.'
        : 'This study cannot be compared by model; no metric or model controls are shown.';
      const extra = '<div class="notice notice-warn" role="status"><strong>Not comparable by model.</strong> ' +
        E(reason) + ' Use the study board or evidence sheet instead.</div>';
      root.innerHTML = '<section class="compare">' +
        '<div class="intro"><div><p class="kicker">Compare models</p><h1>Compare <i>models</i></h1>' +
        '<p class="sub">Choose a comparable study and 2\u20134 models. Unsupported studies stay visible with the reason instead of fake controls.</p></div></div>' +
        controls + extra + '<div class="empty-state"><p>' + E(detailText) + '</p><div class="buttons">' +
        boardLink + sheetLink + dirLink + '</div></div></section>';
      const studySelect = root.querySelector ? root.querySelector('[data-compare-control="study"]') : null;
      if (studySelect && typeof studySelect.addEventListener === 'function') {
        studySelect.addEventListener('change', () => {
          const nextId = studySelect.value;
          const nextStudy = core.getStudy(ctx.data, nextId);
          if (!nextStudy) return;
          const nextCompat = core.compatibleModels(nextStudy);
          if (!nextCompat.length) {
            applyRoute(ctx, {name: 'compare', id: null, params: {study: String(nextId)}});
            return;
          }
          applyRoute(ctx, buildCompareRoute(nextId, nextCompat.slice(0, Math.min(MIN_COMPARE, nextCompat.length)), null, null));
        });
      }
      return;
    }

    const selectable = typeof core.selectableMetrics === 'function' ? (core.selectableMetrics(study) || []) : [];
    if (!selectable.length) {
      root.innerHTML = renderCompareEmpty(ctx, 'No selectable metrics are available for this study.', linkFor(ctx, {name: 'directory', id: null, params: {}}, 'All studies'));
      return;
    }
    const requestedMetricId = params.metric !== undefined && params.metric !== null && params.metric !== '' ? String(params.metric) : '';
    let metricObj = null;
    if (requestedMetricId) {
      metricObj = selectable.find(m => m && String(m.id) === requestedMetricId) || null;
      if (!metricObj) {
        notices.push('Metric "' + requestedMetricId + '" is not selectable for this study; showing the default supported metric.');
      }
    }
    if (!metricObj) {
      const fallback = typeof core.defaultMetric === 'function' ? core.defaultMetric(study) : null;
      metricObj = fallback && selectable.some(m => m && String(m.id) === String(fallback.id))
        ? selectable.find(m => m && String(m.id) === String(fallback.id))
        : selectable[0];
    }
    const metricId = String(metricObj.id);

    const versions = collectVersionValues(study, core, metricId);
    let version = null;
    const versionApplies = versions.length > 1;
    if (versionApplies) {
      const requestedVersion = params.version !== undefined && params.version !== null && params.version !== '' ? String(params.version) : '';
      if (requestedVersion) {
        version = versions.indexOf(requestedVersion) !== -1 ? requestedVersion : null;
        if (!version) notices.push('Version "' + requestedVersion + '" is not available for this study; showing ' + versions[0] + '.');
      }
      if (!version) version = versions[0];
    }

    const requestedModels = parseList(params.models);
    const unknownModels = requestedModels.filter(k => compatible.indexOf(k) === -1);
    if (unknownModels.length) {
      notices.push('Ignored model' + (unknownModels.length > 1 ? 's' : '') + ' not present in this study: ' + unknownModels.join(', ') + '.');
    }
    let selected = compatible.filter(k => requestedModels.indexOf(k) !== -1);
    const minModels = Math.min(MIN_COMPARE, compatible.length);
    const maxModels = Math.min(MAX_COMPARE, compatible.length);
    if (selected.length === 0) {
      selected = compatible.slice(0, minModels);
    } else if (selected.length < minModels) {
      for (const key of compatible) {
        if (selected.length >= minModels) break;
        if (selected.indexOf(key) === -1) selected.push(key);
      }
      notices.push('Selected at least ' + minModels + ' models to compare.');
    } else if (selected.length > maxModels) {
      const dropped = selected.slice(maxModels);
      selected = selected.slice(0, maxModels);
      notices.push('Showing the first ' + maxModels + ' models; omitted: ' + dropped.join(', ') + '.');
    }
    selected = compatible.filter(k => selected.indexOf(k) !== -1);

    const meta = modelMetaForStudy(core, data, study, metricId);
    const rowsByModelCondition = {};
    let allRows = [];
    try { allRows = core.filterRows(study, {metric: metricId}).rows || []; } catch (e) { allRows = []; }
    for (const row of allRows) {
      if (!row || row.modelKey === null || row.modelKey === undefined) continue;
      const key = String(row.modelKey);
      if (!rowsByModelCondition[key]) rowsByModelCondition[key] = [];
      rowsByModelCondition[key].push(row);
    }

    let compareResult;
    try {
      compareResult = core.compareRows(study, selected, {metric: metricId, version: versionApplies ? version : undefined});
    } catch (e) {
      compareResult = {studyId: studyId, metricId: metricId, models: [], warnings: ['compare-not-supported'], warningDetails: [{code: 'compare-not-supported', message: 'Comparison failed for this study.'}]};
    }
    if (compareResult && Array.isArray(compareResult.warnings) && compareResult.warnings.indexOf('compare-not-supported') !== -1) {
      root.innerHTML = renderCompareEmpty(ctx, 'This study cannot be compared by model.', linkFor(ctx, {name: 'directory', id: null, params: {}}, 'All studies'));
      return;
    }
    const warningDetails = compareResult && Array.isArray(compareResult.warningDetails) && compareResult.warningDetails.length
      ? compareResult.warningDetails
      : (compareResult && Array.isArray(compareResult.warnings) ? compareResult.warnings.map(code => ({code: code, message: code})) : []);
    for (const w of warningDetails) {
      if (w && w.message) notices.push(String(w.message));
    }

    let pairs = [];
    try {
      pairs = core.pairedEffects(study, metricId, {}) || [];
    } catch (e) { pairs = []; }
    const pairsByModel = {};
    for (const pair of pairs) {
      if (pair && pair.modelKey !== null && pair.modelKey !== undefined) pairsByModel[String(pair.modelKey)] = pair;
    }

    const compareModels = Array.isArray(compareResult.models) ? compareResult.models : [];
    const entries = compareModels.map(model => buildBaseEntry(ctx, core, study, model, metricObj, meta, pairsByModel, rowsByModelCondition, versionApplies ? version : null));

    const uniqueNotices = [];
    for (const n of notices) {
      if (n && uniqueNotices.indexOf(String(n)) === -1) uniqueNotices.push(String(n));
    }

    const controls = '<div class="compare-controls" role="group" aria-label="Comparison controls">' +
      studySelectHtml(ctx, core, data, studyOptions, studyId, supportedIds) +
      '<div class="control-field"><label for="compare-metric">Metric</label><select id="compare-metric" data-compare-control="metric">' +
      selectable.map(m => {
        const id = String(m.id);
        const label = String(m.label || id) + (m.unit ? ' (' + String(m.unit) + ')' : '');
        return '<option value="' + E(id) + '"' + (id === metricId ? ' selected' : '') + '>' + E(label) + '</option>';
      }).join('') + '</select></div>' +
      (versionApplies
        ? '<div class="control-field"><label for="compare-version">Version</label><select id="compare-version" data-compare-control="version">' +
          versions.map(v => '<option value="' + E(v) + '"' + (String(v) === String(version) ? ' selected' : '') + '>' + E('Guide version ' + v) + '</option>').join('') +
          '</select></div>'
        : '') +
      '<fieldset class="control-field compare-models"><legend>Models (' + minModels + '\u2013' + maxModels + ')</legend>' +
      compatible.map((key, index) => {
        const info = meta[key] || {};
        const label = info.label || info.modelLabel || key;
        const detail = [info.runtime === null || info.runtime === undefined ? 'runtime not reported' : String(info.runtime), 'effort: ' + fmtEffort(info.effort)].join(' \u00b7 ');
        const checked = selected.indexOf(key) !== -1;
        return '<label class="compare-model-option" for="compare-model-' + index + '">' +
          '<input type="checkbox" id="compare-model-' + index + '" data-compare-model value="' + E(key) + '"' + (checked ? ' checked' : '') + '>' +
          '<span>' + E(label) + ' <small class="sub">' + E(detail) + '</small></span></label>';
      }).join('') +
      '</fieldset>' +
      '<div class="compare-note" id="compare-status" aria-live="polite">Showing ' + selected.length + ' of ' + compatible.length + ' available models.</div>' +
      '</div>';

    const actions = '<div class="buttons export-actions">' +
      '<button type="button" class="outline" data-action="copy-compare-link">Copy comparison link</button>' +
      '<button type="button" class="outline" data-action="export-csv">Export CSV</button>' +
      '<button type="button" class="outline" data-action="export-json">Export JSON</button>' +
      '</div>';

    const metricDetails = '<div class="compare-note"><strong>Metric:</strong> ' + E(metricObj.label || metricId) +
      ' \u00b7 <strong>Unit:</strong> ' + E(metricObj.unit || 'N/A') +
      ' \u00b7 <strong>Denominator:</strong> ' + E(metricObj.denominator || 'Not specified') +
      ' \u00b7 <strong>Direction:</strong> ' + E(metricObj.direction === 'lower' ? 'lower is better' : metricObj.direction === 'higher' ? 'higher is better' : (metricObj.direction || 'neutral')) +
      (metricObj.aggregation ? ' \u00b7 <strong>Aggregation:</strong> ' + E(metricObj.aggregation) : '') +
      (versionApplies ? ' \u00b7 <strong>Version:</strong> ' + E(version) : '') +
      '</div>';

    const cards = [];
    for (const entry of entries) {
      const runtimeText = entry.runtime === null || entry.runtime === undefined ? 'Not reported' : String(entry.runtime);
      const providerText = entry.provider === null || entry.provider === undefined ? 'Not reported' : String(entry.provider);
      const effortText = fmtEffort(entry.effort);
      const baseText = entry.base ? entry.base.text : 'N/A';
      const resultText = entry.result ? entry.result.text : 'N/A';
      const baseLabel = entry.base ? entry.base.label : 'Base';
      const resultLabel = entry.result ? entry.result.label : 'Result';
      const condHtml = entry.conditions.length
        ? '<ul class="compare-conditions">' + entry.conditions.map(c => {
            const key = c.condition === null || c.condition === undefined ? '' : String(c.condition);
            const label = c.label === null || c.label === undefined ? '' : String(c.label);
            const condText = (key && label && key.toLowerCase() !== label.toLowerCase()) ? key + ' \u00b7 ' + label : (label || key || 'condition');
            return '<li><span class="mono">' + E(condText) + '</span>: <strong>' + E(c.text) + '</strong>' +
              (c.missingReason ? ' <small class="sub">' + E(c.missingReason) + '</small>' : '') + '</li>';
          }).join('') + '</ul>'
        : '<p class="sub">No condition rows matched the selected version.</p>';
      let perTaskHtml = '';
      if (entry.perTask && entry.perTask.length) {
        perTaskHtml = '<div class="table-wrap" role="region" aria-label="Per-task checks for ' + E(entry.modelLabel) + '" tabindex="0">' +
          '<table class="compare-table"><caption>Per-artifact checks \u00b7 ' + E(entry.modelLabel) + '</caption>' +
          '<thead><tr><th scope="col">Task</th><th scope="col">Plain</th><th scope="col">Guide</th><th scope="col">Delta</th></tr></thead><tbody>' +
          entry.perTask.map(t => '<tr><td>' + E(t.taskLabel) + '</td><td>' + E(t.baseText) + '</td><td>' + E(t.resultText) + '</td>' +
            '<td><span class="delta ' + E(t.deltaKind.cls) + '">' + E(t.deltaText) + '</span> <span>' + E(t.deltaKind.label) + '</span></td></tr>').join('') +
          '</tbody></table></div>';
      }
      cards.push('<article class="compare-card" data-model-key="' + E(entry.modelKey) + '" aria-label="' + E(entry.modelLabel) + '">' +
        '<header class="compare-card-head"><h3>' + E(entry.modelLabel) + '</h3>' +
        (entry.label && entry.label !== entry.modelLabel ? '<p class="compare-short-label">' + E(entry.label) + '</p>' : '') +
        '<p class="sub"><span class="mono">' + E(entry.modelKey) + '</span>' +
        (entry.modelId && entry.modelId !== entry.modelKey ? ' \u00b7 <span class="mono">' + E(entry.modelId) + '</span>' : '') + '</p></header>' +
        '<dl class="compare-card-meta">' +
        '<dt>Runtime</dt><dd>' + E(runtimeText) + '</dd>' +
        '<dt>Provider</dt><dd>' + E(providerText) + '</dd>' +
        '<dt>Effort</dt><dd>' + E(effortText) + '</dd>' +
        '</dl>' +
        '<div class="compare-card-conditions"><h4>Conditions</h4>' + condHtml + '</div>' +
        '<dl class="compare-values">' +
        '<dt>' + E('Base \u00b7 ' + baseLabel) + '</dt><dd>' + E(baseText) + '</dd>' +
        '<dt>' + E('Result \u00b7 ' + resultLabel) + '</dt><dd><strong>' + E(resultText) + '</strong></dd>' +
        '<dt>Delta</dt><dd><span class="delta ' + E(entry.delta.kind.cls) + '">' + E(entry.delta.text) + '</span> <span class="delta-label">' + E(entry.delta.kind.label) + '</span></dd>' +
        '</dl>' +
        (entry.missingReason ? '<p class="compare-note">Missing: ' + E(entry.missingReason) + '</p>' : '') +
        perTaskHtml +
        '</article>');
    }

    const tableRows = entries.map(entry => {
      const runtimeText = entry.runtime === null || entry.runtime === undefined ? 'Not reported' : String(entry.runtime);
      const effortText = fmtEffort(entry.effort);
      return '<tr>' +
        '<th scope="row">' + E(entry.modelLabel) + '<br><span class="mono">' + E(entry.modelKey) + '</span></th>' +
        '<td>' + E(entry.conditionText || 'N/A') + '</td>' +
        '<td>' + E(entry.base ? entry.base.text : 'N/A') + (entry.base && entry.base.missingReason ? '<br><small class="sub">' + E(entry.base.missingReason) + '</small>' : '') + '</td>' +
        '<td>' + E(entry.result ? entry.result.text : 'N/A') + (entry.result && entry.result.missingReason ? '<br><small class="sub">' + E(entry.result.missingReason) + '</small>' : '') + '</td>' +
        '<td><span class="delta ' + E(entry.delta.kind.cls) + '">' + E(entry.delta.text) + '</span> <span class="delta-label">' + E(entry.delta.kind.label) + '</span></td>' +
        '<td>' + E(runtimeText) + '</td>' +
        '<td>' + E(effortText) + '</td>' +
        '</tr>';
    }).join('');

    const table = '<div class="table-wrap" role="region" aria-label="Semantic model comparison table" tabindex="0">' +
      '<table class="compare-table"><caption>Model comparison \u00b7 ' + E(study.title || study.shortTitle || studyId) + ' \u00b7 ' + E(metricObj.label || metricId) + '</caption>' +
      '<thead><tr><th scope="col">Model</th><th scope="col">Conditions</th><th scope="col">Base</th><th scope="col">Result</th><th scope="col">Delta / change</th><th scope="col">Runtime</th><th scope="col">Effort</th></tr></thead>' +
      '<tbody>' + tableRows + '</tbody></table></div>';

    const studyLinks = '<div class="buttons board-links">' +
      linkFor(ctx, {name: 'board', id: studyId, params: {}}, 'Open ' + (study.shortTitle || study.title || studyId) + ' board') +
      linkFor(ctx, {name: 'study', id: studyId, params: {}}, 'Evidence sheet') +
      linkFor(ctx, {name: 'methodology', id: null, params: {}}, 'Methodology') +
      linkFor(ctx, {name: 'directory', id: null, params: {}}, 'All studies') +
      '</div>';

    const html = '<section class="compare" id="compare">' +
      '<div class="intro"><div><p class="kicker">Compare</p><h1>Compare <i>models</i></h1>' +
      '<p class="sub">Compare 2\u20134 models under the same study conditions. Each card shows base, result and change with units and denominator; the table repeats the comparison semantically.</p></div></div>' +
      controls +
      actions +
      renderCompareNotices(ctx, uniqueNotices) +
      metricDetails +
      '<div class="compare-grid" data-count="' + entries.length + '" aria-label="Model comparison cards">' + cards.join('') + '</div>' +
      table +
      compareNotesHtml(ctx, study, metricObj, entries) +
      studyLinks +
      '</section>';

    root.innerHTML = html;
    const exportData = exportCompareData(ctx, core, study, metricObj, versionApplies ? version : null, entries);
    wireCompare(root, ctx, {
      study: study,
      metricObj: metricObj,
      version: versionApplies ? version : null,
      versions: versions,
      compatible: compatible,
      selected: selected,
      entries: entries,
      exportData: exportData
    });
  }

  function collectStudyInfo(ctx, core, data, model, modelKey, study){
    const E = value => escText(ctx, value);
    const studyId = String(study.id);
    const defaultMetric = typeof core.defaultMetric === 'function' ? core.defaultMetric(study) : null;
    const metricId = defaultMetric && defaultMetric.id !== undefined && defaultMetric.id !== null ? String(defaultMetric.id) : null;
    let rows = [];
    try {
      rows = core.filterRows(study, {metric: metricId || undefined, model: modelKey}).rows || [];
    } catch (e) { rows = []; }
    const modelVariants = Array.isArray(model.variants)
      ? model.variants.filter(v => v && String(v.studyId) === studyId)
      : [];
    const variantIds = {};
    for (const v of modelVariants) if (v.variantId !== undefined && v.variantId !== null) variantIds[String(v.variantId)] = true;
    for (const r of rows) if (r.variantId !== undefined && r.variantId !== null) variantIds[String(r.variantId)] = true;
    const observations = Array.isArray(study.observations) ? study.observations : [];
    const modelObs = observations.filter(o => o && variantIds[String(o.variantId)]);

    const runtimeValues = uniqueStrings([
      ...modelVariants.map(v => v.runtime),
      ...rows.map(r => r.runtime)
    ].filter(v => v !== null && v !== undefined && v !== ''));
    const providerValues = uniqueStrings([
      ...modelVariants.map(v => v.provider),
      ...rows.map(r => r.provider)
    ].filter(v => v !== null && v !== undefined && v !== ''));
    const effortValues = uniqueStrings([
      ...modelVariants.map(v => fmtEffort(v.effort)),
      ...rows.map(r => fmtEffort(r.effort))
    ]);
    const runtimes = runtimeValues.length ? runtimeValues.join(', ') : 'Not reported';
    const providers = providerValues.length ? providerValues.join(', ') : 'Not reported';
    const efforts = effortValues.length ? effortValues.join(', ') : 'Not reported';

    let passed = 0;
    let total = 0;
    let failed = 0;
    let hasChecks = false;
    for (const r of rows) {
      const cp = numOrNull(r.checksPassed);
      const ct = numOrNull(r.checksTotal);
      if (cp === null || ct === null) continue;
      hasChecks = true;
      passed += cp;
      total += ct;
      failed += Math.max(0, ct - cp);
    }

    let pairs = [];
    if (metricId) {
      try {
        pairs = (core.pairedEffects(study, metricId, {}) || []).filter(p => p && String(p.modelKey) === modelKey);
      } catch (e) { pairs = []; }
    }
    const pairRows = pairs.map(pair => {
      const text = deltaTextFor(pair, defaultMetric, core);
      const kind = classifyDelta(pair.delta, defaultMetric, text);
      return {pair: pair, deltaText: text, kind: kind};
    });
    const regressions = pairRows.filter(p => p.kind.key === 'regression');

    const flags = [];
    for (const o of modelObs) {
      if (Array.isArray(o.constraintFailures)) {
        for (const f of o.constraintFailures) {
          if (f !== null && f !== undefined && f !== '') {
            const item = String(f);
            if (flags.indexOf(item) === -1) flags.push(item);
          }
        }
      }
      const invalid = numOrNull(o.invalidCount !== undefined ? o.invalidCount : o.invalid);
      const missed = numOrNull(o.missedCount);
      if (invalid !== null && invalid > 0) {
        const item = 'invalid: ' + invalid + ' on ' + String(o.variantId || 'condition');
        if (flags.indexOf(item) === -1) flags.push(item);
      }
      if (missed !== null && missed > 0) {
        const item = 'misses: ' + missed + ' on ' + String(o.variantId || 'condition');
        if (flags.indexOf(item) === -1) flags.push(item);
      }
    }

    const compat = core.compatibleModels(study) || [];
    const otherKey = compat.find(k => String(k) !== modelKey) || null;
    let otherLabel = otherKey;
    if (otherKey) {
      const otherModel = core.getModel(data, otherKey);
      if (otherModel) otherLabel = otherModel.label || otherModel.modelLabel || otherKey;
      else {
        const row = (rows || []).find(r => String(r.modelKey) === String(otherKey));
        if (row) otherLabel = row.label || row.modelLabel || otherKey;
      }
    }
    const compareKeys = otherKey ? [modelKey, otherKey].sort() : [];
    const boardRoute = {name: 'board', id: studyId, params: {}};
    const sheetRoute = {name: 'study', id: studyId, params: {}};
    const compareRoute = otherKey ? {name: 'compare', id: null, params: {study: studyId, models: compareKeys.join(',')}} : null;

    return {
      studyId: studyId,
      study: study,
      title: study.title || study.shortTitle || studyId,
      shortTitle: study.shortTitle || study.title || studyId,
      question: study.question || study.summary || '',
      unit: study.unit || '',
      metric: defaultMetric,
      metricId: metricId,
      rows: rows,
      modelObs: modelObs,
      cases: modelObs.length || rows.length,
      observationRows: modelObs.length,
      variantRows: rows.length,
      runtime: runtimes,
      provider: providers,
      effort: efforts,
      hasChecks: hasChecks,
      checksPassed: passed,
      checksTotal: total,
      failedChecks: failed,
      pairs: pairRows,
      regressions: regressions,
      flags: flags,
      otherKey: otherKey,
      otherLabel: otherLabel,
      boardRoute: boardRoute,
      sheetRoute: sheetRoute,
      compareRoute: compareRoute
    };
  }

  function renderStudyDetail(ctx, core, info, modelKey, modelLabel){
    const E = value => escText(ctx, value);
    const study = info.study;
    const links = [];
    links.push(linkFor(ctx, info.boardRoute, 'Open ' + info.shortTitle + ' board'));
    links.push(linkFor(ctx, info.sheetRoute, 'Evidence sheet'));
    if (info.compareRoute && info.otherKey) {
      links.push(linkFor(ctx, info.compareRoute, 'Compare with ' + info.otherLabel));
    }
    const rowRows = info.rows.map(row => {
      const condKey = row.condition === undefined || row.condition === null ? '' : String(row.condition);
      const condLabel = conditionDisplay(core, study, condKey);
      const value = info.metricId && row.values ? numOrNull(row.values[info.metricId]) : null;
      const cp = numOrNull(row.checksPassed);
      const ct = numOrNull(row.checksTotal);
      const missing = info.metricId && row.missingReasons && row.missingReasons[info.metricId]
        ? String(row.missingReasons[info.metricId]) : (value === null && info.metricId ? 'missing value' : '');
      const notes = row.notes ? String(row.notes) : '';
      return '<tr>' +
        '<th scope="row">' + E(condLabel) + '</th>' +
        '<td>' + E(info.metric ? fmtObserved(ctx, value, info.metric, cp, ct) : (cp !== null && ct !== null ? cp + '/' + ct : 'N/A')) + '</td>' +
        '<td>' + E(cp !== null && ct !== null ? cp + '/' + ct + (ct > cp ? ' (' + (ct - cp) + ' failed)' : ' (0 failed)') : 'N/A') + '</td>' +
        '<td><span class="status-tag">' + E(row.status || 'reported') + '</span>' + (row.statusReason ? '<br><small class="sub">' + E(row.statusReason) + '</small>' : '') + '</td>' +
        '<td>' + E([notes, missing].filter(Boolean).join(' \u2014 ') || '\u2014') + '</td>' +
        '</tr>';
    }).join('');

    const pairRows = info.pairs.map(p => {
      const metric = info.metric;
      const baseText = metric ? fmtObserved(ctx, p.pair.base, metric, p.pair.plainChecks, p.pair.plainChecksTotal) : String(p.pair.base);
      const resultText = metric ? fmtObserved(ctx, p.pair.guided, metric, p.pair.guideChecks, p.pair.guideChecksTotal) : String(p.pair.guided);
      return '<tr>' +
        '<td>' + E('Plain \u2192 Guide') + '</td>' +
        '<td>' + E(baseText) + '</td>' +
        '<td>' + E(resultText) + '</td>' +
        '<td><span class="delta ' + E(p.kind.cls) + '">' + E(p.deltaText) + '</span> <span class="delta-label">' + E(p.kind.label) + '</span></td>' +
        '</tr>';
    }).join('');

    const pairedHtml = info.pairs.length
      ? '<h4>Paired guide effect</h4>' +
        '<div class="table-wrap" role="region" aria-label="Paired guide effect for ' + E(info.title) + '" tabindex="0">' +
        '<table class="compare-table"><caption>Paired guide effect \u00b7 ' + E(info.title) + '</caption>' +
        '<thead><tr><th scope="col">Comparison</th><th scope="col">Base</th><th scope="col">Result</th><th scope="col">Delta</th></tr></thead>' +
        '<tbody>' + pairRows + '</tbody></table></div>'
      : (String(study.id) === 'rona' || String(study.id) === 'three-files'
        ? '<p class="compare-note">No paired plain/guide effect is available for this model in this study.</p>'
        : '<p class="compare-note">This study has no plain/guide pair; per-condition values above are shown without a paired delta.</p>');

    const flagsHtml = info.flags.length
      ? '<div class="notice notice-warn"><strong>Failures and constraint flags.</strong><ul>' +
        info.flags.map(f => '<li>' + E(f) + '</li>').join('') + '</ul></div>'
      : '';

    const regressionHtml = info.regressions.length
      ? '<p class="compare-note"><strong>Regressions.</strong> ' +
        info.regressions.map(r => E(r.deltaText) + ' (' + E(r.kind.label) + ')').join('; ') +
        '. A regression is a change in the worse direction for this metric; a zero delta is a tie, not a win.</p>'
      : '';

    return '<div class="profile-study-detail" data-study-id="' + E(info.studyId) + '">' +
      '<h3>' + E(info.title) + '</h3>' +
      (info.question ? '<p class="sub">' + E(info.question) + '</p>' : '') +
      '<dl class="profile-grid">' +
      '<div><dt>Runtime</dt><dd>' + E(info.runtime) + '</dd></div>' +
      '<div><dt>Provider</dt><dd>' + E(info.provider) + '</dd></div>' +
      '<div><dt>Effort</dt><dd>' + E(info.effort) + '</dd></div>' +
      '<div><dt>Cases / rows</dt><dd>' + E(info.cases) + ' observation rows \u00b7 ' + E(info.variantRows) + ' variant rows</dd></div>' +
      '<div><dt>Checks passed / total</dt><dd>' + E(info.hasChecks ? info.checksPassed + ' / ' + info.checksTotal : 'N/A') + '</dd></div>' +
      '<div><dt>Failed checks</dt><dd>' + E(info.hasChecks ? info.failedChecks : 'N/A') + '</dd></div>' +
      '</dl>' +
      (info.unit ? '<p class="compare-note"><strong>Unit.</strong> ' + E(info.unit) + '</p>' : '') +
      '<div class="buttons">' + links.join('') + '</div>' +
      '<div class="table-wrap" role="region" aria-label="Condition rows for ' + E(info.title) + '" tabindex="0">' +
      '<table class="compare-table"><caption>' + E(modelLabel) + ' in ' + E(info.title) + '</caption>' +
      '<thead><tr><th scope="col">Condition</th><th scope="col">Value</th><th scope="col">Checks</th><th scope="col">Status</th><th scope="col">Notes / missing</th></tr></thead>' +
      '<tbody>' + (rowRows || '<tr><td colspan="5">No variant rows for this model in this study.</td></tr>') + '</tbody></table></div>' +
      pairedHtml + regressionHtml + flagsHtml +
      '</div>';
  }

  function renderUnknownModel(ctx, key){
    const E = value => escText(ctx, value);
    const dirLink = linkFor(ctx, {name: 'directory', id: null, params: {}}, 'Browse all studies');
    const overviewLink = linkFor(ctx, {name: 'overview', id: null, params: {}}, 'Results overview');
    return '<section class="profile"><div class="intro profile-head"><div><p class="kicker">Model profile</p>' +
      '<h1>Model not found</h1></div></div>' +
      '<div class="empty-state"><p>' + (key ? 'No model profile matches "' + E(key) + '".' : 'No model key was provided.') +
      ' Choose a model from a study board or the directory.</p><div class="buttons">' + dirLink + overviewLink + '</div></div></section>';
  }

  function modelView(root, ctx){
    const core = ctx && ctx.core;
    const data = ctx && ctx.data;
    if (!root || !core || !data) return;
    const route = ctx.route || {};
    const key = route.id !== undefined && route.id !== null && route.id !== '' ? String(route.id) : '';
    const model = key ? core.getModel(data, key) : null;
    if (!model) {
      root.innerHTML = renderUnknownModel(ctx, key);
      return;
    }
    const E = value => escText(ctx, value);
    const modelKey = model.key !== undefined && model.key !== null ? String(model.key) : key;
    const label = model.label || model.modelLabel || modelKey;
    const modelLabel = model.modelLabel || label;
    const modelId = model.modelId || 'Not reported';
    const family = model.family || 'Not reported';

    const studySet = {};
    if (Array.isArray(model.studies)) {
      for (const id of model.studies) if (id !== null && id !== undefined) studySet[String(id)] = true;
    }
    if (Array.isArray(model.variants)) {
      for (const v of model.variants) {
        if (v && v.studyId !== undefined && v.studyId !== null) studySet[String(v.studyId)] = true;
      }
    }
    const orderedStudies = core.studyIds(data).filter(id => studySet[String(id)] && core.getStudy(data, id));
    const studyInfos = orderedStudies.map(id => collectStudyInfo(ctx, core, data, model, modelKey, core.getStudy(data, id)));
    const variantEfforts = Array.isArray(model.variants) ? model.variants.map(v => v && v.effort) : [];
    let effortValue = model.effort;
    if (effortValue === null || effortValue === undefined || effortValue === '') {
      const known = uniqueStrings(variantEfforts.filter(v => v !== null && v !== undefined && v !== ''));
      effortValue = known.length ? known.join(', ') : null;
    }
    const effortText = fmtEffort(effortValue);

    let totalChecksPassed = 0;
    let totalChecks = 0;
    let totalFailed = 0;
    let hasAnyChecks = false;
    let totalObservationRows = 0;
    let totalVariants = 0;
    let totalRegressions = 0;
    for (const info of studyInfos) {
      if (info.hasChecks) {
        hasAnyChecks = true;
        totalChecksPassed += info.checksPassed;
        totalChecks += info.checksTotal;
        totalFailed += info.failedChecks;
      }
      totalObservationRows += info.observationRows;
      totalVariants += info.variantRows;
      totalRegressions += info.regressions.length;
    }
    if (!totalObservationRows && model.summary && numOrNull(model.summary.observations) !== null) {
      totalObservationRows = numOrNull(model.summary.observations);
    }

    const summaryRows = studyInfos.map(info => {
      const links = [linkFor(ctx, info.boardRoute, 'Board'), linkFor(ctx, info.sheetRoute, 'Evidence sheet')];
      if (info.compareRoute && info.otherKey) {
        links.push(linkFor(ctx, info.compareRoute, 'Compare with ' + info.otherLabel));
      }
      return '<tr>' +
        '<th scope="row">' + E(info.title) + '</th>' +
        '<td>' + E(info.runtime) + '</td>' +
        '<td>' + E(info.provider) + '</td>' +
        '<td>' + E(info.effort) + '</td>' +
        '<td>' + E(info.cases) + '</td>' +
        '<td>' + E(info.hasChecks ? info.checksPassed + ' / ' + info.checksTotal + (info.failedChecks ? ' (' + info.failedChecks + ' failed)' : '') : 'N/A') + '</td>' +
        '<td>' + (info.pairs.length
          ? info.pairs.map(p => '<span class="delta ' + E(p.kind.cls) + '">' + E(p.deltaText) + '</span> <span class="delta-label">' + E(p.kind.label) + '</span>').join('; ')
          : '<span class="sub">N/A</span>') + '</td>' +
        '<td>' + E(info.regressions.length) + '</td>' +
        '<td class="profile-links">' + links.join(' ') + '</td>' +
        '</tr>';
    }).join('');

    const chips = studyInfos.map((info, index) =>
      '<button type="button" class="chip" data-profile-study="' + E(info.studyId) + '" aria-pressed="' + (index === 0 ? 'true' : 'false') + '">' +
      E(info.shortTitle) + '</button>'
    ).join('');

    const firstDetail = studyInfos.length ? renderStudyDetail(ctx, core, studyInfos[0], modelKey, modelLabel) : '<div class="empty-state"><p>This model has no study rows in the current evidence data.</p></div>';

    const html = '<section class="profile" id="profile">' +
      '<div class="intro profile-head"><div><p class="kicker">Model profile</p><h1>' + E(label) + '</h1>' +
      '<p class="sub">' + E(modelLabel) + ' \u00b7 <span class="mono">' + E(modelId) + '</span></p></div></div>' +
      '<dl class="profile-grid">' +
      '<div><dt>Model key</dt><dd><span class="mono">' + E(modelKey) + '</span></dd></div>' +
      '<div><dt>Family</dt><dd>' + E(family) + '</dd></div>' +
      '<div><dt>Effort</dt><dd>' + E(effortText) + '</dd></div>' +
      '<div><dt>Studies</dt><dd>' + E(studyInfos.length) + '</dd></div>' +
      '<div><dt>Observation rows</dt><dd>' + E(totalObservationRows) + '</dd></div>' +
      '<div><dt>Checks passed / total</dt><dd>' + E(hasAnyChecks ? totalChecksPassed + ' / ' + totalChecks + (totalFailed ? ' (' + totalFailed + ' failed)' : '') : 'N/A') + '</dd></div>' +
      '<div><dt>Regressions</dt><dd>' + E(totalRegressions) + '</dd></div>' +
      '</dl>' +
      '<p class="compare-note">Profiles show known runtime, provider and effort only; missing effort is written as \u201cNot reported\u201d, never guessed. Selecting a profile never changes the planner\u2019s active model or state. No confidence intervals or percentiles are inferred.</p>' +
      '<section class="profile-studies" aria-label="Studies for ' + E(label) + '">' +
      '<h2>Studies</h2>' +
      (studyInfos.length
        ? '<div class="buttons profile-study-chips" role="group" aria-label="Choose a study for detail">' + chips + '</div>' +
          '<div class="table-wrap" role="region" aria-label="Per-study runtime, provider and checks table" tabindex="0">' +
          '<table class="compare-table"><caption>Studies and known runtime context</caption>' +
          '<thead><tr><th scope="col">Study</th><th scope="col">Runtime</th><th scope="col">Provider</th><th scope="col">Effort</th><th scope="col">Observation rows</th><th scope="col">Checks passed / total</th><th scope="col">Paired effect</th><th scope="col">Regressions</th><th scope="col">Links</th></tr></thead>' +
          '<tbody>' + summaryRows + '</tbody></table></div>' +
          '<div id="profile-study-detail" data-focus-key="profile-study-detail" aria-live="polite">' + firstDetail + '</div>'
        : '') +
      '</section></section>';

    root.innerHTML = html;

    const detailHost = root.querySelector ? root.querySelector('#profile-study-detail') : null;
    const chipButtons = root.querySelectorAll ? Array.prototype.slice.call(root.querySelectorAll('[data-profile-study]')) : [];
    const infoMap = {};
    for (const info of studyInfos) infoMap[info.studyId] = info;
    for (const button of chipButtons) {
      if (typeof button.addEventListener !== 'function') continue;
      button.addEventListener('click', () => {
        const studyId = String(button.getAttribute('data-profile-study') || button.getAttribute('data-study') || '');
        const info = infoMap[studyId];
        if (!info) return;
        for (const b of chipButtons) b.setAttribute('aria-pressed', b === button ? 'true' : 'false');
        if (detailHost) detailHost.innerHTML = renderStudyDetail(ctx, core, info, modelKey, modelLabel);
      });
    }
  }

  V.views.compare = compareView;
  V.views.model = modelView;
})();
