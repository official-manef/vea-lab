import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const core = require('./results_core.js')

function deepFreeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value)
    for (const key of Object.keys(value)) deepFreeze(value[key])
  }
  return value
}

function makeVariant(id, modelKey, modelId, label, modelLabel, family, provider, runtime, effort, condition, extra = {}) {
  return {
    id,
    modelKey,
    modelId,
    label,
    modelLabel,
    family,
    provider,
    runtime,
    effort,
    condition,
    status: extra.status || 'measured',
    statusReason: extra.statusReason === undefined ? null : extra.statusReason,
    recipeVersion: extra.recipeVersion || '3.3.0',
    notes: extra.notes || '',
    ...(extra.protocolVersion !== undefined ? { protocolVersion: extra.protocolVersion } : {}),
    ...(extra.conditionLabel !== undefined ? { conditionLabel: extra.conditionLabel } : {})
  }
}

function ronaFixture() {
  const variants = [
    makeVariant('deepseek-1214-plain', 'deepseek-1214', 'ollama-cloud/deepseek-v4.1-flash:1214',
      'DeepSeek 1214', 'DeepSeek V4.1 Flash 1214', 'DeepSeek', 'Ollama API', 'Ollama API', null, 'plain',
      { notes: 'Same model run without the VEA website guide; no manual edits.' }),
    makeVariant('deepseek-1214-guide', 'deepseek-1214', 'ollama-cloud/deepseek-v4.1-flash:1214',
      'DeepSeek 1214', 'DeepSeek V4.1 Flash 1214', 'DeepSeek', 'Ollama API', 'Ollama API', null, 'guide',
      { notes: 'Same model with nine website guides and model-specific instructions via VEA 3.3.0; no manual edits.' }),
    makeVariant('gemini-4-neon-high-plain', 'gemini-4-neon-high', 'gemini-4-neon-high',
      'Gemini 4 Neon High', 'Gemini 4 Neon High', 'Gemini', 'agy CLI', 'agy CLI', null, 'plain',
      { notes: 'Same model run without the VEA website guide; no manual edits.' }),
    makeVariant('gemini-4-neon-high-guide', 'gemini-4-neon-high', 'gemini-4-neon-high',
      'Gemini 4 Neon High', 'Gemini 4 Neon High', 'Gemini', 'agy CLI', 'agy CLI', null, 'guide',
      { notes: 'Same model with nine website guides and model-specific instructions via VEA 3.3.0; reported cache reads separately.' })
  ]
  const observations = [
    {
      id: 'obs-1', studyId: 'rona', variantId: 'deepseek-1214-plain', taskId: 'rona-booking',
      elapsedMs: 108284, providerTotal: 32945, cacheReadExtra: null, volume: 32945,
      checksPassed: 4, checksTotal: 4, missingReasons: { billedAmount: 'provider billing not measured' }
    },
    {
      id: 'obs-2', studyId: 'rona', variantId: 'deepseek-1214-guide', taskId: 'rona-booking',
      elapsedMs: 82674, providerTotal: 30829, cacheReadExtra: null, volume: 30829,
      checksPassed: 4, checksTotal: 4, missingReasons: { billedAmount: 'provider billing not measured' }
    },
    {
      id: 'obs-3', studyId: 'rona', variantId: 'gemini-4-neon-high-plain', taskId: 'rona-booking',
      elapsedMs: 118246, providerTotal: 35179, cacheReadExtra: null, volume: 35179,
      checksPassed: 4, checksTotal: 4, missingReasons: { billedAmount: 'provider billing not measured' }
    },
    {
      id: 'obs-4', studyId: 'rona', variantId: 'gemini-4-neon-high-guide', taskId: 'rona-booking',
      elapsedMs: 108763, providerTotal: 20631, cacheReadExtra: 17185, volume: 37816,
      checksPassed: 4, checksTotal: 4, missingReasons: { billedAmount: 'provider billing not measured' }
    }
  ]
  const rows = [
    {
      variantId: 'deepseek-1214-plain', modelKey: 'deepseek-1214', label: 'DeepSeek 1214',
      modelLabel: 'DeepSeek V4.1 Flash 1214', condition: 'plain', effort: null,
      runtime: 'Ollama API', provider: 'Ollama API', status: 'measured', n: 1,
      values: { time: 108.284, volume: 32945 }, missingReasons: {},
      checksPassed: 4, checksTotal: 4
    },
    {
      variantId: 'deepseek-1214-guide', modelKey: 'deepseek-1214', label: 'DeepSeek 1214',
      modelLabel: 'DeepSeek V4.1 Flash 1214', condition: 'guide', effort: null,
      runtime: 'Ollama API', provider: 'Ollama API', status: 'measured', n: 1,
      values: { time: 82.674, volume: 30829 }, missingReasons: {},
      checksPassed: 4, checksTotal: 4
    },
    {
      variantId: 'gemini-4-neon-high-plain', modelKey: 'gemini-4-neon-high', label: 'Gemini 4 Neon High',
      modelLabel: 'Gemini 4 Neon High', condition: 'plain', effort: null,
      runtime: 'agy CLI', provider: 'agy CLI', status: 'measured', n: 1,
      values: { time: 118.246, volume: 35179 }, missingReasons: {},
      checksPassed: 4, checksTotal: 4
    },
    {
      variantId: 'gemini-4-neon-high-guide', modelKey: 'gemini-4-neon-high', label: 'Gemini 4 Neon High',
      modelLabel: 'Gemini 4 Neon High', condition: 'guide', effort: null,
      runtime: 'agy CLI', provider: 'agy CLI', status: 'measured', n: 1,
      values: { time: 108.763, volume: 37816 }, missingReasons: {},
      checksPassed: 4, checksTotal: 4
    }
  ]
  return {
    id: 'rona',
    title: 'RONA website',
    shortTitle: 'RONA',
    kind: 'pilot',
    question: 'Did the VEA website guide help each model build the RONA booking page with fewer tokens and less time?',
    summary: 'One run per condition pilot.',
    veaVersion: '3.3.0',
    guideVersion: '3.3.0',
    rubricVersion: 'rona-functional-checks-v1',
    recipeIds: ['website'],
    measuredAt: null,
    publishedAt: '2026-12-17',
    protocol: 'Same brief; one run per variant.',
    unit: 'Single run per variant.',
    validity: { label: 'Pilot', requires: ['repeated runs'], passed: false, note: 'n=1.' },
    access: { level: 'public-summary', raw: 'restricted', note: 'Only summary results are public.' },
    sources: [],
    limits: ['One run per variant.'],
    metrics: [
      {
        id: 'time', label: 'Time', unit: 's', direction: 'lower', precision: 2, selectable: true,
        deltaMode: 'relative-percent', denominator: '1 run per condition',
        aggregation: 'single run per condition', missing: 'N/A',
        comparability: 'same brief, rubric, tools and timing policy', basis: 'observed'
      },
      {
        id: 'volume', label: 'Tokens', unit: 'tokens', direction: 'lower', precision: 0, selectable: true,
        deltaMode: 'relative-percent', denominator: '1 run per condition',
        aggregation: 'single run per condition', missing: 'N/A',
        comparability: 'volume includes API total plus separately reported cache reads without double counting',
        basis: 'observed'
      }
    ],
    variants,
    tasks: [{ id: 'rona-booking', label: 'RONA booking page' }],
    observations,
    aggregates: [],
    notes: ['Tokens include cache reads.'],
    followup: null,
    derived: {
      availableMetrics: ['time', 'volume'],
      variantRows: rows,
      taskRows: [],
      pairRows: [
        { modelKey: 'deepseek-1214', plainVariantId: 'deepseek-1214-plain', guideVariantId: 'deepseek-1214-guide' },
        { modelKey: 'gemini-4-neon-high', plainVariantId: 'gemini-4-neon-high-plain', guideVariantId: 'gemini-4-neon-high-guide' }
      ],
      totals: {},
      validated: true
    }
  }
}

