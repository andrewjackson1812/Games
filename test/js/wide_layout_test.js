#!/usr/bin/env node
/* Games 1.2.12 auto-check: landscape CONTENT must grow, not just the container.
   Solitaire tableau spans >=85% of the table width and card width > 1.2.11.
   Blackjack seat/card width > 1.2.11 and the 7 spots span >=85% of the table.
   Minesweeper: every level's board fits fully inside the visible wrap (no
   scroll or clip) and cell size is >= 1.2.11's cell for that level.
   Views still use >=85% of available width.
   Portrait (phone and open-Duo vertical) matches 1.2.11.
   Expected-red: 1.2.11, the pre-fix 1.2.12 page, and the clipped Minesweeper
   snapshot (index_1.2.12_ms_scroll.html) fail the content / board-fit checks.
   Green: current 1.2.12 passes, and portrait matches 1.2.11.
*/
'use strict';

const fs = require('fs');
const http = require('http');
const path = require('path');
const { spawn } = require('child_process');

const SRC = path.resolve(__dirname, '../../assets/web/index.html');
const OLD = process.env.OLD_HTML || '/workspace/games_1.2.11_21/source/assets/web/index.html';
const PRE = process.env.PRE_HTML || path.resolve(__dirname, '../fixtures/index_1.2.12_pre_fix.html');
const MS_CLIP = process.env.MS_CLIP_HTML || path.resolve(__dirname, '../fixtures/index_1.2.12_ms_scroll.html');
const SHOT_DIR = process.env.SHOT_DIR || '';
const CHROME = process.env.CHROME || '/usr/bin/google-chrome-stable';
const WIDE_MIN = 0.85;

// WebView sizes after Flutter SafeArea (Duo right status column is 84 pt).
// Inner display is 669x951 pt (LCD-1 2007x2853 at 3x).
const SIZES = {
  phone_portrait: { w: 390, h: 844, inset: 0, orient: 'portrait' },
  duo_portrait:   { w: 585, h: 951, inset: 84, deviceW: 669, deviceH: 951, orient: 'portrait' },
  duo_landscape:  { w: 867, h: 669, inset: 84, deviceW: 951, deviceH: 669, orient: 'landscape' },
};
const GAMES = ['ms', 'sol', 'bj', 'sud'];
const VIEW_OF = { ms: '#msView', sol: '#solView', bj: '#bjView', sud: '#sudView' };

function fail(msg) { console.log('FAIL: ' + msg); process.exitCode = 1; return false; }
function pass(msg) { console.log('PASS: ' + msg); return true; }

function httpGet(url) {
  return new Promise((resolve, reject) => {
    http.get(url, res => {
      let d = '';
      res.on('data', c => d += c);
      res.on('end', () => {
        try { resolve(JSON.parse(d)); } catch (e) { reject(new Error('bad json from ' + url + ': ' + d.slice(0, 200))); }
      });
    }).on('error', reject);
  });
}

function waitFor(re, stream, ms) {
  return new Promise((resolve, reject) => {
    let buf = '';
    const t = setTimeout(() => reject(new Error('timeout waiting for chrome port: ' + buf.slice(-400))), ms);
    const on = chunk => {
      buf += chunk.toString();
      const m = buf.match(re);
      if (m) { clearTimeout(t); stream.off('data', on); resolve(m); }
    };
    stream.on('data', on);
  });
}

class Cdp {
  constructor(ws) {
    this.ws = ws; this.id = 0; this.pending = new Map();
    this.ws.addEventListener('message', ev => this._on(ev.data));
  }
  _on(d) {
    const msg = JSON.parse(typeof d === 'string' ? d : d.toString());
    if (msg.id && this.pending.has(msg.id)) {
      const { resolve, reject } = this.pending.get(msg.id);
      this.pending.delete(msg.id);
      if (msg.error) reject(new Error(JSON.stringify(msg.error)));
      else resolve(msg.result);
    }
  }
  send(method, params = {}, sessionId) {
    const id = ++this.id;
    const body = { id, method, params };
    if (sessionId) body.sessionId = sessionId;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify(body));
      setTimeout(() => {
        if (this.pending.has(id)) { this.pending.delete(id); reject(new Error('CDP timeout ' + method)); }
      }, 20000);
    });
  }
}

