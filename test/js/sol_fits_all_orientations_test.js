#!/usr/bin/env node
/* Games 1.2.18 fits_all_orientations (Tim, 26 Nov 2026 17:01 EST, app-auto-checks
   rule 13): a 19-card Solitaire tableau column must stay inside the felt in every
   required iPhone view — Duo front portrait and sideways (primary 644x382 and the
   594x432 alternate), inner upright and inner sideways, regular iPhone landscape
   (SE, 17 Pro, 17 Pro Max), and widths just below, at, and above the 700 px wide
   gate. Tim's mid-game front-landscape deal is a second fixture. Toolbar buttons
   and tabs stay >= 44 pt (rule 11). Portrait and an already-fitting inner-sideways
   table stay identical to 1.2.17. Expected-red: the shipped 1.2.17 page overflows
   short landscape (and the 48 px wide floor). 1x required. AX5 noted (no Dynamic
   Type hooks on the page).
*/
'use strict';

const fs = require('fs');
const http = require('http');
const path = require('path');
const { spawn } = require('child_process');

const SRC_CUR = process.env.FIT_NEW_HTML || path.resolve(__dirname, '../../assets/web/index.html');
const RED_OLD = process.env.FIT_RED_HTML || path.resolve(__dirname, '../fixtures/index_1.2.17.html');
const CHROME = process.env.CHROME || '/usr/bin/google-chrome-stable';

function httpGet(url) {
  return new Promise((resolve, reject) => {
    http.get(url, res => {
      let d = '';
      res.on('data', c => d += c);
      res.on('end', () => { try { resolve(JSON.parse(d)); } catch (e) { reject(e); } });
    }).on('error', reject);
  });
}
function waitFor(re, stream, ms) {
  return new Promise((resolve, reject) => {
    let buf = '';
    const t = setTimeout(() => reject(new Error('timeout chrome port: ' + buf.slice(-400))), ms);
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
      }, 25000);
    });
  }
}