function threeFilesFixture() {
  const models = [
    ['deepseek-1017', 'ollama-cloud/deepseek-v4.1-flash:1017', 'DeepSeek 1017', 'DeepSeek V4.1 Flash 1017', 'DeepSeek', 'Ollama API', 11, 14],
    ['deepseek-1214', 'ollama-cloud/deepseek-v4.1-flash:1214', 'DeepSeek 1214', 'DeepSeek V4.1 Flash 1214', 'DeepSeek', 'Ollama API', 15, 14],
    ['gemini-4-neon-high', 'gemini-4-neon-high', 'Gemini 4 Neon High', 'Gemini 4 Neon High', 'Gemini', 'agy CLI', 15, 15]
  ]
  const variants = []
  const rows = []
  for (const [key, modelId, label, modelLabel, family, runtime, plain, guide] of models) {
    for (const [condition, pass] of [['plain', plain], ['guide', guide]]) {
      const id = key + '-' + condition
      variants.push(makeVariant(id, key, modelId, label, modelLabel, family, runtime, runtime, null, condition,
        { notes: condition === 'guide' ? 'Guide arm.' : 'Plain arm.' }))
      rows.push({
        variantId: id, modelKey: key, label, modelLabel, condition, effort: null,
        runtime, provider: runtime, status: 'measured', n: 3,
        values: { points: pass }, missingReasons: {},
        checksPassed: pass, checksTotal: 15
      })
    }
  }
  return {
    id: 'three-files',
    title: 'Three files',
    shortTitle: 'Three files',
    kind: 'pilot',
    question: 'Did the guide improve three short artifact files?',
    summary: 'Three tasks, five checks each, 18 observations.',
    veaVersion: '3.3.0',
    guideVersion: '3.3.0',
    rubricVersion: 'artifact-checks-v1',
    recipeIds: ['signup-form', 'funnel-report', 'captions'],
    measuredAt: null,
    publishedAt: '2026-12-17',
    protocol: '3 models x 2 conditions x 3 tasks x 5 checks.',
    unit: 'Points out of 15.',
    validity: { label: 'Pilot', requires: ['repeated runs'], passed: false, note: 'n=1 per condition.' },
    access: { level: 'public-summary', raw: 'restricted', note: 'No raw HTML.' },
    sources: [],
    limits: ['One sample per condition.'],
    metrics: [
      {
        id: 'points', label: 'Checks passed', unit: 'checks', direction: 'higher', precision: 0,
        selectable: true, deltaMode: 'percentage-points', denominatorValue: 15,
        denominator: '15 checks total', aggregation: 'sum of checks', missing: 'N/A',
        comparability: 'same tasks and 5 checks per artifact', basis: 'observed'
      }
    ],
    variants,
    tasks: [
      { id: 'form', label: 'Signup form' },
      { id: 'funnel', label: 'Funnel report' },
      { id: 'captions', label: 'Timed captions' }
    ],
    observations: [],
    aggregates: [],
    notes: [],
    followup: null,
    derived: { availableMetrics: ['points'], variantRows: rows, taskRows: [], pairRows: [], totals: {}, validated: true }
  }
}

function guidesFixture() {
  const models = [
    ['deepseek-1017', 'ollama-cloud/deepseek-v4.1-flash:1017', 'DeepSeek 1017', 'DeepSeek V4.1 Flash 1017', 'DeepSeek', 'Ollama API', { none: 44, v31: 48, v32: 40 }],
    ['deepseek-1214', 'ollama-cloud/deepseek-v4.1-flash:1214', 'DeepSeek 1214', 'DeepSeek V4.1 Flash 1214', 'DeepSeek', 'Ollama API', { none: 47, v31: 48, v32: 48 }],
    ['gemini-4-neon-high', 'gemini-4-neon-high', 'Gemini 4 Neon High', 'Gemini 4 Neon High', 'Gemini', 'agy CLI', { none: 48, v31: 48, v32: 48 }]
  ]
  const variants = []
  const rows = []
  for (const [key, modelId, label, modelLabel, family, runtime, scores] of models) {
    for (const condition of ['none', 'v31', 'v32']) {
      const id = key + '-' + condition
      const protocolVersion = condition === 'none' ? null : (condition === 'v31' ? '3.1' : '3.2')
      const variantExtra = {}
      if (protocolVersion !== null) variantExtra.protocolVersion = protocolVersion
      if (condition === 'v32') variantExtra.conditionLabel = 'Guide 3.2'
      variants.push(makeVariant(id, key, modelId, label, modelLabel, family, runtime, runtime, null, condition, variantExtra))
      rows.push({
        variantId: id, modelKey: key, label, modelLabel, condition, effort: null,
        runtime, provider: runtime, status: 'measured', n: 48,
        values: { score: scores[condition] }, missingReasons: {},
        checksPassed: scores[condition], checksTotal: 48
      })
    }
  }
  return {
    id: 'guides',
    title: 'Guide checks',
    shortTitle: 'Guides',
    kind: 'pilot',
    question: 'Did the workflow guides improve multiple-choice scores?',
    summary: '48 multiple-choice checks.',
    veaVersion: '3.2.0',
    guideVersion: '3.2.0',
    rubricVersion: 'guides-v32',
    recipeIds: ['guides-checks'],
    measuredAt: null,
    publishedAt: '2026-12-17',
    protocol: '3 versions x 3 models, 48 items.',
    unit: 'Points out of 48.',
    validity: { label: 'Pilot', requires: [], passed: false, note: 'One primary version per model.' },
    access: { level: 'public-summary', raw: 'restricted', note: 'No raw answer text.' },
    sources: [],
    limits: ['Followup separate.'],
    metrics: [
      {
        id: 'score', label: 'Guide checks', unit: 'items', direction: 'higher', precision: 0,
        selectable: true, deltaMode: 'percentage-points', denominatorValue: 48,
        denominator: '48 multiple-choice items', aggregation: 'correct items', missing: 'N/A',
        comparability: 'same 48 items per protocol version', basis: 'observed'
      }
    ],
    variants,
    tasks: [{ id: 'guide-items', label: '48 items' }],
    observations: [],
    aggregates: [],
    notes: [],
    followup: { note: 'Separate followup; not merged into primary n.' },
    derived: { availableMetrics: ['score'], variantRows: rows, taskRows: [], pairRows: [], totals: {}, validated: true }
  }
}

function plannerFixture() {
  return {
    id: 'planner',
    title: 'Planner determinism',
    shortTitle: 'Planner',
    kind: 'pilot',
    question: 'Is the offline planner deterministic?',
    summary: '130 deterministic replays, 13 examples, 6 invalid requests blocked, 48 skills.',
    veaVersion: '3.3.0',
    guideVersion: '3.3.0',
    rubricVersion: 'planner-v1',
    recipeIds: ['planner'],
    measuredAt: null,
    publishedAt: '2026-12-17',
    protocol: 'Offline deterministic replay.',
    unit: 'Replay cases.',
    validity: { label: 'Pilot', requires: [], passed: true, note: 'Offline not quality.' },
    access: { level: 'public-summary', raw: 'restricted', note: 'Summary only.' },
    sources: [],
    limits: ['Not model quality.'],
    metrics: [],
    variants: [],
    tasks: [],
    observations: [],
    aggregates: [],
    notes: [],
    followup: null,
    summary: { replays: 130, blocked: 6, examples: 13, skills: 48, version: '3.3.0', cases: [] },
    derived: { availableMetrics: [], variantRows: [], taskRows: [], pairRows: [], totals: {}, validated: true }
  }
}