async function launchChrome() {
  const dir = fs.mkdtempSync('/tmp/games1212-chrome-');
  const args = [
    '--headless=new', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage',
    '--no-first-run', '--no-default-browser-check', '--disable-extensions',
    '--allow-file-access-from-files', '--hide-scrollbars',
    `--user-data-dir=${dir}`, '--remote-debugging-port=0', 'about:blank',
  ];
  const proc = spawn(CHROME, args, { stdio: ['ignore', 'pipe', 'pipe'] });
  const m = await waitFor(/DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)\//, proc.stderr, 20000);
  const port = Number(m[1]);
  const ver = await httpGet(`http://127.0.0.1:${port}/json/version`);
  const ws = new WebSocket(ver.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  const cdp = new Cdp(ws);
  return { proc, cdp, dir, port, ws };
}

async function openPage(cdp, fileUrl, w, h) {
  const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
  const s = (method, params) => cdp.send(method, params, sessionId);
  await s('Page.enable');
  await s('Runtime.enable');
  await s('Emulation.setDeviceMetricsOverride', {
    width: w, height: h, deviceScaleFactor: 2, mobile: true,
    screenWidth: w, screenHeight: h,
  });
  const loaded = s('Page.navigate', { url: fileUrl }).then(() =>
    new Promise(res => {
      const check = async () => {
        // Page.loadEventFired via polling readyState
        const r = await s('Runtime.evaluate', { expression: 'document.readyState', returnByValue: true });
        if (r.result && r.result.value === 'complete') res();
        else setTimeout(check, 50);
      };
      check();
    })
  );
  await loaded;
  await new Promise(r => setTimeout(r, 250));
  return s;
}

const PROBE_JS = `(() => {
  const games = ['ms','sol','bj','sud'];
  const viewOf = {ms:'#msView',sol:'#solView',bj:'#bjView',sud:'#sudView'};
  function show(v) {
    const btn = document.querySelector('#tabs button[data-v="'+v+'"]');
    if (btn) btn.click();
  }
  function rect(sel) {
    const e = typeof sel === 'string' ? document.querySelector(sel) : sel;
    if (!e) return null;
    const r = e.getBoundingClientRect();
    const cs = getComputedStyle(e);
    return {
      sel: typeof sel === 'string' ? sel : (e.id ? '#'+e.id : e.className),
      x: Math.round(r.left*10)/10, y: Math.round(r.top*10)/10,
      w: Math.round(r.width*10)/10, h: Math.round(r.height*10)/10,
      r: Math.round(r.right*10)/10, b: Math.round(r.bottom*10)/10,
      maxWidth: cs.maxWidth, display: cs.display,
    };
  }
  function overflow() {
    const W = window.innerWidth, H = window.innerHeight;
    const offenders = [];
    const all = document.querySelectorAll('body *');
    for (const e of all) {
      const r = e.getBoundingClientRect();
      if (r.width < 1 && r.height < 1) continue;
      if (r.right > W + 1 || r.left < -1) {
        offenders.push({id:e.id, cls:e.className, right:r.right, left:r.left, w:r.width});
        if (offenders.length >= 8) break;
      }
    }
    return {
      innerWidth: W, innerHeight: H,
      scrollWidth: document.documentElement.scrollWidth,
      scrollHeight: document.documentElement.scrollHeight,
      bodyW: document.body.clientWidth,
      offenders,
    };
  }
  function waitFor(sel, ms) {
    const t0 = Date.now();
    return new Promise(res => {
      const tick = () => {
        if (!sel || document.querySelector(sel) || Date.now() - t0 > ms) res();
        else setTimeout(tick, 50);
      };
      tick();
    });
  }
  async function measure(v) {
    show(v);
    if (v === 'sol') await waitFor('#solTable .card', 2500);
    if (v === 'ms') await waitFor('#board .c', 1500);
    if (v === 'sud') await waitFor('#sudBoard .sc', 1500);
    // allow layout / ResizeObserver
    return new Promise(res => requestAnimationFrame(() => requestAnimationFrame(() => {
      const view = viewOf[v];
      const out = {
        game: v,
        wide: !!(window.isWideLandscape && window.isWideLandscape()),
        innerWidth: window.innerWidth,
        innerHeight: window.innerHeight,
        isLandscape: window.innerWidth > window.innerHeight,
        tabs: rect('#tabs'),
        view: rect(view),
        overflow: overflow(),
      };
      if (v === 'ms') {
        out.bar = rect('.bar');
        out.tools = rect('.tools');
        out.board = rect('#board');
        out.cs = getComputedStyle(document.documentElement).getPropertyValue('--cs').trim();
      }
      if (v === 'sol') {
        out.table = rect('#solTable');
        const c = document.querySelector('#solTable .card');
        out.card = c ? rect(c) : null;
        const tab = document.getElementById('solTable');
        out.layoutCw = tab && tab.dataset.cw ? +tab.dataset.cw : (c ? c.getBoundingClientRect().width : null);
        out.fixedCards = !!(tab && tab.dataset.fixed === '1'); // v1.2.14 fixed worst-case card size
        const slots = [...document.querySelectorAll('#solTable .slot')].map(rect);
        out.slotCount = slots.length;
        if (slots.length) {
          out.slotMinX = Math.min(...slots.map(s => s.x));
          out.slotMaxR = Math.max(...slots.map(s => s.r));
        }
      }
      if (v === 'bj') {
        out.table = rect('#bjTable');
        const c = document.querySelector('#bjTable .card');
        out.piece = c ? rect(c) : null;
        const tab = document.getElementById('bjTable');
        out.layoutCw = tab && tab.dataset.cw ? +tab.dataset.cw : (c ? Math.floor(c.getBoundingClientRect().width / 0.78 + 0.05) : null);
        const spots = [...document.querySelectorAll('#bjTable .bjSpot')].map(rect);
        out.spotCount = spots.length;
        if (spots.length) {
          out.spotMinX = Math.min(...spots.map(s => s.x));
          out.spotMaxR = Math.max(...spots.map(s => s.r));
          out.spotW = spots[0].w;
        }
      }
      if (v === 'sud') {
        out.board = rect('#sudBoard');
        out.wrap = rect('#sudBoardWrap');
        out.side = rect('#sudSide');
        out.sudS = getComputedStyle(document.getElementById('sudView')).getPropertyValue('--sudS').trim();
        out.land = document.getElementById('sudView').classList.contains('land');
      }
      res(out);
    })));
  }
  async function measureMsLevels() {
    show('ms');
    await waitFor('#board .c', 1500);
    const out = {};
    for (const lv of ['beginner', 'intermediate', 'expert']) {
      const btn = document.querySelector('#levels button[data-l="'+lv+'"]');
      if (btn) btn.click();
      await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
      const wrap = document.getElementById('wrap');
      const board = document.getElementById('board');
      if (!wrap || !board) { out[lv] = { cs: 0, fits: false }; continue; }
      const wr = wrap.getBoundingClientRect();
      const br = board.getBoundingClientRect();
      const cs = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--cs')) || 0;
      const fits = board.offsetHeight <= wrap.clientHeight
        && board.offsetWidth <= wrap.clientWidth
        && wrap.scrollHeight <= wrap.clientHeight + 1
        && wrap.scrollWidth <= wrap.clientWidth + 1
        && br.bottom <= wr.bottom + 1
        && br.right <= wr.right + 1
        && br.top >= wr.top - 1
        && br.left >= wr.left - 1;
      out[lv] = {
        cs, fits,
        wrap: rect('#wrap'), board: rect('#board'),
        clientH: wrap.clientHeight, scrollH: wrap.scrollHeight,
        clientW: wrap.clientWidth, scrollW: wrap.scrollWidth,
      };
    }
    const b = document.querySelector('#levels button[data-l="beginner"]');
    if (b) b.click();
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    return out;
  }
  window.__probeAll = async function () {
    const all = {};
    for (const g of games) all[g] = await measure(g);
    all.msLevels = await measureMsLevels();
    return all;
  };
  window.__show = show;
  window.__msLevel = function (lv) {
    const btn = document.querySelector('#levels button[data-l="'+lv+'"]');
    if (btn) btn.click();
  };
  true;
})()`;

async function evalJson(s, expression) {
  const r = await s('Runtime.evaluate', {
    expression, awaitPromise: true, returnByValue: true, timeout: 10000,
  });
  if (r.exceptionDetails) throw new Error('eval error: ' + JSON.stringify(r.exceptionDetails));
  return r.result.value;
}

async function screenshot(s, file) {
  const r = await s('Page.captureScreenshot', { format: 'png', fromSurface: true });
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, Buffer.from(r.data, 'base64'));
}