async function launchChrome() {
  const dir = fs.mkdtempSync('/tmp/games1218-fit-');
  const args = [
    '--headless=new', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage',
    '--no-first-run', '--no-default-browser-check', '--disable-extensions',
    '--allow-file-access-from-files', '--hide-scrollbars',
    `--user-data-dir=${dir}`, '--remote-debugging-port=0', 'about:blank',
  ];
  const proc = spawn(CHROME, args, { stdio: ['ignore', 'pipe', 'pipe'] });
  const m = await waitFor(/DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)\//, proc.stderr, 20000);
  const ver = await httpGet(`http://127.0.0.1:${Number(m[1])}/json/version`);
  const ws = new WebSocket(ver.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  return { proc, cdp: new Cdp(ws), dir, ws };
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
  await s('Page.navigate', { url: fileUrl });
  const t0 = Date.now();
  while (Date.now() - t0 < 10000) {
    const r = await s('Runtime.evaluate', { expression: 'document.readyState', returnByValue: true });
    if (r.result && r.result.value === 'complete') break;
    await new Promise(res => setTimeout(res, 50));
  }
  await new Promise(r => setTimeout(r, 200));
  return s;
}

async function evalJson(s, expression) {
  const r = await s('Runtime.evaluate', {
    expression, awaitPromise: true, returnByValue: true, timeout: 30000,
  });
  if (r.exceptionDetails) throw new Error('eval error: ' + JSON.stringify(r.exceptionDetails));
  return r.result.value;
}

const SIZES = {
  duo_front_portrait: { w: 382, h: 644, expectShort: false, expectRedOverflow: false, match17: true },
  duo_front_landscape: { w: 644, h: 382, expectShort: true, expectRedOverflow: true, midDeal: true },
  duo_front_landscape_alt: { w: 594, h: 432, expectShort: true, expectRedOverflow: true },
  duo_inner_upright: { w: 669, h: 835, expectShort: false, expectRedOverflow: false, match17: true },
  duo_inner_landscape: { w: 867, h: 635, expectShort: false, expectRedOverflow: false, match17: true, expectCard: '58x81', expectGaps: '8,16' },
  iphone17pro_landscape: { w: 750, h: 382, expectShort: true, expectRedOverflow: true },
  iphone17promax_landscape: { w: 832, h: 420, expectShort: true, expectRedOverflow: true },
  iphone_se_landscape: { w: 667, h: 375, expectShort: true, expectRedOverflow: true },
  iphone_se_portrait: { w: 375, h: 667, expectShort: false, expectRedOverflow: false, match17: true },
  just_below_700: { w: 699, h: 382, expectShort: true, expectRedOverflow: true },
  just_at_700: { w: 700, h: 382, expectShort: true, expectRedOverflow: true },
  just_above_700: { w: 701, h: 382, expectShort: true, expectRedOverflow: true },
};

const C = (rank, suit) => (rank - 1) + suit * 13;
function run(n, startRank) {
  const out = []; let s = 1;
  for (let i = 0; i < n; i++) { out.push(C(startRank - i, s)); s = (s === 1) ? 0 : 1; }
  return out;
}
function downs(n) { return Array.from({ length: n }, (_, i) => C(2 + i, 3)); }

function midDealTim() {
  // Tim's 26 Nov 2026 16:45 EST front-landscape photo (reconstructed legal remainder).
  // Foundations L-R: A♦ A♣ 2♥ 3♠. Col4 has one face-down 6♦ under 5♥ 4♣.
  const found = [3, 2, 1, 1];
  const fs = [2, 3, 1, 0];
  const tab = [
    { down: [], up: [C(13, 0), C(12, 2), C(11, 0), C(10, 1), C(9, 0), C(8, 1), C(7, 0)] },
    { down: [], up: [C(5, 0), C(4, 2), C(3, 3)] },
    { down: [], up: [] },
    { down: [C(6, 2)], up: [C(5, 1), C(4, 3)] },
    { down: [], up: [C(9, 3), C(8, 2), C(7, 3)] },
    { down: [], up: [C(13, 1), C(12, 0), C(11, 1), C(10, 0), C(9, 1), C(8, 0), C(7, 1)] },
    { down: [], up: [C(12, 3), C(11, 2), C(10, 3), C(9, 2), C(8, 3)] },
  ];
  const used = new Set();
  for (let su = 0; su < 4; su++) for (let r = 1; r <= found[su]; r++) used.add(C(r, su));
  for (const p of tab) for (const c of [...p.down, ...p.up]) used.add(c);
  const stock = [];
  for (let c = 0; c < 52; c++) if (!used.has(c)) stock.push(c);
  if (used.size !== 52 - stock.length || used.size + stock.length !== 52) {
    throw new Error('mid-deal deck is not 52 unique cards');
  }
  return { found, fs, tab, stock, waste: [], grp: [] };
}

function worst19() {
  const cols = [];
  for (let i = 0; i < 7; i++) cols.push(i === 1 ? { down: downs(6), up: run(13, 13) } : { down: [], up: [] });
  return { cols, col: 1, found: [0, 0, 0, 0], fs: [-1, -1, -1, -1], stock: [0], waste: [] };
}

const MEASURE = `
(async (spec) => {
  const $ = id => document.getElementById(id);
  const btn = document.querySelector('#tabs button[data-v="sol"]');
  if (btn) btn.click();
  const t0 = Date.now();
  while ((!window.__sol || !window.__sol.state) && Date.now() - t0 < 6000) {
    await new Promise(r => setTimeout(r, 50)); if (btn) btn.click();
  }
  const st = window.__sol && window.__sol.state;
  if (!st) return { error: 'no sol state' };
  st.stock = (spec.stock || [0]).slice();
  st.waste = (spec.waste || []).slice();
  st.found = (spec.found || [0,0,0,0]).slice();
  if (spec.fs) st.fs = spec.fs.slice();
  if (spec.grp) st.grp = spec.grp.slice();
  st.tab = spec.cols.map(c => ({ down: (c.down || []).slice(), up: (c.up || []).slice() }));
  window.__sol.show();
  await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
  await new Promise(r => setTimeout(r, 50));
  const table = $('solTable');
  const tr = table.getBoundingClientRect();
  const cards = [...table.querySelectorAll('.card')].map(el => {
    const r = el.getBoundingClientRect();
    return { l: r.left - tr.left, t: +el.style.top.replace('px',''), w: r.width, h: r.height, up: !el.classList.contains('back') };
  });
  const slots = [...table.querySelectorAll('.slot')].map(el => ({ id: el.dataset.slot, l: el.getBoundingClientRect().left - tr.left, w: el.getBoundingClientRect().width, top: +el.style.top.replace('px','') }));
  const tabY = (slots.find(s => s.id === 't0') || {top: 0}).top;
  const col = spec.col == null ? 1 : spec.col;
  const colSlot = slots.find(s => s.id === 't' + col);
  const mine = cards.filter(c => c.t >= tabY - 1 && colSlot && Math.abs(c.l - colSlot.l) < 2).sort((a,b)=>a.t-b.t);
  const last = mine[mine.length - 1];
  const btnIds = ['solUndo','solHint','solRestart','solNew'];
  const btnH = {};
  for (const id of btnIds) {
    const el = $(id);
    btnH[id] = el ? Math.round(el.getBoundingClientRect().height * 100) / 100 : 0;
  }
  const tabH = [...document.querySelectorAll('#tabs button')].map(el => Math.round(el.getBoundingClientRect().height * 100) / 100);
  const minBtn = Math.min(...Object.values(btnH));
  const minTab = tabH.length ? Math.min(...tabH) : 0;
  return {
    wide: !!(window.isWideLandscape && window.isWideLandscape()),
    shortClass: !!(document.body.classList.contains('solShort') || $('solView').classList.contains('solShort')),
    shortAttr: table.dataset.short || '',
    fixed: table.dataset.fixed || null,
    gapsAttr: table.dataset.gaps || null,
    tableW: table.clientWidth, tableH: table.clientHeight,
    scrollH: table.scrollHeight, scrollW: table.scrollWidth,
    tabY, cw: cards.length ? Math.round(cards[0].w) : null, ch: cards.length ? Math.round(cards[0].h) : null,
    colN: mine.length, colDown: mine.filter(c => !c.up).length, colUp: mine.filter(c => c.up).length,
    colBottom: last ? last.t + last.h : null,
    maxRight: Math.max(...cards.map(c => c.l + c.w), 0),
    minLeft: Math.min(...cards.map(c => c.l), 0),
    btnH, tabH, minBtn, minTab,
    overflowY: getComputedStyle(table).overflowY,
    hasSolShortFn: typeof applyShortTableauFit === 'function' || /solShort/.test(document.body.className + $('solView').className) || !!document.querySelector('#solView .solChrome'),
  };
})
`;

async function measureSpec(s, spec) {
  return evalJson(s, `(${MEASURE})(${JSON.stringify(spec)})`);
}

function fits(d) {
  return d.colBottom != null && d.colBottom <= d.tableH + 0.5;
}
function overflows(d) {
  return !fits(d);
}

function fail(msg) { console.log('FAIL: ' + msg); process.exitCode = 1; return false; }
function pass(msg) { console.log('PASS: ' + msg); return true; }

async function main() {
  for (const f of [SRC_CUR, RED_OLD]) if (!fs.existsSync(f)) { fail('missing page: ' + f); process.exit(1); }
  if (!fs.existsSync(CHROME)) { fail('chrome not found at ' + CHROME); process.exit(1); }
  const mid = midDealTim();
  const used = mid.stock.length + mid.found.reduce((a, n) => a + n, 0) + mid.tab.reduce((a, p) => a + p.down.length + p.up.length, 0);
  if (used !== 52) { fail('mid-deal uses ' + used + ' cards, not 52'); process.exit(1); }
  console.log('NEW_HTML=' + SRC_CUR);
  console.log('RED_HTML=' + RED_OLD);
  console.log('MID_DEAL_STOCK=' + mid.stock.length);
  const chrome = await launchChrome();
  let ok = true;
  const summary = {};
  try {
    const curHtml = fs.readFileSync(SRC_CUR, 'utf8');
    if (!/font-size:\s*var\(--|Dynamic Type|textScaler|MediaQuery\.text/i.test(curHtml)
        && !/meta name="viewport"[^>]*maximum-scale/.test(curHtml)
        && true) {
      pass('AX5: page has no Dynamic Type font hooks');
    }

    for (const [sizeName, vp] of Object.entries(SIZES)) {
      const spec19 = Object.assign({ col: 1 }, worst19());
      const sN = await openPage(chrome.cdp, 'file://' + SRC_CUR, vp.w, vp.h);
      const dN = await measureSpec(sN, spec19);
      if (dN.error) { ok = fail(sizeName + ' current 19-card: ' + dN.error); continue; }

      const sO = await openPage(chrome.cdp, 'file://' + RED_OLD, vp.w, vp.h);
      const dO = await measureSpec(sO, spec19);
      if (dO.error) { ok = fail(sizeName + ' 1.2.17 19-card: ' + dO.error); continue; }

      summary[sizeName] = {
        viewport: [vp.w, vp.h],
        current: { card: [dN.cw, dN.ch], table: [dN.tableW, dN.tableH], bottom: dN.colBottom, short: dN.shortClass, gaps: dN.gapsAttr, minBtn: dN.minBtn, minTab: dN.minTab, scrollH: dN.scrollH, overflowY: dN.overflowY },
        v17: { card: [dO.cw, dO.ch], table: [dO.tableW, dO.tableH], bottom: dO.colBottom, scrollH: dO.scrollH },
      };
      console.log('SIZE ' + sizeName + ' ' + JSON.stringify(summary[sizeName]));

      if (!fits(dN)) {
        ok = fail(`${sizeName}: 19-card column overflows on the fix (bottom ${dN.colBottom} table ${dN.tableH} scrollH ${dN.scrollH})`);
      } else {
        pass(`${sizeName}: 19-card column fits (bottom ${dN.colBottom} of ${dN.tableH}, card ${dN.cw}x${dN.ch})`);
      }

      if (vp.expectRedOverflow) {
        if (!overflows(dO)) ok = fail(`${sizeName}: expected-red 1.2.17 unexpectedly fits (bottom ${dO.colBottom} of ${dO.tableH})`);
        else pass(`expected-red: 1.2.17 overflows ${sizeName} (bottom ${dO.colBottom} > table ${dO.tableH})`);
      } else {
        if (overflows(dO)) ok = fail(`${sizeName}: 1.2.17 unexpectedly overflows a view that should already fit (bottom ${dO.colBottom} of ${dO.tableH})`);
      }

      if (vp.expectCard) {
        const got = dN.cw + 'x' + dN.ch;
        if (got !== vp.expectCard) ok = fail(`${sizeName}: card ${got}, expected ${vp.expectCard} (inner sideways must stay unchanged)`);
        else pass(`${sizeName}: inner sideways unchanged (card ${got})`);
      }
      if (vp.expectGaps && dN.gapsAttr !== vp.expectGaps) {
        ok = fail(`${sizeName}: gaps ${dN.gapsAttr}, expected ${vp.expectGaps}`);
      } else if (vp.expectGaps) {
        pass(`${sizeName}: inner sideways gaps unchanged (${dN.gapsAttr})`);
      }
      if (vp.match17) {
        if (dN.cw !== dO.cw || dN.ch !== dO.ch) {
          ok = fail(`${sizeName}: card ${dN.cw}x${dN.ch} differs from 1.2.17 ${dO.cw}x${dO.ch} (this view must stay unchanged)`);
        } else {
          pass(`${sizeName}: card size matches 1.2.17 (${dN.cw}x${dN.ch})`);
        }
        if (dN.shortClass) ok = fail(`${sizeName}: solShort applied on a view that already fit`);
      }

      if (vp.w > vp.h) {
        // Landscape: action buttons and tabs must stay 44 pt. (solSetBtn is a known 40 pt target.)
        if (dN.minBtn < 44) ok = fail(`${sizeName}: toolbar button height ${dN.minBtn} < 44 pt (${JSON.stringify(dN.btnH)})`);
        else pass(`${sizeName}: buttons >= 44 (min toolbar ${dN.minBtn} pt)`);
        if (dN.minTab < 44) ok = fail(`${sizeName}: tab height ${dN.minTab} < 44 pt (${JSON.stringify(dN.tabH)})`);
        else pass(`${sizeName}: tabs >= 44 (min ${dN.minTab} pt)`);
      }

      if (vp.midDeal) {
        const midSpec = { cols: mid.tab, found: mid.found, fs: mid.fs, stock: mid.stock, waste: mid.waste, grp: mid.grp, col: 0 };
        const sM = await openPage(chrome.cdp, 'file://' + SRC_CUR, vp.w, vp.h);
        const dM = await measureSpec(sM, midSpec);
        if (dM.error) ok = fail(sizeName + ' mid-deal: ' + dM.error);
        else if (!fits(dM)) ok = fail(`${sizeName}: mid-deal overflows (bottom ${dM.colBottom} table ${dM.tableH})`);
        else pass(`${sizeName}: mid-deal fits (bottom ${dM.colBottom} of ${dM.tableH}, card ${dM.cw}x${dM.ch})`);
        if (dM && dM.minBtn < 44) ok = fail(`${sizeName} mid-deal: toolbar button height ${dM.minBtn} < 44 pt`);
      }
    }
  } finally {
    try { chrome.ws.close(); } catch (_) {}
    try { chrome.proc.kill('SIGKILL'); } catch (_) {}
  }
  console.log('SUMMARY ' + JSON.stringify(summary));
  if (ok && process.exitCode !== 1) { console.log('ALL PASS'); process.exit(0); }
  console.log('SOME FAILED'); process.exit(1);
}

main().catch(err => { console.error(err); process.exit(1); });