function mcpFixture() {
  const transports = [
    ['classic', 'Classic', 80, 163694],
    ['single', 'Single', 58, 161457],
    ['window2400', 'Window 2400', 16, 143591]
  ]
  const variants = []
  const rows = []
  for (const [key, label, calls, bytes] of transports) {
    variants.push(makeVariant(key, key, key, label, label + ' transport', 'MCP', null, null, null, key))
    rows.push({
      variantId: key, modelKey: key, label, modelLabel: label + ' transport', condition: key,
      effort: null, runtime: null, provider: null, status: 'measured', n: 13,
      values: { calls, bytes }, missingReasons: {}, checksPassed: null, checksTotal: null
    })
  }
  return {
    id: 'mcp',
    title: 'MCP traffic',
    shortTitle: 'MCP',
    kind: 'traffic',
    question: 'How much traffic did each transport recipe use?',
    summary: '13 recipes, 3 transports, totals validated.',
    veaVersion: '3.3.0',
    guideVersion: '3.3.0',
    rubricVersion: 'traffic-v1',
    recipeIds: ['mcp-traffic'],
    measuredAt: null,
    publishedAt: '2026-12-17',
    protocol: 'Transport replay only.',
    unit: 'Calls and bytes across 13 recipes.',
    validity: { label: 'Pilot', requires: [], passed: true, note: 'Replay.' },
    access: { level: 'public-summary', raw: 'restricted', note: 'No provider claims.' },
    sources: [],
    limits: ['Transport replay only.'],
    metrics: [
      { id: 'calls', label: 'Calls', unit: 'calls', direction: 'lower', precision: 0, selectable: true, deltaMode: 'relative-percent', missing: 'N/A', basis: 'observed' },
      { id: 'bytes', label: 'Bytes', unit: 'bytes', direction: 'lower', precision: 0, selectable: true, deltaMode: 'relative-percent', missing: 'N/A', basis: 'observed' }
    ],
    variants,
    tasks: [],
    observations: [],
    aggregates: [],
    notes: [],
    totals: { classic: { calls: 80, bytes: 163694 }, single: { calls: 58, bytes: 161457 }, window2400: { calls: 16, bytes: 143591 } },
    followup: null,
    derived: { availableMetrics: ['calls', 'bytes'], variantRows: rows, taskRows: [], pairRows: [], totals: {}, validated: true }
  }
}

function routingFixture() {
  const approaches = [
    ['no-skill', 'No skill', 8, 454.9, null, 5823.6],
    ['description-proxy', 'Description proxy', 9, 4079.5, 9, 13998.3],
    ['all-eight', 'All eight skills', 9, 27822.9, null, 11745.7],
    ['original-router', 'Original router', 8, 3399.7, 8, 12918.3],
    ['phrase-prototype', 'Phrase prototype', 7, 2938.1, 4, 7413.2]
  ]
  const variants = []
  const rows = []
  for (const [key, label, passed, bytes, exact, tokens] of approaches) {
    variants.push(makeVariant(key, key, key, label, label, 'Study 01', null, null, null, key))
    const missingReasons = {}
    if (exact === null) missingReasons.exactMatches = 'fixed method: exact matches N/A'
    rows.push({
      variantId: key, modelKey: key, label, modelLabel: label, condition: key,
      effort: null, runtime: null, provider: null, status: 'measured', n: 10,
      values: { tasksPassed: passed, promptBytes: bytes, exactMatches: exact, totalTokens: tokens },
      missingReasons, checksPassed: passed, checksTotal: 10
    })
  }
  return {
    id: 'routing',
    title: 'Study 01 routing',
    shortTitle: 'Routing',
    kind: 'migration',
    question: 'How did five routing approaches compare on ten synthetic tasks?',
    summary: 'Old Study 01 five approaches.',
    veaVersion: '3.0.0',
    guideVersion: '3.0.0',
    rubricVersion: 'study01',
    recipeIds: ['routing'],
    measuredAt: null,
    publishedAt: '2026-12-17',
    protocol: 'Ten synthetic tasks.',
    unit: 'Ten synthetic tasks.',
    validity: { label: 'Pilot', requires: [], passed: false, note: 'Sample cannot establish general winner.' },
    access: { level: 'public-summary', raw: 'restricted', note: 'No per-task observations.' },
    sources: [],
    limits: ['No cross-model parity claim.'],
    metrics: [
      { id: 'tasksPassed', label: 'Tasks passed', unit: 'tasks', direction: 'higher', precision: 0, selectable: true, deltaMode: 'percentage-points', denominatorValue: 10, missing: 'N/A', basis: 'observed' },
      { id: 'promptBytes', label: 'Prompt bytes', unit: 'bytes', direction: 'lower', precision: 1, selectable: true, deltaMode: 'relative-percent', missing: 'N/A', basis: 'observed' },
      { id: 'exactMatches', label: 'Exact matches', unit: 'tasks', direction: 'higher', precision: 0, selectable: true, deltaMode: 'percentage-points', denominatorValue: 10, missing: 'N/A', basis: 'observed' },
      { id: 'totalTokens', label: 'Total tokens', unit: 'tokens', direction: 'lower', precision: 1, selectable: true, deltaMode: 'relative-percent', missing: 'N/A', basis: 'observed' }
    ],
    variants,
    tasks: [],
    observations: [],
    aggregates: [],
    notes: [],
    followup: null,
    derived: { availableMetrics: ['tasksPassed', 'promptBytes', 'exactMatches', 'totalTokens'], variantRows: rows, taskRows: [], pairRows: [], totals: {}, validated: true }
  }
}

