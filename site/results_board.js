const V = window.VEAR = window.VEAR || {};
V.views = V.views || {};
(function(){
  'use strict';

  let activeCleanup = null;
  const derivedCache = typeof WeakMap !== 'undefined' ? new WeakMap() : null;
  const MINUS = '\u2212';

  function cleanupPrevious(){
    if (activeCleanup) {
      try { activeCleanup(); } catch (e) {}
      activeCleanup = null;
    }
  }

  function esc(ctx, value){
    return ctx.esc(value);
  }

  function safeId(value){
    return String(value == null ? '' : value).replace(/[^A-Za-z0-9_-]/g, '_');
  }

  function num(value){
    if (value === null || value === undefined || value === '') return null;
    const n = typeof value === 'number' ? value : Number(value);
    return Number.isFinite(n) ? n : null;
  }

  function buildFallbackRows(study){
    const variants = Array.isArray(study.variants) ? study.variants : [];
    const observations = Array.isArray(study.observations) ? study.observations : [];
    const aggregates = Array.isArray(study.aggregates) ? study.aggregates : [];
    const metrics = Array.isArray(study.metrics) ? study.metrics : [];
    function base(v){
      return {
        variantId: v.id, modelKey: v.modelKey, label: v.label, modelLabel: v.modelLabel,
        condition: v.condition, effort: v.effort, runtime: v.runtime, provider: v.provider,
        status: v.status, statusReason: v.statusReason || null, n: null, values: {},
        missingReasons: {}, checksPassed: null, checksTotal: null
      };
    }
    if (observations.length) {
      const byVariant = {};
      observations.forEach(function(o){
        const key = String(o.variantId);
        if (!byVariant[key]) byVariant[key] = [];
        byVariant[key].push(o);
      });
      return variants.filter(function(v){ return byVariant[String(v.id)]; }).map(function(v){
        const list = byVariant[String(v.id)];
        const row = base(v);
        row.n = list.length;
        let checks = 0;
        let checksTotal = 0;
        let anyChecks = false;
        list.forEach(function(o){
          if (typeof o.checksPassed === 'number') { checks += o.checksPassed; anyChecks = true; }
          if (typeof o.checksTotal === 'number') checksTotal += o.checksTotal;
        });
        if (anyChecks) { row.checksPassed = checks; row.checksTotal = checksTotal || null; }
        metrics.forEach(function(m){
          const id = String(m.id);
          let value = null;
          if (id === 'time') {
            const o = list.find(function(x){ return typeof x.elapsedMs === 'number'; });
            value = o ? o.elapsedMs / 1000 : null;
          } else if (id === 'volume') {
            const nums = list.map(function(x){ return typeof x.volume === 'number' ? x.volume : null; })
              .filter(function(x){ return x !== null; });
            value = nums.length ? nums.reduce(function(a, b){ return a + b; }, 0) : null;
          } else if (id === 'points' || id === 'score') {
            value = anyChecks ? checks : null;
          } else {
            const nums = list.map(function(x){ return x.values && typeof x.values[id] === 'number' ? x.values[id] : null; })
              .filter(function(x){ return x !== null; });
            value = nums.length ? nums.reduce(function(a, b){ return a + b; }, 0) : null;
          }
          row.values[id] = value;
          if (value === null && id === 'exactMatches') row.missingReasons[id] = 'fixed method: no routing selection';
        });
        return row;
      });
    }
    if (aggregates.length) {
      const byVariant = {};
      aggregates.forEach(function(a){
        const key = String(a.variantId);
        if (!byVariant[key]) byVariant[key] = [];
        byVariant[key].push(a);
      });
      return variants.filter(function(v){ return byVariant[String(v.id)]; }).map(function(v){
        const list = byVariant[String(v.id)];
        const row = base(v);
        let nSum = 0;
        let anyN = false;
        list.forEach(function(a){
          if (typeof a.n === 'number') { nSum += a.n; anyN = true; }
          if (a.missingReasons && typeof a.missingReasons === 'object') {
            Object.keys(a.missingReasons).forEach(function(k){
              if (row.missingReasons[k] === undefined) row.missingReasons[k] = a.missingReasons[k];
            });
          }
        });
        row.n = anyN ? nSum : null;
        metrics.forEach(function(m){
          const id = String(m.id);
          let sum = 0;
          let count = 0;
          list.forEach(function(a){
            const val = a.values ? a.values[id] : null;
            if (typeof val === 'number' && Number.isFinite(val)) { sum += val; count++; }
          });
          row.values[id] = count ? sum : null;
        });
        if (typeof row.values.tasksPassed === 'number') {
          row.checksPassed = row.values.tasksPassed;
          row.checksTotal = 10;
        }
        return row;
      });
    }
    return variants.map(base);
  }

  function withDerived(study){
    if (!study) return study;
    if (study.derived && Array.isArray(study.derived.variantRows)) return study;
    if (derivedCache && derivedCache.has(study)) return derivedCache.get(study);
    const derived = Object.assign({}, study.derived || {}, {
      variantRows: buildFallbackRows(study),
      availableMetrics: (study.metrics || []).filter(function(m){ return m && m.selectable !== false; }).map(function(m){ return m.id; }),
      validated: false
    });
    const copy = Object.assign({}, study, {derived: derived});
    if (derivedCache) derivedCache.set(study, copy);
    return copy;
  }

  function selectableMetrics(ctx, study){
    if (ctx.core && ctx.core.selectableMetrics) return ctx.core.selectableMetrics(study);
    return (study.metrics || []).filter(function(m){ return m && m.selectable !== false; });
  }

  function getMetric(ctx, study, id){
    if (ctx.core && ctx.core.metric) return ctx.core.metric(study, id);
    return (study.metrics || []).find(function(m){ return m && String(m.id) === String(id); }) || null;
  }

  function defaultMetric(ctx, study){
    if (ctx.core && ctx.core.defaultMetric) return ctx.core.defaultMetric(study);
    const list = selectableMetrics(ctx, study);
    return list.length ? list[0] : ((study.metrics || [])[0] || null);
  }

  function conditionLabel(ctx, study, condition){
    if (ctx.core && ctx.core.conditionLabel) return ctx.core.conditionLabel(study, condition);
    return String(condition == null ? '' : condition);
  }

  function filterRows(ctx, study, options){
    return ctx.core.filterRows(study, options || {});
  }

  function formatMetricValue(ctx, metric, value){
    const n = num(value);
    if (n === null) return 'N/A';
    const id = metric ? String(metric.id || '') : '';
    const precision = metric && metric.precision !== undefined && metric.precision !== null ? Number(metric.precision) : 2;
    if (id === 'time') return ctx.fmtNum(n, 2) + ' s';
    if (id === 'volume') return ctx.fmtNum(n, 0);
    if (id === 'promptBytes') return ctx.fmtNum(n, 1) + ' bytes';
    if (id === 'totalTokens') return ctx.fmtNum(n, 1) + ' tokens';
    if (id === 'calls') return ctx.fmtNum(n, 0) + ' calls';
    if (id === 'bytes') return ctx.fmtNum(n, 0) + ' bytes';
    return ctx.fmtNum(n, precision);
  }

  function deltaText(ctx, deltaInfo, metric, opts){
    if (ctx.core && ctx.core.formatDelta) return ctx.core.formatDelta(deltaInfo, metric, opts || {});
    return 'N/A';
  }

  function deltaSpan(ctx, text, deltaValue, metric, extraClass){
    let cls = 'delta-neutral';
    const d = num(deltaValue);
    if (d !== null && d !== 0) {
      const direction = metric && metric.direction;
      if (direction === 'lower') cls = d < 0 ? 'delta-good' : 'delta-bad';
      else if (direction === 'higher') cls = d > 0 ? 'delta-good' : 'delta-bad';
    }
    return '<span class="delta ' + cls + (extraClass ? ' ' + extraClass : '') + '">' + esc(ctx, text) + '</span>';
  }

  function missingReasonText(row, metricId){
    if (row && row.missingReasons && row.missingReasons[metricId]) return String(row.missingReasons[metricId]);
    return 'N/A';
  }

  function sourceLink(ctx, href, label){
    return ctx.link(href, label);
  }

  function notesListHtml(ctx, items, cls){
    const list = Array.isArray(items) ? items : [];
    if (!list.length) return '';
    return '<ul class="' + (cls || 'board-notes-list') + '">' + list.map(function(item){
      return '<li>' + esc(ctx, item) + '</li>';
    }).join('') + '</ul>';
  }

  function formatDateLine(ctx, study){
    const measured = study.measuredAt ? 'Measured ' + study.measuredAt : 'Measured date not verified';
    const published = study.publishedAt ? 'Published ' + study.publishedAt : 'Published date not recorded';
    const parts = [published, measured];
    if (study.veaVersion) parts.push('VEA ' + study.veaVersion);
    if (study.rubricVersion) parts.push('Rubric ' + study.rubricVersion);
    return parts.join(' · ');
  }

  function introHtml(ctx, study){
    return '<section class="intro">' +
      '<div>' +
        '<p class="kicker">Results · ' + esc(ctx, study.id) + ' board</p>' +
        '<h1>' + esc(ctx, study.title) + '</h1>' +
        '<p>' + esc(ctx, study.question || '') + '</p>' +
      '</div>' +
      '<div class="buttons">' +
        '<button type="button" class="outline" data-action="copy-link" data-focus-key="copy-link">Copy link</button>' +
      '</div>' +
    '</section>';
  }

  function boardHeadHtml(ctx, study, summaryOverride){
    let summaryText = '';
    if (typeof summaryOverride === 'string') summaryText = summaryOverride;
    else if (typeof study.summary === 'string') summaryText = study.summary;
    const accessNote = study.access && study.access.note ? String(study.access.note) : '';
    const kind = study.kind ? String(study.kind) : 'study';
    const tags = '<span class="status-tag">' + esc(ctx, kind) + '</span>' +
      '<span class="status-tag public">' + esc(ctx, study.access && study.access.level ? study.access.level : 'public summary') + '</span>' +
      (study.access && study.access.raw === 'restricted' ? '<span class="status-tag restricted">Raw restricted</span>' : '');
    return '<div class="board-head">' +
      '<div>' +
        '<p class="kicker">' + esc(ctx, study.id) + '</p>' +
        '<h2>' + esc(ctx, study.shortTitle || study.title) + '</h2>' +
        '<p class="sub">' + esc(ctx, formatDateLine(ctx, study)) + '</p>' +
        (summaryText ? '<p>' + esc(ctx, summaryText) + '</p>' : '') +
        (accessNote ? '<p class="sub">' + esc(ctx, accessNote) + '</p>' : '') +
      '</div>' +
      '<div class="board-meta">' + tags + '</div>' +
    '</div>';
  }

  function selectHtml(ctx, study, key, label, options, current){
    const id = safeId(study.id + '-control-' + key);
    const focusKey = 'control-' + key;
    return '<div class="control-field">' +
      '<label for="' + id + '">' + esc(ctx, label) + '</label>' +
      '<select id="' + id + '" data-control="' + esc(ctx, key) + '" data-focus-key="' + esc(ctx, focusKey) + '">' +
        options.map(function(opt){
          const selected = String(opt.value) === String(current == null ? '' : current) ? ' selected' : '';
          return '<option value="' + esc(ctx, opt.value) + '"' + selected + '>' + esc(ctx, opt.label) + '</option>';
        }).join('') +
      '</select>' +
    '</div>';
  }

  function exportActionsHtml(ctx){
    return '<div class="export-actions">' +
      '<button type="button" class="outline" data-export="csv" data-focus-key="export-csv">Export CSV</button>' +
      '<button type="button" class="outline" data-export="json" data-focus-key="export-json">Export JSON</button>' +
    '</div>';
  }

  function controlsHtml(ctx, study, primaryHtml, options){
    options = options || {};
    const sid = safeId(study.id);
    const filterCount = options.filterCount || 0;
    const hasDrawer = !!options.drawerFieldsHtml;
    let html = '<div class="board-controls">' + primaryHtml;
    if (hasDrawer) {
      html += '<button type="button" class="outline filter-toggle" data-action="open-filters" aria-expanded="false" aria-controls="' + sid + '-filter-drawer" data-focus-key="filter-toggle">Filters' +
        (filterCount ? ' (' + filterCount + ')' : '') + '</button>';
    }
    html += exportActionsHtml(ctx) + '</div>';
    if (hasDrawer) {
      html += '<aside class="filter-drawer" id="' + sid + '-filter-drawer" aria-label="Filters" hidden>' +
        '<button type="button" class="drawer-backdrop" data-action="close-filters" tabindex="-1" aria-label="Close filters"></button>' +
        '<div class="drawer-panel" tabindex="-1">' +
          '<div class="drawer-head"><h3>Filters</h3><button type="button" class="outline" data-action="close-filters">Close</button></div>' +
          options.drawerFieldsHtml +
        '</div>' +
      '</aside>';
    }
    return html;
  }

  function chipsHtml(ctx, activeFilters){
    if (!activeFilters || !activeFilters.length) return '<span class="sub">No active filters</span>';
    return activeFilters.map(function(f){
      return '<span class="chip"><span>' + esc(ctx, f.label) + '</span>' +
        '<button type="button" class="chip-remove" data-action="remove-filter" data-filter-key="' + esc(ctx, f.key) + '" aria-label="Remove filter ' + esc(ctx, f.label) + '" data-focus-key="chip-' + esc(ctx, safeId(f.key)) + '">×</button></span>';
    }).join(' ');
  }

  function filterBarHtml(ctx, activeFilters){
    return '<div class="filter-bar">' +
      '<div class="filter-chips" aria-label="Active filters">' + chipsHtml(ctx, activeFilters) + '</div>' +
      '<button type="button" class="quiet" data-action="reset" data-focus-key="reset-filters">Reset filters</button>' +
    '</div>';
  }

  function statusHtml(ctx, text){
    return '<p class="board-summary" role="status" aria-live="polite" data-role="board-status">' + esc(ctx, text) + '</p>';
  }

  function emptyStateHtml(ctx, message){
    return '<div class="empty-state">' +
      '<h3>No rows match these filters</h3>' +
      '<p>' + esc(ctx, message || 'Adjust or reset the filters to see this board.') + '</p>' +
      '<button type="button" class="outline" data-action="reset" data-focus-key="empty-reset">Reset filters</button>' +
    '</div>';
  }

  function tableWrapHtml(ctx, label, innerHtml, sticky){
    return '<div class="table-wrap" role="region" aria-label="' + esc(ctx, label) + '" tabindex="0">' + innerHtml + '</div>';
  }

  function visualCompareHtml(ctx, study){
    const accessNote = study.access && study.access.note ? String(study.access.note) : 'Only the public summary is available.';
    const sid = safeId(study.id);
    return '<section class="visual-compare limited-access" aria-labelledby="' + sid + '-visual-title">' +
      '<h2 id="' + sid + '-visual-title">Visual comparison</h2>' +
      '<p>Limited access: ' + esc(ctx, accessNote) + '</p>' +
      '<p class="sub">This area shows a limited-access note only. No raw pages, archives, private URLs or raw HTML are embedded; no voting or visual ranking is collected. Future approved public artifacts only.</p>' +
    '</section>';
  }

  function boardLinksHtml(ctx, study){
    const sources = Array.isArray(study.sources) ? study.sources : [];
    const sid = safeId(study.id);
    let body;
    if (sources.length) {
      body = '<ul>' + sources.map(function(src){
        return '<li>' + sourceLink(ctx, src.url, src.label || src.url) + '</li>';
      }).join('') + '</ul>';
    } else {
      body = '<p class="sub">No public source links for this study.</p>';
    }
    return '<section class="board-links" aria-labelledby="' + sid + '-links-title">' +
      '<h2 id="' + sid + '-links-title">Sources</h2>' + body +
    '</section>';
  }

  function assembleBoard(ctx, study, opts){
    opts = opts || {};
    const idAttr = opts.sectionId ? ' id="' + esc(ctx, opts.sectionId) + '"' : '';
    return introHtml(ctx, study) +
      '<div class="board" data-board="' + esc(ctx, study.id) + '">' +
        '<section class="board-main"' + idAttr + '>' +
          boardHeadHtml(ctx, study, opts.summaryText) +
          opts.controls +
          opts.status +
          opts.filterBar +
          opts.content +
          (opts.afterContent || '') +
        '</section>' +
        visualCompareHtml(ctx, study) +
        boardLinksHtml(ctx, study) +
      '</div>';
  }

  function sortHeaderHtml(ctx, col, label, currentSort, dir){
    const active = currentSort === col;
    const aria = active ? (dir === 'desc' ? 'descending' : 'ascending') : 'none';
    const indicator = active ? (dir === 'desc' ? ' ↓' : ' ↑') : '';
    return '<th scope="col" aria-sort="' + aria + '">' +
      '<button type="button" class="sort-btn" data-sort="' + esc(ctx, col) + '" data-focus-key="sort-' + esc(ctx, safeId(col)) + '">' +
        esc(ctx, label) + '<span aria-hidden="true">' + indicator + '</span>' +
      '</button>' +
    '</th>';
  }

  function barRowHtml(ctx, label, value, max, formatted, extraClass){
    const n = num(value);
    let pct = 0;
    if (n !== null && max > 0) pct = Math.max(0, Math.min(100, Math.round((n / max) * 1000) / 10));
    return '<div class="bar-row">' +
      '<span class="bar-label">' + esc(ctx, label) + '</span>' +
      '<div class="bar-track"><span class="bar-fill ' + (extraClass || '') + '" style="width:' + pct + '%"></span></div>' +
      '<span class="bar-value">' + esc(ctx, formatted) + '</span>' +
    '</div>';
  }

  function tooltipPairHtml(ctx, id, label, text){
    return '<button type="button" class="tooltip-btn" data-tooltip="1" aria-expanded="false" aria-controls="' + esc(ctx, id) + '" aria-label="' + esc(ctx, label) + '">Details</button>' +
      '<div class="tooltip-panel" id="' + esc(ctx, id) + '" hidden>' + esc(ctx, text) + '</div>';
  }

  /* ---------- RONA ---------- */

  function renderRona(ctx, study){
    const s = withDerived(study);
    const params = (ctx.route && ctx.route.params) || {};
    const selectable = selectableMetrics(ctx, s);
    const defaultM = defaultMetric(ctx, s);
    const defaultMetricId = defaultM ? String(defaultM.id) : '';
    let metricObj = params.metric ? getMetric(ctx, s, params.metric) : defaultM;
    let unknownMetric = false;
    if (params.metric && !metricObj) { unknownMetric = true; metricObj = defaultM; }
    if (!metricObj) metricObj = selectable[0] || {id: 'time', label: 'Time', unit: 's', precision: 2, direction: 'lower', deltaMode: 'relative-percent'};
    const metricId = String(metricObj.id);

    const armRaw = String(params.arm || 'both').toLowerCase();
    const arm = (armRaw === 'plain' || armRaw === 'guide') ? armRaw : 'both';
    const model = params.model ? String(params.model) : '';
    const effort = params.effort ? String(params.effort) : '';
    const condition = params.condition ? String(params.condition) : '';
    const sort = params.sort ? String(params.sort) : '';
    const dir = params.dir === 'desc' ? 'desc' : 'asc';

    const result = filterRows(ctx, s, {metric: metricId, arm: arm, model: model, effort: effort, condition: condition, sort: sort, dir: dir});

    const activeFilters = result.activeFilters || [];
    const filterCount = result.filterCount || 0;

    const pairOpts = {model: model, effort: effort};
    const pairsByMetric = {};
    ['time', 'volume'].forEach(function(mid){
      const m = getMetric(ctx, s, mid);
      if (m) pairsByMetric[mid] = ctx.core.pairedEffects(s, mid, pairOpts);
    });
    const pairsForMetric = pairsByMetric[metricId] || [];
    const pairMapFor = function(mid){
      const map = {};
      (pairsByMetric[mid] || []).forEach(function(p){ map[String(p.modelKey)] = p; });
      return map;
    };
    const volumeMap = pairMapFor('volume');
    const timeMap = pairMapFor('time');
    const metricMap = pairMapFor(metricId);

    const metricOptions = selectable.map(function(m){ return {value: String(m.id), label: String(m.label || m.id)}; });
    const armOptions = [
      {value: 'both', label: 'Both arms'},
      {value: 'plain', label: 'Plain only'},
      {value: 'guide', label: 'Guide only'}
    ];
    const variants = Array.isArray(s.variants) ? s.variants : [];
    const modelMap = {};
    const modelOptions = [{value: '', label: 'Any model'}];
    variants.forEach(function(v){
      if (!v || !v.modelKey) return;
      if (modelMap[v.modelKey]) return;
      modelMap[v.modelKey] = true;
      modelOptions.push({value: String(v.modelKey), label: String(v.label || v.modelLabel || v.modelKey)});
    });
    const conditionSeen = {};
    const conditionOptions = [{value: '', label: 'Any condition'}];
    variants.forEach(function(v){
      if (!v || v.condition === undefined || v.condition === null || v.condition === '') return;
      const key = String(v.condition);
      if (conditionSeen[key]) return;
      conditionSeen[key] = true;
      conditionOptions.push({value: key, label: conditionLabel(ctx, s, key)});
    });
    const effortSeen = {};
    let sawNullEffort = false;
    const effortOptions = [{value: '', label: 'Any effort'}];
    variants.forEach(function(v){
      if (v.effort === null || v.effort === undefined || v.effort === '') { sawNullEffort = true; return; }
      const key = String(v.effort);
      if (effortSeen[key]) return;
      effortSeen[key] = true;
      effortOptions.push({value: key, label: key});
    });
    if (sawNullEffort || effortOptions.length === 1) effortOptions.push({value: 'unreported', label: 'Not reported'});

    const primaryHtml = selectHtml(ctx, s, 'metric', 'Metric', metricOptions, metricId) +
      selectHtml(ctx, s, 'arm', 'Arm', armOptions, arm);
    const drawerFields = selectHtml(ctx, s, 'model', 'Model', modelOptions, model) +
      selectHtml(ctx, s, 'effort', 'Effort', effortOptions, effort) +
      selectHtml(ctx, s, 'condition', 'Condition', conditionOptions, condition);

    let content;
    if (!result.rows.length) {
      content = emptyStateHtml(ctx, 'No RONA rows match the current filters. Try resetting the filters.');
    } else {
      const rowsHtml = result.rows.map(function(row){
        const isGuide = row.condition === 'guide';
        const pairV = volumeMap[String(row.modelKey)];
        const pairT = timeMap[String(row.modelKey)];
        const vol = num(row.values ? row.values.volume : null);
        const tm = num(row.values ? row.values.time : null);
        const volText = vol === null ? 'N/A' : ctx.fmtNum(vol, 0);
        const timeText = tm === null ? 'N/A' : ctx.fmtNum(tm, 2) + ' s';
        const volDelta = isGuide && pairV ? deltaText(ctx, pairV, getMetric(ctx, s, 'volume'), {}) : 'baseline';
        const timeDelta = isGuide && pairT ? deltaText(ctx, pairT, getMetric(ctx, s, 'time'), {}) : 'baseline';
        const volDeltaVal = isGuide && pairV ? pairV.delta : null;
        const timeDeltaVal = isGuide && pairT ? pairT.delta : null;
        return '<tr data-variant-id="' + esc(ctx, row.variantId) + '">' +
          '<th scope="row">' + esc(ctx, row.label || row.modelLabel || row.modelKey) + '</th>' +
          '<td>' + esc(ctx, conditionLabel(ctx, s, row.condition)) + '</td>' +
          '<td>' + esc(ctx, row.checksPassed + '/' + row.checksTotal) + '</td>' +
          '<td>' + esc(ctx, volText) + '</td>' +
          '<td>' + deltaSpan(ctx, volDelta, volDeltaVal, getMetric(ctx, s, 'volume')) + '</td>' +
          '<td>' + esc(ctx, timeText) + '</td>' +
          '<td>' + deltaSpan(ctx, timeDelta, timeDeltaVal, getMetric(ctx, s, 'time')) + '</td>' +
        '</tr>';
      }).join('');
      const table = '<table class="data sticky-table">' +
        '<caption>RONA rows by model and arm. Plain and guide rows; change columns compare guide with plain for the same model and are calculated before rounding.</caption>' +
        '<thead><tr>' +
          sortHeaderHtml(ctx, 'model', 'Model', sort, dir) +
          sortHeaderHtml(ctx, 'condition', 'Condition', sort, dir) +
          '<th scope="col">Checks</th>' +
          sortHeaderHtml(ctx, 'volume', 'Tokens (volume)', sort, dir) +
          '<th scope="col">Volume change</th>' +
          sortHeaderHtml(ctx, 'time', 'Time (s)', sort, dir) +
          '<th scope="col">Time change</th>' +
        '</tr></thead>' +
        '<tbody>' + rowsHtml + '</tbody>' +
      '</table>';
      const tableBlock = '<div class="board-table">' + tableWrapHtml(ctx, 'RONA measurements by model and arm', table, true) + '</div>';

      let max = 0;
      result.rows.forEach(function(row){
        const v = num(row.values ? row.values[metricId] : null);
        if (v !== null && v > max) max = v;
      });
      const groupsInOrder = [];
      const groupsByModel = {};
      result.rows.forEach(function(row){
        const key = String(row.modelKey);
        if (!groupsByModel[key]) {
          groupsByModel[key] = {key: key, label: row.label || row.modelLabel || key, rows: []};
          groupsInOrder.push(groupsByModel[key]);
        }
        groupsByModel[key].rows.push(row);
      });
      const groupsHtml = groupsInOrder.map(function(group){
        const pair = metricMap[group.key] || null;
        const delta = pair ? deltaText(ctx, pair, metricObj, {}) : 'N/A';
        const tipId = safeId(s.id + '-tip-' + metricId + '-' + group.key);
        const tipParts = group.rows.map(function(row){
          return conditionLabel(ctx, s, row.condition) + ' ' + formatMetricValue(ctx, metricObj, row.values ? row.values[metricId] : null);
        });
        const tipText = group.label + ' — ' + (metricObj.label || metricId) + ': ' + tipParts.join(', ') +
          (pair ? '; guide vs plain change ' + delta : '') + '. Calculated before rounding from unrounded values.';
        const bars = group.rows.map(function(row){
          const val = num(row.values ? row.values[metricId] : null);
          const cond = conditionLabel(ctx, s, row.condition);
          return barRowHtml(ctx, cond, val, max, formatMetricValue(ctx, metricObj, val), row.condition === 'guide' ? 'bar-guide' : 'bar-plain');
        }).join('');
        return '<div class="bar-group">' +
          '<div class="bar-group-head"><h3 class="bar-group-title">' + esc(ctx, group.label) + '</h3>' +
            (pair ? deltaSpan(ctx, delta, pair.delta, metricObj) : '') + '</div>' +
          bars +
          tooltipPairHtml(ctx, tipId, 'Show calculation for ' + group.label, tipText) +
        '</div>';
      }).join('');
      const chartBlock = '<div class="board-chart" aria-labelledby="' + safeId(s.id) + '-chart-title">' +
        '<h3 id="' + safeId(s.id) + '-chart-title">Bars by arm: ' + esc(ctx, metricObj.label || metricId) + (metricObj.unit ? ' (' + esc(ctx, metricObj.unit) + ')' : '') + '</h3>' +
        '<div class="legend"><span class="legend-item">Plain arm</span><span class="legend-item">Guide arm</span><span class="legend-item">Text labels identify each arm and value</span></div>' +
        '<div class="bar-rows">' + groupsHtml + '</div>' +
      '</div>';
      content = '<div class="board-grid">' + tableBlock + chartBlock + '</div>';

      const cacheObs = (Array.isArray(s.observations) ? s.observations : []).find(function(o){
        return o && num(o.providerTotal) !== null && num(o.cacheReadExtra) !== null && num(o.volume) !== null;
      });
      const cacheLine = cacheObs ? ctx.fmtNum(cacheObs.providerTotal, 0) + ' + ' + ctx.fmtNum(cacheObs.cacheReadExtra, 0) + ' = ' + ctx.fmtNum(cacheObs.volume, 0) : '';
      const notes = Array.isArray(s.notes) ? s.notes : [];
      const limits = Array.isArray(s.limits) ? s.limits : [];
      const methodHtml = '<details class="method-details">' +
        '<summary>Method, cache calculation and limits</summary>' +
        '<div class="method-body">' +
          '<p>' + esc(ctx, s.protocol || '') + '</p>' +
          '<p>' + esc(ctx, s.unit || '') + '</p>' +
          (cacheLine ? '<p class="calc-example">Volume cache sum: ' + esc(ctx, cacheLine) + ' (reported once; not double counted).</p>' : '') +
          '<p class="sub">All four pages passed 4/4 functional checks and exceeded the 14,000-character limit; this test cannot establish a consistent improvement in design quality. Raw restricted material is not public.</p>' +
          notesListHtml(ctx, notes) +
          notesListHtml(ctx, limits) +
        '</div>' +
      '</details>';
      content += methodHtml;
    }

    const statusText = 'Showing ' + result.filteredCount + ' of ' + result.totalCount + ' rows · ' + filterCount + ' active filter' + (filterCount === 1 ? '' : 's') + '.';
    const paramsOut = {};
    if (params.metric || metricId !== defaultMetricId) paramsOut.metric = metricId;
    if (arm !== 'both') paramsOut.arm = arm;
    if (model) paramsOut.model = model;
    if (effort) paramsOut.effort = effort;
    if (condition) paramsOut.condition = condition;
    if (sort) paramsOut.sort = sort;
    if (sort) paramsOut.dir = dir;

    const exportRows = result.rows.map(function(row){
      return {
        modelKey: row.modelKey, model: row.label || row.modelLabel || row.modelKey,
        condition: row.condition, runtime: row.runtime || '', effort: row.effort === null || row.effort === undefined ? 'Not reported' : row.effort,
        time_seconds: num(row.values ? row.values.time : null),
        volume_tokens: num(row.values ? row.values.volume : null),
        checks_passed: row.checksPassed === undefined ? null : row.checksPassed,
        checks_total: row.checksTotal === undefined ? null : row.checksTotal
      };
    });
    const exportColumns = [
      {key: 'modelKey', label: 'Model key'}, {key: 'model', label: 'Model'},
      {key: 'condition', label: 'Condition'}, {key: 'runtime', label: 'Runtime'},
      {key: 'effort', label: 'Effort'}, {key: 'time_seconds', label: 'Time (s)'},
      {key: 'volume_tokens', label: 'Volume (tokens)'}, {key: 'checks_passed', label: 'Checks passed'},
      {key: 'checks_total', label: 'Checks total'}
    ];

    const controls = controlsHtml(ctx, s, primaryHtml, {filterCount: filterCount, drawerFieldsHtml: drawerFields});
    const compareModels = modelOptions.slice(1).map(function(o){ return o.value; }).join(',');
    const compareParams = {study: 'rona'};
    if (compareModels) compareParams.models = compareModels;
    const compareHash = (ctx.io && typeof ctx.io.buildHash === 'function')
      ? ctx.io.buildHash({name: 'compare', id: null, params: compareParams})
      : '#results/compare?models=' + encodeURIComponent(compareModels) + '&study=rona';
    const compareLink = '<div class="buttons board-links"><a class="solid" href="' + esc(ctx, compareHash) + '" data-focus-key="compare-rona">Compare RONA models →</a></div>';
    const html = assembleBoard(ctx, s, {
      sectionId: 'rona',
      controls: controls,
      status: statusHtml(ctx, statusText) + (unknownMetric ? '<div class="notice notice-warn" role="status">Unknown metric in the URL; showing the default metric.</div>' : ''),
      filterBar: filterBarHtml(ctx, activeFilters),
      content: compareLink + content
    });

    return {
      html: html,
      params: paramsOut,
      defaultMetricId: defaultMetricId,
      exportData: {filename: 'vea-rona-board', columns: exportColumns, rows: exportRows}
    };
  }

  /* ---------- Three files ---------- */

  function renderThreeFiles(ctx, study){
    const s = withDerived(study);
    const params = (ctx.route && ctx.route.params) || {};
    const armRaw = String(params.arm || 'both').toLowerCase();
    const arm = (armRaw === 'plain' || armRaw === 'guide') ? armRaw : 'both';
    const model = params.model ? String(params.model) : '';
    const condition = params.condition ? String(params.condition) : '';
    const metricObj = getMetric(ctx, s, 'points') || defaultMetric(ctx, s) || {id: 'points', label: 'Checks passed', unit: 'checks', direction: 'higher', deltaMode: 'percentage-points', denominatorValue: 15, precision: 0};
    const result = filterRows(ctx, s, {metric: 'points', arm: arm, model: model, condition: condition});
    const activeFilters = result.activeFilters || [];
    const filterCount = result.filterCount || 0;

    const variants = Array.isArray(s.variants) ? s.variants : [];
    const variantById = {};
    variants.forEach(function(v){ if (v && v.id !== undefined) variantById[String(v.id)] = v; });
    const tasks = Array.isArray(s.tasks) ? s.tasks : [];
    const observations = Array.isArray(s.observations) ? s.observations : [];
    const obsIndex = {};
    observations.forEach(function(o){
      obsIndex[String(o.variantId) + '|' + String(o.taskId)] = o;
    });
    const pairs = ctx.core.pairedEffects(s, 'points', {model: model});
    const pairMap = {};
    pairs.forEach(function(p){ pairMap[String(p.modelKey)] = p; });

    const modelOptions = [{value: '', label: 'Any model'}];
    const seenModels = {};
    variants.forEach(function(v){
      if (!v || !v.modelKey || seenModels[v.modelKey]) return;
      seenModels[v.modelKey] = true;
      modelOptions.push({value: String(v.modelKey), label: String(v.label || v.modelLabel || v.modelKey)});
    });
    const conditionOptions = [{value: '', label: 'Any condition'}];
    const seenCond = {};
    variants.forEach(function(v){
      if (!v || v.condition === undefined || v.condition === null) return;
      const key = String(v.condition);
      if (seenCond[key]) return;
      seenCond[key] = true;
      conditionOptions.push({value: key, label: conditionLabel(ctx, s, key)});
    });
    const armOptions = [
      {value: 'both', label: 'Both arms'}, {value: 'plain', label: 'Plain only'}, {value: 'guide', label: 'Guide only'}
    ];
    const primaryHtml = selectHtml(ctx, s, 'arm', 'Arm', armOptions, arm);
    const drawerFields = selectHtml(ctx, s, 'model', 'Model', modelOptions, model) +
      selectHtml(ctx, s, 'condition', 'Condition', conditionOptions, condition);

    let content;
    let exportRows = [];
    if (!result.rows.length) {
      content = emptyStateHtml(ctx, 'No model-condition rows match the current filters. Try resetting the filters.');
    } else {
      const rowsHtml = result.rows.map(function(row){
        const obsForTask = function(taskId){ return obsIndex[String(row.variantId) + '|' + String(taskId)] || null; };
        const cells = tasks.map(function(task){
          const o = obsForTask(task.id);
          if (!o || o.checksPassed === null || o.checksPassed === undefined) return '<td>N/A</td>';
          const bits = Array.isArray(o.checks) ? o.checks.map(function(b){ return b ? '1' : '0'; }).join('') : '';
          return '<td>' + esc(ctx, String(o.checksPassed) + '/' + String(o.checksTotal)) +
            (bits ? '<br><code title="checks bits">' + esc(ctx, bits) + '</code>' : '') + '</td>';
        }).join('');
        const isGuide = row.condition === 'guide';
        const pair = pairMap[String(row.modelKey)];
        const deltaStr = isGuide && pair ? deltaText(ctx, pair, metricObj, {}) : 'baseline';
        const deltaVal = isGuide && pair ? pair.delta : null;
        return '<tr data-variant-id="' + esc(ctx, row.variantId) + '">' +
          '<th scope="row">' + esc(ctx, row.label || row.modelLabel || row.modelKey) + '</th>' +
          '<td>' + esc(ctx, conditionLabel(ctx, s, row.condition)) + '</td>' +
          cells +
          '<td>' + esc(ctx, (row.checksPassed === null || row.checksPassed === undefined ? 'N/A' : row.checksPassed) + '/' + (row.checksTotal === null || row.checksTotal === undefined ? '15' : row.checksTotal)) + '</td>' +
          '<td>' + deltaSpan(ctx, deltaStr, deltaVal, metricObj) + '</td>' +
        '</tr>';
      }).join('');
      const taskHeaders = tasks.map(function(task){
        return '<th scope="col">' + esc(ctx, (task.label || task.id) + ' (' + task.id + ')') + '</th>';
      }).join('');
      const table = '<table class="data matrix-table sticky-table">' +
        '<caption>Three files matrix by model and condition: per-artifact checks out of 5 with check bits, total out of 15, and change vs plain in checks and percentage points (denominator 15).</caption>' +
        '<thead><tr><th scope="col">Model</th><th scope="col">Condition</th>' + taskHeaders + '<th scope="col">Total</th><th scope="col">Change vs plain</th></tr></thead>' +
        '<tbody>' + rowsHtml + '</tbody>' +
      '</table>';

      const checklistHtml = result.rows.map(function(row){
        const perTask = tasks.map(function(task){
          const o = obsIndex[String(row.variantId) + '|' + String(task.id)];
          if (!o) return '<div class="check-block"><h4>' + esc(ctx, task.label || task.id) + '</h4><p class="sub">N/A</p></div>';
          const checks = Array.isArray(o.checks) ? o.checks : [];
          const items = checks.map(function(pass, index){
            const cls = pass ? 'check-pass' : 'check-fail';
            const mark = pass ? '✓ pass' : '✗ fail';
            return '<li class="' + cls + '"><span aria-hidden="true">' + (pass ? '✓' : '✗') + '</span> Check ' + (index + 1) + ': ' + mark + '</li>';
          }).join('');
          const failures = Array.isArray(o.constraintFailures) && o.constraintFailures.length
            ? '<p class="sub">Failure codes: ' + esc(ctx, o.constraintFailures.join(', ')) + '</p>' : '';
          return '<div class="check-block">' +
            '<h4>' + esc(ctx, (task.label || task.id) + ' (' + task.id + ')') + ' — ' + esc(ctx, String(o.checksPassed) + '/' + String(o.checksTotal)) + '</h4>' +
            '<ul class="checklist">' + items + '</ul>' + failures +
          '</div>';
        }).join('');
        return '<div class="check-group">' +
          '<h3>' + esc(ctx, (row.label || row.modelLabel || row.modelKey) + ' — ' + conditionLabel(ctx, s, row.condition)) + '</h3>' +
          perTask +
        '</div>';
      }).join('');

      const notes = Array.isArray(s.notes) ? s.notes : [];
      const limits = Array.isArray(s.limits) ? s.limits : [];
      const fenceNote = notes.find(function(n){ return /Markdown fence/i.test(String(n)); }) || '';
      const cliNote = notes.find(function(n){ return /Initial CLI failures/i.test(String(n)); }) || '';
      const funnelNote = notes.find(function(n){ return /funnel cohort count/i.test(String(n)); }) || '';
      const followup = s.followup && typeof s.followup === 'object' ? s.followup : null;
      let followupHtml = '';
      if (followup) {
        const results = Array.isArray(followup.results) ? followup.results : [];
        const rows = results.map(function(r){
          const modelLabelFor = function(key){
            for (const v of variants) if (String(v.modelKey) === String(key)) return v.label || v.modelLabel || key;
            return key;
          };
          const status = r.status === 'not-measured' ? 'Not measured' : 'Measured';
          let resultText;
          if (r.checksPassed === null || r.checksPassed === undefined) {
            resultText = (Array.isArray(r.constraintFailures) && r.constraintFailures.length ? r.constraintFailures.join(', ') : 'N/A') + ' — transport failure, not a valid model answer';
          } else {
            resultText = String(r.checksPassed) + '/' + String(r.checksTotal);
          }
          const checksHtml = Array.isArray(r.checks) ? '<ul class="checklist">' + r.checks.map(function(pass, i){
            return '<li class="' + (pass ? 'check-pass' : 'check-fail') + '"><span aria-hidden="true">' + (pass ? '✓' : '✗') + '</span> Check ' + (i + 1) + ': ' + (pass ? 'pass' : 'fail') + '</li>';
          }).join('') + '</ul>' : '';
          return '<tr>' +
            '<th scope="row">' + esc(ctx, modelLabelFor(r.modelKey)) + '</th>' +
            '<td>' + esc(ctx, conditionLabel(ctx, s, r.condition || 'guard')) + '</td>' +
            '<td>' + esc(ctx, r.taskId || 'form') + '</td>' +
            '<td>' + esc(ctx, status) + '</td>' +
            '<td>' + esc(ctx, resultText) + checksHtml + '</td>' +
            '<td>' + esc(ctx, r.note || '') + '</td>' +
          '</tr>';
        }).join('');
        followupHtml = '<section class="followup" aria-labelledby="three-files-followup-title">' +
          '<h3 id="three-files-followup-title">' + esc(ctx, followup.title || 'Post hoc guard follow-up') + ' — separate, not merged</h3>' +
          '<p class="notice">Separate post hoc guard follow-up. Not merged into primary results (n = 1 per primary condition).</p>' +
          '<p>' + esc(ctx, followup.protocol || '') + '</p>' +
          '<p class="sub">' + esc(ctx, followup.note || '') + '</p>' +
          '<div class="table-wrap" role="region" aria-label="Guard follow-up results" tabindex="0"><table class="data">' +
            '<thead><tr><th scope="col">Model</th><th scope="col">Condition</th><th scope="col">Task</th><th scope="col">Status</th><th scope="col">Result</th><th scope="col">Note</th></tr></thead>' +
            '<tbody>' + rows + '</tbody>' +
          '</table></div>' +
        '</section>';
      }

      content = '<div class="board-grid">' +
        '<div class="board-table">' + tableWrapHtml(ctx, 'Three files artifact matrix', table, true) + '</div>' +
        '<div class="board-chart" aria-labelledby="three-files-chart-title">' +
          '<h3 id="three-files-chart-title">Totals out of 15 by model and arm</h3>' +
          '<div class="bar-rows">' + result.rows.map(function(row){
            let max = 15;
            const val = num(row.checksPassed);
            return '<div class="bar-group">' +
              '<div class="bar-group-head"><h4 class="bar-group-title">' + esc(ctx, (row.label || row.modelLabel || row.modelKey) + ' — ' + conditionLabel(ctx, s, row.condition)) + '</h4></div>' +
              barRowHtml(ctx, conditionLabel(ctx, s, row.condition), val === null ? null : val, max, val === null ? 'N/A' : String(val) + '/15', row.condition === 'guide' ? 'bar-guide' : 'bar-plain') +
            '</div>';
          }).join('') + '</div>' +
          '<p class="sub">Semantic equivalent: the artifact matrix table above and the per-artifact checklists below.</p>' +
        '</div>' +
      '</div>' +
      '<section class="board-checks" aria-labelledby="three-files-checks-title">' +
        '<h2 id="three-files-checks-title">Five-item checklists by model and condition</h2>' +
        '<p class="sub">Each checklist reproduces the five observation check bits for one artifact; pass/fail is stated in text and symbol, not color alone.</p>' +
        checklistHtml +
      '</section>' +
      '<section class="board-notes" aria-labelledby="three-files-notes-title">' +
        '<h2 id="three-files-notes-title">Notes and separated events</h2>' +
        (fenceNote ? '<div class="notice"><h3>Markdown fence on HTML</h3><p>' + esc(ctx, fenceNote) + '</p></div>' : '') +
        (funnelNote ? '<p class="sub">' + esc(ctx, funnelNote) + '</p>' : '') +
        (cliNote ? '<div class="notice notice-warn"><h3>Initial CLI call-order and transport failure (separate)</h3><p>' + esc(ctx, cliNote) + '</p></div>' : '') +
        notesListHtml(ctx, notes) +
        notesListHtml(ctx, limits) +
      '</section>' + followupHtml;

      const rowIds = {};
      result.rows.forEach(function(r){ rowIds[String(r.variantId)] = true; });
      const exportSource = observations.filter(function(o){ return rowIds[String(o.variantId)]; });
      if (exportSource.length) {
        exportRows = exportSource.map(function(o){
          const v = variantById[String(o.variantId)] || {};
          return {
            modelKey: v.modelKey || '', model: v.label || v.modelLabel || v.modelKey || '',
            condition: v.condition || '', task: o.taskId || '',
            checks_passed: o.checksPassed === undefined ? null : o.checksPassed,
            checks_total: o.checksTotal === undefined ? null : o.checksTotal,
            checks_bits: Array.isArray(o.checks) ? o.checks.map(function(b){ return b ? '1' : '0'; }).join('') : '',
            failure_codes: Array.isArray(o.constraintFailures) ? o.constraintFailures.join(';') : ''
          };
        });
      } else {
        exportRows = result.rows.map(function(row){
          return {
            modelKey: row.modelKey, model: row.label || row.modelLabel || row.modelKey,
            condition: row.condition, task: 'all', checks_passed: row.checksPassed,
            checks_total: row.checksTotal, checks_bits: '', failure_codes: ''
          };
        });
      }
    }

    const exportColumns = [
      {key: 'modelKey', label: 'Model key'}, {key: 'model', label: 'Model'},
      {key: 'condition', label: 'Condition'}, {key: 'task', label: 'Artifact'},
      {key: 'checks_passed', label: 'Checks passed'}, {key: 'checks_total', label: 'Checks total'},
      {key: 'checks_bits', label: 'Check bits'}, {key: 'failure_codes', label: 'Failure codes'}
    ];

    const statusText = 'Showing ' + result.filteredCount + ' of ' + result.totalCount + ' model-condition rows (18 observations; 5 checks per artifact, total out of 15) · ' + filterCount + ' active filter' + (filterCount === 1 ? '' : 's') + '.';
    const paramsOut = {};
    if (arm !== 'both') paramsOut.arm = arm;
    if (model) paramsOut.model = model;
    if (condition) paramsOut.condition = condition;

    return {
      html: assembleBoard(ctx, s, {
        controls: controlsHtml(ctx, s, primaryHtml, {filterCount: filterCount, drawerFieldsHtml: drawerFields}),
        status: statusHtml(ctx, statusText),
        filterBar: filterBarHtml(ctx, activeFilters),
        content: content
      }),
      params: paramsOut,
      exportData: {filename: 'vea-three-files-board', columns: exportColumns, rows: exportRows}
    };
  }

  /* ---------- Guides ---------- */

  function guideVersionLabel(protocolVersion, condition){
    const key = protocolVersion !== null && protocolVersion !== undefined && protocolVersion !== '' ? String(protocolVersion) : String(condition || '');
    if (key === 'none') return 'No guide';
    if (key === '3.1') return 'Guide 3.1';
    if (key === '3.2') return 'Guide 3.2';
    if (key === 'v31') return 'Guide 3.1';
    if (key === 'v32') return 'Guide 3.2';
    return key;
  }

  function renderGuides(ctx, study){
    const s = withDerived(study);
    const params = (ctx.route && ctx.route.params) || {};
    const allowedVersions = {'': true, 'none': true, '3.1': true, '3.2': true};
    let version = params.version ? String(params.version) : '';
    if (!allowedVersions[version]) version = '';
    const model = params.model ? String(params.model) : '';
    const metricObj = getMetric(ctx, s, 'score') || defaultMetric(ctx, s) || {id: 'score', label: 'Points', unit: 'points', direction: 'higher', deltaMode: 'percentage-points', denominatorValue: 48, precision: 0};
    const result = filterRows(ctx, s, {metric: 'score', version: version, model: model});
    const activeFilters = result.activeFilters || [];
    const filterCount = result.filterCount || 0;

    const variants = Array.isArray(s.variants) ? s.variants : [];
    const variantById = {};
    variants.forEach(function(v){ if (v && v.id !== undefined) variantById[String(v.id)] = v; });
    const observations = Array.isArray(s.observations) ? s.observations : [];
    const obsByVariant = {};
    observations.forEach(function(o){ if (o && o.variantId) obsByVariant[String(o.variantId)] = o; });

    const modelOptions = [{value: '', label: 'Any model'}];
    const seenModels = {};
    variants.forEach(function(v){
      if (!v || !v.modelKey || seenModels[v.modelKey]) return;
      seenModels[v.modelKey] = true;
      modelOptions.push({value: String(v.modelKey), label: String(v.label || v.modelLabel || v.modelKey)});
    });
    const versionOptions = [
      {value: '', label: 'All versions'},
      {value: 'none', label: 'No guide'},
      {value: '3.1', label: 'Guide 3.1'},
      {value: '3.2', label: 'Guide 3.2'}
    ];
    const primaryHtml = selectHtml(ctx, s, 'version', 'Version', versionOptions, version);
    const drawerFields = selectHtml(ctx, s, 'model', 'Model', modelOptions, model);

    // Primary score summary derived from data, independent of the current filter.
    const fullResult = filterRows(ctx, s, {metric: 'score'});
    const fullRows = fullResult.rows || [];
    const modelKeysInOrder = [];
    fullRows.forEach(function(r){ if (modelKeysInOrder.indexOf(String(r.modelKey)) === -1) modelKeysInOrder.push(String(r.modelKey)); });
    const primarySummaryParts = modelKeysInOrder.map(function(key){
      const rows = fullRows.filter(function(r){ return String(r.modelKey) === key; });
      const noneRow = rows.find(function(r){ return r.condition === 'none' || String(r.protocolVersion) === 'none'; });
      const v31Row = rows.find(function(r){ return String(r.condition) === 'v31' || String(r.protocolVersion) === '3.1'; });
      const v32Row = rows.find(function(r){ return String(r.condition) === 'v32' || String(r.protocolVersion) === '3.2'; });
      const scoreText = function(r){
        if (!r) return 'N/A';
        const v = num(r.values ? r.values.score : null);
        if (v === null) return 'N/A';
        const total = r.checksTotal || (metricObj.denominatorValue || 48);
        return ctx.fmtNum(v, 0) + '/' + total;
      };
      const label = rows.length ? (rows[0].label || rows[0].modelLabel || key) : key;
      return esc(ctx, label + ': ' + scoreText(noneRow) + '→' + scoreText(v31Row) + '→' + scoreText(v32Row));
    }).join(' · ');

    let content;
    let exportRows = [];
    if (!result.rows.length) {
      content = emptyStateHtml(ctx, 'No guide rows match the current version or model filters. Try resetting the filters.');
    } else {
      const rowsHtml = result.rows.map(function(row){
        const obs = obsByVariant[String(row.variantId)] || {};
        const score = num(row.values ? row.values.score : null);
        const total = row.checksTotal || (metricObj.denominatorValue || 48);
        const baseRows = fullRows.filter(function(r){ return String(r.modelKey) === String(row.modelKey); });
        const noneRow = baseRows.find(function(r){ return r.condition === 'none' || String(r.protocolVersion) === 'none'; });
        const baseScore = noneRow ? num(noneRow.values ? noneRow.values.score : null) : null;
        let deltaTextStr = 'baseline';
        let deltaVal = null;
        if (row.condition !== 'none' && score !== null && baseScore !== null) {
          const delta = score - baseScore;
          const pts = 100 * delta / total;
          const deltaInfo = {delta: delta, deltaPoints: pts, base: baseScore, guided: score};
          deltaTextStr = deltaText(ctx, deltaInfo, metricObj, {});
          deltaVal = delta;
        }
        const invalidCount = typeof obs.invalidCount === 'number' ? obs.invalidCount : (typeof obs.invalid === 'number' ? obs.invalid : 0);
        const misses = Array.isArray(obs.misses) ? obs.misses : [];
        const invalidText = invalidCount > 0
          ? invalidCount + ' invalid' + (obs.invalidBatches ? ' (' + obs.invalidBatches + ' malformed batch' + (obs.invalidBatches === 1 ? '' : 'es') + ')' : '')
          : 'None';
        const missesText = misses.length ? misses.length + ' misses: ' + misses.join(', ') : 'No misses';
        return '<tr data-variant-id="' + esc(ctx, row.variantId) + '">' +
          '<th scope="row">' + esc(ctx, row.label || row.modelLabel || row.modelKey) + '</th>' +
          '<td>' + esc(ctx, guideVersionLabel(row.protocolVersion, row.condition)) + '</td>' +
          '<td>' + esc(ctx, (score === null ? 'N/A' : ctx.fmtNum(score, 0) + '/' + total)) + '</td>' +
          '<td>' + deltaSpan(ctx, deltaTextStr, deltaVal, metricObj) + '</td>' +
          '<td>' + esc(ctx, invalidText) + '</td>' +
          '<td>' + esc(ctx, missesText) + '</td>' +
        '</tr>';
      }).join('');
      const table = '<table class="data sticky-table">' +
        '<caption>Primary guide checks: 48 multiple-choice items per model × version (unit 48; one primary run per condition). Change vs no guide is stated in points and percentage points.</caption>' +
        '<thead><tr><th scope="col">Model</th><th scope="col">Version</th><th scope="col">Points /48</th><th scope="col">Change vs no guide</th><th scope="col">Invalid</th><th scope="col">Misses</th></tr></thead>' +
        '<tbody>' + rowsHtml + '</tbody>' +
      '</table>';

      const notes = Array.isArray(s.notes) ? s.notes : [];
      const limits = Array.isArray(s.limits) ? s.limits : [];
      const followup = s.followup && typeof s.followup === 'object' ? s.followup : null;
      let followupHtml = '';
      if (followup) {
        const fResults = Array.isArray(followup.results) ? followup.results : [];
        const fRows = fResults.map(function(r){
          const condLabel = r.protocolVersion === '3.1' || r.condition === 'v31' ? 'Guide 3.1'
            : r.condition === 'guard' ? 'Guide 3.2 + guard' : (r.protocolVersion === '3.2' || r.condition === 'v32' ? 'Guide 3.2' : String(r.condition || ''));
          const misses = Array.isArray(r.misses) ? r.misses : [];
          return '<tr>' +
            '<td>' + esc(ctx, condLabel) + '</td>' +
            '<td>' + esc(ctx, (r.checksPassed === null || r.checksPassed === undefined ? 'N/A' : ctx.fmtNum(r.checksPassed, 0) + '/' + (r.checksTotal || 48))) + '</td>' +
            '<td>' + esc(ctx, typeof r.invalidCount === 'number' ? String(r.invalidCount) : (Array.isArray(r.misses) ? '0' : 'N/A')) + '</td>' +
            '<td>' + esc(ctx, misses.length ? misses.join(', ') : 'No misses') + '</td>' +
          '</tr>';
        }).join('');
        const scoreSequence = fResults.map(function(r){
          return r.checksPassed === null || r.checksPassed === undefined ? 'N/A' : ctx.fmtNum(r.checksPassed, 0) + '/' + (r.checksTotal || 48);
        }).join(' → ');
        followupHtml = '<section class="followup" aria-labelledby="guides-followup-title">' +
          '<h3 id="guides-followup-title">' + esc(ctx, followup.title || 'Post hoc 1017 follow-up') + ' — separate</h3>' +
          '<p class="notice">Follow-up is separate and not merged into primary results (n = 1 per primary condition). 1017 follow-up: 42/44/48 → ' + esc(ctx, scoreSequence) + '.</p>' +
          '<p>' + esc(ctx, followup.protocol || '') + '</p>' +
          '<p class="sub">' + esc(ctx, followup.note || '') + '</p>' +
          '<div class="table-wrap" role="region" aria-label="1017 follow-up results" tabindex="0"><table class="data">' +
            '<thead><tr><th scope="col">Condition</th><th scope="col">Points /48</th><th scope="col">Invalid</th><th scope="col">Misses</th></tr></thead>' +
            '<tbody>' + fRows + '</tbody>' +
          '</table></div>' +
        '</section>';
      }

      content = '<p class="sub">Primary scores (no guide → 3.1 → 3.2): ' + primarySummaryParts + '. Unit: points out of 48 per model × version.</p>' +
        '<div class="board-grid">' +
          '<div class="board-table">' + tableWrapHtml(ctx, 'Primary guide checks by model and version', table, true) + '</div>' +
          '<div class="board-chart" aria-labelledby="guides-chart-title">' +
            '<h3 id="guides-chart-title">Primary points out of 48</h3>' +
            '<div class="legend"><span class="legend-item">Guide version labels are printed on each bar</span></div>' +
            '<div class="bar-rows">' + result.rows.map(function(row){
              const score = num(row.values ? row.values.score : null);
              const total = row.checksTotal || 48;
              return '<div class="bar-group">' +
                '<div class="bar-group-head"><h4 class="bar-group-title">' + esc(ctx, (row.label || row.modelLabel || row.modelKey) + ' — ' + guideVersionLabel(row.protocolVersion, row.condition)) + '</h4></div>' +
                barRowHtml(ctx, guideVersionLabel(row.protocolVersion, row.condition), score, total, score === null ? 'N/A' : ctx.fmtNum(score, 0) + '/' + total, row.condition === 'none' ? 'bar-plain' : 'bar-guide') +
              '</div>';
            }).join('') + '</div>' +
            '<p class="sub">Semantic equivalent: the primary guide checks table above.</p>' +
          '</div>' +
        '</div>' +
        '<section class="board-notes" aria-labelledby="guides-notes-title">' +
          '<h2 id="guides-notes-title">Invalid batches, misses and reasons</h2>' +
          notesListHtml(ctx, notes) +
          notesListHtml(ctx, limits) +
          '<p class="sub">No raw answer text is included; only counts, invalid counts and workflow-ID misses.</p>' +
        '</section>' + followupHtml;

      const rowIds = {};
      result.rows.forEach(function(r){ rowIds[String(r.variantId)] = true; });
      exportRows = result.rows.map(function(row){
        const obs = obsByVariant[String(row.variantId)] || {};
        const v = variantById[String(row.variantId)] || {};
        return {
          modelKey: v.modelKey || row.modelKey || '',
          model: v.label || row.label || row.modelKey || '',
          condition: row.condition || '',
          version: guideVersionLabel(row.protocolVersion || v.protocolVersion, row.condition),
          points: num(row.values ? row.values.score : null),
          unit_total: row.checksTotal || 48,
          invalid: typeof obs.invalidCount === 'number' ? obs.invalidCount : 0,
          misses: Array.isArray(obs.misses) ? obs.misses.join('; ') : ''
        };
      });
    }

    const exportColumns = [
      {key: 'modelKey', label: 'Model key'}, {key: 'model', label: 'Model'},
      {key: 'condition', label: 'Condition'}, {key: 'version', label: 'Version'},
      {key: 'points', label: 'Points'}, {key: 'unit_total', label: 'Unit total (48)'},
      {key: 'invalid', label: 'Invalid'}, {key: 'misses', label: 'Misses'}
    ];
    const statusText = 'Showing ' + result.filteredCount + ' of ' + result.totalCount + ' primary rows · unit 48 points per model × version · ' + filterCount + ' active filter' + (filterCount === 1 ? '' : 's') + '.';
    const paramsOut = {};
    if (version) paramsOut.version = version;
    if (model) paramsOut.model = model;

    return {
      html: assembleBoard(ctx, s, {
        controls: controlsHtml(ctx, s, primaryHtml, {filterCount: filterCount, drawerFieldsHtml: drawerFields}),
        status: statusHtml(ctx, statusText),
        filterBar: filterBarHtml(ctx, activeFilters),
        content: content
      }),
      params: paramsOut,
      exportData: {filename: 'vea-guides-board', columns: exportColumns, rows: exportRows}
    };
  }

  /* ---------- Planner ---------- */

  function renderPlanner(ctx, study){
    const s = study;
    const summary = s.summary && typeof s.summary === 'object' ? s.summary : {};
    const cases = Array.isArray(summary.cases) ? summary.cases : [];
    const replays = summary.replays !== undefined ? summary.replays : 130;
    const blocked = summary.blocked !== undefined ? summary.blocked : 6;
    const examples = summary.examples !== undefined ? summary.examples : cases.length || 13;
    const skills = summary.skills !== undefined ? summary.skills : 48;
    const version = summary.version || s.veaVersion || '';
    const graph = summary.graph || (s.summary && s.summary.graph) || '';

    const summaryText = 'Offline deterministic structural checks: ' + ctx.fmtNum(replays, 0) + ' replays, ' + ctx.fmtNum(examples, 0) + ' example recipes, ' + ctx.fmtNum(blocked, 0) + ' rejected invalid requests and ' + ctx.fmtNum(skills, 0) + ' skills. These checks are offline structural replay, not model quality, plan quality or user outcomes.';

    const rowsHtml = cases.map(function(c){
      const recipeId = String(c.recipeId || '');
      const label = recipeId ? recipeId.charAt(0).toUpperCase() + recipeId.slice(1) : '';
      const href = '#planner/' + encodeURIComponent(recipeId);
      return '<tr data-recipe-id="' + esc(ctx, recipeId) + '">' +
        '<th scope="row">' + sourceLink(ctx, href, recipeId) + '</th>' +
        '<td>' + esc(ctx, ctx.fmtNum(c.stages, 0)) + '</td>' +
        '<td>' + esc(ctx, ctx.fmtNum(c.skills, 0)) + '</td>' +
        '<td>' + esc(ctx, ctx.fmtNum(c.estimatedTokens, 0)) + '</td>' +
        '<td><code class="plan-id">' + esc(ctx, c.planId || '') + '</code></td>' +
        '<td>' + sourceLink(ctx, href, 'Open ' + (label || recipeId)) + '</td>' +
      '</tr>';
    }).join('');
    const table = '<table class="data sticky-table">' +
      '<caption>13 planner example recipes with deterministic plan_id, stages, skills and estimated tokens. Plan IDs depend on VEA ' + esc(ctx, version) + ' and graph digest ' + esc(ctx, graph) + '.</caption>' +
      '<thead><tr><th scope="col">Recipe</th><th scope="col">Stages</th><th scope="col">Skills</th><th scope="col">Estimated tokens</th><th scope="col">plan_id</th><th scope="col">Planner link</th></tr></thead>' +
      '<tbody>' + rowsHtml + '</tbody>' +
    '</table>';

    let max = 0;
    cases.forEach(function(c){ const n = num(c.estimatedTokens); if (n !== null && n > max) max = n; });
    const chartHtml = '<div class="board-chart" aria-labelledby="planner-chart-title">' +
      '<h3 id="planner-chart-title">Estimated guide tokens per recipe</h3>' +
      '<div class="legend"><span class="legend-item">Estimated tokens (summary estimate; not provider tokens or cost)</span></div>' +
      '<div class="bar-rows">' + cases.map(function(c){
        const val = num(c.estimatedTokens);
        return '<div class="bar-group">' +
          '<div class="bar-group-head"><h4 class="bar-group-title">' + esc(ctx, c.recipeId || '') + '</h4></div>' +
          barRowHtml(ctx, c.recipeId || '', val, max, val === null ? 'N/A' : ctx.fmtNum(val, 0) + ' tokens', 'bar-guide') +
        '</div>';
      }).join('') + '</div>' +
      '<p class="sub">Semantic equivalent: estimated tokens column in the plan_id table above.</p>' +
    '</div>';

    const limits = Array.isArray(s.limits) ? s.limits : [];
    const notes = Array.isArray(s.notes) ? s.notes : [];
    const content = '<div class="board-summary-facts">' +
        '<dl class="board-facts">' +
          '<div><dt>Deterministic replays</dt><dd>' + esc(ctx, ctx.fmtNum(replays, 0)) + '</dd></div>' +
          '<div><dt>Example recipes</dt><dd>' + esc(ctx, ctx.fmtNum(examples, 0)) + '</dd></div>' +
          '<div><dt>Rejected invalid requests</dt><dd>' + esc(ctx, ctx.fmtNum(blocked, 0)) + '</dd></div>' +
          '<div><dt>Skills in graph</dt><dd>' + esc(ctx, ctx.fmtNum(skills, 0)) + '</dd></div>' +
        '</dl>' +
        '<p class="notice">Offline deterministic structural checks only — not model quality, plan quality, aesthetics or user outcomes. No live inference, provider cost or latency is measured.</p>' +
        (graph ? '<p class="sub">VEA ' + esc(ctx, version) + ' · graph digest <code>' + esc(ctx, graph) + '</code> · 130 replays = 13 examples × 10 runs in normal and reversed insertion order.</p>' : '') +
      '</div>' +
      '<div class="board-grid">' +
        '<div class="board-table">' + tableWrapHtml(ctx, 'Planner plan_id table for 13 example recipes', table, true) + '</div>' +
        chartHtml +
      '</div>' +
      '<section class="board-notes" aria-labelledby="planner-notes-title">' +
        '<h2 id="planner-notes-title">Scope and limits</h2>' +
        notesListHtml(ctx, notes) +
        notesListHtml(ctx, limits) +
      '</section>';

    const exportRows = cases.map(function(c){
      return {
        recipeId: c.recipeId || '', stages: num(c.stages), skills: num(c.skills),
        estimatedTokens: num(c.estimatedTokens), planId: c.planId || ''
      };
    });
    const exportColumns = [
      {key: 'recipeId', label: 'Recipe'}, {key: 'stages', label: 'Stages'},
      {key: 'skills', label: 'Skills'}, {key: 'estimatedTokens', label: 'Estimated tokens'},
      {key: 'planId', label: 'plan_id'}
    ];
    const statusText = 'Showing ' + cases.length + ' of ' + cases.length + ' example recipes · ' + ctx.fmtNum(replays, 0) + ' deterministic replays.';

    return {
      html: assembleBoard(ctx, s, {
        summaryText: summaryText,
        controls: controlsHtml(ctx, s, '', {}),
        status: statusHtml(ctx, statusText),
        filterBar: '',
        content: content
      }),
      params: {},
      exportData: {filename: 'vea-planner-board', columns: exportColumns, rows: exportRows}
    };
  }

  /* ---------- MCP ---------- */

  function renderMcp(ctx, study){
    const s = withDerived(study);
    const params = (ctx.route && ctx.route.params) || {};
    const recipes = Array.isArray(s.tasks) ? s.tasks : [];
    const recipeIds = {};
    recipes.forEach(function(t){ if (t && t.id !== undefined) recipeIds[String(t.id)] = true; });
    const recipe = params.recipe && recipeIds[String(params.recipe)] ? String(params.recipe) : '';
    let metricObj = params.metric ? getMetric(ctx, s, params.metric) : defaultMetric(ctx, s);
    if (params.metric && !metricObj) metricObj = defaultMetric(ctx, s);
    if (!metricObj) metricObj = getMetric(ctx, s, 'calls') || {id: 'calls', label: 'Calls', unit: 'calls', direction: 'lower', precision: 0, deltaMode: 'relative-percent'};
    const metricId = String(metricObj.id);
    const defaultMetricId = defaultMetric(ctx, s) ? String(defaultMetric(ctx, s).id) : metricId;
    const metricOptions = selectableMetrics(ctx, s).map(function(m){ return {value: String(m.id), label: String(m.label || m.id)}; });
    const recipeOptions = [{value: '', label: 'All 13 recipes (totals)'}].concat(recipes.map(function(t){
      return {value: String(t.id), label: String(t.label || t.id)};
    }));
    const variants = Array.isArray(s.variants) ? s.variants : [];
    const variantByCondition = {};
    variants.forEach(function(v){ if (v) variantByCondition[String(v.condition || v.id)] = v; });
    const transportOrder = ['classic', 'single', 'window2400'];
    const transportLabels = {
      classic: variantByCondition.classic ? (variantByCondition.classic.label || 'Classic MCP') : 'Classic MCP',
      single: variantByCondition.single ? (variantByCondition.single.label || 'Compact single-stage') : 'Compact single-stage',
      window2400: variantByCondition.window2400 ? (variantByCondition.window2400.label || 'Compact 2,400-token window') : 'Compact 2,400-token window'
    };
    const aggregates = Array.isArray(s.aggregates) ? s.aggregates : [];
    const byRecipe = {};
    aggregates.forEach(function(a){
      if (!a || !a.taskId) return;
      const rid = String(a.taskId);
      if (!byRecipe[rid]) byRecipe[rid] = {};
      byRecipe[rid][String(a.variantId)] = a;
    });
    const declaredTotals = s.totals && typeof s.totals === 'object' ? s.totals : null;
    const totals = {};
    transportOrder.forEach(function(t){
      if (declaredTotals && declaredTotals[t]) {
        totals[t] = {calls: num(declaredTotals[t].calls), bytes: num(declaredTotals[t].bytes)};
      } else {
        let calls = 0;
        let bytes = 0;
        let any = false;
        Object.keys(byRecipe).forEach(function(rid){
          const a = byRecipe[rid][t];
          if (!a) return;
          const c = num(a.values ? a.values.calls : null);
          const b = num(a.values ? a.values.bytes : null);
          if (c !== null) { calls += c; any = true; }
          if (b !== null) { bytes += b; any = true; }
        });
        totals[t] = {calls: any ? calls : null, bytes: any ? bytes : null};
      }
    });
    const totalsText = transportOrder.map(function(t){
      return transportLabels[t] + ': ' + ctx.fmtNum(totals[t].calls, 0) + ' calls / ' + ctx.fmtNum(totals[t].bytes, 0) + ' bytes';
    }).join('; ');

    const totalsRows = transportOrder.map(function(t){
      return '<tr data-transport="' + esc(ctx, t) + '">' +
        '<th scope="row">' + esc(ctx, transportLabels[t]) + '</th>' +
        '<td>' + esc(ctx, (totals[t].calls === null ? 'N/A' : ctx.fmtNum(totals[t].calls, 0) + ' calls')) + '</td>' +
        '<td>' + esc(ctx, (totals[t].bytes === null ? 'N/A' : ctx.fmtNum(totals[t].bytes, 0) + ' bytes')) + '</td>' +
      '</tr>';
    }).join('');
    const totalsTable = '<table class="data sticky-table">' +
      '<caption>All 13 recipes — transport replay totals. Kept separate from any single-recipe subset such as website.</caption>' +
      '<thead><tr><th scope="col">Transport</th><th scope="col">Calls (calls)</th><th scope="col">Serialized bytes (bytes)</th></tr></thead>' +
      '<tbody>' + totalsRows + '</tbody>' +
    '</table>';

    let chartMax = 0;
    transportOrder.forEach(function(t){
      const v = num(totals[t][metricId]);
      if (v !== null && v > chartMax) chartMax = v;
    });
    const totalsChart = '<div class="board-chart" aria-labelledby="mcp-chart-title">' +
      '<h3 id="mcp-chart-title">All-13 transport totals: ' + esc(ctx, metricObj.label || metricId) + ' (' + esc(ctx, metricObj.unit || metricId) + ')</h3>' +
      '<div class="bar-rows">' + transportOrder.map(function(t){
        const v = num(totals[t][metricId]);
        return '<div class="bar-group">' +
          '<div class="bar-group-head"><h4 class="bar-group-title">' + esc(ctx, transportLabels[t]) + '</h4></div>' +
          barRowHtml(ctx, transportLabels[t], v, chartMax, formatMetricValue(ctx, metricObj, v), t === 'classic' ? 'bar-plain' : 'bar-guide') +
        '</div>';
      }).join('') + '</div>' +
      '<p class="sub">Semantic equivalent: the all-13 totals table. Transport replay only; no provider token, speed, latency or cost savings are claimed.</p>' +
    '</div>';

    let subsetHtml = '';
    if (recipe) {
      const recipeLabel = (recipes.find(function(t){ return String(t.id) === recipe; }) || {}).label || recipe;
      const subRows = transportOrder.map(function(t){
        const agg = byRecipe[recipe] ? byRecipe[recipe][t] : null;
        const calls = agg && agg.values ? num(agg.values.calls) : null;
        const bytes = agg && agg.values ? num(agg.values.bytes) : null;
        return '<tr>' +
          '<th scope="row">' + esc(ctx, transportLabels[t]) + '</th>' +
          '<td>' + esc(ctx, calls === null ? 'N/A' : ctx.fmtNum(calls, 0) + ' calls') + '</td>' +
          '<td>' + esc(ctx, bytes === null ? 'N/A' : ctx.fmtNum(bytes, 0) + ' bytes') + '</td>' +
        '</tr>';
      }).join('');
      subsetHtml = '<section class="recipe-subset" aria-labelledby="mcp-subset-title">' +
        '<h3 id="mcp-subset-title">Recipe subset: ' + esc(ctx, recipeLabel) + ' — separate from all-13 totals</h3>' +
        '<p class="notice">Selected recipe rows are a subset. Do not mix this recipe with the all-13 totals above.</p>' +
        '<div class="table-wrap" role="region" aria-label="Selected recipe traffic by transport" tabindex="0"><table class="data">' +
          '<thead><tr><th scope="col">Transport</th><th scope="col">Calls (calls)</th><th scope="col">Serialized bytes (bytes)</th></tr></thead>' +
          '<tbody>' + subRows + '</tbody>' +
        '</table></div>' +
      '</section>';
    }

    const matrixRecipes = recipe ? recipes.filter(function(t){ return String(t.id) === recipe; }) : recipes;
    const matrixRows = matrixRecipes.map(function(task){
      const rid = String(task.id);
      const cells = transportOrder.map(function(t){
        const agg = byRecipe[rid] ? byRecipe[rid][t] : null;
        const calls = agg && agg.values ? num(agg.values.calls) : null;
        const bytes = agg && agg.values ? num(agg.values.bytes) : null;
        return '<td>' + esc(ctx, (calls === null ? 'N/A' : ctx.fmtNum(calls, 0) + ' calls') + ' / ' + (bytes === null ? 'N/A' : ctx.fmtNum(bytes, 0) + ' bytes')) + '</td>';
      }).join('');
      return '<tr data-recipe-id="' + esc(ctx, rid) + '"><th scope="row">' + esc(ctx, task.label || rid) + '</th>' + cells + '</tr>';
    }).join('');
    const matrixTable = '<table class="data matrix-table sticky-table">' +
      '<caption>Per-recipe calls and bytes by transport' + (recipe ? ' (filtered to ' + esc(ctx, recipe) + ')' : ' (all 13 recipes)') + '. Each cell is calls / bytes; units are printed in every cell.</caption>' +
      '<thead><tr><th scope="col">Recipe</th><th scope="col">' + esc(ctx, transportLabels.classic) + '</th><th scope="col">' + esc(ctx, transportLabels.single) + '</th><th scope="col">' + esc(ctx, transportLabels.window2400) + '</th></tr></thead>' +
      '<tbody>' + matrixRows + '</tbody>' +
    '</table>';

    const notes = Array.isArray(s.notes) ? s.notes : [];
    const limits = Array.isArray(s.limits) ? s.limits : [];
    const identicalNote = notes.find(function(n){ return /identical instructions/i.test(String(n)); }) || '';
    const content = '<div class="board-summary-facts">' +
        '<p><strong>All-13 totals:</strong> ' + esc(ctx, totalsText) + '.</p>' +
        (recipe ? '<p class="sub">Recipe filter active: ' + esc(ctx, recipe) + ' (shown separately below; all-13 totals above remain unchanged).</p>' : '<p class="sub">No recipe filter active: showing all 13 recipes. Choose a recipe to inspect its subset separately.</p>') +
        '<p class="notice">Transport replay only — no provider token, latency, speed or cost savings are inferred or claimed.</p>' +
        (identicalNote ? '<p class="notice">Identical instructions: ' + esc(ctx, identicalNote) + '</p>' : '<p class="notice">All transports delivered identical instructions, plan IDs, ordered stages and exact guide text.</p>') +
      '</div>' +
      subsetHtml +
      '<div class="board-grid">' +
        '<div class="board-table">' + tableWrapHtml(ctx, 'All-13 MCP transport totals', totalsTable, true) + '</div>' +
        totalsChart +
      '</div>' +
      '<section class="board-table" aria-labelledby="mcp-recipes-title">' +
        '<h2 id="mcp-recipes-title">Per-recipe rows (calls and bytes by transport)</h2>' +
        tableWrapHtml(ctx, 'MCP per-recipe calls and serialized bytes', matrixTable, true) +
      '</section>' +
      '<section class="board-notes" aria-labelledby="mcp-notes-title">' +
        '<h2 id="mcp-notes-title">Scope, units and limits</h2>' +
        '<p class="sub">Units: calls (request/response calls) and serialized bytes (UTF-8 json.dumps request and response bodies, excluding HTTP framing and client wrappers).</p>' +
        notesListHtml(ctx, notes) +
        notesListHtml(ctx, limits) +
      '</section>';

    const matrixExportRecipes = recipe ? recipes.filter(function(t){ return String(t.id) === recipe; }) : recipes;
    const exportRows = [];
    matrixExportRecipes.forEach(function(task){
      const rid = String(task.id);
      transportOrder.forEach(function(t){
        const agg = byRecipe[rid] ? byRecipe[rid][t] : null;
        if (!agg) return;
        exportRows.push({
          recipe: rid, transport: t, transport_label: transportLabels[t],
          calls: num(agg.values ? agg.values.calls : null),
          bytes: num(agg.values ? agg.values.bytes : null),
          scope: recipe ? 'recipe-subset' : 'all-13-recipes'
        });
      });
    });
    const exportColumns = [
      {key: 'recipe', label: 'Recipe'}, {key: 'transport', label: 'Transport'},
      {key: 'transport_label', label: 'Transport label'}, {key: 'calls', label: 'Calls'},
      {key: 'bytes', label: 'Serialized bytes'}, {key: 'scope', label: 'Scope'}
    ];
    const statusText = 'Showing ' + matrixRecipes.length + ' of ' + recipes.length + ' recipes' + (recipe ? ' (recipe subset: ' + recipe + '; kept separate from all-13 totals)' : '') + ' · calls and bytes units.';
    const paramsOut = {};
    if (recipe) paramsOut.recipe = recipe;
    if (params.metric || metricId !== defaultMetricId) paramsOut.metric = metricId;

    return {
      html: assembleBoard(ctx, s, {
        controls: controlsHtml(ctx, s,
          selectHtml(ctx, s, 'recipe', 'Recipe / filter', recipeOptions, recipe) +
          selectHtml(ctx, s, 'metric', 'Chart metric', metricOptions, metricId),
          {filterCount: recipe ? 1 : 0}),
        status: statusHtml(ctx, statusText),
        filterBar: filterBarHtml(ctx, recipe ? [{key: 'recipe', value: recipe, label: 'Recipe: ' + ((recipes.find(function(t){ return String(t.id) === recipe; }) || {}).label || recipe)}] : []),
        content: content
      }),
      params: paramsOut,
      defaultMetricId: defaultMetricId,
      exportData: {filename: 'vea-mcp-board', columns: exportColumns, rows: exportRows}
    };
  }

  /* ---------- Routing ---------- */

  function renderRouting(ctx, study){
    const s = withDerived(study);
    const params = (ctx.route && ctx.route.params) || {};
    const selectable = selectableMetrics(ctx, s);
    const defaultM = defaultMetric(ctx, s);
    const defaultMetricId = defaultM ? String(defaultM.id) : (selectable[0] ? String(selectable[0].id) : 'tasksPassed');
    let metricObj = params.metric ? getMetric(ctx, s, params.metric) : defaultM;
    let unknownMetric = false;
    if (params.metric && !metricObj) { unknownMetric = true; metricObj = defaultM; }
    if (!metricObj) metricObj = selectable[0] || {id: 'tasksPassed', label: 'Tasks passed', unit: 'tasks', direction: 'higher', precision: 0, deltaMode: 'percentage-points', denominatorValue: 10};
    const metricId = String(metricObj.id);
    const allowedSort = {'': true, 'model': true, 'tasksPassed': true, 'promptBytes': true, 'exactMatches': true, 'totalTokens': true};
    const sort = params.sort && allowedSort[String(params.sort)] ? String(params.sort) : '';
    const dir = params.dir === 'desc' ? 'desc' : 'asc';
    const result = filterRows(ctx, s, {metric: metricId, sort: sort, dir: dir});
    const rows = result.rows || [];
    const allRowsResult = filterRows(ctx, s, {metric: metricId});
    const totalCount = allRowsResult.totalCount;

    const metricOptions = selectable.map(function(m){ return {value: String(m.id), label: String(m.label || m.id)}; });
    const metricForId = function(id){ return getMetric(ctx, s, id) || {id: id, label: id, unit: '', direction: 'higher', precision: 0}; };
    const fmtRoutingValue = function(id, value){
      const v = num(value);
      if (v === null) return 'N/A';
      if (id === 'tasksPassed' || id === 'exactMatches') return ctx.fmtNum(v, 0) + '/10';
      if (id === 'promptBytes') return ctx.fmtNum(v, 1) + ' bytes';
      if (id === 'totalTokens') return ctx.fmtNum(v, 1) + ' tokens';
      return ctx.fmtNum(v, 2);
    };

    const rowsHtml = rows.map(function(row){
      const approach = row.label || row.modelLabel || row.modelKey;
      const exactVal = num(row.values ? row.values.exactMatches : null);
      const exactCell = exactVal === null
        ? '<span class="delta delta-neutral">N/A</span><br><span class="sub">no routing selection (fixed method)</span>'
        : esc(ctx, ctx.fmtNum(exactVal, 0) + '/10');
      return '<tr data-approach="' + esc(ctx, row.variantId || row.modelKey) + '">' +
        '<th scope="row">' + esc(ctx, approach) + '</th>' +
        '<td>' + esc(ctx, fmtRoutingValue('tasksPassed', row.values ? row.values.tasksPassed : null)) + '</td>' +
        '<td>' + esc(ctx, fmtRoutingValue('promptBytes', row.values ? row.values.promptBytes : null)) + '</td>' +
        '<td>' + exactCell + '</td>' +
        '<td>' + esc(ctx, fmtRoutingValue('totalTokens', row.values ? row.values.totalTokens : null)) + '</td>' +
      '</tr>';
    }).join('');
    const table = '<table class="data matrix-table sticky-table">' +
      '<caption>Old Study 01 — 10 synthetic tasks, one model (DeepSeek V4.1 Flash 1214), one run per task-arm. Published arm aggregates; exact routing matches are N/A (not zero) for fixed methods with no routing selection.</caption>' +
      '<thead><tr>' +
        sortHeaderHtml(ctx, 'model', 'Approach', sort, dir) +
        sortHeaderHtml(ctx, 'tasksPassed', 'Tasks passed (/10)', sort, dir) +
        sortHeaderHtml(ctx, 'promptBytes', 'Mean prompt bytes (bytes)', sort, dir) +
        sortHeaderHtml(ctx, 'exactMatches', 'Exact routing matches (/10)', sort, dir) +
        sortHeaderHtml(ctx, 'totalTokens', 'Mean total tokens per task (tokens)', sort, dir) +
      '</tr></thead>' +
      '<tbody>' + rowsHtml + '</tbody>' +
    '</table>';

    let chartMax = 0;
    rows.forEach(function(row){
      const v = num(row.values ? row.values[metricId] : null);
      if (v !== null && v > chartMax) chartMax = v;
    });
    const chartHtml = '<div class="board-chart" aria-labelledby="routing-chart-title">' +
      '<h3 id="routing-chart-title">' + esc(ctx, metricObj.label || metricId) + ' (' + esc(ctx, metricObj.unit || metricId) + ')</h3>' +
      '<div class="legend"><span class="legend-item">Bar labels include value and unit; N/A bars have no fill</span></div>' +
      '<div class="bar-rows">' + rows.map(function(row){
        const v = num(row.values ? row.values[metricId] : null);
        const label = row.label || row.modelLabel || row.modelKey;
        const tipId = safeId(s.id + '-tip-' + metricId + '-' + (row.variantId || row.modelKey));
        const tipText = label + ' — ' + (metricObj.label || metricId) + ': ' + fmtRoutingValue(metricId, v) +
          '. Aggregation: ' + (metricObj.aggregation || 'published aggregate') +
          (metricObj.denominator ? '. Denominator: ' + metricObj.denominator : '') +
          '. ' + (v === null ? 'N/A for fixed methods with no routing selection; not zero.' : '');
        return '<div class="bar-group">' +
          '<div class="bar-group-head"><h4 class="bar-group-title">' + esc(ctx, label) + '</h4></div>' +
          barRowHtml(ctx, label, v, chartMax, fmtRoutingValue(metricId, v), 'bar-guide') +
          tooltipPairHtml(ctx, tipId, 'Show details for ' + label, tipText) +
        '</div>';
      }).join('') + '</div>' +
      '<p class="sub">Semantic equivalent: the Study 01 metrics table above. Missing exact-match values remain N/A, never zero.</p>' +
    '</div>';

    const limits = Array.isArray(s.limits) ? s.limits : [];
    const notes = Array.isArray(s.notes) ? s.notes : [];
    const content = '<p class="sub">Five approaches · 10 synthetic tasks · four metrics: tasksPassed, promptBytes, exactMatches, totalTokens. ' + esc(ctx, s.unit || '') + '</p>' +
      '<div class="board-grid">' +
        '<div class="board-table">' + tableWrapHtml(ctx, 'Study 01 routing approaches and metrics', table, true) + '</div>' +
        chartHtml +
      '</div>' +
      '<section class="board-notes" aria-labelledby="routing-notes-title">' +
        '<h2 id="routing-notes-title">Bases, limits and separation from model ranking</h2>' +
        '<div class="notice">' +
          '<p><strong>Ten synthetic tasks, one model.</strong> Old Study 01 with one model profile (DeepSeek V4.1 Flash 1214), one run per task-arm and published arm aggregates only; no per-task observations were synthesized.</p>' +
          '<p><strong>Totals per task vs per-call averaging.</strong> The README table sums all runtime calls per task (total tokens per task), while the original Study 01 table averages per call. These bases differ and must not be mixed.</p>' +
          '<p><strong>N/A is not zero.</strong> Fixed methods (No skill, All eight skills) have no routing selection, so exact routing matches are N/A, not zero.</p>' +
          '<p><strong>No general winner or cross-model parity.</strong> This sample cannot establish a general winner, model ranking or cross-model parity; keep Study 01 separate from model ranking.</p>' +
        '</div>' +
        notesListHtml(ctx, notes) +
        notesListHtml(ctx, limits) +
      '</section>';

    const exportRows = rows.map(function(row){
      const exact = num(row.values ? row.values.exactMatches : null);
      return {
        approach: row.modelKey || row.variantId || '', label: row.label || row.modelLabel || row.modelKey || '',
        condition: row.condition || '', tasks_passed: num(row.values ? row.values.tasksPassed : null),
        prompt_bytes: num(row.values ? row.values.promptBytes : null),
        exact_matches: exact === null ? 'N/A' : exact,
        total_tokens: num(row.values ? row.values.totalTokens : null)
      };
    });
    const exportColumns = [
      {key: 'approach', label: 'Approach key'}, {key: 'label', label: 'Approach'},
      {key: 'condition', label: 'Condition'}, {key: 'tasks_passed', label: 'Tasks passed (/10)'},
      {key: 'prompt_bytes', label: 'Mean prompt bytes'}, {key: 'exact_matches', label: 'Exact routing matches (/10)'},
      {key: 'total_tokens', label: 'Mean total tokens per task'}
    ];
    const statusText = 'Showing ' + rows.length + ' of ' + totalCount + ' approaches · 10 synthetic tasks · four metrics (N/A preserved).';
    const paramsOut = {};
    if (params.metric || metricId !== defaultMetricId) paramsOut.metric = metricId;
    if (sort) { paramsOut.sort = sort; paramsOut.dir = dir; }

    return {
      html: assembleBoard(ctx, s, {
        controls: controlsHtml(ctx, s,
          selectHtml(ctx, s, 'metric', 'Chart metric', metricOptions, metricId) +
          (sort ? '<div class="control-field"><span class="sub">Sorted by ' + esc(ctx, sort) + ' (' + esc(ctx, dir) + ')</span></div>' : ''),
          {filterCount: 0}),
        status: statusHtml(ctx, statusText) + (unknownMetric ? '<div class="notice notice-warn" role="status">Unknown metric in the URL; showing the default metric.</div>' : ''),
        filterBar: filterBarHtml(ctx, []),
        content: content
      }),
      params: paramsOut,
      defaultMetricId: defaultMetricId,
      exportData: {filename: 'vea-routing-board', columns: exportColumns, rows: exportRows}
    };
  }

  /* ---------- Fallback ---------- */

  function renderGeneric(ctx, study){
    const notes = Array.isArray(study.notes) ? study.notes : [];
    const limits = Array.isArray(study.limits) ? study.limits : [];
    const content = '<p>' + esc(ctx, study.summary || study.question || '') + '</p>' +
      '<p class="sub">' + esc(ctx, study.protocol || '') + '</p>' +
      notesListHtml(ctx, notes) + notesListHtml(ctx, limits);
    return {
      html: assembleBoard(ctx, study, {
        controls: controlsHtml(ctx, study, '', {}),
        status: statusHtml(ctx, 'Showing study summary.'),
        filterBar: '',
        content: content
      }),
      params: {},
      exportData: {filename: 'vea-' + safeId(study.id) + '-board', columns: [{key: 'field', label: 'Field'}, {key: 'value', label: 'Value'}], rows: [{field: 'id', value: study.id}, {field: 'title', value: study.title}]}
    };
  }

  /* ---------- Binding ---------- */

  function findFocusKey(host, key){
    if (!host) return null;
    const list = host.querySelectorAll('[data-focus-key]');
    for (let i = 0; i < list.length; i++) {
      if (list[i].getAttribute('data-focus-key') === key) return list[i];
    }
    return null;
  }

  function focusByKeys(host, keys){
    if (!host) return;
    const list = Array.isArray(keys) ? keys : [keys];
    for (let i = 0; i < list.length; i++) {
      const el = findFocusKey(host, list[i]);
      if (!el) continue;
      const hidden = el.offsetParent === null && el.getClientRects && el.getClientRects().length === 0;
      if (hidden) continue;
      try { el.focus({preventScroll: true}); } catch (e) { try { el.focus(); } catch (e2) {} }
      return;
    }
    const fallback = findFocusKey(host, 'filter-toggle') || findFocusKey(host, 'copy-link');
    if (fallback) { try { fallback.focus({preventScroll: true}); } catch (e) {} }
  }

  function applyParams(ctx, study, params, focusKeys){
    const y = typeof window !== 'undefined' && typeof window.scrollY === 'number' ? window.scrollY : 0;
    const routeObj = {name: 'board', id: String(study.id), params: params || {}};
    try {
      ctx.applyRoute(routeObj, {replace: true, rerender: true});
    } catch (err) {
      if (ctx.notify) ctx.notify('Could not update the view');
      return;
    }
    if (typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
      try { window.scrollTo(0, y); } catch (e) {}
    }
    const host = typeof document !== 'undefined' ? document.getElementById('results-view') : null;
    if (host) focusByKeys(host, focusKeys || []);
  }

  function closeTooltips(root, exceptBtn){
    const buttons = root.querySelectorAll('.tooltip-btn');
    for (let i = 0; i < buttons.length; i++) {
      const btn = buttons[i];
      if (exceptBtn && btn === exceptBtn) continue;
      const id = btn.getAttribute('aria-controls');
      const panels = root.querySelectorAll('.tooltip-panel');
      for (let j = 0; j < panels.length; j++) {
        if (panels[j].id === id) panels[j].hidden = true;
      }
      btn.setAttribute('aria-expanded', 'false');
    }
  }

  function toggleTooltip(root, btn){
    const id = btn.getAttribute('aria-controls');
    let panel = null;
    const panels = root.querySelectorAll('.tooltip-panel');
    for (let i = 0; i < panels.length; i++) if (panels[i].id === id) panel = panels[i];
    if (!panel) return;
    const willOpen = panel.hidden;
    closeTooltips(root, null);
    if (willOpen) {
      panel.hidden = false;
      btn.setAttribute('aria-expanded', 'true');
    }
  }

  function bindDrawer(root){
    const drawer = root.querySelector('.filter-drawer');
    const toggle = root.querySelector('.filter-toggle');
    const backdrop = root.querySelector('.drawer-backdrop');
    if (!drawer || !toggle) { activeCleanup = null; return null; }
    const boardEl = root.querySelector('.board');
    const panel = drawer.querySelector('.drawer-panel') || drawer;
    let savedOverflow = '';
    let lastFocus = null;

    function isOpen(){ return !drawer.hasAttribute || !drawer.hasAttribute('hidden'); }
    function isDrawerOpen(){
      if (drawer.hidden === true) return false;
      if (drawer.getAttribute && drawer.getAttribute('data-drawer-open') === 'true') return true;
      return drawer.classList && drawer.classList.contains('drawer-open');
    }

    function onDocKeydown(e){
      if (typeof document !== 'undefined' && !document.contains(root)) { rawClose(false); return; }
      if (!isDrawerOpen()) return;
      if (e.key === 'Escape' || e.key === 'Esc') {
        e.preventDefault();
        rawClose(true);
        return;
      }
      if (e.key === 'Tab') {
        const nodes = panel.querySelectorAll('a[href], button:not([disabled]):not([tabindex="-1"]), select:not([disabled]), input:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])');
        const focusables = [];
        for (let i = 0; i < nodes.length; i++) {
          if (nodes[i].getClientRects && nodes[i].getClientRects().length > 0) focusables.push(nodes[i]);
        }
        if (!focusables.length) { e.preventDefault(); return; }
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const activeEl = document.activeElement;
        if (e.shiftKey) {
          if (activeEl === first || !panel.contains(activeEl)) { e.preventDefault(); last.focus(); }
        } else {
          if (activeEl === last || !panel.contains(activeEl)) { e.preventDefault(); first.focus(); }
        }
      }
    }

    function onHashChange(){
      if (isDrawerOpen()) rawClose(false);
    }

    function open(){
      if (isDrawerOpen()) return;
      lastFocus = document.activeElement;
      if (drawer.hidden !== undefined) drawer.hidden = false;
      if (drawer.removeAttribute) drawer.removeAttribute('hidden');
      drawer.classList.add('drawer-open');
      if (drawer.setAttribute) drawer.setAttribute('data-drawer-open', 'true');
      if (boardEl) boardEl.classList.add('drawer-open');
      if (backdrop && backdrop.hidden !== undefined) backdrop.hidden = false;
      toggle.setAttribute('aria-expanded', 'true');
      if (drawer.setAttribute) drawer.setAttribute('aria-modal', 'true');
      if (document.documentElement && document.documentElement.classList) document.documentElement.classList.add('drawer-open');
      if (document.body && document.body.classList) document.body.classList.add('drawer-open');
      savedOverflow = document.body ? document.body.style.overflow : '';
      if (document.body) document.body.style.overflow = 'hidden';
      const first = panel.querySelector('select, input, a[href], button:not([tabindex="-1"])');
      if (first) { try { first.focus(); } catch (e) {} }
      else if (panel && typeof panel.focus === 'function') { try { panel.focus(); } catch (e) {} }
      document.addEventListener('keydown', onDocKeydown, true);
      window.addEventListener('hashchange', onHashChange);
    }

    function rawClose(returnFocus){
      if (!isDrawerOpen()) return;
      drawer.classList.remove('drawer-open');
      if (drawer.setAttribute) drawer.setAttribute('data-drawer-open', 'false');
      if (drawer.hidden !== undefined) drawer.hidden = true;
      if (drawer.setAttribute) drawer.setAttribute('hidden', '');
      if (boardEl) boardEl.classList.remove('drawer-open');
      if (backdrop && backdrop.hidden !== undefined) backdrop.hidden = true;
      toggle.setAttribute('aria-expanded', 'false');
      if (drawer.removeAttribute) drawer.removeAttribute('aria-modal');
      if (document.documentElement && document.documentElement.classList) document.documentElement.classList.remove('drawer-open');
      if (document.body && document.body.classList) document.body.classList.remove('drawer-open');
      if (document.body) document.body.style.overflow = savedOverflow;
      document.removeEventListener('keydown', onDocKeydown, true);
      window.removeEventListener('hashchange', onHashChange);
      if (returnFocus) {
        if (lastFocus && typeof lastFocus.focus === 'function' && document.contains(lastFocus)) {
          try { lastFocus.focus(); } catch (e) {}
        } else if (typeof toggle.focus === 'function') {
          try { toggle.focus(); } catch (e) {}
        }
      }
    }

    activeCleanup = function(){ rawClose(false); };
    return {open: open, close: rawClose};
  }

  function bindBoard(root, ctx, study, state){
    const drawerController = bindDrawer(root);
    let currentRoute = {name: 'board', id: String(study.id), params: state.params || {}};

    root.onclick = function(e){
      if (e.target && e.target.closest && e.target.closest('.tooltip-panel')) return;
      const target = e.target && e.target.closest ? e.target.closest('[data-action],[data-export],[data-sort],[data-tooltip]') : null;
      if (!target || !root.contains(target)) {
        closeTooltips(root, null);
        return;
      }
      if (target.hasAttribute('data-tooltip')) {
        toggleTooltip(root, target);
        return;
      }
      closeTooltips(root, null);

      if (target.hasAttribute('data-sort')) {
        const col = target.getAttribute('data-sort');
        if (!col) return;
        const next = Object.assign({}, state.params);
        let nextDir = 'asc';
        if (state.params.sort === col) {
          nextDir = state.params.dir === 'desc' ? 'asc' : 'desc';
        } else {
          const m = (ctx.core && ctx.core.metric ? ctx.core.metric(study, col) : null);
          nextDir = m && m.direction === 'higher' ? 'desc' : 'asc';
        }
        next.sort = col;
        next.dir = nextDir;
        applyParams(ctx, study, next, ['sort-' + safeId(col)]);
        return;
      }

      if (target.hasAttribute('data-export')) {
        const format = target.getAttribute('data-export') === 'json' ? 'json' : 'csv';
        const payload = state.exportData || {filename: 'vea-' + safeId(study.id) + '-board', columns: [], rows: []};
        try {
          ctx.exportFile(format, payload.filename, payload.columns, payload.rows);
        } catch (err) {
          if (ctx.notify) ctx.notify('Export failed');
        }
        return;
      }

      const action = target.getAttribute('data-action');
      if (action === 'copy-link') {
        try {
          const out = ctx.copyLink(currentRoute);
          if (out && typeof out.then === 'function') out.catch(function(){});
        } catch (err) {}
        return;
      }
      if (action === 'open-filters') {
        if (drawerController) drawerController.open();
        return;
      }
      if (action === 'close-filters') {
        if (drawerController) drawerController.close(true);
        return;
      }
      if (action === 'remove-filter') {
        const key = target.getAttribute('data-filter-key');
        if (!key) return;
        const next = Object.assign({}, state.params);
        delete next[key];
        if (key === 'arm') delete next.arm;
        if (key === 'version') delete next.version;
        if (key === 'recipe') delete next.recipe;
        if (key === 'sort') { delete next.sort; delete next.dir; }
        applyParams(ctx, study, next, ['control-' + key, 'filter-toggle']);
        return;
      }
      if (action === 'reset') {
        applyParams(ctx, study, {}, ['filter-toggle', 'reset-filters']);
        return;
      }
    };

    root.onchange = function(e){
      const t = e.target;
      if (!t || !t.getAttribute) return;
      const control = t.getAttribute('data-control');
      if (!control) return;
      const value = t.value;
      const next = Object.assign({}, state.params);
      if (control === 'arm') {
        if (!value || value === 'both') delete next.arm;
        else next.arm = value;
      } else if (control === 'metric') {
        if (!value) delete next.metric;
        else next.metric = value;
      } else if (control === 'recipe') {
        if (!value) delete next.recipe;
        else next.recipe = value;
      } else if (control === 'version') {
        if (!value) delete next.version;
        else next.version = value;
      } else {
        if (!value) delete next[control];
        else next[control] = value;
      }
      applyParams(ctx, study, next, ['control-' + control, 'filter-toggle']);
    };

    root.onkeydown = function(e){
      if (e.key === 'Escape' || e.key === 'Esc') {
        const panels = root.querySelectorAll('.tooltip-panel');
        const openIds = [];
        for (let i = 0; i < panels.length; i++) {
          if (!panels[i].hidden) openIds.push(panels[i].id);
        }
        if (openIds.length) {
          closeTooltips(root, null);
          const buttons = root.querySelectorAll('.tooltip-btn');
          for (let i = 0; i < buttons.length; i++) {
            if (openIds.indexOf(buttons[i].getAttribute('aria-controls')) !== -1 && typeof buttons[i].focus === 'function') {
              try { buttons[i].focus(); } catch (err) {}
              break;
            }
          }
        }
      }
    };

    return currentRoute;
  }

  const renderers = {
    'rona': renderRona,
    'three-files': renderThreeFiles,
    'guides': renderGuides,
    'planner': renderPlanner,
    'mcp': renderMcp,
    'routing': renderRouting
  };

  V.views.board = function(root, ctx){
    cleanupPrevious();
    if (!root || !ctx) return;
    const data = ctx.data || {};
    const id = ctx.route && ctx.route.id !== undefined && ctx.route.id !== null ? String(ctx.route.id) : '';
    let study = null;
    if (ctx.core && ctx.core.getStudy) study = ctx.core.getStudy(data, id);
    if (!study && data.studies && Object.prototype.hasOwnProperty.call(data.studies, id)) study = data.studies[id];
    if (!study) {
      if (root) {
        root.innerHTML = '<div class="empty-state"><h3>Study not found</h3><p>' + esc(ctx, 'No public study matches "' + id + '".') + '</p><a class="textlink" href="#results">Return to overview</a></div>';
      }
      return;
    }
    const renderer = renderers[String(study.id)] || renderGeneric;
    let state;
    try {
      state = renderer(ctx, study);
    } catch (err) {
      if (window.console && console.error) console.error(err);
      root.innerHTML = '<div class="notice notice-warn" role="status">This board could not be rendered. <a class="textlink" href="#results">Return to overview</a></div>';
      return;
    }
    root.innerHTML = state.html;
    try {
      bindBoard(root, ctx, study, state);
    } catch (err) {
      if (window.console && console.error) console.error(err);
    }
  };
})();