async function frameShot(s, file, size) {
  // Draw a right-hand status-column stand-in on a full device canvas, for Duo shots.
  if (!size.inset) return screenshot(s, file);
  const r = await s('Page.captureScreenshot', { format: 'png', fromSurface: true });
  // Compose in JS later; just write the content shot here.
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, Buffer.from(r.data, 'base64'));
}

async function measureHtml(cdp, htmlPath, sizeKey, label) {
  const size = SIZES[sizeKey];
  const url = 'file://' + htmlPath;
  const s = await openPage(cdp, url, size.w, size.h);
  await evalJson(s, PROBE_JS);
  // Give Solitaire a moment to deal cards on first show
  const data = await evalJson(s, 'window.__probeAll()');
  return { s, data, size };
}

function availWidth(size) { return size.w; }

function checkLandscapeWide(label, data, size, expectPass) {
  let ok = true;
  const avail = availWidth(size);
  const minW = avail * WIDE_MIN;
  for (const g of GAMES) {
    const m = data[g];
    const view = m.view;
    const tabs = m.tabs;
    const vw = view ? view.w : 0;
    const tw = tabs ? tabs.w : 0;
    const viewOk = vw >= minW;
    const tabsOk = tw >= minW;
    const ov = m.overflow || {};
    const noOverflow = (ov.scrollWidth || 0) <= avail + 1 && (ov.offenders || []).length === 0
      && (!view || view.r <= avail + 1) && (!tabs || tabs.r <= avail + 1);
    const line = `${label} ${g} landscape view=${vw}px tabs=${tw}px need>=${minW.toFixed(1)} overflow=${!noOverflow} offenders=${(ov.offenders||[]).length}`;
    if (expectPass) {
      if (!viewOk) ok = fail(line + ' (view too narrow)');
      else if (!tabsOk) ok = fail(line + ' (tabs too narrow)');
      else if (!noOverflow) ok = fail(line + ' (overflow or past the right edge)');
      else pass(line);
    }
  }
  return ok;
}