function edgeFixture() {
  const variants = [
    makeVariant('edge-a-plain', 'edge-a', 'edge-a-id', 'Model A', 'Model A Full', 'Edge', 'Provider A', 'runtime-a', null, 'plain', { conditionLabel: 'Plain arm', notes: 'alpha plain' }),
    makeVariant('edge-a-guide', 'edge-a', 'edge-a-id', 'Model A', 'Model A Full', 'Edge', 'Provider A', 'runtime-a', null, 'guide', { notes: 'alpha guide' }),
    makeVariant('edge-b-plain', 'edge-b', 'edge-b-id', 'Model B', 'Model B Full', 'Edge', 'Provider B', 'runtime-b', 'high', 'plain', { notes: 'beta plain' }),
    makeVariant('edge-b-guide', 'edge-b', 'edge-b-id', 'Model B', 'Model B Full', 'Edge', 'Provider B', 'runtime-b', 'high', 'guide', { notes: 'beta guide' }),
    makeVariant('edge-c-plain', 'edge-c', 'edge-c-id', 'Model C', 'Model C Full', 'Edge', 'Provider A', 'runtime-a', null, 'plain', { notes: 'gamma plain' }),
    makeVariant('edge-c-guide', 'edge-c', 'edge-c-id', 'Model C', 'Model C Full', 'Edge', 'Provider A', 'runtime-a', null, 'guide', { notes: 'gamma guide' })
  ]
  const rows = [
    {
      variantId: 'edge-a-plain', modelKey: 'edge-a', label: 'Model A', modelLabel: 'Model A Full',
      condition: 'plain', effort: null, runtime: 'runtime-a', provider: 'Provider A', status: 'measured', n: 1,
      values: { score: 4, rate: 0, abs: 100 }, missingReasons: {}, checksPassed: 4, checksTotal: 10
    },
    {
      variantId: 'edge-a-guide', modelKey: 'edge-a', label: 'Model A', modelLabel: 'Model A Full',
      condition: 'guide', effort: null, runtime: 'runtime-a', provider: 'Provider A', status: 'measured', n: 1,
      values: { score: 6, rate: 5, abs: 90 }, missingReasons: {}, checksPassed: 6, checksTotal: 10
    },
    {
      variantId: 'edge-b-plain', modelKey: 'edge-b', label: 'Model B', modelLabel: 'Model B Full',
      condition: 'plain', effort: 'high', runtime: 'runtime-b', provider: 'Provider B', status: 'measured', n: 1,
      values: { score: 5, rate: 10, abs: 50 }, missingReasons: {}, checksPassed: 5, checksTotal: 10
    },
    {
      variantId: 'edge-b-guide', modelKey: 'edge-b', label: 'Model B', modelLabel: 'Model B Full',
      condition: 'guide', effort: 'high', runtime: 'runtime-b', provider: 'Provider B', status: 'measured', n: 1,
      values: { score: 5, rate: 10, abs: 50 }, missingReasons: {}, checksPassed: 5, checksTotal: 10
    },
    {
      variantId: 'edge-c-plain', modelKey: 'edge-c', label: 'Model C', modelLabel: 'Model C Full',
      condition: 'plain', effort: null, runtime: 'runtime-a', provider: 'Provider A', status: 'measured', n: 1,
      values: { score: null, rate: null, abs: null }, missingReasons: { score: 'not reported', rate: 'not reported', abs: 'not reported' },
      checksPassed: 0, checksTotal: 0
    },
    {
      variantId: 'edge-c-guide', modelKey: 'edge-c', label: 'Model C', modelLabel: 'Model C Full',
      condition: 'guide', effort: null, runtime: 'runtime-a', provider: 'Provider A', status: 'measured', n: 1,
      values: { score: 0, rate: 0, abs: 0 }, missingReasons: {}, checksPassed: 0, checksTotal: 10
    }
  ]
  return {
    id: 'edge',
    title: 'Edge cases study',
    shortTitle: 'Edge',
    kind: 'pilot',
    question: 'Do missing values, zeros and ties behave?',
    summary: 'Synthetic edge fixture.',
    veaVersion: '3.3.0',
    guideVersion: '3.3.0',
    rubricVersion: 'edge-v1',
    recipeIds: ['edge'],
    measuredAt: null,
    publishedAt: '2026-12-17',
    protocol: 'Synthetic.',
    unit: 'Synthetic.',
    validity: { label: 'Pilot', requires: [], passed: false, note: 'Synthetic.' },
    access: { level: 'public-summary', raw: 'restricted', note: 'Synthetic.' },
    sources: [],
    limits: [],
    conditionLabels: { guide: 'Guided arm' },
    metrics: [
      { id: 'score', label: 'Score', unit: 'checks', direction: 'higher', precision: 0, selectable: true, default: true, deltaMode: 'percentage-points', denominatorValue: 10, missing: 'N/A', basis: 'observed' },
      { id: 'rate', label: 'Rate', unit: '%', direction: 'higher', precision: 1, selectable: true, deltaMode: 'relative-percent', missing: 'N/A', basis: 'observed' },
      { id: 'hidden', label: 'Hidden', unit: 'x', direction: 'lower', precision: 1, selectable: false, deltaMode: 'absolute', missing: 'N/A', basis: 'observed' },
      { id: 'abs', label: 'Latency', unit: 'ms', direction: 'lower', precision: 2, selectable: true, deltaMode: 'absolute', missing: 'N/A', basis: 'observed' }
    ],
    variants,
    tasks: [],
    observations: [],
    aggregates: [],
    notes: [],
    followup: null,
    derived: { availableMetrics: ['score', 'rate', 'abs'], variantRows: rows, taskRows: [], pairRows: [], totals: {}, validated: true }
  }
}

function buildFixture() {
  const rona = ronaFixture()
  const threeFiles = threeFilesFixture()
  const guides = guidesFixture()
  const planner = plannerFixture()
  const mcp = mcpFixture()
  const routing = routingFixture()
  const edge = edgeFixture()
  const studies = { rona, 'three-files': threeFiles, guides, planner, mcp, routing, edge }
  const models = {
    'deepseek-1017': {
      key: 'deepseek-1017', modelId: 'ollama-cloud/deepseek-v4.1-flash:1017',
      label: 'DeepSeek 1017', modelLabel: 'DeepSeek V4.1 Flash 1017', family: 'DeepSeek', effort: null,
      studies: ['three-files', 'guides'], variants: []
    },
    'deepseek-1214': {
      key: 'deepseek-1214', modelId: 'ollama-cloud/deepseek-v4.1-flash:1214',
      label: 'DeepSeek 1214', modelLabel: 'DeepSeek V4.1 Flash 1214', family: 'DeepSeek', effort: null,
      studies: ['rona', 'three-files', 'guides'], variants: []
    },
    'gemini-4-neon-high': {
      key: 'gemini-4-neon-high', modelId: 'gemini-4-neon-high',
      label: 'Gemini 4 Neon High', modelLabel: 'Gemini 4 Neon High', family: 'Gemini', effort: null,
      studies: ['rona', 'three-files', 'guides'], variants: []
    }
  }
  return {
    schemaVersion: 1,
    meta: {
      veaLabRef: '98ea50ed7c95155ce70ea243b6620ce0faadcb06',
      veaVersion: '3.3.0',
      coreCommit: 'fe4d86892cc86f262c4cb395bd1ad09c4906c503',
      graph: '9847b355ff79a79bc92ac2f326921ebd4c4baf40b8b3942e81b09f87cdeb9ced',
      builtFrom: 'site/evidence'
    },
    studyOrder: ['rona', 'three-files', 'guides', 'planner', 'mcp', 'routing', 'edge'],
    studies,
    models,
    changes: []
  }
}

const data = deepFreeze(buildFixture())
const snapshot = JSON.stringify(data)

test('UMD attaches window/global VEAR.core and exports the contracted API', () => {
  assert.equal(globalThis.VEAR.core, core)
  const names = [
    'getStudy', 'getModel', 'studyIds', 'selectableMetrics', 'metric', 'defaultMetric',
    'conditionLabel', 'filterRows', 'pairedEffects', 'formatDelta', 'topVariant',
    'overviewHighlights', 'compareRows', 'compatibleModels', 'searchStudies', 'studyModels'
  ]
  for (const name of names) assert.equal(typeof core[name], 'function', name)
})

