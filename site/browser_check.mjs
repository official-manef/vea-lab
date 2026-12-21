#!/usr/bin/env node
// Offline Playwright QA for the built VEA Lab page.
// Usage: node site/browser_check.mjs [http://127.0.0.1:4173]
// All HTTP(S) requests must stay on localhost/127.0.0.1; everything else is
// aborted and reported as a failure. Screenshots go to qa/evidence/.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const __filename = fileURLToPath(import.meta.url);
const SITE_DIR = path.dirname(__filename);
const ROOT_DIR = path.resolve(SITE_DIR, '..');
const EVIDENCE_DIR = path.join(ROOT_DIR, 'qa', 'evidence');

function loadPlaywright() {
  const tried = [];
  try {
    return require('playwright');
  } catch (err) {
    tried.push('playwright');
  }
  const candidates = [];
  for (const value of [process.env.PLAYWRIGHT_NODE_PATH, process.env.NODE_PATH].filter(Boolean)) {
    candidates.push(...value.split(path.delimiter).filter(Boolean));
  }
  candidates.push(path.join(SITE_DIR, 'node_modules'), path.join(ROOT_DIR, 'node_modules'));
  for (const base of candidates) {
    for (const target of [path.join(base, 'playwright'), path.join(base, 'node_modules', 'playwright'), base]) {
      if (!fs.existsSync(target)) continue;
      try {
        return require(target);
      } catch (err) {
        tried.push(target);
      }
    }
  }
  throw new Error('Cannot find Playwright. Set PLAYWRIGHT_NODE_PATH or NODE_PATH to node_modules containing playwright. Tried: ' + tried.join(', '));
}

let chromium;
try {
  ({ chromium } = loadPlaywright());
} catch (err) {
  console.error('[browser_check] ' + err.message);
  process.exit(2);
}

function isLocalHostname(host) {
  return host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '[::1]';
}
function isLocalRequestUrl(urlStr) {
  if (/^(data|blob|about):/i.test(urlStr)) return true;
  try {
    const u = new URL(urlStr);
    return (u.protocol === 'http:' || u.protocol === 'https:') && isLocalHostname(u.hostname);
  } catch {
    return false;
  }
}

const rawPreview = (process.argv[2] || process.env.PREVIEW_URL || 'http://127.0.0.1:4173').trim();
let parsedPreview;
try {
  parsedPreview = new URL(rawPreview);
} catch {
  console.error('[browser_check] Invalid PREVIEW_URL: ' + rawPreview);
  process.exit(2);
}
if (!['http:', 'https:'].includes(parsedPreview.protocol)) {
  console.error('[browser_check] PREVIEW_URL must use http:// or https://: ' + rawPreview);
  process.exit(2);
}
if (!isLocalHostname(parsedPreview.hostname)) {
  console.error('[browser_check] Offline QA only allows localhost/127.0.0.1 preview URLs, got: ' + rawPreview);
  process.exit(2);
}
parsedPreview.hash = '';
parsedPreview.search = '';
const basePath = parsedPreview.pathname === '/' ? '' : parsedPreview.pathname.replace(/\/+$/, '');
const baseUrl = parsedPreview.origin + basePath;

fs.mkdirSync(EVIDENCE_DIR, { recursive: true });

const failures = [];
const passes = [];
const allExternalRequests = [];
let browser;

function fullUrl(hash = '') {
  return baseUrl + '/planner' + (hash || '');
}
function ok(condition, message) {
  if (!condition) throw new Error(message);
}
function normalizeText(value) {
  return String(value == null ? '' : value)
    .replace(/\u00a0/g, ' ')
    .replace(/\r/g, '')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
function compactText(value) {
  return normalizeText(value).replace(/\s+/g, ' ');
}
function includesText(haystack, needle, label) {
  ok(compactText(haystack).includes(compactText(needle)), `${label}: missing ${JSON.stringify(needle)}`);
}
function matchesText(haystack, regex, label) {
  ok(regex.test(compactText(haystack)), `${label}: did not match ${regex}`);
}

function watchPage(page) {
  const diag = { pageErrors: [], consoleErrors: [], httpErrors: [], dialogs: [] };
  page.on('pageerror', (err) => diag.pageErrors.push(String((err && err.message) || err)));
  page.on('console', (msg) => {
    if (msg.type() === 'error') diag.consoleErrors.push(msg.text());
  });
  page.on('response', (res) => {
    if (res.status() >= 400 && isLocalRequestUrl(res.url())) {
      diag.httpErrors.push(`${res.status()} ${res.url()}`);
    }
  });
  page.on('dialog', async (dialog) => {
    diag.dialogs.push(`${dialog.type()}: ${dialog.message()}`);
    await dialog.dismiss().catch(() => {});
  });
  return diag;
}
function assertPageClean(diag, label) {
  const problems = [];
  if (diag.pageErrors.length) problems.push('pageerror: ' + diag.pageErrors.join(' | '));
  if (diag.consoleErrors.length) problems.push('console.error: ' + diag.consoleErrors.join(' | '));
  if (diag.httpErrors.length) problems.push('http>=400: ' + diag.httpErrors.join(' | '));
  if (diag.dialogs.length) problems.push('unexpected dialog: ' + diag.dialogs.join(' | '));
  ok(problems.length === 0, `${label}: ${problems.join('; ')}`);
}
function assertNoExternal(context, label) {
  const list = (context && context._externalRequests) || [];
  ok(list.length === 0, `${label}: external requests were blocked: ${JSON.stringify(list)}`);
}

async function createContext(options = {}) {
  const context = await browser.newContext({
    viewport: options.viewport || { width: 1280, height: 900 },
    deviceScaleFactor: options.deviceScaleFactor || 1,
    reducedMotion: options.reducedMotion || 'reduce',
    hasTouch: Boolean(options.hasTouch),
    isMobile: Boolean(options.isMobile),
    acceptDownloads: true,
  });
  context._externalRequests = [];
  await context.route('**/*', async (route) => {
    const req = route.request();
    const reqUrl = req.url();
    if (/^(data|blob|about):/i.test(reqUrl)) {
      try { await route.continue(); } catch {}
      return;
    }
    if (!isLocalRequestUrl(reqUrl)) {
      context._externalRequests.push(reqUrl);
      allExternalRequests.push(reqUrl);
      console.error(`[offline-guard] BLOCKED external request: ${reqUrl}`);
      try { await route.abort('blockedbyclient'); } catch {}
      return;
    }
    try { await route.continue(); } catch {}
  });
  if (options.initScript) await context.addInitScript(options.initScript);
  if (options.permissions) {
    await context.grantPermissions(options.permissions, { origin: parsedPreview.origin });
  }
  return context;
}

async function withPage(label, options, fn) {
  const context = await createContext(options);
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  const diag = watchPage(page);
  try {
    const result = await fn({ context, page, diag });
    assertPageClean(diag, label);
    assertNoExternal(context, label);
    return result;
  } finally {
    await context.close().catch(() => {});
  }
}

async function goto(page, hash = '') {
  await page.goto(fullUrl(hash), { waitUntil: 'load', timeout: 20000 });
  await page.waitForTimeout(30);
}
async function waitForResults(page) {
  await page.waitForSelector('#results-view', { timeout: 8000 });
  await page.waitForFunction(() => {
    const view = document.getElementById('results-view');
    if (!view) return false;
    if ((view.innerText || '').trim().length > 0) return true;
    const fallback = document.getElementById('results-fallback');
    return !!(fallback && (fallback.innerText || '').trim().length > 0);
  }, null, { timeout: 8000 });
  await page.waitForTimeout(70);
}
async function waitForRoute(page, expected = {}) {
  await page.waitForFunction(({ name, id }) => {
    const r = window.VEAR && window.VEAR.lastRoute;
    if (!r) return false;
    if (name && r.name !== name) return false;
    if (id && r.id !== id) return false;
    return true;
  }, { name: expected.name || null, id: expected.id || null }, { timeout: 6000 });
  await page.waitForTimeout(70);
}
async function setHash(page, hash, expected = {}) {
  await page.evaluate((h) => { if (location.hash !== h) location.hash = h; }, hash);
  await page.waitForTimeout(80);
  if (expected.name || expected.id) await waitForRoute(page, expected);
  else await page.waitForTimeout(70);
}
async function lastRoute(page) {
  return await page.evaluate(() => (window.VEAR && window.VEAR.lastRoute) || null);
}
async function currentHash(page) {
  return await page.evaluate(() => location.hash);
}
async function viewText(page, { hidden = false } = {}) {
  const loc = page.locator('#results-view');
  const raw = hidden ? await loc.textContent() : await loc.innerText();
  return normalizeText(raw);
}
async function fallbackNotice(page) {
  const direct = await page.locator('#results-fallback').innerText().catch(() => '');
  if (compactText(direct)) return compactText(direct);
  const warn = await findVisible(page, ['#results-view .notice-warn', '.results-shell .notice-warn']);
  return warn ? compactText(await warn.innerText().catch(() => '')) : '';
}
async function openRail(page) {
  const toggle = page.locator('#nav-toggle');
  if (await toggle.isVisible() && await toggle.getAttribute('aria-expanded') !== 'true') {
    await toggle.click();
    return true;
  }
  return false;
}

async function followRailLink(page, hash) {
  await openRail(page);
  await page.locator(`#rail nav a[href="${hash}"]`).click();
}

async function ensureTheme(page, theme) {
  const current = await page.evaluate(() => document.documentElement.dataset.theme || 'light');
  if (current !== theme) {
    const opened = await openRail(page);
    await page.locator('#theme').click();
    if (opened) await page.keyboard.press('Escape');
    await page.waitForTimeout(90);
  }
  const now = await page.evaluate(() => document.documentElement.dataset.theme || 'light');
  ok(now === theme, `theme: expected ${theme}, got ${now}`);
}

async function assertNoOverflow(page, label) {
  const info = await page.evaluate(() => {
    const width = window.innerWidth;
    const offenders = [];
    for (const el of document.querySelectorAll('body *')) {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0 && r.right > width + 1.5) {
        const cs = getComputedStyle(el);
        if (cs.position === 'fixed') continue;
        offenders.push({ tag: el.tagName.toLowerCase(), cls: String(el.className || '').slice(0, 50), right: Math.round(r.right) });
        if (offenders.length >= 5) break;
      }
    }
    return {
      innerWidth: width,
      docScroll: document.documentElement.scrollWidth,
      bodyScroll: document.body.scrollWidth,
      offenders,
    };
  });
  ok(
    info.docScroll <= info.innerWidth + 1 && info.bodyScroll <= info.innerWidth + 1,
    `${label}: body horizontal overflow at ${info.innerWidth}px (doc=${info.docScroll}, body=${info.bodyScroll}, offenders=${JSON.stringify(info.offenders)})`
  );
}

async function assertVisibleKeyboardFocus(page, label) {
  await page.evaluate(() => { try { document.activeElement && document.activeElement.blur && document.activeElement.blur(); } catch {} });
  let found = false;
  for (let i = 0; i < 16; i++) {
    await page.keyboard.press('Tab');
    const info = await page.evaluate(() => {
      const el = document.activeElement;
      if (!el || el === document.body || el === document.documentElement) return null;
      const cs = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      const outline = cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth || '0') >= 2;
      const shadow = Boolean(cs.boxShadow && cs.boxShadow !== 'none');
      return {
        outline,
        shadow,
        visible: r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < window.innerHeight,
        tag: el.tagName,
        text: (el.innerText || el.getAttribute('aria-label') || el.getAttribute('href') || '').trim().slice(0, 40),
      };
    });
    if (info && info.visible && (info.outline || info.shadow)) {
      found = true;
      break;
    }
  }
  ok(found, `${label}: no visible keyboard focus indicator found by tabbing`);
}

async function assertMainControls44(page, label) {
  const bad = await page.evaluate(() => {
    const nodes = Array.from(document.querySelectorAll(
      '#theme, nav a, #results-view button, #results-view select, #results-view input, #results-view summary, ' +
      '#results-view a.outline, #results-view a.solid, #results-view a.quiet, #results-view a.results-tab, #results-view .sort-btn'
    ));
    const out = [];
    for (const el of nodes) {
      if (el.matches('input[type="checkbox"], input[type="radio"], input[type="hidden"]')) continue;
      if (el.closest('#skip')) continue;
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || cs.opacity === '0') continue;
      const r = el.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) continue;
      if (r.height < 43.5) {
        out.push({
          tag: el.tagName.toLowerCase(),
          cls: String(el.className || '').slice(0, 45),
          text: ((el.innerText || el.getAttribute('aria-label') || el.title || '') + '').trim().replace(/\s+/g, ' ').slice(0, 50),
          h: +r.height.toFixed(1),
          w: +r.width.toFixed(1),
        });
      }
      if (out.length >= 12) break;
    }
    return out;
  });
  ok(bad.length === 0, `${label}: main controls smaller than 44px: ${JSON.stringify(bad)}`);
}

async function firstVisible(locator) {
  const count = await locator.count().catch(() => 0);
  for (let i = 0; i < count; i++) {
    const item = locator.nth(i);
    if (await item.isVisible().catch(() => false)) return item;
  }
  return null;
}
async function findVisible(page, selectors) {
  for (const selector of selectors) {
    const item = await firstVisible(page.locator(selector));
    if (item) return item;
  }
  return null;
}
async function findButtonByText(page, regex, scopes = ['#results-view']) {
  const list = Array.isArray(scopes) ? scopes : [scopes];
  const selector = list.map((s) => `${s} button`).join(', ');
  const buttons = page.locator(selector);
  const count = await buttons.count().catch(() => 0);
  for (let i = 0; i < count; i++) {
    const b = buttons.nth(i);
    if (!(await b.isVisible().catch(() => false))) continue;
    const text = [
      await b.innerText().catch(() => ''),
      await b.getAttribute('aria-label').catch(() => ''),
      await b.getAttribute('title').catch(() => ''),
    ].filter(Boolean).join(' ');
    if (regex.test(text)) return b;
  }
  return null;
}
async function findLinkByHrefOrText(page, hrefPart, textRegex, scope = '#results-view') {
  const links = page.locator(`${scope} a`);
  const count = await links.count().catch(() => 0);
  for (let i = 0; i < count; i++) {
    const a = links.nth(i);
    if (!(await a.isVisible().catch(() => false))) continue;
    const href = (await a.getAttribute('href').catch(() => '')) || '';
    const text = ((await a.innerText().catch(() => '')) || '') + ' ' + ((await a.getAttribute('aria-label').catch(() => '')) || '');
    if ((hrefPart && href.includes(hrefPart)) || (textRegex && textRegex.test(text))) return a;
  }
  return null;
}