function solSpan(m) {
  if (!m || m.slotMinX == null || !m.table || !m.table.w) return 0;
  return (m.slotMaxR - m.slotMinX) / m.table.w;
}

function bjSpan(m) {
  if (!m || m.spotMinX == null || !m.table || !m.table.w) return 0;
  return (m.spotMaxR - m.spotMinX) / m.table.w;
}

// Content (not just container) checks. expectPass=true must have bigger cards AND
// Solitaire/BJ content spanning the table. expectPass=false is expected-red.
function checkLandscapeContent(label, data, oldData, expectPass) {
  let ok = true;
  const sol = data.sol || {};
  const oldSol = oldData.sol || {};
  const span = solSpan(sol);
  const cw = sol.layoutCw || (sol.card && sol.card.w) || 0;
  const oldCw = oldSol.layoutCw || (oldSol.card && oldSol.card.w) || 0;
  const solLine = `${label} sol content cw=${cw} (1.2.11 cw=${oldCw}) tableauSpan=${(span*100).toFixed(1)}% of table ${sol.table ? sol.table.w : '?'}`;
  const solOk = span >= WIDE_MIN && cw > oldCw;
  if (expectPass) {
    if (!(span >= WIDE_MIN)) ok = fail(solLine + ' (tableau does not span 85% of the table)');
    // v1.2.14 (Tim, Nov 22, 2026): when the table can hold the longest possible column
    // (19 cards), one fixed card size is used all game and is allowed to be smaller than
    // 1.2.11; sol_fixed_size_test.js checks that size. Otherwise 1.2.12's rule stands.
    else if (sol.fixedCards) pass(solLine + ' (1.2.14 fixed size for the 19-card column; smaller than 1.2.11 is accepted)');
    else if (!(cw > oldCw)) ok = fail(solLine + ' (cards not bigger than 1.2.11)');
    else pass(solLine);
  }

  const bj = data.bj || {};
  const oldBj = oldData.bj || {};
  const bSpan = bjSpan(bj);
  const bCw = bj.layoutCw || 0;
  const oldBCw = oldBj.layoutCw || 0;
  const bjLine = `${label} bj content cw=${bCw} (1.2.11 cw=${oldBCw}) spotSpan=${(bSpan*100).toFixed(1)}% of table ${bj.table ? bj.table.w : '?'}`;
  const bjOk = bCw > oldBCw && bSpan >= WIDE_MIN;
  if (expectPass) {
    if (!(bCw > oldBCw)) ok = fail(bjLine + ' (cards/seats not bigger than 1.2.11)');
    else if (!(bSpan >= WIDE_MIN)) ok = fail(bjLine + ' (spots do not span 85% of the table)');
    else pass(bjLine);
  }

  const msFit = evaluateMsFit(data, oldData);
  const msOk = msFit.allOk;
  if (expectPass) {
    if (!msOk) ok = fail(msFit.line + ' (board does not fit or cells smaller than 1.2.11)');
    else pass(msFit.line);
  }

  if (!expectPass) {
    if (solOk && bjOk && msOk) ok = fail(`${label} expected-red: content already bigger, spanning, and Minesweeper fits (control failed)`);
    else pass(`${label} expected-red: content does not yet fill / fit the landscape table (solOk=${solOk} bjOk=${bjOk} msOk=${msOk})`);
  }
  return ok;
}