test('lookup helpers, metrics and condition labels', () => {
  assert.equal(core.getStudy(data, 'rona').id, 'rona')
  assert.equal(core.getStudy(data, 'missing'), null)
  assert.equal(core.getStudy(null, 'rona'), null)
  assert.equal(core.getModel(data, 'deepseek-1214').key, 'deepseek-1214')
  assert.equal(core.getModel(data, 'missing'), null)
  assert.deepEqual(core.studyIds(data), ['rona', 'three-files', 'guides', 'planner', 'mcp', 'routing', 'edge'])

  const edge = core.getStudy(data, 'edge')
  assert.deepEqual(core.selectableMetrics(edge).map(m => m.id), ['score', 'rate', 'abs'])
  assert.equal(core.metric(edge, 'hidden').id, 'hidden')
  assert.equal(core.metric(edge, 'nope'), null)
  assert.equal(core.defaultMetric(edge).id, 'score')
  assert.equal(core.defaultMetric(core.getStudy(data, 'planner')), null)

  const rona = core.getStudy(data, 'rona')
  assert.equal(core.conditionLabel(rona, 'plain'), 'Plain')
  assert.equal(core.conditionLabel(rona, 'guide'), 'Guide')
  assert.equal(core.conditionLabel(core.getStudy(data, 'guides'), 'v32'), 'Guide 3.2')
  assert.equal(core.conditionLabel(edge, 'plain'), 'Plain arm')
  assert.equal(core.conditionLabel(edge, 'guide'), 'Guided arm')
  assert.equal(core.conditionLabel(core.getStudy(data, 'routing'), 'no-skill'), 'No Skill')
  assert.equal(core.conditionLabel(core.getStudy(data, 'routing'), 'phrase-prototype'), 'Phrase Prototype')
})

test('RONA filterRows joins metadata, supports all filters/chips and deterministic sorting', () => {
  const rona = core.getStudy(data, 'rona')
  const base = core.filterRows(rona, { metric: 'time' })
  assert.equal(base.totalCount, 4)
  assert.equal(base.filteredCount, 4)
  assert.equal(base.filterCount, 0)
  assert.deepEqual(base.activeFilters, [])
  assert.equal(base.unknownMetric, false)
  assert.deepEqual(base.rows.map(r => r.variantId), [
    'deepseek-1214-plain', 'deepseek-1214-guide', 'gemini-4-neon-high-plain', 'gemini-4-neon-high-guide'
  ])
  const first = base.rows[0]
  assert.equal(first.modelKey, 'deepseek-1214')
  assert.equal(first.modelId, 'ollama-cloud/deepseek-v4.1-flash:1214')
  assert.equal(first.family, 'DeepSeek')
  assert.equal(first.provider, 'Ollama API')
  assert.equal(first.runtime, 'Ollama API')
  assert.equal(first.effort, null)
  assert.equal(first.protocolVersion, null)
  assert.equal(first.condition, 'plain')
  assert.equal(first.conditionLabel, 'Plain')
  assert.equal(first.status, 'measured')
  assert.equal(first.statusReason, null)
  assert.equal(first.n, 1)
  assert.deepEqual(first.values, { time: 108.284, volume: 32945 })
  assert.deepEqual(first.missingReasons, {})
  assert.equal(first.checksPassed, 4)
  assert.equal(first.checksTotal, 4)
  assert.equal(first.taskId, null)
  assert.equal(first.taskLabel, null)

  assert.equal(core.filterRows(rona, { metric: 'time', arm: 'both' }).filteredCount, 4)
  assert.equal(core.filterRows(rona, { metric: 'time', arm: 'all' }).filteredCount, 4)
  assert.equal(core.filterRows(rona, { metric: 'time', arm: 'guide' }).filteredCount, 2)
  assert.equal(core.filterRows(rona, { metric: 'time', arm: 'plain' }).filteredCount, 2)
  assert.deepEqual(core.filterRows(rona, { metric: 'time', arm: 'guide' }).activeFilters, [
    { key: 'arm', value: 'guide', label: 'Arm: Guide' }
  ])

  const byCond = core.filterRows(rona, { metric: 'time', condition: 'guide' })
  assert.equal(byCond.filteredCount, 2)
  assert.deepEqual(byCond.activeFilters, [{ key: 'condition', value: 'guide', label: 'Condition: Guide' }])

  const byModel = core.filterRows(rona, { metric: 'time', model: 'deepseek-1214', arm: 'guide' })
  assert.equal(byModel.filteredCount, 1)
  assert.equal(byModel.rows[0].variantId, 'deepseek-1214-guide')
  assert.equal(byModel.filterCount, 2)
  assert.deepEqual(byModel.activeFilters.map(f => f.key), ['arm', 'model'])

  const unreported = core.filterRows(rona, { metric: 'time', effort: 'unreported' })
  assert.equal(unreported.filteredCount, 4)
  assert.equal(unreported.activeFilters[0].label, 'Effort: Not reported')
  assert.equal(core.filterRows(rona, { metric: 'time', effort: 'high' }).filteredCount, 0)

  const qRows = core.filterRows(rona, { metric: 'time', q: '  CACHE READS  ' })
  assert.equal(qRows.filteredCount, 1)
  assert.equal(qRows.rows[0].variantId, 'gemini-4-neon-high-guide')
  assert.deepEqual(qRows.activeFilters, [{ key: 'q', value: 'CACHE READS', label: 'Search: "CACHE READS"' }])

  const ignoredVersion = core.filterRows(rona, { metric: 'time', version: '3.1' })
  assert.equal(ignoredVersion.filteredCount, 4)
  assert.equal(ignoredVersion.filterCount, 0)

  const unknown = core.filterRows(rona, { metric: 'not-a-metric' })
  assert.equal(unknown.unknownMetric, true)
  assert.equal(unknown.filteredCount, 4)

  assert.deepEqual(
    core.filterRows(rona, { metric: 'time', sort: 'time', dir: 'asc' }).rows.map(r => r.variantId),
    ['deepseek-1214-guide', 'deepseek-1214-plain', 'gemini-4-neon-high-guide', 'gemini-4-neon-high-plain']
  )
  assert.deepEqual(
    core.filterRows(rona, { metric: 'time', sort: 'time', dir: 'desc' }).rows.map(r => r.variantId),
    ['gemini-4-neon-high-plain', 'gemini-4-neon-high-guide', 'deepseek-1214-plain', 'deepseek-1214-guide']
  )
  assert.deepEqual(
    core.filterRows(rona, { metric: 'time', sort: 'model', dir: 'asc' }).rows.map(r => r.variantId),
    ['deepseek-1214-guide', 'deepseek-1214-plain', 'gemini-4-neon-high-guide', 'gemini-4-neon-high-plain']
  )
  const sortedValues = core.filterRows(rona, { metric: 'time', sort: 'time', dir: 'asc' }).rows.map(r => r.values.time)
  assert.deepEqual(sortedValues, [82.674, 108.284, 108.763, 118.246])
})