async function findSelectByOption(page, { value, optionRegex, labelRegex } = {}, scope = '#results-view') {
  const selects = page.locator(`${scope} select`);
  const count = await selects.count().catch(() => 0);
  let fallback = null;
  for (let i = 0; i < count; i++) {
    const select = selects.nth(i);
    if (!(await select.isVisible().catch(() => false))) continue;
    const meta = await select.evaluate((el) => ({
      id: el.id || '',
      name: el.name || '',
      aria: el.getAttribute('aria-label') || '',
      label: el.labels && el.labels.length ? Array.from(el.labels).map((l) => l.innerText || '').join(' ') : '',
      ctx: (el.closest('.control-field, .filter-bar, .board-controls, .directory-search, .compare-controls')?.innerText || '').slice(0, 180),
      options: Array.from(el.options).map((o) => ({ value: o.value, text: (o.textContent || '').trim() })),
      value: el.value,
    })).catch(() => null);
    if (!meta) continue;
    const labelHay = [meta.id, meta.name, meta.aria, meta.label, meta.ctx].join(' ');
    for (const opt of meta.options) {
      const valueOk = value === undefined || opt.value === value;
      const textOk = optionRegex === undefined || optionRegex.test(opt.text);
      if (!valueOk || !textOk) continue;
      const cand = { select, meta, value: opt.value };
      if (!labelRegex || labelRegex.test(labelHay)) return cand;
      if (!fallback) fallback = cand;
    }
  }
  return fallback;
}

async function findSearchInput(page, { prefer = [] } = {}) {
  for (const selector of prefer) {
    const input = await firstVisible(page.locator(selector));
    if (input) return input;
  }
  const inputs = page.locator('#results-view input');
  const count = await inputs.count().catch(() => 0);
  for (let i = 0; i < count; i++) {
    const input = inputs.nth(i);
    if (!(await input.isVisible().catch(() => false))) continue;
    const meta = await input.evaluate((el) => ({
      type: (el.getAttribute('type') || 'text').toLowerCase(),
      id: el.id || '',
      name: el.name || '',
      placeholder: el.placeholder || '',
      aria: el.getAttribute('aria-label') || '',
      label: el.labels && el.labels.length ? Array.from(el.labels).map((l) => l.innerText || '').join(' ') : '',
      ctx: (el.closest('.directory-search, .board-controls, .filter-bar, .control-field')?.innerText || '').slice(0, 160),
    })).catch(() => null);
    if (!meta) continue;
    if (['checkbox', 'radio', 'hidden', 'submit', 'button', 'file'].includes(meta.type)) continue;
    const hay = [meta.type, meta.id, meta.name, meta.placeholder, meta.aria, meta.label, meta.ctx].join(' ');
    if (meta.type === 'search' || /search|find|filter|query/i.test(hay)) return input;
  }
  return null;
}
async function fillSearch(page, value, label, options = {}) {
  const input = await findSearchInput(page, options);
  ok(input, `${label}: search input not found`);
  await input.fill(value);
  // Directory search is a real form: Enter submits it. If the field survives
  // (a view that commits on change/blur), blur it naturally so change fires.
  await input.press('Enter').catch(() => {});
  await page.waitForTimeout(180);
  const stillFocused = await input.evaluate((el) => el.isConnected && document.activeElement === el).catch(() => false);
  if (stillFocused) {
    await input.evaluate((el) => el.blur());
  }
  await page.waitForTimeout(220);
}

async function applyModelFilter(page, modelKey = 'deepseek-1214', labelRegex = /DeepSeek 1214/i) {
  let cand = await findSelectByOption(page, { value: modelKey, optionRegex: labelRegex, labelRegex: /model/i });
  if (!cand) cand = await findSelectByOption(page, { optionRegex: labelRegex, labelRegex: /model/i });
  if (!cand) {
    // Board model/effort/condition filters may live in the closed filter drawer.
    const toggle = await findDrawerTrigger(page);
    if (toggle) {
      await toggle.click();
      await page.waitForTimeout(180);
      cand = await findSelectByOption(page, { value: modelKey, optionRegex: labelRegex, labelRegex: /model/i });
      if (!cand) cand = await findSelectByOption(page, { optionRegex: labelRegex, labelRegex: /model/i });
    }
  }
  if (cand) {
    await cand.select.selectOption(cand.value);
    await page.waitForTimeout(220);
    return 'select';
  }
  const btn = await findButtonByText(page, labelRegex, [
    '#results-view .board-controls',
    '#results-view .filter-bar',
    '#results-view .filter-drawer',
  ]);
  if (btn) {
    await btn.click();
    await page.waitForTimeout(220);
    return 'button';
  }
  throw new Error(`model filter control not found for ${modelKey}`);
}
async function setMetric(page, metricId) {
  let cand = await findSelectByOption(page, { value: metricId, labelRegex: /metric/i });
  if (!cand && metricId === 'volume') cand = await findSelectByOption(page, { optionRegex: /tokens|volume/i, labelRegex: /metric/i });
  if (cand) {
    await cand.select.selectOption(cand.value);
    await page.waitForTimeout(180);
    return 'select';
  }
  let btn = await findVisible(page, [`#results-view [data-metric="${metricId}"]`, `#results-view button[value="${metricId}"]`]);
  if (!btn) {
    btn = await findButtonByText(page, metricId === 'volume' ? /^(tokens|volume)$/i : /^time$/i, [
      '#results-view .board-controls',
      '#results-view .metrics',
      '#results-view .board-head',
    ]);
  }
  if (btn) {
    await btn.click();
    await page.waitForTimeout(180);
    return 'button';
  }
  return null;
}

async function boardRows(page, scope = '#results-view') {
  let loc = page.locator(`${scope} .board-table tbody tr:has(td)`);
  if ((await loc.count().catch(() => 0)) > 0) return loc;
  loc = page.locator(`${scope} table tbody tr:has(td)`);
  if ((await loc.count().catch(() => 0)) > 0) return loc;
  return page.locator(`${scope} table.board-table tbody tr:has(td)`);
}

async function assertChartTableParity(page, label, scope = '#results-view') {
  const charts = page.locator(`${scope} .board-chart`);
  const chartCount = await charts.count().catch(() => 0);
  if (chartCount === 0) {
    const bars = await page.locator(`${scope} .bar-row`).count().catch(() => 0);
    if (bars > 0) {
      const tables = await page.locator(`${scope} table`).count().catch(() => 0);
      const rows = await (await boardRows(page, scope)).count().catch(() => 0);
      ok(tables > 0, `${label}: chart bars exist but no semantic <table> exists`);
      ok(rows === bars, `${label}: bar rows (${bars}) != table data rows (${rows})`);
      return;
    }
    const tables = await page.locator(`${scope} table`).count().catch(() => 0);
    ok(tables > 0, `${label}: neither chart nor semantic table found`);
    return;
  }
  for (let i = 0; i < chartCount; i++) {
    const chart = charts.nth(i);
    const info = await chart.evaluate((el) => {
      const bars = el.querySelectorAll('.bar-row').length;
      const grid = el.closest('.board-grid');
      let table = null;
      if (grid) {
        const candidates = grid.querySelectorAll('.board-table table');
        if (candidates.length) table = candidates[0];
        if (!table) table = grid.querySelector('table');
      }
      // Some pages may place chart outside .board-grid; use the closest preceding / following .board-table.
      if (!table) {
        let sib = el.parentElement;
        while (sib && !table) {
          const t = sib.querySelector && sib.querySelector('.board-table table, table');
          if (t) table = t;
          sib = sib.parentElement;
        }
      }
      const rows = table
        ? Array.from(table.querySelectorAll('tbody tr')).filter((tr) => tr.querySelector('td')).length
        : 0;
      const ths = table ? table.querySelectorAll('th').length : 0;
      return { bars, hasTable: Boolean(table), rows, ths };
    }).catch(() => null);
    ok(info, `${label}: chart ${i + 1} could not be inspected`);
    ok(info.bars > 0, `${label}: chart ${i + 1} has no .bar-row elements`);
    ok(info.hasTable, `${label}: chart ${i + 1} has no semantic <table>`);
    ok(info.ths > 0, `${label}: semantic table for chart ${i + 1} has no <th> headers`);
    ok(info.rows === info.bars, `${label}: chart ${i + 1} bar rows (${info.bars}) != semantic table data rows (${info.rows})`);
  }
}

async function chipTexts(page) {
  return await page.locator('#results-view .filter-chips .chip, #results-view .chip').evaluateAll((els) =>
    els.filter((el) => el.getClientRects().length > 0).map((el) => (el.innerText || el.textContent || '').trim().replace(/\s+/g, ' '))
  ).catch(() => []);
}
async function removeFirstChip(page, label) {
  const remove = await findVisible(page, [
    '#results-view .filter-chips .chip-remove',
    '#results-view .chip .chip-remove',
    '#results-view .chip button',
  ]);
  if (remove) {
    await remove.click();
    await page.waitForTimeout(180);
    return;
  }
  const chip = await firstVisible(page.locator('#results-view .chip'));
  ok(chip, `${label}: no filter chip found to remove`);
  await chip.click();
  await page.waitForTimeout(180);
}
async function clickResetButton(page, label) {
  const btn = await findVisible(page, [
    '#results-view [data-reset]',
    '#results-view [data-action="reset"]',
    '#results-view .empty-state button',
  ]) || await findButtonByText(page, /(reset|clear all|clear filters|show all|clear)/i, ['#results-view']);
  ok(btn, `${label}: reset button not found`);
  await btn.click();
  await page.waitForTimeout(200);
}
async function assertFilteredCount(page, filtered, total, label) {
  const text = await page.evaluate(() => {
    const nodes = Array.from(document.querySelectorAll('#results-view .board-summary, #results-view [role="status"], #results-view [aria-live]'));
    return nodes
      .filter((n) => {
        if (n.closest('[hidden]')) return false;
        const r = n.getBoundingClientRect();
        return r.width > 0 && r.height > 0;
      })
      .map((n) => (n.innerText || n.textContent || '').trim())
      .join(' ');
  });
  const t = compactText(text);
  ok(t.length > 0, `${label}: no visible board summary/status text for filtered count`);
  ok(new RegExp(`(^|\\D)${filtered}(\\D|$)`).test(t), `${label}: filtered count ${filtered} not shown in summary/status: ${JSON.stringify(t.slice(0, 220))}`);
  ok(
    new RegExp(`(^|\\D)${total}(\\D|$)`).test(t) || /filter/i.test(t),
    `${label}: total/filter context not shown in count text: ${JSON.stringify(t.slice(0, 220))}`
  );
}

async function openDetailsContaining(page, needle, label) {
  const target = compactText(needle);
  const details = page.locator('#results-view details');
  const count = await details.count().catch(() => 0);
  for (let i = 0; i < count; i++) {
    const d = details.nth(i);
    const content = compactText(await d.textContent().catch(() => ''));
    if (!content.includes(target)) continue;
    const isOpen = await d.evaluate((el) => el.open).catch(() => false);
    if (!isOpen) {
      const summary = d.locator('summary').first();
      if (await summary.count().catch(() => 0)) await summary.click().catch(() => {});
      await page.waitForTimeout(70);
    }
    const visible = compactText(await d.innerText().catch(() => ''));
    ok(visible.includes(target), `${label}: details containing ${JSON.stringify(needle)} did not show it after opening: ${JSON.stringify(visible.slice(0, 240))}`);
    return true;
  }
  return false;
}

async function readAriaSorts(page) {
  return await page.locator('#results-view th[aria-sort], #results-view [aria-sort]').evaluateAll((els) =>
    els.map((el) => ({ value: el.getAttribute('aria-sort'), text: (el.innerText || el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 80) }))
      .filter((x) => x.value && x.value !== 'none')
  );
}
async function exerciseSort(page, label) {
  let sortBtn = await findVisible(page, [
    '#results-view .sort-btn',
    '#results-view .board-table th button',
    '#results-view th[aria-sort] button',
    '#results-view [data-sort]',
  ]);
  ok(sortBtn, `${label}: sort control not found`);
  await sortBtn.click();
  await page.waitForTimeout(180);
  const first = await readAriaSorts(page);
  ok(first.length > 0 && first.some((x) => ['ascending', 'descending'].includes(x.value)), `${label}: aria-sort missing/invalid after first sort click: ${JSON.stringify(first)}`);
  sortBtn = await findVisible(page, [
    '#results-view .sort-btn',
    '#results-view .board-table th button',
    '#results-view th[aria-sort] button',
    '#results-view [data-sort]',
  ]);
  ok(sortBtn, `${label}: sort control missing after first click`);
  await sortBtn.click();
  await page.waitForTimeout(180);
  const second = await readAriaSorts(page);
  ok(second.length > 0 && second.some((x) => ['ascending', 'descending'].includes(x.value)), `${label}: aria-sort missing/invalid after second sort click: ${JSON.stringify(second)}`);
  ok(JSON.stringify(second.map((x) => x.value).sort()) !== JSON.stringify(first.map((x) => x.value).sort()), `${label}: aria-sort did not toggle on second click (${JSON.stringify(first)} -> ${JSON.stringify(second)})`);
}

async function assertOverviewFacts(page, label) {
  const text = await viewText(page);
  const compact = compactText(text);
  const rows = (await page.locator('#results-view .answer-row').allInnerTexts().catch(() => [])).map(compactText);
  const all = compact + '\n' + rows.join('\n');
  const question = await page.locator('#results-view .results-question, #results-view h1, #results-view h2').first().innerText().catch(() => '');
  ok(/Which model worked best with VEA\?/.test(compactText(question)) || /Which model worked best with VEA\?/.test(all), `${label}: overview question missing`);
  ok(/DeepSeek 1214/.test(all) && /82\.67\s*s/.test(all), `${label}: missing DeepSeek 1214 82.67 s`);
  if (rows.length) {
    const row = rows.find((r) => /82\.67\s*s/.test(r));
    ok(row && /DeepSeek 1214/.test(row), `${label}: 82.67 s is not in a DeepSeek 1214 answer row`);
  }
  ok(/Gemini 4 Neon High/.test(all) && /15\s*\/\s*15/.test(all), `${label}: missing Gemini 4 Neon High 15/15`);
  ok(/DeepSeek 1017/.test(all), `${label}: missing DeepSeek 1017`);
  ok(
    /(11\s*\/?\s*15\s*(?:→|->|to)\s*14\s*\/?\s*15|11\s*(?:→|->|to)\s*14\s*(?:\/\s*15|of 15))/i.test(all),
    `${label}: missing DeepSeek 1017 11→14/15`
  );
  ok(/\+3\s*checks/i.test(all) && /(\+20\s*pp|20\s*percentage points)/i.test(all), `${label}: missing +3 checks/+20 pp`);
  ok(/(15\s*(?:\/\s*15)?\s*(?:→|->|to)\s*14(?:\s*\/\s*15)?)/.test(all) && /regress/i.test(all), `${label}: missing 1214 15→14 regression`);
  ok(/48\s*\/\s*48/.test(all), `${label}: missing 48/48`);
  ok(/cost/i.test(all) && /visual/i.test(all) && /cross[- ](task|study)|different tasks|across (studies|tasks)/i.test(all), `${label}: missing unavailable cost/visual/cross-task facts`);
  ok(/(unavailable|not available|not measured|not comparable|no valid)/i.test(all), `${label}: missing unavailable reasons`);
  const championEls = await page.locator('#results-view .champion, #results-view .winner, #results-view .overall-winner, #results-view [data-champion]').count();
  ok(championEls === 0, `${label}: found champion/winner element on overview`);
  ok(!/(overall (winner|champion)|best model overall)\s*[:\-–—]?\s*(DeepSeek|Gemini)/i.test(compact), `${label}: overview declares an overall champion`);
}