function evaluateMsFit(data, oldData) {
  const levels = ['beginner', 'intermediate', 'expert'];
  const parts = [];
  let allOk = true;
  for (const lv of levels) {
    const info = (data.msLevels || {})[lv] || {};
    const oldInfo = (oldData.msLevels || {})[lv] || {};
    const cs = parseFloat(info.cs || 0);
    const oldCs = parseFloat(oldInfo.cs || 0);
    const fits = !!info.fits;
    const sizeOk = cs >= oldCs && cs > 0;
    const ok = fits && sizeOk;
    if (!ok) allOk = false;
    parts.push(`${lv} cs=${cs} (1.2.11 cs=${oldCs}) fits=${fits} scroll=${info.scrollH || '?'}x${info.clientH || '?'}`);
  }
  return { allOk, line: `ms board-fit ${parts.join('; ')}` };
}

function checkMsBoardFit(label, data, oldData, expectPass) {
  const ev = evaluateMsFit(data, oldData);
  const line = `${label} ${ev.line}`;
  if (expectPass) {
    if (!ev.allOk) return fail(line + ' (every level must fit in the visible wrap with cs >= 1.2.11)');
    return pass(line);
  }
  if (ev.allOk) return fail(`${label} expected-red: Minesweeper already fits all levels (control failed)`);
  return pass(`${label} expected-red: Minesweeper board does not yet fit all levels`);
}

function geomKey(m) {
  // Geometry that must match in portrait, ignoring random card faces / mines.
  const pick = (o, keys) => {
    if (!o) return null;
    const out = {};
    for (const k of keys) out[k] = o[k];
    return out;
  };
  return {
    tabs: pick(m.tabs, ['x','y','w','h','maxWidth']),
    view: pick(m.view, ['x','y','w','h','maxWidth']),
    bar: pick(m.bar, ['x','y','w','h','maxWidth']),
    tools: pick(m.tools, ['x','y','w','h','maxWidth']),
    board: pick(m.board, ['x','y','w','h']),
    table: pick(m.table, ['x','y','w','h']),
    card: m.card ? { w: m.card.w, h: m.card.h } : null,
    wrap: pick(m.wrap, ['x','y','w','h']),
    sudS: m.sudS || null,
    cs: m.cs || null,
    land: m.land,
  };
}