test('RONA pairedEffects computes unrounded deltas and does not double-count cache', () => {
  const rona = core.getStudy(data, 'rona')
  const timeMetric = core.metric(rona, 'time')
  const volumeMetric = core.metric(rona, 'volume')
  const timePairs = core.pairedEffects(rona, 'time')
  assert.equal(timePairs.length, 2)
  assert.deepEqual(timePairs.map(p => p.modelKey), ['deepseek-1214', 'gemini-4-neon-high'])

  const dsTime = timePairs[0]
  assert.equal(dsTime.plainVariantId, 'deepseek-1214-plain')
  assert.equal(dsTime.guideVariantId, 'deepseek-1214-guide')
  assert.equal(dsTime.base, 108.284)
  assert.equal(dsTime.guided, 82.674)
  assert.ok(Math.abs(dsTime.delta - (-25.61)) < 1e-9)
  assert.ok(Math.abs(dsTime.deltaPct - (100 * (82.674 - 108.284) / 108.284)) < 1e-12)
  assert.equal(dsTime.deltaPoints, null)
  assert.equal(dsTime.direction, 'lower')
  assert.equal(dsTime.deltaMode, 'relative-percent')
  assert.equal(dsTime.denominatorValue, null)
  assert.equal(dsTime.plainChecks, 4)
  assert.equal(dsTime.plainChecksTotal, 4)
  assert.equal(dsTime.guideChecks, 4)
  assert.equal(dsTime.guideChecksTotal, 4)
  assert.equal(dsTime.missingReason, null)
  assert.equal(core.formatDelta(dsTime, timeMetric), '\u221223.7%')

  const gemTime = timePairs[1]
  assert.equal(gemTime.base, 118.246)
  assert.equal(gemTime.guided, 108.763)
  assert.ok(Math.abs(gemTime.deltaPct - (100 * (108.763 - 118.246) / 118.246)) < 1e-12)
  assert.equal(core.formatDelta(gemTime, timeMetric), '\u22128.0%')

  const volPairs = core.pairedEffects(rona, 'volume')
  const dsVol = volPairs[0]
  const gemVol = volPairs[1]
  assert.equal(dsVol.base, 32945)
  assert.equal(dsVol.guided, 30829)
  assert.equal(core.formatDelta(dsVol, volumeMetric), '\u22126.4%')
  assert.equal(gemVol.base, 35179)
  assert.equal(gemVol.guided, 37816)
  assert.ok(Math.abs(gemVol.deltaPct - (100 * (37816 - 35179) / 35179)) < 1e-12)
  assert.equal(core.formatDelta(gemVol, volumeMetric), '+7.5%')

  const obs = rona.observations.find(o => o.variantId === 'gemini-4-neon-high-guide')
  assert.equal(obs.providerTotal + obs.cacheReadExtra, 37816)
  assert.equal(gemVol.guided, 37816)
  assert.notEqual(gemVol.guided, obs.providerTotal + gemVol.guided)
  assert.equal(gemVol.guided, obs.providerTotal + obs.cacheReadExtra)

  const fastest = core.topVariant(rona, 'time', { condition: 'guide' })
  assert.equal(fastest.variantId, 'deepseek-1214-guide')
  assert.equal(fastest.values.time, 82.674)
  assert.equal(core.topVariant(rona, 'time', { condition: 'plain' }).variantId, 'deepseek-1214-plain')
})

test('Three files percentage-point deltas, tie, zero baseline and missing values', () => {
  const three = core.getStudy(data, 'three-files')
  const pointsMetric = core.metric(three, 'points')
  const pairs = core.pairedEffects(three, 'points')
  assert.equal(pairs.length, 3)
  const byKey = Object.fromEntries(pairs.map(p => [p.modelKey, p]))

  const p1017 = byKey['deepseek-1017']
  assert.equal(p1017.base, 11)
  assert.equal(p1017.guided, 14)
  assert.equal(p1017.delta, 3)
  assert.ok(Math.abs(p1017.deltaPct - (100 * 3 / 11)) < 1e-12)
  assert.ok(Math.abs(p1017.deltaPoints - 20) < 1e-12)
  assert.equal(p1017.denominatorValue, 15)
  assert.equal(p1017.direction, 'higher')
  assert.equal(p1017.deltaMode, 'percentage-points')
  assert.equal(core.formatDelta(p1017, pointsMetric), '+3 checks (+20 pp)')
  assert.equal(core.formatDelta(p1017, pointsMetric, { includePoints: false }), '+3 checks')

  const p1214 = byKey['deepseek-1214']
  assert.equal(p1214.base, 15)
  assert.equal(p1214.guided, 14)
  assert.equal(p1214.delta, -1)
  assert.ok(Math.abs(p1214.deltaPoints - (-100 / 15)) < 1e-12)
  assert.equal(core.formatDelta(p1214, pointsMetric), '\u22121 check (\u22126.7 pp)')

  const pGem = byKey['gemini-4-neon-high']
  assert.equal(pGem.delta, 0)
  assert.equal(pGem.deltaPct, 0)
  assert.equal(pGem.deltaPoints, 0)
  assert.equal(core.formatDelta(pGem, pointsMetric), '0 checks (0 pp)')
  assert.ok(!core.formatDelta(pGem, pointsMetric).includes('+'))
  assert.ok(!core.formatDelta(pGem, pointsMetric).includes('\u2212'))

  const perArtifact = core.pairedEffects(three, 'points', { denominatorValue: 5 })
  assert.ok(Math.abs(perArtifact[0].deltaPoints - 60) < 1e-12)
  assert.equal(core.formatDelta({ delta: 3, deltaPoints: 60 }, pointsMetric), '+3 checks (+60 pp)')

  assert.equal(core.topVariant(three, 'points', { condition: 'guide' }).variantId, 'gemini-4-neon-high-guide')

  const edge = core.getStudy(data, 'edge')
  const scoreMetric = core.metric(edge, 'score')
  const rateMetric = core.metric(edge, 'rate')
  const edgePairs = core.pairedEffects(edge, 'score')
  const pA = edgePairs.find(p => p.modelKey === 'edge-a')
  const pB = edgePairs.find(p => p.modelKey === 'edge-b')
  const pC = edgePairs.find(p => p.modelKey === 'edge-c')
  assert.equal(pA.base, 4)
  assert.equal(pA.guided, 6)
  assert.ok(Math.abs(pA.deltaPoints - 20) < 1e-12)
  assert.equal(core.formatDelta(pA, scoreMetric), '+2 checks (+20 pp)')
  assert.equal(pB.delta, 0)
  assert.equal(pB.deltaPct, 0)
  assert.equal(pB.deltaPoints, 0)
  assert.equal(core.formatDelta(pB, scoreMetric), '0 checks (0 pp)')

  assert.equal(pC.base, null)
  assert.equal(pC.guided, 0)
  assert.equal(pC.delta, null)
  assert.equal(pC.deltaPct, null)
  assert.equal(pC.deltaPoints, null)
  assert.match(pC.missingReason, /not reported/)
  assert.equal(core.formatDelta(pC, scoreMetric), 'N/A')

  const ratePairs = core.pairedEffects(edge, 'rate')
  const rA = ratePairs.find(p => p.modelKey === 'edge-a')
  assert.equal(rA.base, 0)
  assert.equal(rA.guided, 5)
  assert.equal(rA.delta, 5)
  assert.equal(rA.deltaPct, null)
  assert.equal(rA.missingReason, null)
  assert.equal(core.formatDelta(rA, rateMetric), 'N/A')
  assert.equal(core.formatDelta({ deltaPct: 0 }, rateMetric), '0.0%')
  assert.equal(core.formatDelta({ deltaPct: Infinity }, rateMetric), 'N/A')
  assert.equal(core.formatDelta({ deltaPct: NaN }, rateMetric), 'N/A')
  assert.equal(core.formatDelta(null, rateMetric), 'N/A')
  assert.equal(core.formatDelta({ delta: -3, deltaMode: 'absolute' }, core.metric(edge, 'abs')), '\u22123 ms')
  assert.equal(core.formatDelta({ delta: 3, deltaMode: 'absolute' }, core.metric(edge, 'abs')), '+3 ms')

  assert.equal(core.topVariant(edge, 'score', { condition: 'guide' }).variantId, 'edge-a-guide')
})