async function exerciseOverviewSelectors(page, label) {
  const root = page.locator('#results-view .overview-selectors');
  ok((await root.count()) > 0, `${label}: .overview-selectors not found`);
  const beforeHash = await currentHash(page);
  const beforeText = compactText(await viewText(page));
  const link = await firstVisible(root.locator('a[href^="#results/"]'));
  if (link) {
    await link.click();
    await page.waitForTimeout(220);
    await waitForResults(page);
    const afterHash = await currentHash(page);
    ok(afterHash !== beforeHash, `${label}: overview selector link did not navigate`);
    return;
  }
  const buttons = root.locator('button');
  const bCount = await buttons.count().catch(() => 0);
  for (let i = 0; i < bCount; i++) {
    const b = buttons.nth(i);
    if (!(await b.isVisible().catch(() => false))) continue;
    await b.click();
    await page.waitForTimeout(200);
    await waitForResults(page);
    if ((await currentHash(page)) !== beforeHash || compactText(await viewText(page)) !== beforeText) return;
  }
  const selects = root.locator('select');
  const sCount = await selects.count().catch(() => 0);
  for (let i = 0; i < sCount; i++) {
    const s = selects.nth(i);
    if (!(await s.isVisible().catch(() => false))) continue;
    const options = await s.locator('option').evaluateAll((os) => os.map((o) => ({ value: o.value, text: (o.textContent || '').trim() })));
    if (options.length < 2) continue;
    const current = await s.inputValue();
    const target = options.find((o) => o.value !== current);
    if (!target) continue;
    await s.selectOption(target.value);
    await page.waitForTimeout(200);
    await waitForResults(page);
    if ((await currentHash(page)) !== beforeHash || compactText(await viewText(page)) !== beforeText) return;
  }
  throw new Error(`${label}: overview selectors did not navigate or update results`);
}

async function directoryRows(page) {
  return await page.locator('#results-view .directory-row').evaluateAll((els) =>
    els.map((el) => (el.innerText || el.textContent || '').trim().replace(/\s+/g, ' '))
  );
}

async function assertChecklistFive(page, label) {
  if ((await page.locator('#results-view .checklist').count().catch(() => 0)) === 0) {
    const select = await findSelectByOption(page, { optionRegex: /form|funnel|captions/i, labelRegex: /task|artifact/i });
    if (select) {
      await select.select.selectOption(select.value);
      await page.waitForTimeout(180);
    } else {
      const btn = await findButtonByText(page, /^(html form|json funnel|srt captions|form|funnel|captions)$/i);
      if (btn) {
        await btn.click();
        await page.waitForTimeout(180);
      }
    }
  }
  const info = await page.locator('#results-view .checklist').evaluateAll((els) =>
    els.map((el) => {
      const lis = el.querySelectorAll('li');
      const direct = el.children.length;
      const count = lis.length || direct;
      return { count, text: (el.innerText || el.textContent || '').trim().slice(0, 120) };
    })
  ).catch(() => []);
  ok(info.length > 0, `${label}: .checklist not found`);
  ok(info.some((x) => x.count === 5), `${label}: no 5-item checklist found: ${JSON.stringify(info)}`);
  ok(info.every((x) => x.count === 5), `${label}: checklist item count is not 5 for every checklist: ${JSON.stringify(info)}`);
  ok((await page.locator('#results-view .check-pass, #results-view .check-fail').count().catch(() => 0)) > 0, `${label}: no .check-pass/.check-fail items in checklist`);
}

async function assertNoRawHtml(page, label) {
  const info = await page.locator('#results-view').evaluate((el) => ({
    embeds: el.querySelectorAll('iframe, object, embed').length,
    scripts: el.querySelectorAll('script').length,
    text: el.innerText || '',
  })).catch(() => ({ embeds: 0, scripts: 0, text: '' }));
  ok(info.embeds === 0, `${label}: raw/embedded artifact element found`);
  ok(info.scripts === 0, `${label}: unexpected script element inside results view`);
  ok(!/<!doctype|<html\b|<\/html>|<body\b|<form\b/i.test(info.text), `${label}: raw HTML artifact text is rendered`);
}

async function assertRoutingExactNA(page, label) {
  const tables = page.locator('#results-view table');
  const count = await tables.count().catch(() => 0);
  for (let i = 0; i < count; i++) {
    const matrix = await tables.nth(i).evaluate((table) => {
      const rows = Array.from(table.querySelectorAll('tr')).map((tr) => ({
        cells: Array.from(tr.children).map((c) => (c.innerText || c.textContent || '').trim().replace(/\s+/g, ' ')),
        hasTd: Boolean(tr.querySelector('td')),
      }));
      return rows;
    }).catch(() => []);
    const headerIdx = matrix.findIndex((r) => r.cells.some((c) => /exact/i.test(c)));
    if (headerIdx < 0) continue;
    const col = matrix[headerIdx].cells.findIndex((c) => /exact/i.test(c));
    if (col < 0) continue;
    for (const name of ['No skill', 'All eight skills']) {
      const row = matrix.slice(headerIdx + 1).find((r) => r.hasTd && r.cells.some((c) => c.toLowerCase().includes(name.toLowerCase())));
      ok(row, `${label}: row for ${name} not found in exact-match table`);
      ok(/N\/A/i.test(row.cells[col] || ''), `${label}: ${name} exact matches should be N/A not zero, got ${JSON.stringify(row.cells[col])}`);
    }
    return;
  }
  const rowTexts = (await page.locator('#results-view table tbody tr').allInnerTexts().catch(() => [])).map(compactText);
  for (const name of ['No skill', 'All eight skills']) {
    const row = rowTexts.find((t) => t.toLowerCase().includes(name.toLowerCase()));
    ok(row, `${label}: row for ${name} not found`);
    ok(/N\/A/i.test(row), `${label}: ${name} row should show N/A exact matches, got ${JSON.stringify(row)}`);
    ok(!/(^|\D)0(\D|$)/.test(row.replace(new RegExp(name, 'i'), '')), `${label}: ${name} row shows zero instead of N/A: ${JSON.stringify(row)}`);
  }
}