function nearlyEqual(a, b, tol = 1) {
  if (a == null && b == null) return true;
  if (typeof a === 'number' && typeof b === 'number') return Math.abs(a - b) <= tol;
  return a === b;
}

function diffGeom(a, b, prefix = '') {
  const diffs = [];
  if (a == null && b == null) return diffs;
  if (typeof a !== 'object' || typeof b !== 'object' || a == null || b == null) {
    if (!nearlyEqual(a, b)) diffs.push(`${prefix}: ${JSON.stringify(a)} vs ${JSON.stringify(b)}`);
    return diffs;
  }
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const k of keys) diffs.push(...diffGeom(a[k], b[k], prefix ? prefix + '.' + k : k));
  return diffs;
}

function checkPortraitMatch(sizeKey, oldData, newData) {
  let ok = true;
  for (const g of GAMES) {
    const diffs = diffGeom(geomKey(oldData[g]), geomKey(newData[g]));
    if (g === 'bj') {
      // 1.2.18 reserves a 44 px #bjTip (was min-height 38), so the felt is 6 px
      // shorter in portrait too. That is the tip-stability fix; everything else
      // must still match 1.2.11.
      const leftover = [];
      let tipDelta = false;
      for (const d of diffs) {
        const m = d.match(/^table\.h: ([0-9.]+) vs ([0-9.]+)$/);
        if (m && Math.abs((parseFloat(m[1]) - parseFloat(m[2])) - 6) <= 0.51) { tipDelta = true; continue; }
        leftover.push(d);
      }
      if (leftover.length) ok = fail(`${sizeKey} ${g} portrait changed vs 1.2.11: ${leftover.slice(0, 8).join('; ')}`);
      else if (!tipDelta) ok = fail(`${sizeKey} ${g} portrait: expected #bjTable to be 6 px shorter than 1.2.11 (reserved 44 px tip)`);
      else pass(`${sizeKey} ${g} portrait geometry matches 1.2.11 except #bjTable -6 px for the reserved 44 px tip`);
      continue;
    }
    if (diffs.length) ok = fail(`${sizeKey} ${g} portrait changed vs 1.2.11: ${diffs.slice(0, 8).join('; ')}`);
    else pass(`${sizeKey} ${g} portrait geometry matches 1.2.11`);
  }
  return ok;
}

async function maybeShots(sFor, htmlLabel, dataAlready) {
  if (!SHOT_DIR) return;
  // screenshots are taken per page session; handled in main
}