test('filters, effort mismatch, missing-vs-zero and missing-last sorting are deterministic', () => {
  const edge = core.getStudy(data, 'edge')
  const all = core.filterRows(edge, { metric: 'rate' })
  assert.equal(all.totalCount, 6)
  assert.equal(all.filteredCount, 6)

  const high = core.filterRows(edge, { metric: 'score', effort: 'high' })
  assert.deepEqual(high.rows.map(r => r.variantId), ['edge-b-plain', 'edge-b-guide'])
  assert.deepEqual(high.activeFilters, [{ key: 'effort', value: 'high', label: 'Effort: high' }])

  const unreported = core.filterRows(edge, { metric: 'score', effort: 'unreported' })
  assert.deepEqual(unreported.rows.map(r => r.variantId), [
    'edge-a-plain', 'edge-a-guide', 'edge-c-plain', 'edge-c-guide'
  ])
  assert.equal(unreported.rows.find(r => r.variantId === 'edge-c-plain').values.score, null)
  assert.equal(unreported.rows.find(r => r.variantId === 'edge-c-guide').values.score, 0)

  const combined = core.filterRows(edge, { metric: 'score', arm: 'plain', model: 'edge-a' })
  assert.equal(combined.filteredCount, 1)
  assert.equal(combined.rows[0].variantId, 'edge-a-plain')
  assert.deepEqual(combined.activeFilters.map(f => f.key), ['arm', 'model'])
  assert.equal(combined.filterCount, 2)

  const qGuided = core.filterRows(edge, { metric: 'score', q: 'GUIDED' })
  assert.equal(qGuided.filteredCount, 3)
  assert.ok(qGuided.rows.every(r => r.condition === 'guide'))

  const unknown = core.filterRows(edge, { metric: 'missing-metric' })
  assert.equal(unknown.unknownMetric, true)
  assert.equal(unknown.filteredCount, 6)

  const scoreAsc = core.filterRows(edge, { metric: 'score', sort: 'score', dir: 'asc' })
  assert.deepEqual(scoreAsc.rows.map(r => r.variantId), [
    'edge-c-guide', 'edge-a-plain', 'edge-b-guide', 'edge-b-plain', 'edge-a-guide', 'edge-c-plain'
  ])
  assert.equal(scoreAsc.rows[scoreAsc.rows.length - 1].variantId, 'edge-c-plain')
  const scoreDesc = core.filterRows(edge, { metric: 'score', sort: 'score', dir: 'desc' })
  assert.deepEqual(scoreDesc.rows.map(r => r.variantId), [
    'edge-a-guide', 'edge-b-guide', 'edge-b-plain', 'edge-a-plain', 'edge-c-guide', 'edge-c-plain'
  ])
  assert.equal(scoreDesc.rows[scoreDesc.rows.length - 1].variantId, 'edge-c-plain')

  const rateAsc = core.filterRows(edge, { metric: 'rate', sort: 'rate', dir: 'asc' })
  assert.deepEqual(rateAsc.rows.map(r => r.variantId), [
    'edge-a-plain', 'edge-c-guide', 'edge-a-guide', 'edge-b-guide', 'edge-b-plain', 'edge-c-plain'
  ])
  const rateDesc = core.filterRows(edge, { metric: 'rate', sort: 'rate', dir: 'desc' })
  assert.equal(rateDesc.rows[rateDesc.rows.length - 1].variantId, 'edge-c-plain')
  assert.ok(rateDesc.rows[rateDesc.rows.length - 1].values.rate === null)

  const compare = core.compareRows(edge, ['edge-a', 'edge-b'], { metric: 'score' })
  assert.deepEqual(compare.warnings, ['runtime-differs', 'effort-differs'])
  assert.equal(compare.models.length, 2)
  assert.equal(compare.models[0].effort, null)
  assert.equal(compare.models[1].effort, 'high')
  assert.equal(compare.models[0].variants.length, 2)
  assert.equal(compare.models[0].variants[0].variantId, 'edge-a-plain')
  assert.equal(compare.warningDetails.length, 2)
})

test('guides version filter, compareRows, compatibleModels and planner warning', () => {
  const guides = core.getStudy(data, 'guides')
  const all = core.filterRows(guides, { metric: 'score' })
  assert.equal(all.totalCount, 9)
  assert.equal(all.filteredCount, 9)
  assert.equal(all.rows.find(r => r.variantId === 'gemini-4-neon-high-v32').protocolVersion, '3.2')

  const v32 = core.filterRows(guides, { metric: 'score', version: '3.2' })
  assert.equal(v32.filteredCount, 3)
  assert.ok(v32.rows.every(r => r.protocolVersion === '3.2'))
  assert.deepEqual(v32.activeFilters, [{ key: 'version', value: '3.2', label: 'Version: 3.2' }])

  const armIgnored = core.filterRows(guides, { metric: 'score', arm: 'guide' })
  assert.equal(armIgnored.filteredCount, 9)
  assert.equal(armIgnored.filterCount, 0)

  const compare = core.compareRows(guides, ['deepseek-1214', 'gemini-4-neon-high'], { metric: 'score', version: '3.2' })
  assert.equal(compare.studyId, 'guides')
  assert.equal(compare.metricId, 'score')
  assert.equal(compare.models.length, 2)
  assert.equal(compare.models[0].variants.length, 1)
  assert.equal(compare.models[0].variants[0].values.score, 48)
  assert.equal(compare.models[1].variants[0].checksPassed, 48)
  assert.deepEqual(compare.warnings, ['runtime-differs'])

  assert.deepEqual(core.compatibleModels(guides), ['deepseek-1017', 'deepseek-1214', 'gemini-4-neon-high'])
  assert.deepEqual(core.studyModels(guides), ['deepseek-1017', 'deepseek-1214', 'gemini-4-neon-high'])
  assert.deepEqual(core.compatibleModels(core.getStudy(data, 'planner')), [])
  assert.deepEqual(core.studyModels(core.getStudy(data, 'planner')), [])

  const plannerCompare = core.compareRows(core.getStudy(data, 'planner'), ['deepseek-1214'], { metric: 'score' })
  assert.equal(plannerCompare.studyId, 'planner')
  assert.deepEqual(plannerCompare.models, [])
  assert.deepEqual(plannerCompare.warnings, ['compare-not-supported'])
  assert.equal(plannerCompare.warningDetails[0].code, 'compare-not-supported')
})

test('compareRows supports routing/mcp, preserves null rows and reports runtime differences', () => {
  const rona = core.getStudy(data, 'rona')
  const ronaCompare = core.compareRows(rona, ['deepseek-1214', 'gemini-4-neon-high'], { metric: 'time' })
  assert.equal(ronaCompare.models.length, 2)
  assert.equal(ronaCompare.models[0].runtime, 'Ollama API')
  assert.equal(ronaCompare.models[1].provider, 'agy CLI')
  assert.equal(ronaCompare.models[0].variants.length, 2)
  assert.deepEqual(ronaCompare.warnings, ['runtime-differs'])
  assert.equal(ronaCompare.models[0].variants[0].values.time, 108.284)
  assert.equal(ronaCompare.models[0].variants[0].variantId, 'deepseek-1214-plain')
  assert.equal(ronaCompare.models[0].variants[0].missingReasons.billedAmount, undefined)

  const mcp = core.getStudy(data, 'mcp')
  const mcpCompare = core.compareRows(mcp, ['classic', 'single'], { metric: 'calls' })
  assert.equal(mcpCompare.models.length, 2)
  assert.equal(mcpCompare.models[0].variants[0].values.calls, 80)
  assert.equal(mcpCompare.models[1].variants[0].values.calls, 58)
  assert.deepEqual(mcpCompare.warnings, [])

  const routing = core.getStudy(data, 'routing')
  const routingCompare = core.compareRows(routing, ['no-skill', 'description-proxy'], { metric: 'exactMatches' })
  assert.equal(routingCompare.models[0].variants[0].values.exactMatches, null)
  assert.equal(routingCompare.models[0].variants[0].missingReasons.exactMatches, 'fixed method: exact matches N/A')
  assert.equal(routingCompare.models[1].variants[0].values.exactMatches, 9)

  const desc = core.filterRows(routing, { metric: 'exactMatches', sort: 'exactMatches', dir: 'desc' })
  assert.deepEqual(desc.rows.map(r => r.variantId), [
    'description-proxy', 'original-router', 'phrase-prototype', 'all-eight', 'no-skill'
  ])
  assert.equal(desc.rows[desc.rows.length - 1].values.exactMatches, null)
  const asc = core.filterRows(routing, { metric: 'exactMatches', sort: 'exactMatches', dir: 'asc' })
  assert.deepEqual(asc.rows.map(r => r.variantId), [
    'phrase-prototype', 'original-router', 'description-proxy', 'all-eight', 'no-skill'
  ])
})