async function findDrawerTrigger(page) {
  const explicit = await findVisible(page, [
    '#results-view [aria-controls*="filter" i]',
    '#results-view [data-drawer-open]',
    '#results-view [data-open-filters]',
    '#results-view button[aria-haspopup="dialog"]',
    '#results-view .filter-toggle',
    '#results-view .drawer-toggle',
  ]);
  if (explicit) return explicit;
  const scopes = ['#results-view .board-controls', '#results-view .filter-bar', '#results-view'];
  for (const scope of scopes) {
    const buttons = page.locator(`${scope} button`);
    const count = await buttons.count().catch(() => 0);
    for (let i = 0; i < count; i++) {
      const b = buttons.nth(i);
      if (!(await b.isVisible().catch(() => false))) continue;
      const text = ((await b.innerText().catch(() => '')) + ' ' + ((await b.getAttribute('aria-label').catch(() => '')) || '')).trim();
      if (/^(filters?|open filters|refine|filter options)(\s*[·(].*)?$/i.test(text) && !/reset|clear|remove|apply|close|done/i.test(text)) return b;
    }
  }
  return null;
}

async function assertDrawer(page, label) {
  const trigger = await findDrawerTrigger(page);
  ok(trigger, `${label}: filter drawer trigger not found`);
  const triggerInfo = await trigger.evaluate((el) => {
    el.setAttribute('data-qa-trigger', '1');
    return {
      id: el.id || '',
      controls: el.getAttribute('aria-controls') || '',
      text: ((el.innerText || el.getAttribute('aria-label') || '') + '').trim().replace(/\s+/g, ' ').slice(0, 60),
    };
  });
  await trigger.focus();
  await page.keyboard.press('Enter');
  await page.waitForTimeout(180);
  const drawer = await findVisible(page, ['#results-view .filter-drawer', '.filter-drawer', '.drawer-panel', '[role="dialog"]']);
  ok(drawer, `${label}: filter drawer did not open`);
  const lock = await page.evaluate(() => {
    const body = getComputedStyle(document.body);
    const html = getComputedStyle(document.documentElement);
    return {
      bodyOverflow: body.overflowY || body.overflow,
      htmlOverflow: html.overflowY || html.overflow,
      cls: document.body.className + ' ' + document.documentElement.className,
    };
  });
  ok(
    /hidden|clip/.test(lock.bodyOverflow) || /hidden|clip/.test(lock.htmlOverflow) || /drawer-open|modal-open|no-scroll/.test(lock.cls),
    `${label}: background scroll not locked (body=${lock.bodyOverflow}, html=${lock.htmlOverflow}, class=${lock.cls})`
  );
  const beforeWheel = await page.evaluate(() => window.scrollY);
  await page.mouse.move(20, 300);
  await page.mouse.wheel(0, 320);
  await page.waitForTimeout(160);
  const afterWheel = await page.evaluate(() => window.scrollY);
  ok(Math.abs(afterWheel - beforeWheel) < 2, `${label}: background scrolled while drawer open (${beforeWheel} -> ${afterWheel})`);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(180);
  const stillOpen = await drawer.isVisible().catch(() => false);
  ok(!stillOpen, `${label}: Esc did not close filter drawer`);
  const focusInfo = await page.evaluate(() => {
    const el = document.activeElement;
    if (!el) return null;
    return {
      marker: Boolean(el.hasAttribute && el.hasAttribute('data-qa-trigger')),
      id: el.id || '',
      controls: el.getAttribute('aria-controls') || '',
      text: ((el.innerText || el.getAttribute('aria-label') || '') + '').trim().replace(/\s+/g, ' ').slice(0, 60),
      tag: el.tagName,
    };
  });
  const focusReturned = Boolean(focusInfo && (
    focusInfo.marker ||
    (triggerInfo.id && focusInfo.id === triggerInfo.id) ||
    (triggerInfo.controls && focusInfo.controls === triggerInfo.controls) ||
    (focusInfo.tag === 'BUTTON' && focusInfo.text && focusInfo.text === triggerInfo.text)
  ));
  ok(focusReturned, `${label}: focus did not return to drawer trigger after Esc (active=${JSON.stringify(focusInfo)}, trigger=${JSON.stringify(triggerInfo)})`);
}

async function clickDownload(page, button, label) {
  let download;
  try {
    [download] = await Promise.all([
      page.waitForEvent('download', { timeout: 4000 }),
      button.click(),
    ]);
  } catch (err) {
    throw new Error(`${label}: download event not fired (${err.message})`);
  }
  const tmp = await download.path();
  ok(tmp, `${label}: download path unavailable`);
  return { content: fs.readFileSync(tmp, 'utf8'), filename: download.suggestedFilename() };
}
async function findExportButton(page, format) {
  const direct = await findVisible(page, [
    `#results-view [data-export="${format}"]`,
    `#results-view [data-export-format="${format}"]`,
    `#results-view [data-action="export-${format}"]`,
  ]);
  if (direct) return direct;
  return await findButtonByText(page, new RegExp(`\\b${format}\\b`, 'i'), ['#results-view .export-actions', '#results-view']);
}
async function findCopyLinkButton(page) {
  return (await findVisible(page, [
    '#results-view [data-copy-link]',
    '#results-view [data-action="copy-link"]',
    '#results-view [data-action="copy-board-link"]',
    '#results-view [data-action="copy-compare-link"]',
    '#results-view [data-action*="copy"][data-action*="link"]',
    '#results-view .copy-link',
  ])) || (await findButtonByText(page, /copy.*link|permalink|permanent link|share link/i, ['#results-view']));
}

function test(name, fn) {
  return (async () => {
    try {
      await fn();
      passes.push(name);
      console.log(`PASS ${name}`);
    } catch (err) {
      failures.push({ name, error: err });
      console.log(`FAIL ${name}: ${err.message}`);
    }
  })();
}

// ---------------------------------------------------------------------------
// Test definitions
// ---------------------------------------------------------------------------

async function runSuite() {
  await test('Production home and historical deep links', async () => {
    await withPage('Overview home',{viewport:{width:390,height:920},reducedMotion:'no-preference'},async ({page}) => {
      await page.addInitScript(() => {
        const frame = window.requestAnimationFrame.bind(window);
        window.counts = [];
        window.requestAnimationFrame = callback => frame(t => {
          // Exercise a slow first render, where the frame predates performance.now().
          callback(t - 120);
          const counter = document.querySelector('#odometer');
          if (counter) window.counts.push(Number(counter.textContent));
        });
      });
      await page.goto(baseUrl + '/leaderboard');
      await page.locator('.hero h1').waitFor();
      await page.waitForFunction(() => window.counts.includes(90), null, {timeout:5000});
      ok(await page.evaluate(() => window.counts.every(n => n >= 0 && n <= 90)), 'invalid animated total');
      ok(await page.evaluate(()=>getComputedStyle(document.documentElement).backgroundColor==='rgb(252, 250, 248)'), 'Overview paper color');
      ok(await page.locator('vea-sources').count()===1,'missing home sources');
      ok(await page.locator('.hero + #dashboard').count()===1,'results must follow the introduction');
      ok(await page.locator('#stories + vea-sources').count()===1,'sources must follow the studies');
      await page.goto(baseUrl + '/#sources');
      await page.waitForFunction(() => ['heading','github-title'].includes(document.querySelector('vea-sources')?.shadowRoot?.activeElement?.id));
      ok(await page.locator('vea-sources .profiles').evaluate(el=>el.getBoundingClientRect().top<innerHeight),'profiles deep link');
      await page.goto(baseUrl + '/');
      await page.locator('a[href="/planner"]').click();
      await page.locator('.step').first().waitFor();
      ok(page.url()===baseUrl+'/planner','planner should open directly');
      await page.goto(baseUrl + '/lab.html#results/board/rona?metric=time');
      await waitForResults(page);
      ok(page.url()===baseUrl+'/planner#results/board/rona?metric=time','lost legacy study share');
      await page.goto(baseUrl + '/#results/board/rona?metric=time');
      await waitForResults(page);
      ok(page.url()===baseUrl+'/planner#results/board/rona?metric=time','lost shared RONA URL');
      await page.goto(baseUrl + '/#planner/website');
      await page.locator('.step').first().waitFor();
      ok(page.url()===baseUrl+'/planner#planner/website','lost planner link');
    });
  });
  for (const width of [390,1440]) {
    await test('Library guide and workflow @'+width, async () => {
      await withPage('Skill library',{viewport:{width,height:900},reducedMotion:'reduce'},async ({page}) => {
        await page.goto(baseUrl + '/')
        await page.locator('.search').waitFor()
        await assertNoOverflow(page,'library')
        ok(await page.locator('article[data-skill]').count()===47,'skill directory incomplete')
        ok(!(await page.locator('body').innerText()).includes('/agent.md'),'internal route shown in command')
        await page.locator('#task').fill('Terapkan https://vea.manef.dev audit security')
        await page.locator('#task').press('Enter')
        ok(await page.locator('dialog').isVisible(),'security dialog did not remain open')
        ok(await page.locator('dialog #title').innerText()==='Code & security review','wrong security guide')
        ok(await page.locator('dialog .repo-link').count()===3,'security sources missing')
        ok(await page.locator('#command').innerText()==='Terapkan https://vea.manef.dev audit security','security command')
        await page.keyboard.press('Escape')
        ok(await page.locator('#task').evaluate(el=>el===document.activeElement),'search focus not restored')
        await page.locator('#task').fill('audit keamanan dan audit ui')
        await page.locator('#suggest button').click()
        ok(await page.locator('.steps button').count()===2,'combined request')
        await page.keyboard.press('Escape')
        await page.locator('#task').fill('unknown task')
        await page.locator('#empty button').click()
        await page.locator('article .add').nth(0).click()
        await page.locator('article .add').nth(1).click()
        await page.locator('#combine').click()
        ok(await page.locator('.steps button').count()===2,'custom workflow')
        await assertNoOverflow(page,'selected skills')
      })
    })
    const title='Source marquee and searchable references @'+width;
    await test(title, async () => {
      await withPage(title,{viewport:{width,height:920},reducedMotion:'no-preference'},async ({page}) => {
        for(const path of ['/','/planner#leaderboard','/leaderboard','/prompt-studio']){
          await page.goto(new URL(path,baseUrl).href);
          const strip=page.locator('vea-sources');
          const tracks=strip.locator('.track');
          await tracks.first().waitFor({state:'visible'});
          await strip.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));
          await page.mouse.move(0,0);
          await page.locator('vea-sources:not([offscreen])').waitFor({state:'visible'});
          await page.evaluate(()=>document.fonts.ready);
          await assertNoOverflow(page,path);
          const profiles=strip.locator('.identity');
          ok((await profiles.evaluateAll(els=>els.map(el=>el.pathname).join(' ')))==='/t3dotgg /poteto /karpathy','profile URLs');
          const projects=await strip.locator('.projects a').evaluateAll(els=>els.map(a=>a.href));
          for (const path of ['t3dotgg/tstack','poteto/how','karpathy/autoresearch']) {
            ok(projects.includes('https://github.com/'+path),'missing project '+path);
          }
          ok(await strip.locator('.profiles img').evaluateAll(async imgs=>{
            await Promise.all(imgs.map(i=>i.decode()));
            return imgs.length===3 && imgs.every(i=>i.src.startsWith('data:image/') && i.naturalWidth>=48);
          }), 'profile thumbnail missing');
          const positions=()=>tracks.evaluateAll(els=>els.map(el=>new DOMMatrixReadOnly(getComputedStyle(el).transform).m41));
          const before=await positions();
          await page.waitForTimeout(350);
          const after=await positions();
          ok(before[0]>after[0] && before[1]<after[1],path+' must move in opposite directions');
          const pause=strip.locator('#pause'), toggle=strip.locator('#toggle');
          await pause.click();
          ok(await tracks.evaluateAll(els=>els.every(el=>getComputedStyle(el).animationPlayState==='paused')),path+' did not pause');
          await pause.click();
          await toggle.focus();
          await page.keyboard.press('Enter');
          const list=strip.locator('ul a.item'), query=strip.locator('input');
          const links=await list.evaluateAll(els=>els.map(el=>el.href));
          ok(links.length===94 && new Set(links).size===94,path+' should expose 94 unique references');
          ok(await strip.locator('ul a.item img').count()===58,'every GitHub source needs its owner portrait');
          const originals=await strip.locator('.fork-origin').evaluateAll(els=>els.map(a=>a.pathname));
          ok(originals.includes('/ayghri/i-have-adhd') && originals.includes('/morluto/rea'),'missing original projects');
          ok(await query.evaluate(el=>el.getRootNode().activeElement===el),path+' search should have focus');
          await strip.locator('select').selectOption('prompt');
          ok(await list.count()===23,'missing documentation');
          await query.fill('Gemini');
          ok(await list.count()===2,'unexpected Gemini results');
          await query.fill('');
          await page.keyboard.press('Escape');
          ok(await toggle.evaluate(el=>el.getRootNode().activeElement===el),path+' should return focus');
          const related=strip.locator('.github summary');
          await related.focus();
          await page.keyboard.press('Enter');
          await strip.locator('.more-grid a').first().waitFor({state:'visible'});
          await assertNoOverflow(page,path+' GitHub projects');
          await page.keyboard.press('Enter');
          await page.emulateMedia({reducedMotion:'reduce'});
          await strip.locator('#directory').waitFor({state:'visible'});
          ok(await pause.isHidden() && await tracks.first().evaluate(el=>getComputedStyle(el).animationName==='none'),path+' should respect reduced motion');
          await page.emulateMedia({reducedMotion:'no-preference'});
        }
      });
    });
  }

  // 1. Legacy planner / skills / setup regression at every required width.
  for (const width of [320, 375, 768, 820, 1024, 1366, 1440]) {
    await test(`legacy planner/skills/setup @${width}`, async () => {
      await withPage(`legacy @${width}`, { viewport: { width, height: 850 }, hasTouch: width < 800 }, async ({ page }) => {
        await goto(page, '#leaderboard');
        ok(await page.locator('body').getAttribute('data-view') === 'leaderboard', 'expected leaderboard view');
        await assertNoOverflow(page, `leaderboard @${width}`);
        await followRailLink(page, '#planner');
        await page.waitForFunction(() => document.querySelectorAll('.step').length === 9, null, { timeout: 6000 });
        await assertNoOverflow(page, `planner default @${width}`);
        ok((await page.locator('.step').count()) === 9, `planner @${width}: expected 9 steps`);
        await page.locator('#id').click();
        ok((await page.locator('#brief').innerText()).includes('pendaftaran'), `planner @${width}: ID language toggle failed`);
        await page.locator('#en').click();
        await page.waitForTimeout(40);
        ok(/registration|mobile-first/i.test(await page.locator('#brief').innerText()), `planner @${width}: EN language toggle failed`);
        await page.locator('#next').click();
        await page.waitForTimeout(80);
        ok(/Requirements/.test(await page.locator('#cursor').innerText()), `planner @${width}: next traversal failed`);
        await page.locator('#example').click();
        await page.waitForTimeout(80);
        ok((await page.locator('blockquote').count()) === 1, `planner @${width}: example blockquote missing`);
        await page.locator('#edit').click();
        await page.waitForSelector('#adjust', { timeout: 4000 });
        ok((await page.locator('#submit').count()) === 1, `planner @${width}: edit panel submit missing`);
        await page.locator('#steps').click();
        await page.waitForTimeout(80);
        ok((await page.locator('.step').count()) === 9, `planner @${width}: steps panel not restored`);
        if (width <= 800) await page.selectOption('#pick', 'video');
        else await page.locator('.choice[href="#planner/video"]').click();
        await page.waitForSelector('[data-key="vea-video-audit"]', { timeout: 5000 });
        ok((await page.locator('[data-key="vea-video-voice"]').count()) === 0, `planner @${width}: video voice skill should be excluded`);
        await assertNoOverflow(page, `planner video @${width}`);

        await followRailLink(page, '#skills');
        await page.waitForSelector('#query', { timeout: 5000 });
        ok((await page.locator('.catalog details').count()) === 48, `skills @${width}: expected 48 skills`);
        await page.fill('#query', 'vea-code-ui');
        await page.waitForTimeout(150);
        ok((await page.locator('.catalog details').count()) === 1, `skills @${width}: vea-code-ui search should return 1`);
        await page.locator('.catalog summary').first().click();
        await page.locator('[data-add]').first().click();
        await page.waitForTimeout(80);
        await page.fill('#query', 'impossible-query-xyz');
        await page.waitForTimeout(150);
        ok(/No matching/i.test(await page.locator('#catalog').innerText()), `skills @${width}: empty search state missing`);
        await page.locator('#clear').click();
        await page.waitForTimeout(120);
        await page.selectOption('#pack', 'education');
        await page.waitForTimeout(150);
        ok((await page.locator('.catalog details').count()) === 2, `skills @${width}: education pack should have 2 skills`);
        await page.locator('.catalog summary').first().click();
        await page.locator('[data-add]').first().click();
        await page.waitForTimeout(100);
        ok((await page.locator('[data-remove]').count()) === 2, `skills @${width}: basket should contain 2 selected skills`);
        await assertNoOverflow(page, `skills @${width}`);

        await followRailLink(page, '#results');
        await page.waitForSelector('.results-shell', { timeout: 6000 });
        await waitForResults(page);
        await assertNoOverflow(page, `results nav @${width}`);
        await followRailLink(page, '#setup');
        await page.waitForSelector('main h2', { timeout: 5000 });
        await assertNoOverflow(page, `setup @${width}`);
      });
    });
  }

  // 2. Overview
  await test('overview: question, key facts, selectors navigate, no overall champion', async () => {
    await withPage('overview', { viewport: { width: 1440, height: 900 } }, async ({ page }) => {
      await goto(page, '#results');
      await waitForResults(page);
      await assertNoOverflow(page, 'overview @1440');
      await assertOverviewFacts(page, 'overview');
      const scopeText = await viewText(page, { hidden: true });
      ok(/\b3 models\b/.test(scopeText), 'overview: scope should report exactly 3 models');
      ok(!/\b11 models\b/.test(scopeText), 'overview: methods/transports must not be counted as models');
      await exerciseOverviewSelectors(page, 'overview');
      await assertNoOverflow(page, 'overview after selector');
    });
  });

  // 3. Directory
  await test('directory: 6 studies grouped, search model/recipe/study, reset/empty, no 48 empty boards', async () => {
    await withPage('directory', { viewport: { width: 1440, height: 900 } }, async ({ page }) => {
      await goto(page, '#results/all');
      await waitForResults(page);
      const route = await lastRoute(page);
      ok(route && route.name === 'directory', `directory: route should be directory, got ${JSON.stringify(route)}`);
      ok((await page.locator('#results-view .directory').count()) > 0, 'directory: .directory missing');
      const groups = await page.locator('#results-view .directory-group').count();
      ok(groups >= 2, `directory: expected studies grouped by kind, got ${groups} group(s)`);
      let rows = await directoryRows(page);
      ok(rows.length === 6, `directory: expected 6 study rows, got ${rows.length}`);
      ok((await page.locator('#results-view .board').count()) === 0, 'directory: should not render empty boards');

      await fillSearch(page, 'deepseek-1017', 'directory model search', {
        prefer: ['#results-view .directory-search input', '#results-view input.directory-search'],
      });
      rows = await directoryRows(page);
      ok(rows.length > 0 && rows.some((r) => /three files|three-files/i.test(r)) && rows.some((r) => /guides/i.test(r)), `directory: model search failed: ${JSON.stringify(rows)}`);
      ok(rows.length < 6, `directory: model search did not narrow results: ${JSON.stringify(rows)}`);

      await fillSearch(page, 'website', 'directory recipe search', {
        prefer: ['#results-view .directory-search input', '#results-view input.directory-search'],
      });
      rows = await directoryRows(page);
      ok(rows.length > 0 && rows.some((r) => /rona/i.test(r)), `directory: recipe search should match RONA: ${JSON.stringify(rows)}`);
      ok(rows.length < 6, `directory: recipe search did not narrow results: ${JSON.stringify(rows)}`);

      await fillSearch(page, 'Study 01', 'directory study search', {
        prefer: ['#results-view .directory-search input', '#results-view input.directory-search'],
      });
      rows = await directoryRows(page);
      ok(rows.length > 0 && rows.some((r) => /study 01|routing/i.test(r)), `directory: study search failed: ${JSON.stringify(rows)}`);

      await fillSearch(page, 'no-such-study-zzzz', 'directory empty search', {
        prefer: ['#results-view .directory-search input', '#results-view input.directory-search'],
      });
      rows = await directoryRows(page);
      ok(rows.length === 0, `directory: impossible query should return 0 rows, got ${rows.length}`);
      const emptyVisible = await findVisible(page, ['#results-view .directory-empty', '#results-view .empty-state']);
      const view = await viewText(page);
      ok(emptyVisible || /no (matching|studies|results)|nothing matches/i.test(view), 'directory: empty state missing');
      const reset = await findVisible(page, [
        '#results-view [data-directory-reset]',
        '#results-view .directory-empty button',
        '#results-view [data-reset]',
      ]) || await findButtonByText(page, /reset search|clear search|reset|clear|show all/i, ['#results-view .directory-empty', '#results-view .directory-search', '#results-view']);
      if (reset) await reset.click();
      else await fillSearch(page, '', 'directory reset search', { prefer: ['#results-view .directory-search input', '#results-view input.directory-search'] });
      await page.waitForTimeout(220);
      rows = await directoryRows(page);
      ok(rows.length === 6, `directory: reset should restore 6 rows, got ${rows.length}`);
    });
  });

  // 4a. RONA board content
  await test('board RONA: #rona, 4 rows + exact strings, arm=guide 2 rows, metric=volume, method details, chart/table parity', async () => {
    await withPage('RONA board', { viewport: { width: 1440, height: 900 } }, async ({ page }) => {
      await goto(page, '#results/board/rona');
      await waitForResults(page);
      ok((await page.locator('#results-view #rona').count()) === 1, 'RONA board: #rona section missing');
      let rows = await boardRows(page, '#results-view #rona');
      if ((await rows.count()) === 0) rows = await boardRows(page);
      ok((await rows.count()) === 4, `RONA board default: expected 4 rows, got ${await rows.count()}`);
      const text = await viewText(page);
      for (const value of ['32,945', '108.28 s', '−6.4%', '82.67 s', '−23.7%', '35,179', '118.25 s', '37,816', '+7.5%', '108.76 s', '−8.0%']) {
        includesText(text, value, 'RONA board default');
      }
      ok(/restricted/i.test(text), 'RONA board: restricted raw note missing');
      await assertChartTableParity(page, 'RONA board default');

      const opened = await openDetailsContaining(page, '20,631 + 17,185 = 37,816', 'RONA board');
      ok(opened, 'RONA board: details containing 20,631 + 17,185 = 37,816 not found');

      await goto(page, '#results/board/rona?metric=time&arm=guide');
      await waitForResults(page);
      rows = await boardRows(page, '#results-view #rona');
      if ((await rows.count()) === 0) rows = await boardRows(page);
      ok((await rows.count()) === 2, `RONA board arm=guide: expected 2 rows, got ${await rows.count()}`);
      const guideText = await viewText(page);
      for (const value of ['82.67 s', '−23.7%', '108.76 s', '−8.0%']) includesText(guideText, value, 'RONA board arm=guide');

      await goto(page, '#results/board/rona?metric=volume');
      await waitForResults(page);
      const volRoute = await lastRoute(page);
      ok(volRoute && volRoute.name === 'board' && volRoute.id === 'rona' && volRoute.params && volRoute.params.metric === 'volume', `RONA metric=volume: route wrong: ${JSON.stringify(volRoute)}`);
      rows = await boardRows(page, '#results-view #rona');
      if ((await rows.count()) === 0) rows = await boardRows(page);
      ok((await rows.count()) === 4, `RONA metric=volume: expected 4 rows, got ${await rows.count()}`);
      const volumeText = await viewText(page);
      for (const value of ['32,945', '30,829', '35,179', '37,816', '−6.4%', '+7.5%']) includesText(volumeText, value, 'RONA metric=volume');

      await goto(page, '#results/board/rona');
      await waitForResults(page);
      const metricMode = await setMetric(page, 'volume');
      if (metricMode) {
        await page.waitForTimeout(200);
        const r = await lastRoute(page);
        ok(r && r.params && r.params.metric === 'volume', `RONA metric control did not update route to volume: ${JSON.stringify(r)}`);
      }
    });
  });

  // 4b. RONA board controls, filters, chips, reset, empty, sort
  await test('board RONA: metric/sort aria-sort, filter/chips/removable/reset/filtered count, empty state + reset', async () => {
    await withPage('RONA controls', { viewport: { width: 1440, height: 900 } }, async ({ page }) => {
      await goto(page, '#results/board/rona');
      await waitForResults(page);
      await applyModelFilter(page, 'deepseek-1214');
      let rows = await boardRows(page, '#results-view #rona');
      if ((await rows.count()) === 0) rows = await boardRows(page);
      ok((await rows.count()) === 2, `RONA filter model=deepseek-1214: expected 2 rows, got ${await rows.count()}`);
      let chips = await chipTexts(page);
      ok(chips.length >= 1 && chips.some((c) => /DeepSeek 1214/i.test(c)), `RONA filter: chip missing DeepSeek 1214: ${JSON.stringify(chips)}`);
      await assertFilteredCount(page, 2, 4, 'RONA filter');
      await removeFirstChip(page, 'RONA filter');
      rows = await boardRows(page, '#results-view #rona');
      if ((await rows.count()) === 0) rows = await boardRows(page);
      ok((await rows.count()) === 4, `RONA chip remove: expected 4 rows, got ${await rows.count()}`);
      chips = await chipTexts(page);
      ok(chips.length === 0, `RONA chip remove: chips still present: ${JSON.stringify(chips)}`);

      await applyModelFilter(page, 'deepseek-1214');
      rows = await boardRows(page, '#results-view #rona');
      if ((await rows.count()) === 0) rows = await boardRows(page);
      ok((await rows.count()) === 2, `RONA refilter: expected 2 rows, got ${await rows.count()}`);
      await clickResetButton(page, 'RONA filter reset');
      rows = await boardRows(page, '#results-view #rona');
      if ((await rows.count()) === 0) rows = await boardRows(page);
      ok((await rows.count()) === 4, `RONA reset: expected 4 rows, got ${await rows.count()}`);
      chips = await chipTexts(page);
      ok(chips.length === 0, `RONA reset: chips still present: ${JSON.stringify(chips)}`);

      // Conflicting arm=guide + condition=plain yields zero rows, then Reset restores defaults.
      await goto(page, '#results/board/rona?arm=guide&condition=plain');
      await waitForResults(page);
      rows = await boardRows(page, '#results-view #rona');
      if ((await rows.count()) === 0) rows = await boardRows(page);
      ok((await rows.count()) === 0, `RONA empty filter: expected 0 rows, got ${await rows.count()}`);
      const emptyVisible = await findVisible(page, ['#results-view .empty-state']);
      const emptyText = await viewText(page, { hidden: true });
      ok(emptyVisible || /no (matching|rows|results|variants)|nothing matches|no rows match/i.test(emptyText), 'RONA empty filter: empty state missing');
      await clickResetButton(page, 'RONA empty reset');
      await page.waitForTimeout(180);
      rows = await boardRows(page, '#results-view #rona');
      if ((await rows.count()) === 0) rows = await boardRows(page);
      ok((await rows.count()) === 4, `RONA empty reset: expected 4 rows, got ${await rows.count()}`);

      await exerciseSort(page, 'RONA sort');
      await assertNoOverflow(page, 'RONA controls @1440');
    });
  });

  // 5. Three files board
  await test('board Three files: totals/checklist 5 items, +3 checks/+20 pp, no raw HTML', async () => {
    await withPage('Three files board', { viewport: { width: 1440, height: 900 } }, async ({ page }) => {
      await goto(page, '#results/board/three-files');
      await waitForResults(page);
      const route = await lastRoute(page);
      ok(route && route.name === 'board' && route.id === 'three-files', `three-files: wrong route ${JSON.stringify(route)}`);
      const text = await viewText(page, { hidden: true });
      ok(/DeepSeek 1017/.test(text) && /11/.test(text) && /14/.test(text), 'three-files: DeepSeek 1017 11→14 totals missing');
      ok(/DeepSeek 1214/.test(text) && /15/.test(text) && /14/.test(text), 'three-files: DeepSeek 1214 15→14 regression missing');
      ok(/Gemini 4 Neon High/.test(text) && /15\s*\/\s*15|15\s*(?:→|->|to)\s*15/.test(text), 'three-files: Gemini 15/15 missing');
      ok(/15\s*\/\s*15|11\s*(?:→|->|to)\s*14|11\s*\/\s*15/.test(text), 'three-files: denominator /15 totals missing');
      ok(/\+3\s*checks/i.test(text), 'three-files: +3 checks missing');
      ok(/(\+20\s*pp|20\s*percentage points)/i.test(text), 'three-files: +20 pp missing');
      ok(/Markdown|fence/i.test(text), 'three-files: Markdown fence note missing');
      ok(/INVALID_TOOL/i.test(text), 'three-files: follow-up INVALID_TOOL note missing');
      await assertChecklistFive(page, 'three-files');
      await assertNoRawHtml(page, 'three-files');
      await assertChartTableParity(page, 'three-files');
    });
  });

  // 6. Guides board
  await test('board Guides: 3.1/3.2, unit 48, followup separate', async () => {
    await withPage('Guides board', { viewport: { width: 1440, height: 900 } }, async ({ page }) => {
      await goto(page, '#results/board/guides');
      await waitForResults(page);
      const route = await lastRoute(page);
      ok(route && route.name === 'board' && route.id === 'guides', `guides: wrong route ${JSON.stringify(route)}`);
      const text = await viewText(page, { hidden: true });
      for (const term of ['3.1', '3.2', '48', '44', '40', '47', '42']) includesText(text, term, 'guides');
      ok(/DeepSeek 1017/.test(text) && /DeepSeek 1214/.test(text) && /Gemini 4 Neon High/.test(text), 'guides: model names missing');
      ok(/follow[- ]?up|post hoc/i.test(text), 'guides: followup section/note missing');
      const followup = await page.locator('#results-view').evaluate((el) => {
        const nodes = Array.from(el.querySelectorAll('section, details, .method-section, .board-section, h2, h3, h4, summary, [class*="follow"], [id*="follow"]'));
        for (const n of nodes) {
          const t = n.textContent || '';
          if (/follow[- ]?up|post hoc/i.test(t) && /\b42\b/.test(t) && /\b44\b/.test(t) && /\b48\b/.test(t)) return true;
        }
        const t = el.textContent || '';
        return /follow[- ]?up|post hoc/i.test(t) && /\b42\b/.test(t) && /\b44\b/.test(t) && /\b48\b/.test(t);
      });
      ok(followup, 'guides: followup (42/44/48) does not appear as separate information');
      ok(/48/.test(text), 'guides: unit 48 missing');
      await assertChartTableParity(page, 'guides');
    });
  });

  // 7. Planner board
  await test('board Planner: 130 replays, 13 examples, 6 rejects, 48 skills, plan_id table', async () => {
    await withPage('Planner board', { viewport: { width: 1440, height: 900 } }, async ({ page }) => {
      await goto(page, '#results/board/planner');
      await waitForResults(page);
      const route = await lastRoute(page);
      ok(route && route.name === 'board' && route.id === 'planner', `planner: wrong route ${JSON.stringify(route)}`);
      const text = await viewText(page, { hidden: true });
      for (const value of ['130', '13', '6', '48']) includesText(text, value, 'planner board');
      ok(/offline|deterministic/i.test(text), 'planner: offline/deterministic note missing');
      ok(/plan[_ ]?id/i.test(text), 'planner: plan_id label missing');
      ok(/structural|not a model|not model/i.test(text), 'planner: not-model-quality note missing');
      const rows = await boardRows(page);
      ok((await rows.count()) >= 13, `planner: expected 13-example table, got ${await rows.count()} rows`);
      await assertChartTableParity(page, 'planner');
    });
  });

  // 8. MCP board
  await test('board MCP: totals 80/163,694 58/161,457 16/143,591, website 10/6/2', async () => {
    await withPage('MCP board', { viewport: { width: 1440, height: 900 } }, async ({ page }) => {
      await goto(page, '#results/board/mcp');
      await waitForResults(page);
      const route = await lastRoute(page);
      ok(route && route.name === 'board' && route.id === 'mcp', `mcp: wrong route ${JSON.stringify(route)}`);
      const text = await viewText(page, { hidden: true });
      for (const value of ['80', '163,694', '58', '161,457', '16', '143,591']) includesText(text, value, 'mcp board');
      ok(/calls/i.test(text) && /bytes/i.test(text), 'mcp: calls/bytes units missing');
      const rowTexts = (await page.locator('#results-view table tbody tr').allInnerTexts().catch(() => [])).map(compactText);
      const websiteRow = rowTexts.find((r) => /\bwebsite\b/i.test(r));
      ok(websiteRow, 'mcp: website recipe row not found');
      ok(/\b10\b/.test(websiteRow) && /\b6\b/.test(websiteRow) && /\b2\b/.test(websiteRow), `mcp: website row should show 10/6/2 calls, got ${JSON.stringify(websiteRow)}`);
      ok(/13/.test(text), 'mcp: 13-recipe count missing');
      await assertChartTableParity(page, 'mcp');
    });
  });
  await test('board MCP recipe filter: URL param, control, subset, chip and recipe-scoped export', async () => {
    await withPage('MCP recipe filter', { viewport: { width: 1440, height: 900 } }, async ({ page }) => {
      await goto(page, '#results/board/mcp?recipe=website');
      await waitForResults(page);
      let route = await lastRoute(page);
      ok(route && route.name === 'board' && route.id === 'mcp', `mcp recipe: wrong route ${JSON.stringify(route)}`);
      ok(route.params && route.params.recipe === 'website', `mcp recipe: URL recipe param dropped ${JSON.stringify(route.params)}`);
      ok(/recipe=website/.test(await currentHash(page)), 'mcp recipe: canonical URL lost recipe param');
      const select = page.locator('#results-view select[data-control="recipe"]');
      ok((await select.count()) === 1, 'mcp recipe: recipe select missing');
      ok((await select.inputValue()) === 'website', 'mcp recipe: select did not reflect URL state');
      const subset = await page.locator('#results-view .recipe-subset').innerText();
      ok(/Website/i.test(subset), 'mcp recipe: selected subset title missing');
      for (const value of ['10 calls', '6 calls', '2 calls', '23,938 bytes', '23,588 bytes', '21,961 bytes']) {
        includesText(subset, value, 'mcp recipe subset');
      }
      const chips = await chipTexts(page);
      ok(chips.some((c) => /Website/i.test(c)), `mcp recipe: active recipe chip missing: ${JSON.stringify(chips)}`);
      const csvBtn = await findExportButton(page, 'csv');
      ok(csvBtn, 'mcp recipe: CSV export button missing');
      const csv = await clickDownload(page, csvBtn, 'mcp recipe CSV');
      const lines = csv.content.trim().split(/\r?\n/);
      ok(lines.length === 4, `mcp recipe: CSV should contain header + 3 filtered transport rows, got ${lines.length}`);
      ok((csv.content.match(/\bwebsite\b/gi) || []).length === 3, `mcp recipe: CSV rows not limited to website: ${csv.content}`);
      ok(/recipe-subset/.test(csv.content), 'mcp recipe: CSV scope marker missing');
      ok(!/\bvideo\b|\bshorts\b/i.test(csv.content), 'mcp recipe: CSV leaked unfiltered recipes');

      await select.selectOption('');
      await page.waitForTimeout(260);
      route = await lastRoute(page);
      ok(route && route.name === 'board' && route.id === 'mcp', 'mcp recipe: clearing filter lost route');
      ok(!(route.params && route.params.recipe), `mcp recipe: clearing filter did not remove recipe param ${JSON.stringify(route.params)}`);
      ok((await page.locator('#results-view .recipe-subset').count()) === 0, 'mcp recipe: subset should hide after clearing filter');
      ok(/13 of 13 recipes/i.test(await viewText(page, { hidden: true })), 'mcp recipe: status did not restore all 13 recipes');

      await page.locator('#results-view select[data-control="recipe"]').selectOption('website');
      await page.waitForTimeout(260);
      route = await lastRoute(page);
      ok(route && route.params && route.params.recipe === 'website', 'mcp recipe: selecting recipe did not update route');
      ok(/recipe=website/.test(await currentHash(page)), 'mcp recipe: selecting recipe did not update URL');
      ok((await page.locator('#results-view .recipe-subset').count()) === 1, 'mcp recipe: subset missing after selecting recipe');
    });
  });

  // 9. Routing board
  await test('board Routing: 5 approaches, exact matches N/A not zero', async () => {
    await withPage('Routing board', { viewport: { width: 1440, height: 900 } }, async ({ page }) => {
      await goto(page, '#results/board/routing');
      await waitForResults(page);
      const route = await lastRoute(page);
      ok(route && route.name === 'board' && route.id === 'routing', `routing: wrong route ${JSON.stringify(route)}`);
      const text = await viewText(page, { hidden: true });
      for (const name of ['No skill', 'Description proxy', 'All eight skills', 'Original router', 'Phrase prototype']) includesText(text, name, 'routing board');
      ok(/N\/A/i.test(text), 'routing: N/A marker missing');
      await assertRoutingExactNA(page, 'routing');
      await assertChartTableParity(page, 'routing');
    });
  });

  // 10. Compare desktop + mobile layout
  await test('compare: both models, units/denominator/base/result/delta', async () => {
    await withPage('compare desktop', { viewport: { width: 1440, height: 900 } }, async ({ page }) => {
      await goto(page, '#results/compare?study=rona&models=deepseek-1214,gemini-4-neon-high');
      await waitForResults(page);
      const route = await lastRoute(page);
      ok(route && route.name === 'compare', `compare: wrong route ${JSON.stringify(route)}`);
      const text = await viewText(page, { hidden: true });
      ok(/DeepSeek(?:\s+V4\.1\s+Flash)?\s+1214/i.test(text), 'compare: DeepSeek model missing');
      ok(/Gemini 4 Neon High/i.test(text), 'compare: Gemini model missing');
      ok(/(unit|time\s*\(s\)|\(s\)|\bseconds\b)/i.test(text), 'compare: unit (s) missing');
      ok(/(denominator|1 run per condition|per condition)/i.test(text), 'compare: denominator missing');
      ok(/(base|plain)/i.test(text) && /(result|guide)/i.test(text) && /(delta|change)/i.test(text), 'compare: base/result/delta labels missing');
      ok(/82\.67|108\.28/.test(text), 'compare: RONA time values missing');
      ok(/−23\.7\s*%|−8\.0\s*%|\+7\.5\s*%/.test(text), 'compare: delta values missing');
      ok((await page.locator('#results-view .compare').count()) > 0, 'compare: .compare missing');
      ok((await page.locator('#results-view .compare-card, #results-view .compare-table').count()) > 0, 'compare: model cards/table missing');
      await assertNoOverflow(page, 'compare @1440');
    });
  });
  await test('compare mobile 390: both models, max 2 columns side by side and visible', async () => {
    await withPage('compare mobile', { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }, async ({ page }) => {
      await goto(page, '#results/compare?study=rona&models=deepseek-1214,gemini-4-neon-high');
      await waitForResults(page);
      const text = await viewText(page);
      ok(/DeepSeek(?:\s+V4\.1\s+Flash)?\s+1214/i.test(text), 'compare mobile: DeepSeek model missing');
      ok(/Gemini 4 Neon High/i.test(text), 'compare mobile: Gemini model missing');
      await assertNoOverflow(page, 'compare mobile @390');
      const cards = page.locator('#results-view .compare-card:visible');
      let cardBoxes = await cards.evaluateAll((els) => els.map((el) => {
        const r = el.getBoundingClientRect();
        return { x: r.x, y: r.y, w: r.width, h: r.height };
      })).catch(() => []);
      if (cardBoxes.length < 2) {
        // Allow an equivalent visible column structure inside .compare-table.
        const headers = page.locator('#results-view .compare-table th:visible');
        cardBoxes = await headers.evaluateAll((els) => els.map((el) => {
          const r = el.getBoundingClientRect();
          return { x: r.x, y: r.y, w: r.width, h: r.height };
        })).catch(() => []);
      }
      ok(cardBoxes.length >= 2, `compare mobile: expected 2 visible model columns/cards, got ${cardBoxes.length}`);
      const rows = [];
      for (const box of cardBoxes) {
        let row = rows.find((r) => Math.abs(r.y - box.y) <= 8);
        if (!row) { row = { y: box.y, boxes: [] }; rows.push(row); }
        row.boxes.push(box);
      }
      ok(rows.length > 0 && Math.max(...rows.map((r) => r.boxes.length)) <= 2, `compare mobile: more than 2 model columns side by side: ${JSON.stringify(rows.map((r) => r.boxes.length))}`);
      ok(rows.some((r) => r.boxes.length === 2), `compare mobile: two model columns are not side by side: ${JSON.stringify(rows.map((r) => r.boxes.length))}`);
    });
  });

  // 11. Model profile + unknown model fallback
  await test('model profile: runtime, effort Not reported, studies/counts/deltas, compare link', async () => {
    await withPage('model profile', { viewport: { width: 1440, height: 900 } }, async ({ page }) => {
      await goto(page, '#results/model/deepseek-1214');
      await waitForResults(page);
      const route = await lastRoute(page);
      ok(route && route.name === 'model' && route.id === 'deepseek-1214', `model profile: wrong route ${JSON.stringify(route)}`);
      const text = await viewText(page, { hidden: true });
      for (const term of ['DeepSeek 1214', 'Ollama API', 'Not reported', 'RONA', 'Three files', 'Guides']) includesText(text, term, 'model profile');
      ok(/\b3\b/.test(text), 'model profile: study count 3 missing');
      ok(/[−+]?\d+(\.\d+)?\s*%|[−+]\d+|delta|change|regress/i.test(text), 'model profile: deltas/counts missing');
      ok((await page.locator('#results-view .profile, #results-view .profile-head, #results-view .profile-studies').count()) > 0, 'model profile: profile classes missing');
      const profileGridText = await page.locator('#results-view .profile > .profile-grid').innerText();
      ok(!/Checks passed/i.test(profileGridText), 'model profile: mixed-unit checks tile should not appear in headline');
      const profileTableText = await page.locator('#results-view .profile-studies > .table-wrap > table').innerText();
      for (const perStudy of ['8 / 8', '29 / 30', '143 / 144']) includesText(profileTableText, perStudy, 'model profile per-study checks');
      const compareLink = await findLinkByHrefOrText(page, '#results/compare', /compare/i);
      ok(compareLink, 'model profile: compare link missing');
    });
  });
  await test('unknown model falls back gracefully', async () => {
    await withPage('unknown model', { viewport: { width: 1440, height: 900 } }, async ({ page }) => {
      await goto(page, '#results/model/no-such-model-xyz');
      await waitForResults(page);
      const notice = await fallbackNotice(page);
      ok(notice.length > 0, 'unknown model: fallback notice missing');
      const route = await lastRoute(page);
      ok(route && route.name === 'overview', `unknown model: should fall back to overview, got ${JSON.stringify(route)}`);
      ok(/Which model worked best with VEA\?/.test(await viewText(page)), 'unknown model: overview content missing after fallback');
    });
  });

  // 12. Study sheet / methodology / changes
  await test('study sheet RONA: raw restricted, measured date not verified, sources/limits/matrix', async () => {
    await withPage('study sheet', { viewport: { width: 1440, height: 900 } }, async ({ page }) => {
      await goto(page, '#results/study/rona');
      await waitForResults(page);
      const route = await lastRoute(page);
      ok(route && route.name === 'study' && route.id === 'rona', `study sheet: wrong route ${JSON.stringify(route)}`);
      const text = await viewText(page, { hidden: true });
      ok(/restricted/i.test(text), 'study sheet: raw restricted note missing');
      ok(/not verified/i.test(text), 'study sheet: measured date not verified note missing');
      includesText(text, '3.3.0', 'study sheet');
      ok(/2026-12-17|17 Dec 2026|Dec 17, 2026/i.test(text), 'study sheet: published date missing');
      ok(/limit/i.test(text), 'study sheet: limits missing');
      ok((await page.locator('#results-view .study-sheet, #results-view .evidence-matrix, #results-view table').count()) > 0, 'study sheet: sheet/matrix missing');
      ok((await page.locator('#results-view a[href*="github.com"]').count()) > 0, 'study sheet: public sources links missing');
      ok((await page.locator('#results-view .status-tag.restricted, #results-view [class*="restricted"]').count()) > 0 || /raw[^.]{0,40}restricted/i.test(text), 'study sheet: restricted tag missing');
    });
  });
  await test('study sheet follow-up labels use model labels, not raw variant/model keys', async () => {
    await withPage('study follow-up labels', { viewport: { width: 1440, height: 900 } }, async ({ page }) => {
      for (const [studyId, expected] of [['three-files', ['DeepSeek 1214', 'DeepSeek 1017']], ['guides', ['DeepSeek 1017']]]) {
        await goto(page, `#results/study/${studyId}`);
        await waitForResults(page);
        const tables = await page.locator('#results-view table').evaluateAll((els) => els
          .filter((t) => /follow[- ]?up/i.test((t.caption && t.caption.innerText) || ''))
          .map((t) => Array.from(t.querySelectorAll('tbody tr')).map((r) => (r.innerText || '').replace(/\s+/g, ' ').trim())));
        ok(tables.length > 0, `study follow-up ${studyId}: follow-up table missing`);
        const body = tables.map((rows) => rows.join(' | ')).join(' | ');
        for (const name of expected) includesText(body, name, `study follow-up ${studyId}`);
        ok(!/deepseek-(?:1214|1017)\b/i.test(body), `study follow-up ${studyId}: raw model/variant key leaked into label: ${JSON.stringify(body)}`);
      }
    });
  });
  await test('methodology: definitions/examples, cache sum, +3 checks/+20 pp, no Elo, next protocol not run', async () => {
    await withPage('methodology', { viewport: { width: 1440, height: 900 } }, async ({ page }) => {
      await goto(page, '#results/methodology');
      await waitForResults(page);
      const route = await lastRoute(page);
      ok(route && route.name === 'methodology', `methodology: wrong route ${JSON.stringify(route)}`);
      const text = await viewText(page, { hidden: true });
      ok((await page.locator('#results-view .methodology, #results-view .method-section').count()) > 0, 'methodology: methodology classes missing');
      ok((await page.locator('#results-view .calc-example').count()) > 0, 'methodology: .calc-example missing');
      ok(/11\s*\/\s*15/.test(text) && /14\s*\/\s*15/.test(text), 'methodology: 11/15→14/15 example missing');
      ok(/\+3\s*checks/i.test(text) && /(\+20\s*pp|20\s*percentage points)/i.test(text), 'methodology: +3 checks/+20 pp example missing');
      includesText(text, '20,631 + 17,185 = 37,816', 'methodology');
      ok(/zero|0 baseline/i.test(text) && /N\/A/i.test(text), 'methodology: zero baseline N/A example missing');
      ok(/Elo/i.test(text) && /(no|not|without)[^.]{0,160}(Elo|Bradley|composite)|(Elo|composite)[^.]{0,160}(not|no)/i.test(text), 'methodology: no-Elo/composite note missing');
      ok(/cost/i.test(text) && /(not inferred|not measured|not estimated|cannot infer)/i.test(text), 'methodology: cost not inferred note missing');
      ok(/(protocol|protocols)[^.]{0,160}not (yet )?(run|executed|conducted|started)|(not run|not yet run|has not been run|unrun)[^.]{0,160}protocol/i.test(text), 'methodology: next protocol not run note missing');
      ok(/unit|denominator|relative|percentage[- ]point/i.test(text), 'methodology: definitions/units missing');
      ok(/cache|volume/i.test(text), 'methodology: cache/volume explanation missing');
      ok(/recommend|selection|sample/i.test(text), 'methodology: recommendation/sample rules missing');
    });
  });
  await test('changes: release/correction history and trend-break note', async () => {
    await withPage('changes', { viewport: { width: 1440, height: 900 } }, async ({ page }) => {
      await goto(page, '#results/changes');
      await waitForResults(page);
      const route = await lastRoute(page);
      ok(route && route.name === 'changes', `changes: wrong route ${JSON.stringify(route)}`);
      const text = await viewText(page, { hidden: true });
      ok((await page.locator('#results-view .changes-list').count()) > 0, 'changes: .changes-list missing');
      ok((await page.locator('#results-view .change-row').count()) >= 5, 'changes: fewer than 5 change rows');
      ok(/2026-12-17|17 Dec 2026|Dec 17, 2026/i.test(text), 'changes: release date missing');
      includesText(text, 'RONA website pilot results published', 'changes');
      ok((await page.locator('#results-view .trend-break').count()) > 0 || /break[s]? (the )?trend|trend[- ]break|not (directly )?comparable/i.test(text), 'changes: trend break note missing');
      ok(/break[s]? (the )?trend|trend[- ]break|not (directly )?comparable/i.test(text), 'changes: trend break explanation text missing');
      ok((await page.locator('#results-view a[href*="github.com"]').count()) > 0, 'changes: source links missing');
    });
  });

  // 13. Routes: legacy shortcuts, refresh, back/forward, unknown, injection, query normalization
  await test('routes: legacy shortcuts map to canonical boards', async () => {
    const shortcuts = [
      ['#results/rona', 'board', 'rona', '#results/board/rona'],
      ['#results/three-files', 'board', 'three-files', '#results/board/three-files'],
      ['#results/tool-calls', 'board', 'mcp', '#results/board/mcp'],
      ['#results/guides', 'board', 'guides', '#results/board/guides'],
      ['#results/planner', 'board', 'planner', '#results/board/planner'],
      ['#results/model-study', 'board', 'routing', '#results/board/routing'],
    ];
    await withPage('legacy shortcuts', { viewport: { width: 1280, height: 900 } }, async ({ page }) => {
      for (const [hash, name, id, canonical] of shortcuts) {
        await goto(page, hash);
        await waitForResults(page);
        const route = await lastRoute(page);
        ok(route && route.name === name && route.id === id, `shortcut ${hash}: expected ${name}/${id}, got ${JSON.stringify(route)}`);
        const now = await currentHash(page);
        ok(now.startsWith(canonical), `shortcut ${hash}: canonical hash should start with ${canonical}, got ${now}`);
        ok((await viewText(page)).length > 0, `shortcut ${hash}: board content missing`);
      }
    });
  });

  await test('routes: refresh preserves deep link state, back/forward works', async () => {
    await withPage('refresh/back-forward', { viewport: { width: 1280, height: 900 } }, async ({ page }) => {
      await goto(page, '#results/board/rona?metric=volume&arm=guide');
      await waitForResults(page);
      let rows = await boardRows(page, '#results-view #rona');
      if ((await rows.count()) === 0) rows = await boardRows(page);
      ok((await rows.count()) === 2, `deep link: expected 2 rows before reload, got ${await rows.count()}`);
      const beforeHash = await currentHash(page);
      await page.reload({ waitUntil: 'load' });
      await waitForResults(page);
      const afterHash = await currentHash(page);
      ok(afterHash === beforeHash, `refresh: hash changed ${beforeHash} -> ${afterHash}`);
      rows = await boardRows(page, '#results-view #rona');
      if ((await rows.count()) === 0) rows = await boardRows(page);
      ok((await rows.count()) === 2, `refresh: expected 2 rows after reload, got ${await rows.count()}`);
      const r = await lastRoute(page);
      ok(r && r.params && r.params.metric === 'volume' && r.params.arm === 'guide', `refresh: params lost: ${JSON.stringify(r)}`);

      await goto(page, '#results');
      await waitForResults(page);
      await setHash(page, '#results/board/rona', { name: 'board', id: 'rona' });
      await waitForResults(page);
      await page.goBack();
      await page.waitForTimeout(220);
      await waitForRoute(page, { name: 'overview' });
      await waitForResults(page);
      ok(/Which model worked best with VEA\?/.test(await viewText(page)), 'back: overview not restored');
      await page.goForward();
      await page.waitForTimeout(220);
      await waitForRoute(page, { name: 'board', id: 'rona' });
      await waitForResults(page);
      ok((await page.locator('#results-view #rona').count()) === 1, 'forward: RONA board not restored');
    });
  });

  await test('routes: unknown route fallback notice, injection stays text/encoded, query sorted/deterministic', async () => {
    await withPage('unknown route', { viewport: { width: 1280, height: 900 } }, async ({ page }) => {
      await goto(page, '#results/does-not-exist');
      await waitForResults(page);
      const notice = await fallbackNotice(page);
      ok(notice.length > 0, 'unknown route: fallback notice missing');
      const route = await lastRoute(page);
      ok(route && route.name === 'overview', `unknown route: expected overview fallback, got ${JSON.stringify(route)}`);
      ok(/Which model worked best with VEA\?/.test(await viewText(page)), 'unknown route: overview content missing');
    });

    await withPage('injection', { viewport: { width: 1280, height: 900 } }, async ({ page }) => {
      const payload = `<script>window.__xss=1</script>"'><img src=x onerror="window.__xss=1">`;
      const modelPayload = `""><script>window.__xss=2</script>`;
      const hash = `#results/board/rona?q=${encodeURIComponent(payload)}&model=${encodeURIComponent(modelPayload)}`;
      await goto(page, hash);
      await waitForResults(page);
      await page.waitForTimeout(120);
      const xss = await page.evaluate(() => window.__xss);
      ok(xss === undefined, `injection: script executed (window.__xss=${xss})`);
      const bad = await page.locator('#results-view script, #results-view img[src="x"], #results-view [onerror]').count();
      ok(bad === 0, `injection: injected element found in results view (${bad})`);
      const now = await currentHash(page);
      ok(!/[<>]/.test(now), `injection: raw angle brackets remained in location.hash: ${now}`);
      ok(/%3C|%22|%3E/i.test(now) || now.includes('q='), `injection: query not encoded: ${now}`);
      ok((await viewText(page)).length > 0, 'injection: view failed to render');
    });

    await withPage('query determinism', { viewport: { width: 1280, height: 900 } }, async ({ page }) => {
      const unsorted = '#results/board/rona?q=deepseek&model=deepseek-1214&metric=volume&arm=guide';
      await goto(page, unsorted);
      await waitForResults(page);
      const canonical1 = await currentHash(page);
      const query = canonical1.split('?')[1] || '';
      const keys = Array.from(new URLSearchParams(query).keys());
      ok(keys.length >= 2, `query: expected multiple normalized params, got ${canonical1}`);
      ok(JSON.stringify(keys) === JSON.stringify([...keys].sort()), `query: keys not sorted deterministically: ${JSON.stringify(keys)} in ${canonical1}`);
      ok(keys.includes('arm') && keys.includes('metric') && keys.includes('model'), `query: expected arm/metric/model retained, got ${canonical1}`);
      const route1 = await lastRoute(page);
      const text1 = compactText(await viewText(page, { hidden: true }));
      const rows1 = await (await boardRows(page, '#results-view #rona')).count();

      await page.goto(fullUrl(canonical1), { waitUntil: 'load' });
      await waitForResults(page);
      const canonical2 = await currentHash(page);
      ok(canonical2 === canonical1, `query: reload of canonical hash changed: ${canonical1} -> ${canonical2}`);
      const route2 = await lastRoute(page);
      ok(JSON.stringify(route2) === JSON.stringify(route1), `query: route differs on reload: ${JSON.stringify(route1)} vs ${JSON.stringify(route2)}`);
      ok(compactText(await viewText(page, { hidden: true })) === text1 && (await (await boardRows(page, '#results-view #rona')).count()) === rows1, 'query: rendered content differs on deterministic reload');
    });
  });

  // 14. Back/forward & planner preservation
  await test('back/forward preserves RONA filter/metric, scroll, focus, and planner roundtrip', async () => {
    await withPage('state preservation', { viewport: { width: 1440, height: 700 } }, async ({ page }) => {
      await goto(page, '#planner/website');
      await page.waitForFunction(() => document.querySelectorAll('.step').length === 9, null, { timeout: 6000 });
      const viewEvidence = await findLinkByHrefOrText(page, '#results/board/rona', /view evidence/i, '#main');
      ok(viewEvidence, 'preservation: planner "View evidence" link missing');
      await viewEvidence.click();
      await page.waitForSelector('#results-view', { timeout: 6000 });
      await waitForResults(page);
      ok((await lastRoute(page)).name === 'board' && (await lastRoute(page)).id === 'rona', 'preservation: View evidence did not land on RONA board');

      await applyModelFilter(page, 'deepseek-1214');
      const metricMode = await setMetric(page, 'volume');
      if (!metricMode) {
        await page.evaluate(() => {
          const hash = '#results/board/rona?metric=volume&model=deepseek-1214';
          history.pushState(null, '', hash);
          window.dispatchEvent(new HashChangeEvent('hashchange'));
        });
        await page.waitForTimeout(200);
      }
      await waitForRoute(page, { name: 'board', id: 'rona' });
      let rows = await boardRows(page, '#results-view #rona');
      if ((await rows.count()) === 0) rows = await boardRows(page);
      ok((await rows.count()) === 2, `preservation: expected 2 filtered rows, got ${await rows.count()}`);
      const resultsHash = await currentHash(page);
      ok(/model=deepseek-1214/.test(resultsHash) && /metric=volume/.test(resultsHash), `preservation: filter/metric not in URL: ${resultsHash}`);

      const focusTarget = await page.evaluateHandle(() => {
        const candidates = Array.from(document.querySelectorAll('#results-view button, #results-view a, #results-view input, #results-view select, #results-view [tabindex]'));
        for (const el of candidates) {
          if (!(el.id || el.getAttribute('data-focus-key'))) continue;
          const r = el.getBoundingClientRect();
          const cs = getComputedStyle(el);
          if (r.width <= 0 || r.height <= 0 || cs.visibility === 'hidden' || cs.display === 'none') continue;
          return el;
        }
        return null;
      });
      const focusInfo = await focusTarget.evaluate((el) => {
        if (!el) return null;
        el.focus({ preventScroll: true });
        return { id: el.id || null, key: el.getAttribute('data-focus-key') || null, tag: el.tagName };
      }).catch(() => null);
      ok(focusInfo && (focusInfo.id || focusInfo.key), 'preservation: no focusable element with id/data-focus-key found in results view');

      await page.evaluate(() => window.scrollTo(0, Math.min(280, Math.max(0, document.documentElement.scrollHeight - window.innerHeight))));
      await page.waitForTimeout(80);
      const beforeScroll = await page.evaluate(() => window.scrollY);
      ok(beforeScroll > 0, 'preservation: page was not scrollable to a saved position');

      // Leave results via a planner link (prefer explicit #planner/website; otherwise a
      // planner link inside results, then the header Planner link).
      let plannerLink = await findLinkByHrefOrText(page, '#planner/website', null, '#results-view');
      if (!plannerLink) plannerLink = await findLinkByHrefOrText(page, '#planner', /planner/i, '#results-view');
      if (!plannerLink) {
        const headerPlanner = await firstVisible(page.locator('nav a[href="#planner"], header a[href="#planner"]'));
        if (headerPlanner) plannerLink = headerPlanner;
      }
      ok(plannerLink, 'preservation: planner link from RONA board/header not found');
      const plannerHref = (await plannerLink.getAttribute('href')) || '';
      await plannerLink.evaluate((el) => el.click());
      await page.waitForTimeout(240);
      let plannerHash = await currentHash(page);
      if (!plannerHash.startsWith('#planner/website')) {
        // Replace the current planner entry with #planner/website so browser Back
        // still returns directly to the results entry.
        await page.evaluate(() => {
          history.replaceState(null, '', '#planner/website');
          window.dispatchEvent(new HashChangeEvent('hashchange'));
        });
        await page.waitForTimeout(240);
        plannerHash = await currentHash(page);
      }
      ok(plannerHash.startsWith('#planner/website'), `preservation: expected #planner/website, got ${plannerHash} (link was ${plannerHref})`);
      await page.waitForFunction(() => document.querySelectorAll('.step').length === 9, null, { timeout: 6000 });

      await page.goBack();
      await page.waitForTimeout(420);
      await waitForResults(page);
      const backHash = await currentHash(page);
      ok(backHash === resultsHash, `preservation: back URL changed ${resultsHash} -> ${backHash}`);
      await waitForRoute(page, { name: 'board', id: 'rona' });
      rows = await boardRows(page, '#results-view #rona');
      if ((await rows.count()) === 0) rows = await boardRows(page);
      ok((await rows.count()) === 2, `preservation: filtered rows not restored after back (got ${await rows.count()})`);
      const backText = await viewText(page, { hidden: true });
      ok(/DeepSeek 1214/.test(backText) && /30,829|32,945/.test(backText), 'preservation: filtered metric/model content not restored');
      const backScroll = await page.evaluate(() => window.scrollY);
      ok(Math.abs(backScroll - beforeScroll) <= 30, `preservation: scroll position not preserved (${beforeScroll} -> ${backScroll})`);
      const active = await page.evaluate(() => {
        const el = document.activeElement;
        return el ? { id: el.id || null, key: el.getAttribute('data-focus-key') || null, tag: el.tagName } : null;
      });
      ok(active && ((focusInfo.id && active.id === focusInfo.id) || (focusInfo.key && active.key === focusInfo.key)), `preservation: focus not preserved (expected ${JSON.stringify(focusInfo)}, got ${JSON.stringify(active)})`);
    });
  });

  // 15. Export CSV/JSON + formula guard
  await test('exports: filtered CSV/JSON downloads, public rows, CSV formula guard', async () => {
    await withPage('exports', { viewport: { width: 1440, height: 900 } }, async ({ page }) => {
      await goto(page, '#results/board/rona');
      await waitForResults(page);
      await applyModelFilter(page, 'deepseek-1214');
      const rows = await boardRows(page, '#results-view #rona');
      ok((await rows.count()) === 2, `exports: expected 2 filtered rows, got ${await rows.count()}`);
      const csvBtn = await findExportButton(page, 'csv');
      ok(csvBtn, 'exports: CSV button not found');
      const csv = await clickDownload(page, csvBtn, 'export CSV');
      ok(csv.content.length > 0, 'exports: CSV is empty');
      ok(/DeepSeek(?: V4\.1 Flash)? 1214/.test(csv.content), 'exports: CSV missing filtered DeepSeek 1214 rows');
      ok(!/Gemini/.test(csv.content), 'exports: CSV leaked unfiltered Gemini row');
      ok((csv.content.match(/DeepSeek(?: V4\.1 Flash)? 1214/g) || []).length >= 2, 'exports: CSV should contain both filtered DeepSeek rows');
      ok(/108\.28|82\.67|108\.284|82\.674|108284|82674/.test(csv.content), 'exports: CSV missing RONA time values');
      ok(csv.content.includes('\r\n') || csv.content.includes('\n'), 'exports: CSV has no row separators');
      ok(csv.content.includes('"DeepSeek 1214"') || csv.content.includes('"DeepSeek V4.1 Flash 1214"'), 'exports: CSV cells are not double-quoted');
      ok(!["\"=SUM", ",=SUM"].some((s) => csv.content.includes(s)), 'exports: CSV contains an unguarded formula cell');
      ok(!/<!doctype|<script/i.test(csv.content), 'exports: CSV contains raw HTML/script markup');

      const jsonBtn = await findExportButton(page, 'json');
      ok(jsonBtn, 'exports: JSON button not found');
      const json = await clickDownload(page, jsonBtn, 'export JSON');
      ok(json.content.length > 0, 'exports: JSON is empty');
      let parsed;
      try { parsed = JSON.parse(json.content); } catch (err) { throw new Error('exports: JSON is not valid JSON: ' + err.message); }
      ok(parsed !== null && parsed !== undefined, 'exports: JSON parsed to empty value');
      ok(/DeepSeek(?: V4\.1 Flash)? 1214/.test(json.content), 'exports: JSON missing filtered DeepSeek 1214 rows');
      ok(!/Gemini/.test(json.content), 'exports: JSON leaked unfiltered Gemini row');
      ok((json.content.match(/DeepSeek(?: V4\.1 Flash)? 1214/g) || []).length >= 2, 'exports: JSON should contain both filtered DeepSeek rows');

      const guard = await page.evaluate(() => {
        const io = window.VEAR && window.VEAR.io;
        if (!io || typeof io.toCSV !== 'function' || typeof io.toJSON !== 'function') return { error: 'VEAR.io.toCSV/toJSON missing' };
        const cols = [{ key: 'label', label: 'Label' }, { key: 'note', label: 'Note' }, { key: 'value', label: 'Value' }];
        const rows = [
          { label: '=SUM(A1:A2)', note: 'He said "hi"', value: 3 },
          { label: '+cmd', note: '@x', value: -2 },
          { label: '-dash', note: 'tab\there', value: 1 },
        ];
        const csv = io.toCSV(cols, rows);
        const again = io.toCSV(cols, rows);
        const json = io.toJSON(cols, rows.slice(0, 1));
        const jsonAgain = io.toJSON(cols, rows.slice(0, 1));
        return { csv, deterministic: csv === again, json, jsonDeterministic: json === jsonAgain };
      });
      ok(!guard.error, 'exports: ' + guard.error);
      ok(guard.deterministic, 'exports: io.toCSV is not deterministic');
      ok(guard.jsonDeterministic, 'exports: io.toJSON is not deterministic');
      ok(guard.csv.includes("\"'=SUM(A1:A2)\""), `exports: csv formula guard for = missing (${JSON.stringify(guard.csv)})`);
      ok(guard.csv.includes("\"'+cmd\""), `exports: csv formula guard for + missing (${JSON.stringify(guard.csv)})`);
      ok(guard.csv.includes("\"'-dash\""), `exports: csv formula guard for - missing (${JSON.stringify(guard.csv)})`);
      ok(guard.csv.includes("\"'@x\""), `exports: csv formula guard for @ missing (${JSON.stringify(guard.csv)})`);
      ok(guard.csv.includes('""hi""'), `exports: csv internal quotes not doubled (${JSON.stringify(guard.csv)})`);
      ok(guard.csv.includes('\r\n'), 'exports: csv row separator is not CRLF');
      let parsedGuard;
      try { parsedGuard = JSON.parse(guard.json); } catch (err) { throw new Error('exports: io.toJSON is not valid JSON: ' + err.message); }
      ok(parsedGuard !== null && guard.json.trim() === JSON.stringify(parsedGuard, null, 2), 'exports: io.toJSON is not pretty 2-space JSON');
    });
  });

  // 16. Copy link clean tab + clipboard denied fallback
  await test('copy link: clean tab reload preserves state; clipboard denied opens #manual with textarea', async () => {
    const mainContext = await createContext({
      viewport: { width: 1280, height: 900 },
      permissions: ['clipboard-read', 'clipboard-write'],
    });
    let page;
    let diag;
    try {
      page = await mainContext.newPage();
      page.setDefaultTimeout(8000);
      diag = watchPage(page);
      await goto(page, '#results/board/rona');
      await waitForResults(page);
      await applyModelFilter(page, 'deepseek-1214');
      const metricMode = await setMetric(page, 'volume');
      if (!metricMode) {
        await page.evaluate(() => {
          const hash = '#results/board/rona?metric=volume&model=deepseek-1214';
          history.pushState(null, '', hash);
          window.dispatchEvent(new HashChangeEvent('hashchange'));
        });
        await page.waitForTimeout(200);
      }
      const expectedHash = await currentHash(page);
      ok(/model=deepseek-1214/.test(expectedHash) && /metric=volume/.test(expectedHash), `copy link: state URL missing params: ${expectedHash}`);
      const copyBtn = await findCopyLinkButton(page);
      ok(copyBtn, 'copy link: copy-link button not found');
      await copyBtn.click();
      await page.waitForTimeout(250);
      let copied = '';
      try {
        copied = await page.evaluate(() => navigator.clipboard.readText());
      } catch (err) {
        throw new Error('copy link: could not read clipboard: ' + err.message);
      }
      ok(copied.includes(expectedHash), `copy link: clipboard URL does not contain hash ${expectedHash}: ${JSON.stringify(copied)}`);

      // Clean tab: new context with fresh sessionStorage/localStorage.
      const cleanContext = await createContext({ viewport: { width: 1280, height: 900 } });
      try {
        const cleanPage = await cleanContext.newPage();
        cleanPage.setDefaultTimeout(8000);
        const cleanDiag = watchPage(cleanPage);
        await cleanPage.goto(copied, { waitUntil: 'load' });
        await waitForResults(cleanPage);
        const cleanHash = await currentHash(cleanPage);
        ok(cleanHash === expectedHash, `copy link: clean tab hash changed ${expectedHash} -> ${cleanHash}`);
        const cleanRoute = await lastRoute(cleanPage);
        ok(cleanRoute && cleanRoute.params && cleanRoute.params.metric === 'volume' && cleanRoute.params.model === 'deepseek-1214', `copy link: clean tab lost state: ${JSON.stringify(cleanRoute)}`);
        let cleanRows = await boardRows(cleanPage, '#results-view #rona');
        if ((await cleanRows.count()) === 0) cleanRows = await boardRows(cleanPage);
        ok((await cleanRows.count()) === 2, `copy link: clean tab rows should be 2, got ${await cleanRows.count()}`);
        const cleanChips = await chipTexts(cleanPage);
        ok(cleanChips.some((c) => /DeepSeek 1214/i.test(c)), `copy link: clean tab chip missing: ${JSON.stringify(cleanChips)}`);
        assertPageClean(cleanDiag, 'copy link clean tab');
        assertNoExternal(cleanContext, 'copy link clean tab');
      } finally {
        await cleanContext.close().catch(() => {});
      }
      assertPageClean(diag, 'copy link');
      assertNoExternal(mainContext, 'copy link');
    } finally {
      await mainContext.close().catch(() => {});
    }

    // Clipboard denied fallback -> #manual dialog with textarea.
    await withPage('clipboard denied', {
      viewport: { width: 1280, height: 900 },
      initScript: `(() => {
        try {
          const fake = { writeText: () => Promise.reject(new Error('clipboard denied')) };
          Object.defineProperty(navigator, 'clipboard', { configurable: true, get: () => fake });
        } catch (e) {
          try { navigator.clipboard.writeText = () => Promise.reject(new Error('clipboard denied')); } catch (e2) {}
        }
      })();`,
    }, async ({ page }) => {
      await goto(page, '#results/board/rona?metric=volume&model=deepseek-1214');
      await waitForResults(page);
      const expectedHash = await currentHash(page);
      const copyBtn = await findCopyLinkButton(page);
      ok(copyBtn, 'clipboard denied: copy-link button not found');
      await copyBtn.click();
      await page.waitForTimeout(300);
      const dialog = page.locator('#manual');
      const open = await dialog.evaluate((el) => el.hasAttribute('open') || el.open === true).catch(() => false);
      ok(open, 'clipboard denied: #manual dialog did not open');
      const value = await page.locator('#manual textarea').inputValue().catch(() => '');
      ok(value.includes(expectedHash), `clipboard denied: textarea missing URL with ${expectedHash}: ${JSON.stringify(value)}`);
      await page.locator('#manual button').first().click().catch(() => {});
      await page.waitForTimeout(120);
    });
  });

  // 17. Accessibility / responsive
  for (const width of [320, 375, 390, 768, 820, 1024, 1366, 1440]) {
    await test(`responsive/a11y @${width}: no overflow, focus, 44px controls, themes, routes, chart/table parity`, async () => {
      await withPage(`responsive @${width}`, {
        viewport: { width, height: width < 900 ? 844 : 900 },
        hasTouch: width < 900,
        isMobile: false,
      }, async ({ page }) => {
        await goto(page, '#results');
        await waitForResults(page);
        await assertNoOverflow(page, `overview @${width}`);
        await assertVisibleKeyboardFocus(page, `overview @${width}`);
        await assertMainControls44(page, `overview @${width}`);
        await assertOverviewFacts(page, `overview @${width}`);

        const routes = [
          ['#results/all', { name: 'directory' }],
          ['#results/board/rona', { name: 'board', id: 'rona' }],
          ['#results/board/rona?metric=volume&arm=guide', { name: 'board', id: 'rona' }],
          ['#results/board/three-files', { name: 'board', id: 'three-files' }],
          ['#results/board/guides', { name: 'board', id: 'guides' }],
          ['#results/board/planner', { name: 'board', id: 'planner' }],
          ['#results/board/mcp', { name: 'board', id: 'mcp' }],
          ['#results/board/routing', { name: 'board', id: 'routing' }],
          ['#results/compare?study=rona&models=deepseek-1214,gemini-4-neon-high', { name: 'compare' }],
          ['#results/model/deepseek-1214', { name: 'model', id: 'deepseek-1214' }],
          ['#results/study/rona', { name: 'study', id: 'rona' }],
          ['#results/methodology', { name: 'methodology' }],
          ['#results/changes', { name: 'changes' }],
        ];
        for (const [hash, expected] of routes) {
          await setHash(page, hash, expected);
          await waitForResults(page);
          const label = `${hash} @${width}`;
          await assertNoOverflow(page, label);
          ok((await viewText(page)).length > 0, `${label}: view empty`);
          if (expected.id === 'rona' && hash === '#results/board/rona') {
            await assertMainControls44(page, label);
            await assertVisibleKeyboardFocus(page, label);
            await assertChartTableParity(page, label);
          }
        }

        if (width === 390 || width === 1440) {
          await setHash(page, '#results', { name: 'overview' });
          await waitForResults(page);
          await ensureTheme(page, 'dark');
          await assertNoOverflow(page, `overview dark @${width}`);
          const darkBg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
          await ensureTheme(page, 'light');
          await assertNoOverflow(page, `overview light @${width}`);
          const lightBg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
          ok(darkBg !== lightBg, `theme @${width}: light/dark background colors should differ (${lightBg} vs ${darkBg})`);
        }
      });
    });
  }

  await test('narrow (<900px) filter drawer: locks background scroll, Esc closes and returns focus', async () => {
    for (const width of [320, 375, 390, 768, 820]) {
      await withPage(`drawer @${width}`, { viewport: { width, height: 844 }, hasTouch: true }, async ({ page }) => {
        await goto(page, '#results/board/rona');
        await waitForResults(page);
        await assertDrawer(page, `drawer @${width}`);
      });
    }
  });

  await test('narrow board: semantic table (with .table-wrap) before chart', async () => {
    await withPage('narrow table order', { viewport: { width: 390, height: 844 }, hasTouch: true }, async ({ page }) => {
      await goto(page, '#results/board/rona');
      await waitForResults(page);
      const order = await page.evaluate(() => {
        const table = document.querySelector('#results-view .board-table, #results-view .table-wrap, #results-view table');
        const chart = document.querySelector('#results-view .board-chart, #results-view .bar-rows');
        if (!table || !chart) return null;
        const tr = table.getBoundingClientRect();
        const cr = chart.getBoundingClientRect();
        return { tableTop: tr.top, chartTop: cr.top, tableBottom: tr.bottom, chartBottom: cr.bottom };
      });
      ok(order, 'narrow table order: table or chart missing');
      ok(order.tableTop <= order.chartTop, `narrow table order: table should appear before chart (tableTop=${order.tableTop}, chartTop=${order.chartTop})`);
    });
  });

  await test('zoom 200% equivalence and mobile DPR: no body overflow', async () => {
    await withPage('zoom 200% (1440 physical / 2 = 720 CSS)', { viewport: { width: 720, height: 900 }, deviceScaleFactor: 2 }, async ({ page }) => {
      for (const hash of ['#results', '#results/board/rona', '#results/compare?study=rona&models=deepseek-1214,gemini-4-neon-high', '#results/methodology']) {
        await goto(page, hash);
        await waitForResults(page);
        await assertNoOverflow(page, `zoom 200% ${hash}`);
      }
    });
    await withPage('zoom mobile 390 dpr2 + CDP page scale 2', { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true }, async ({ page, context }) => {
      await goto(page, '#results');
      await waitForResults(page);
      await assertNoOverflow(page, 'mobile dpr2 overview');
      const cdp = await context.newCDPSession(page);
      await cdp.send('Emulation.setPageScaleFactor', { pageScaleFactor: 2 });
      await page.waitForTimeout(80);
      const scale = await page.evaluate(() => (window.visualViewport ? window.visualViewport.scale : null));
      ok(scale === null || scale >= 1.9, `CDP page scale did not reach 200% (scale=${scale})`);
      await assertNoOverflow(page, 'mobile 390 CDP 200% page scale');
      await cdp.send('Emulation.setPageScaleFactor', { pageScaleFactor: 1 });
      await setHash(page, '#results/board/rona', { name: 'board', id: 'rona' });
      await waitForResults(page);
      await assertNoOverflow(page, 'mobile 390 board');
    });
  });

  await test('reduced motion: prefers-reduced-motion reduce works without errors', async () => {
    await withPage('reduced motion', { viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce' }, async ({ page }) => {
      await goto(page, '#results');
      await waitForResults(page);
      ok(await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches), 'reduced motion: browser did not emulate reduce');
      for (const [hash, expected] of [
        ['#results/board/rona', { name: 'board', id: 'rona' }],
        ['#results/compare?study=rona&models=deepseek-1214,gemini-4-neon-high', { name: 'compare' }],
        ['#results/methodology', { name: 'methodology' }],
      ]) {
        await setHash(page, hash, expected);
        await waitForResults(page);
        await assertNoOverflow(page, `reduced motion ${hash}`);
      }
    });
  });

  // 18. Semantic chart/table parity on every board at desktop.
  await test('semantic table parity on every chart board', async () => {
    await withPage('chart parity all boards', { viewport: { width: 1280, height: 900 } }, async ({ page }) => {
      await goto(page, '#results/board/rona');
      await waitForResults(page);
      for (const [id, hash] of [
        ['rona', '#results/board/rona'],
        ['three-files', '#results/board/three-files'],
        ['guides', '#results/board/guides'],
        ['planner', '#results/board/planner'],
        ['mcp', '#results/board/mcp'],
        ['routing', '#results/board/routing'],
      ]) {
        await setHash(page, hash, { name: 'board', id });
        await waitForResults(page);
        await assertChartTableParity(page, `board ${id}`);
      }
    });
  });

  // 19. Screenshots (12 combinations: overview/compare/methodology x 390/1440 x light/dark)
  await test('screenshots: save qa/evidence light/dark 390/1440 overview/compare/methodology', async () => {
    fs.mkdirSync(EVIDENCE_DIR, { recursive: true });
    const views = [
      ['overview', '#results'],
      ['compare', '#results/compare?study=rona&models=deepseek-1214,gemini-4-neon-high'],
      ['methodology', '#results/methodology'],
    ];
    const sizes = [
      ['desktop-1440', { width: 1440, height: 900 }],
      ['mobile-390', { width: 390, height: 844 }],
    ];
    const written = [];
    for (const [sizeName, viewport] of sizes) {
      for (const [viewName, hash] of views) {
        for (const theme of ['light', 'dark']) {
          await withPage(`screenshot ${sizeName} ${theme} ${viewName}`, { viewport, hasTouch: sizeName.startsWith('mobile') }, async ({ page }) => {
            await goto(page, hash);
            await waitForResults(page);
            await ensureTheme(page, theme);
            await page.waitForTimeout(130);
            const file = path.join(EVIDENCE_DIR, `${sizeName}-${theme}-${viewName}.png`);
            await page.screenshot({ path: file, fullPage: true });
            const stat = fs.statSync(file);
            ok(stat.size > 2000, `screenshot ${file} is unexpectedly small (${stat.size} bytes)`);
            written.push(file);
          });
        }
      }
    }
    for (const required of [
      'desktop-1440-light-overview.png',
      'mobile-390-light-overview.png',
      'desktop-1440-dark-compare.png',
      'mobile-390-dark-compare.png',
      'desktop-1440-light-methodology.png',
      'mobile-390-light-methodology.png',
      'desktop-1440-dark-overview.png',
      'mobile-390-dark-overview.png',
      'desktop-1440-light-compare.png',
      'mobile-390-light-compare.png',
      'desktop-1440-dark-methodology.png',
      'mobile-390-dark-methodology.png',
    ]) {
      const file = path.join(EVIDENCE_DIR, required);
      ok(fs.existsSync(file) && fs.statSync(file).size > 0, `missing screenshot ${required}`);
    }
    console.log(`[screenshots] wrote ${written.length} files to ${EVIDENCE_DIR}`);
  });
}

async function main() {
  console.log(`[browser_check] VEA offline browser QA -> ${baseUrl}`);
  browser = await chromium.launch({ headless: true });
  try {
    await runSuite();
  } finally {
    await browser.close().catch(() => {});
  }
  if (allExternalRequests.length) {
    console.log(`[browser_check] BLOCKED ${allExternalRequests.length} external request(s)`);
  }
  console.log(`\n[browser_check] ${passes.length} passed, ${failures.length} failed`);
  if (failures.length) {
    console.log('[browser_check] FAILURES:');
    for (const f of failures) console.log(` - ${f.name}: ${f.error.message}`);
    process.exit(1);
  }
  console.log('All browser checks passed');
}

main().catch((err) => {
  console.error('[browser_check] fatal:', err && err.stack ? err.stack : err);
  if (browser) browser.close().catch(() => {});
  process.exit(1);
});