async function main() {
  if (!fs.existsSync(SRC)) { fail('missing new index.html: ' + SRC); process.exit(1); }
  if (!fs.existsSync(OLD)) { fail('missing 1.2.11 index.html for red control: ' + OLD); process.exit(1); }
  if (!fs.existsSync(PRE)) { fail('missing pre-fix 1.2.12 fixture for red control: ' + PRE); process.exit(1); }
  if (!fs.existsSync(MS_CLIP)) { fail('missing clipped Minesweeper fixture for red control: ' + MS_CLIP); process.exit(1); }
  if (!fs.existsSync(CHROME)) { fail('chrome not found at ' + CHROME); process.exit(1); }

  console.log('NEW_HTML=' + SRC);
  console.log('OLD_HTML=' + OLD);
  console.log('PRE_HTML=' + PRE);
  console.log('MS_CLIP_HTML=' + MS_CLIP);
  const chrome = await launchChrome();
  let ok = true;
  const sessions = [];
  try {
    const results = {};
    const htmls = { old: OLD, pre: PRE, clip: MS_CLIP, new: SRC };
    for (const htmlLabel of ['old', 'pre', 'clip', 'new']) {
      const html = htmls[htmlLabel];
      results[htmlLabel] = {};
      const sizes = (htmlLabel === 'pre' || htmlLabel === 'clip') ? ['duo_landscape'] : Object.keys(SIZES);
      for (const sizeKey of sizes) {
        const { s, data, size } = await measureHtml(chrome.cdp, html, sizeKey, htmlLabel);
        results[htmlLabel][sizeKey] = { data, size, s };
        sessions.push(s);
        if (SHOT_DIR && htmlLabel !== 'pre' && htmlLabel !== 'clip') {
          for (const g of GAMES) {
            await evalJson(s, `window.__show(${JSON.stringify(g)})`);
            await new Promise(r => setTimeout(r, 200));
            const dest = path.join(SHOT_DIR, `${htmlLabel}_${sizeKey}_${g}.png`);
            await screenshot(s, dest);
            console.log('SHOT ' + dest);
          }
          if (sizeKey === 'duo_landscape') {
            await evalJson(s, 'window.__show("ms")');
            for (const lv of ['intermediate', 'expert']) {
              await evalJson(s, `window.__msLevel(${JSON.stringify(lv)})`);
              await new Promise(r => setTimeout(r, 200));
              const dest = path.join(SHOT_DIR, `${htmlLabel}_${sizeKey}_ms_${lv}.png`);
              await screenshot(s, dest);
              console.log('SHOT ' + dest);
            }
            await evalJson(s, 'window.__msLevel("beginner")');
          }
        }
      }
    }

    // Red controls: 1.2.11, pre-fix 1.2.12, and the clipped Minesweeper snapshot
    // must fail the CONTENT / board-fit checks.
    ok = checkLandscapeContent('1.2.11', results.old.duo_landscape.data, results.old.duo_landscape.data, false) && ok;
    ok = checkLandscapeContent('1.2.12-pre', results.pre.duo_landscape.data, results.old.duo_landscape.data, false) && ok;
    ok = checkMsBoardFit('1.2.12-ms-clip', results.clip.duo_landscape.data, results.old.duo_landscape.data, false) && ok;
    ok = checkMsBoardFit('1.2.11', results.old.duo_landscape.data, results.old.duo_landscape.data, false) && ok;
    // Green: current 1.2.12 — container AND content, Minesweeper fits all 3 levels
    ok = checkLandscapeWide('1.2.12', results.new.duo_landscape.data, SIZES.duo_landscape, true) && ok;
    ok = checkLandscapeContent('1.2.12', results.new.duo_landscape.data, results.old.duo_landscape.data, true) && ok;
    ok = checkMsBoardFit('1.2.12', results.new.duo_landscape.data, results.old.duo_landscape.data, true) && ok;
    // Portrait unchanged
    ok = checkPortraitMatch('phone_portrait', results.old.phone_portrait.data, results.new.phone_portrait.data) && ok;
    ok = checkPortraitMatch('duo_portrait', results.old.duo_portrait.data, results.new.duo_portrait.data) && ok;

    // New build must not think portrait is wide
    for (const sizeKey of ['phone_portrait', 'duo_portrait']) {
      const d = results.new[sizeKey].data;
      for (const g of GAMES) {
        if (d[g].wide) ok = fail(`${sizeKey} ${g}: isWideLandscape was true in portrait`);
        else pass(`${sizeKey} ${g}: isWideLandscape is false in portrait`);
      }
    }
    const ld = results.new.duo_landscape.data;
    for (const g of GAMES) {
      if (!ld[g].wide) ok = fail(`duo_landscape ${g}: isWideLandscape was false`);
      else pass(`duo_landscape ${g}: isWideLandscape is true`);
    }

    // Write a JSON dump for the report
    const outJson = path.resolve(__dirname, '../../../logs/wide_layout_measures.json');
    fs.mkdirSync(path.dirname(outJson), { recursive: true });
    const slim = {};
    for (const lab of ['old', 'pre', 'new']) {
      slim[lab] = {};
      for (const sk of Object.keys(results[lab])) slim[lab][sk] = results[lab][sk].data;
    }
    fs.writeFileSync(outJson, JSON.stringify(slim, null, 2));
    console.log('MEASURES ' + outJson);
  } finally {
    try { chrome.ws.close(); } catch (_) {}
    try { chrome.proc.kill('SIGKILL'); } catch (_) {}
  }
  if (ok && process.exitCode !== 1) {
    console.log('ALL PASS');
    process.exit(0);
  } else {
    console.log('SOME FAILED');
    process.exit(1);
  }
}

main().catch(err => {
  console.error('ERROR', err && err.stack || err);
  process.exit(2);
});