test('overviewHighlights derives all masterplan section 02 facts from data', () => {
  const h = core.overviewHighlights(data)
  assert.equal(h.fastestRonaGuide.modelKey, 'deepseek-1214')
  assert.equal(h.fastestRonaGuide.label, 'DeepSeek 1214')
  assert.equal(h.fastestRonaGuide.variantId, 'deepseek-1214-guide')
  assert.equal(h.fastestRonaGuide.value, 82.674)
  assert.equal(h.fastestRonaGuide.checksPassed, 4)
  assert.equal(h.fastestRonaGuide.checksTotal, 4)

  assert.equal(h.largestRonaTimeDrop.modelKey, 'deepseek-1214')
  assert.equal(h.largestRonaTimeDrop.base, 108.284)
  assert.equal(h.largestRonaTimeDrop.guided, 82.674)
  assert.equal(h.largestRonaTimeDrop.deltaText, '\u221223.7%')

  assert.equal(h.topThreeFilesGuide.modelKey, 'gemini-4-neon-high')
  assert.equal(h.topThreeFilesGuide.variantId, 'gemini-4-neon-high-guide')
  assert.equal(h.topThreeFilesGuide.value, 15)
  assert.equal(h.topThreeFilesGuide.checksPassed, 15)
  assert.equal(h.topThreeFilesGuide.checksTotal, 15)
  assert.equal(h.topThreeFilesGuide.base, 15)
  assert.equal(h.topThreeFilesGuide.guided, 15)
  assert.equal(h.topThreeFilesGuide.plainChecks, 15)
  assert.equal(h.topThreeFilesGuide.plainChecksTotal, 15)
  assert.equal(h.topThreeFilesGuide.delta, 0)
  assert.equal(h.topThreeFilesGuide.deltaText, '0 checks (0 pp)')

  assert.equal(h.largestThreeFilesGain.modelKey, 'deepseek-1017')
  assert.equal(h.largestThreeFilesGain.base, 11)
  assert.equal(h.largestThreeFilesGain.guided, 14)
  assert.equal(h.largestThreeFilesGain.delta, 3)
  assert.ok(Math.abs(h.largestThreeFilesGain.deltaPoints - 20) < 1e-12)
  assert.equal(h.largestThreeFilesGain.deltaText, '+3 checks (+20 pp)')

  assert.equal(h.threeFilesRegression.modelKey, 'deepseek-1214')
  assert.equal(h.threeFilesRegression.base, 15)
  assert.equal(h.threeFilesRegression.guided, 14)
  assert.equal(h.threeFilesRegression.delta, -1)
  assert.equal(h.threeFilesRegression.deltaText, '\u22121 check (\u22126.7 pp)')

  assert.deepEqual(h.guidesPerfect.map(g => g.modelKey), ['deepseek-1214', 'gemini-4-neon-high'])
  assert.ok(h.guidesPerfect.every(g => g.value === 48 && g.checksPassed === 48 && g.checksTotal === 48 && g.text === '48/48'))
  assert.ok(!h.guidesPerfect.some(g => g.modelKey === 'deepseek-1017'))

  assert.equal(h.unavailable.length, 3)
  assert.deepEqual(h.unavailable.map(u => u.key), ['cost', 'visualQuality', 'crossTaskWinner'])
  assert.ok(h.unavailable.every(u => u.available === false && typeof u.reason === 'string' && u.reason.length > 0))
  assert.match(h.unavailable[0].reason, /cost not measured/i)
  assert.match(h.unavailable[1].reason, /design quality rubric/i)
  assert.match(h.unavailable[2].reason, /different tasks\/rubrics not comparable/i)
  assert.ok(!Object.prototype.hasOwnProperty.call(h, 'overallChampion'))

  const changed = JSON.parse(JSON.stringify(data))
  const ronaRows = changed.studies.rona.derived.variantRows
  ronaRows.find(r => r.variantId === 'gemini-4-neon-high-guide').values.time = 100
  ronaRows.find(r => r.variantId === 'deepseek-1214-plain').values.time = 200
  ronaRows.find(r => r.variantId === 'deepseek-1214-guide').values.time = 150
  const guideRow = changed.studies.guides.derived.variantRows.find(r => r.variantId === 'deepseek-1017-v32')
  guideRow.values.score = 48
  guideRow.checksPassed = 48
  const h2 = core.overviewHighlights(changed)
  assert.equal(h2.fastestRonaGuide.variantId, 'gemini-4-neon-high-guide')
  assert.equal(h2.largestRonaTimeDrop.modelKey, 'deepseek-1214')
  assert.equal(h2.largestRonaTimeDrop.deltaText, '\u221225.0%')
  assert.deepEqual(h2.guidesPerfect.map(g => g.modelKey), ['deepseek-1017', 'deepseek-1214', 'gemini-4-neon-high'])
})

test('searchStudies matches title/id/question/recipeIds/models with kind and ordered results', () => {
  assert.deepEqual(core.searchStudies(data, ''), ['rona', 'three-files', 'guides', 'planner', 'edge', 'mcp', 'routing'])
  assert.deepEqual(core.searchStudies(data, '', 'traffic'), ['mcp'])
  assert.deepEqual(core.searchStudies(data, '', 'pilot'), ['rona', 'three-files', 'guides', 'planner', 'edge'])
  assert.deepEqual(core.searchStudies(data, 'RONA'), ['rona'])
  assert.deepEqual(core.searchStudies(data, 'funnel-report'), ['three-files'])
  assert.deepEqual(core.searchStudies(data, 'gemini'), ['rona', 'three-files', 'guides'])
  assert.deepEqual(core.searchStudies(data, 'gemini', 'pilot'), ['rona', 'three-files', 'guides'])
  assert.deepEqual(core.searchStudies(data, 'ollama-cloud/deepseek-v4.1-flash:1214'), ['rona', 'three-files', 'guides'])
  assert.deepEqual(core.searchStudies(data, 'planner'), ['planner'])
  assert.deepEqual(core.searchStudies(data, 'zzzz-no-match'), [])
  assert.deepEqual(core.searchStudies(data, 'website', 'pilot'), ['rona'])
})

test('all API calls are deterministic and never mutate frozen study data', () => {
  const rona = core.getStudy(data, 'rona')
  const run = () => ({
    filter: core.filterRows(rona, { metric: 'time', sort: 'time', dir: 'desc', q: 'same' }),
    pairs: core.pairedEffects(rona, 'time'),
    top: core.topVariant(rona, 'time', { condition: 'guide' }),
    compare: core.compareRows(rona, ['deepseek-1214', 'gemini-4-neon-high'], { metric: 'time' }),
    overview: core.overviewHighlights(data),
    search: core.searchStudies(data, 'deepseek'),
    models: core.compatibleModels(rona)
  })
  const first = run()
  const second = run()
  assert.deepEqual(second, first)
  assert.equal(JSON.stringify(data), snapshot)
  assert.equal(JSON.stringify(run()), JSON.stringify(first))
})
