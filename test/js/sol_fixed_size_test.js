#!/usr/bin/env node
/* Games 1.2.14 auto-check (Tim, Nov 22, 2026): in wide landscape (open iPhone Duo
   inner screen sideways), Solitaire uses ONE card size for the whole game: the size
   at which the longest possible tableau column (6 face-down + 13 face-up = 19, proven
   here from the real rules engine) fits. Card size must stay the same from a fresh
   deal and a near-empty table through a column growing from 1 to the max, and the
   19-card column must fit with no clipping or overflow in either direction.
   Expected-red: 1.2.13 rescales cards as a column grows. Green: this build.
   Env: SIZE_NEW_HTML (default: this tree), SIZE_RED_HTML (default: test/fixtures/index_1.2.13.html, the shipped 1.2.13 page).
*/
'use strict';

const fs = require('fs');
const http = require('http');
const path = require('path');
const { spawn } = require('child_process');


const SRC_CUR = process.env.SIZE_NEW_HTML || path.resolve(__dirname, '../../assets/web/index.html');
const RED_OLD = process.env.SIZE_RED_HTML || path.resolve(__dirname, '../fixtures/index_1.2.13.html');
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
  const dir = fs.mkdtempSync('/tmp/games1214-fixchk-');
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
    expression, awaitPromise: true, returnByValue: true, timeout: 20000,
  });
  if (r.exceptionDetails) throw new Error('eval error: ' + JSON.stringify(r.exceptionDetails));
  return r.result.value;
}

async function evalJson(s, expression) {
  const r = await s('Runtime.evaluate', {
    expression, awaitPromise: true, returnByValue: true, timeout: 20000,
  });
  if (r.exceptionDetails) throw new Error('eval error: ' + JSON.stringify(r.exceptionDetails));
  return r.result.value;
}


// Viewports (CSS px = pt). Open-Duo inner landscape WebView after the 84 pt right
// status-column inset: 867x669 (same size as the 1.2.12/1.2.13 work). Regular iPhone
// landscape WebViews (after SafeArea) also take the wide path (width >= 700), so they
// are checked for the same constant-size rule.
// v1.2.15: real iPhone Duo inner sideways insets are R84 and B34 (safearea.info, Xcode 27.1,
// read Nov 22, 2026 19:30 EST; same values as Map's duo_three_views), so the WebView is
// 867x635. 867x669 (no bottom inset) was the size used for 1.2.12-1.2.14 and is kept too.
const SIZES = {
  duo_inner_landscape: { w: 867, h: 635 },
  duo_inner_landscape_nobottom: { w: 867, h: 669 },
};
const OLD14 = process.env.GAPS_RED_HTML || path.resolve(__dirname, '../fixtures/index_1.2.14.html');
// Regular iPhone landscape WebViews (after SafeArea). v1.2.18: these must fit a 19-card
// column (fits_all_orientations). 1.2.13/1.2.17 overflow here (expected-red). Inner
// landscape sizes above stay unchanged (58x81, fixed 8/16 gaps).
const SHORT_SIZES = {
  iphone17pro_landscape: { w: 750, h: 382 },   // 874x402 minus 62+62 side insets, 20 bottom
  iphone17promax_landscape: { w: 832, h: 420 }, // 956x440 minus 62+62, 20 bottom
  iphone_se_landscape: { w: 667, h: 375 },      // under 700 wide: not the wide path at all
};

const C = (rank, suit) => (rank - 1) + suit * 13;
// Descending alternating-color run starting at startRank (K=13).
function run(n, startRank) {
  const out = []; let s = 1; // hearts first (red), then spades (black), ...
  for (let i = 0; i < n; i++) { out.push(C(startRank - i, s)); s = (s === 1) ? 0 : 1; }
  return out;
}
function downs(n) { return Array.from({ length: n }, (_, i) => C(2 + i, 3)); }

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
  if (spec.cols) {
    st.stock = [0]; st.waste = []; st.found = [0,0,0,0];
    st.tab = spec.cols.map(c => ({ down: (c.down || []).slice(), up: (c.up || []).slice() }));
  } else if (spec.deal) {
    const d = SOL.deal(spec.deal, 'flip');
    st.stock = d.stock; st.waste = []; st.found = [0,0,0,0]; st.tab = d.tab;
  }
  window.__sol.show();
  await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
  const table = $('solTable');
  const tr = table.getBoundingClientRect();
  const cards = [...table.querySelectorAll('.card')].map(el => {
    const r = el.getBoundingClientRect();
    return { l: r.left - tr.left, t: +el.style.top.replace('px',''), w: r.width, h: r.height, up: !el.classList.contains('back') };
  });
  const slots = [...table.querySelectorAll('.slot')].map(el => ({ id: el.dataset.slot, l: el.getBoundingClientRect().left - tr.left, w: el.getBoundingClientRect().width, top: +el.style.top.replace('px','') }));
  const tabY = (slots.find(s => s.id === 't0') || {top: 0}).top;
  const col = spec.col == null ? 6 : spec.col;
  const colSlot = slots.find(s => s.id === 't' + col);
  const mine = cards.filter(c => c.t >= tabY - 1 && colSlot && Math.abs(c.l - colSlot.l) < 1).sort((a,b)=>a.t-b.t);
  let minStrip = null;
  for (let k = 0; k < mine.length - 1; k++) if (mine[k].up) { const v = mine[k+1].t - mine[k].t; minStrip = minStrip == null ? v : Math.min(minStrip, v); }
  const last = mine[mine.length - 1];
  const sizes = [...new Set(cards.map(c => c.w.toFixed(2) + 'x' + c.h.toFixed(2)))];
  // v1.2.15: every gap between neighboring tableau cards, by the type of the upper card.
  const byCol = new Map();
  for (const c of cards.filter(c => c.t >= tabY - 1)) { const k = Math.round(c.l); if (!byCol.has(k)) byCol.set(k, []); byCol.get(k).push(c); }
  const gapsD = new Set(), gapsU = new Set();
  for (const cs of byCol.values()) { cs.sort((a, b) => a.t - b.t); for (let k = 0; k < cs.length - 1; k++) (cs[k].up ? gapsU : gapsD).add(Math.round((cs[k + 1].t - cs[k].t) * 100) / 100); }
  return {
    wide: !!(window.isWideLandscape && window.isWideLandscape()),
    fixed: table.dataset.fixed || null,
    gapsD: [...gapsD], gapsU: [...gapsU], gapsAttr: table.dataset.gaps || null,
    geo: cards.map(c => [c.l, c.t, c.w, c.h, c.up ? 1 : 0].map(v => Math.round(v * 100) / 100).join(',')).join(';'),
    maxColumn: window.__sol.maxColumn || null,
    tableW: table.clientWidth, tableH: table.clientHeight, scrollH: table.scrollHeight, scrollW: table.scrollWidth,
    tabY, sizes, cw: cards.length ? cards[0].w : null, ch: cards.length ? cards[0].h : null,
    colN: mine.length, colDown: mine.filter(c => !c.up).length, colUp: mine.filter(c => c.up).length,
    colBottom: last ? last.t + last.h : null, minStrip,
    maxRight: Math.max(...cards.map(c => c.l + c.w), ...slots.map(s => s.l + s.w)),
    minLeft: Math.min(...cards.map(c => c.l), ...slots.map(s => s.l)),
  };
})
`;

async function measureSpec(s, spec) {
  return evalJson(s, `(${MEASURE})(${JSON.stringify(spec)})`);
}

// Column 6 (7th): 6 face-down + 1..13 face-up (7..19 cards); column 2: 0 down + 1..13 up.
// Plus a real opening deal and a near-empty table (kings only), so "constant" covers the
// whole game, not just one growing column.
function growthCases() {
  const cases = [];
  cases.push(['opening_deal_seed7', { deal: 7, col: 6 }]);
  cases.push(['kings_only', { col: 6, cols: [0,1,2,3,4,5,6].map(i => ({ down: [], up: i < 4 ? [C(13, i)] : [] })) }]);
  for (let d of [0, 6]) {
    const col = d ? 6 : 2;
    for (let u = 1; u <= 13; u++) {
      const cols = [];
      for (let i = 0; i < 7; i++) cols.push(i === col ? { down: downs(d), up: run(u, 13) } : { down: [], up: [] });
      cases.push([`col${col}_down${d}_up${u}_n${d + u}`, { col, cols }]);
    }
  }
  return cases;
}

// helpers
function fail(msg) { console.log('FAIL: ' + msg); process.exitCode = 1; return false; }
function pass(msg) { console.log('PASS: ' + msg); return true; }

// ---- rules: prove the longest possible column from the real SOL engine ----
async function rulesCheck(s) {
  return evalJson(s, `(() => {
    const out = { maxDealtDown: 0, dealtUp: new Set(), runOk: true, aceBlocks: true, emptyNonKing: false, randMax: 0, randDownGrew: false, games: 0 };
    for (let seed = 1; seed <= 3000; seed++) {
      const d = SOL.deal(seed, seed % 2 ? 'flip' : 'std');
      d.tab.forEach(p => { out.maxDealtDown = Math.max(out.maxDealtDown, p.down.length); out.dealtUp.add(p.up.length); });
    }
    out.dealtUp = [...out.dealtUp];
    // A face-up run must descend one rank, alternating color: K(13) .. A(1) is the longest.
    const s = SOL.deal(1, 'flip'); s.tab = [0,1,2,3,4,5,6].map(() => ({ down: [], up: [] }));
    const C = (r, su) => (r - 1) + su * 13;
    for (let r = 1; r <= 12; r++) if (SOL.canStack(s, C(r, 1), 0)) out.emptyNonKing = true;
    if (!SOL.canStack(s, C(13, 0), 0)) out.runOk = false;
    s.tab[0].up.push(C(13, 0));
    let su = 1;
    for (let r = 12; r >= 1; r--) { const c = C(r, su); if (!SOL.canStack(s, c, 0)) out.runOk = false; s.tab[0].up.push(c); su = su === 1 ? 0 : 1; }
    // Nothing can go on an Ace (rank 0 does not exist).
    for (let c = 0; c < 52; c++) if (SOL.canStack(s, c, 0)) out.aceBlocks = false;
    out.runLen = s.tab[0].up.length;
    // Random legal play: face-down counts never grow, columns never exceed 19.
    const rnd = SOL.rng(12345);
    for (let g = 0; g < 400; g++) {
      const t = SOL.deal(1000 + g, g % 2 ? 'flip' : 'std');
      const down0 = t.tab.map(p => p.down.length);
      for (let step = 0; step < 400; step++) {
        const ms = [{t:'d'}];
        for (let i = 0; i < 7; i++) { ms.push({t:'tf', from:i}); ms.push({t:'wt', to:i});
          for (let j = 0; j < 7; j++) for (let n = 1; n <= t.tab[i].up.length; n++) ms.push({t:'tt', from:i, to:j, n});
          for (let f = 0; f < 4; f++) ms.push({t:'ft', suit:f, to:i}); }
        ms.push({t:'wf'});
        const ok = ms.filter(m => SOL.legal(t, m));
        if (!ok.length) break;
        SOL.apply(t, ok[Math.floor(rnd() * ok.length)]);
        t.tab.forEach((p, i) => { if (p.down.length > down0[i]) out.randDownGrew = true; out.randMax = Math.max(out.randMax, p.down.length + p.up.length); });
      }
      out.games++;
    }
    return out;
  })()`);
}

async function main() {
  const CUR = SRC_CUR, OLD = RED_OLD;
  for (const f of [CUR, OLD]) if (!fs.existsSync(f)) { fail('missing page: ' + f); process.exit(1); }
  if (!fs.existsSync(CHROME)) { fail('chrome not found at ' + CHROME); process.exit(1); }
  console.log('NEW_HTML=' + CUR);
  console.log('RED_HTML=' + OLD);
  const chrome = await launchChrome();
  let ok = true;
  const summary = {};
  try {
    // 1) Rules: longest possible tableau column.
    {
      const s = await openPage(chrome.cdp, 'file://' + CUR, 867, 669);
      const r = await rulesCheck(s);
      console.log('RULES ' + JSON.stringify(r));
      const maxDown = r.maxDealtDown, maxUp = r.runLen;
      if (maxDown !== 6) ok = fail('rules: max dealt face-down is ' + maxDown + ', expected 6');
      if (JSON.stringify(r.dealtUp) !== '[1]') ok = fail('rules: deal gives other than 1 face-up per column');
      if (!r.runOk || maxUp !== 13) ok = fail('rules: K..A run not stackable (len ' + maxUp + ')');
      if (!r.aceBlocks) ok = fail('rules: a card can go on an Ace');
      if (r.emptyNonKing) ok = fail('rules: a non-King can start an empty column');
      if (r.randDownGrew) ok = fail('rules: random play grew a face-down count');
      if (r.randMax > maxDown + maxUp) ok = fail('rules: random play reached ' + r.randMax + ' > ' + (maxDown + maxUp));
      const mc = (await measureSpec(s, { deal: 3, col: 6 })).maxColumn;
      if (!mc || mc.down !== maxDown || mc.up !== maxUp) ok = fail('app maxColumn ' + JSON.stringify(mc) + ' != rules {down:' + maxDown + ',up:' + maxUp + '}');
      else pass(`rules: longest possible column = ${maxDown} face-down + ${maxUp} face-up = ${maxDown + maxUp} (deal, canStack, ${r.games} random games max ${r.randMax}); app maxColumn matches`);
    }

    // 2) Expected-red: 1.2.13 rescales the cards as a column grows on the Duo inner landscape.
    {
      const s = await openPage(chrome.cdp, 'file://' + OLD, 867, 669);
      const sizes = new Set(); const per = [];
      for (const [name, spec] of growthCases()) { const d = await measureSpec(s, spec); sizes.add(d.cw + 'x' + d.ch); per.push(name + '=' + d.cw); }
      if (sizes.size > 1) pass('expected-red: 1.2.13 fails constant card size (' + sizes.size + ' sizes: ' + [...sizes].join(', ') + ')');
      else ok = fail('expected-red: 1.2.13 unexpectedly kept one card size ' + [...sizes][0]);
      console.log('RED_DETAIL ' + per.join(' '));
    }

    // 2b) Expected-red: 1.2.14 keeps one card size but changes the gaps as columns grow.
    {
      const s = await openPage(chrome.cdp, 'file://' + OLD14, SIZES.duo_inner_landscape.w, SIZES.duo_inner_landscape.h);
      const allD = new Set(), allU = new Set();
      for (const [, spec] of growthCases()) { const d = await measureSpec(s, spec); d.gapsD.forEach(g => allD.add(g)); d.gapsU.forEach(g => allU.add(g)); }
      if (allD.size > 1 || allU.size > 1) pass(`expected-red: 1.2.14 fails fixed gaps (face-down {${[...allD].join(', ')}}, face-up {${[...allU].join(', ')}})`);
      else ok = fail('expected-red: 1.2.14 unexpectedly kept fixed gaps');
    }

    // 3) Green: current build keeps ONE card size for every case and the max column fits.
    for (const [sizeName, vp] of Object.entries(SIZES)) {
      const s = await openPage(chrome.cdp, 'file://' + CUR, vp.w, vp.h);
      const sizes = new Set(); let worst = null; const tabYs = new Set(); const allD = new Set(), allU = new Set();
      for (const [name, spec] of growthCases()) {
        const d = await measureSpec(s, spec);
        if (d.error) { ok = fail(sizeName + ' ' + name + ': ' + d.error); continue; }
        if (!d.wide) ok = fail(sizeName + ' ' + name + ': isWideLandscape false');
        if (d.fixed !== '1') ok = fail(sizeName + ' ' + name + ': fixed-size mode not on (data-fixed=' + d.fixed + ')');
        if (d.sizes.length !== 1) ok = fail(sizeName + ' ' + name + ': mixed card sizes on table ' + d.sizes.join(','));
        sizes.add(d.cw + 'x' + d.ch); tabYs.add(d.tabY);
        d.gapsD.forEach(g => allD.add(g)); d.gapsU.forEach(g => allU.add(g));
        if (name === 'col6_down6_up13_n19') worst = d;
      }
      const one = sizes.size === 1;
      if (!one) ok = fail(sizeName + ': card size changed during the game: ' + [...sizes].join(', '));
      if (tabYs.size !== 1) ok = fail(sizeName + ': tableau top moved: ' + [...tabYs].join(', '));
      if (allD.size !== 1 || allU.size !== 1) ok = fail(`${sizeName}: gaps change during the game: face-down {${[...allD].join(', ')}} face-up {${[...allU].join(', ')}}`);
      else pass(`${sizeName}: fixed gaps for all ${growthCases().length} states and every column: face-down ${[...allD][0]}px, face-up ${[...allU][0]}px`);
      if (!worst) { ok = fail(sizeName + ': no 19-card case'); continue; }
      const need = Math.max(16, Math.round(worst.ch * 0.20) - 1);
      const probs = [];
      if (worst.colN !== 19 || worst.colDown !== 6) probs.push('column has ' + worst.colN + ' cards (' + worst.colDown + ' down)');
      if (worst.colBottom > worst.tableH + 0.5) probs.push('bottom ' + worst.colBottom + ' > table ' + worst.tableH);
      if (worst.scrollH > worst.tableH + 1) probs.push('table scrolls ' + worst.scrollH + ' > ' + worst.tableH);
      if (worst.scrollW > worst.tableW + 1 || worst.maxRight > worst.tableW + 0.5 || worst.minLeft < -0.5) probs.push('width overflow (right ' + worst.maxRight + ' of ' + worst.tableW + ')');
      if (worst.minStrip < need) probs.push('face-up strip ' + worst.minStrip + ' < ' + need);
      if (worst.cw < 48) probs.push('card width ' + worst.cw + ' < 48');
      summary[sizeName] = { viewport: vp, table: [worst.tableW, worst.tableH], card: [worst.cw, worst.ch], tabY: worst.tabY, strip19: worst.minStrip, bottom19: worst.colBottom, gapDown: [...allD][0], gapUp: [...allU][0], cases: growthCases().length };
      console.log('SIZE ' + sizeName + ' ' + JSON.stringify(summary[sizeName]));
      if (probs.length) {
        ok = fail(sizeName + ': 19-card column: ' + probs.join('; '));
      } else if (one) {
        pass(`${sizeName}: one card size ${worst.cw}x${worst.ch} for all ${growthCases().length} states (deal, kings only, 1..13 up on 0 and 6 down); 19-card column fits (bottom ${worst.colBottom} of ${worst.tableH}, strip ${worst.minStrip}px, no overflow)`);
      }
    }

    // 3b) Short landscape tables (regular iPhones): v1.2.18 must fit a 19-card column
    // with one card size. 1.2.13 is the expected-red overflow control.
    for (const [sizeName, vp] of Object.entries(SHORT_SIZES)) {
      const sN = await openPage(chrome.cdp, 'file://' + CUR, vp.w, vp.h);
      const sizes = new Set();
      let worst = null, overflow = false;
      for (const [name, spec] of growthCases()) {
        const d = await measureSpec(sN, spec);
        if (d.error) { ok = fail(sizeName + ' ' + name + ': ' + d.error); continue; }
        if (d.cw && d.ch) sizes.add(Math.round(d.cw) + 'x' + Math.round(d.ch));
        if (name === 'col6_down6_up13_n19') worst = d;
      }
      if (!worst) { ok = fail(sizeName + ': no 19-card case'); continue; }
      const fits = worst.colBottom <= worst.tableH + 0.5;
      if (!fits) ok = fail(`${sizeName}: 19-card column overflows (bottom ${worst.colBottom} table ${worst.tableH} scrollH ${worst.scrollH})`);
      else if (sizes.size > 1) ok = fail(`${sizeName}: card size changed during the game: ${[...sizes].join(', ')}`);
      else pass(`${sizeName} (${vp.w}x${vp.h}): 19-card column fits (bottom ${worst.colBottom} of ${worst.tableH}, card ${[...sizes][0] || '?'} )`);

      const sO = await openPage(chrome.cdp, 'file://' + OLD, vp.w, vp.h);
      const old19 = await measureSpec(sO, growthCases().find(c => c[0] === 'col6_down6_up13_n19')[1]);
      const oldFits = old19.colBottom <= old19.tableH + 0.5;
      if (oldFits) ok = fail(`${sizeName}: expected-red 1.2.13 unexpectedly fits (bottom ${old19.colBottom} of ${old19.tableH})`);
      else pass(`expected-red: 1.2.13 overflows ${sizeName} (bottom ${old19.colBottom} > table ${old19.tableH})`);
    }

    // 4) Portrait does not take the wide path.
    {
      const s = await openPage(chrome.cdp, 'file://' + CUR, 390, 844);
      const d = await measureSpec(s, { deal: 7, col: 6 });
      if (d.wide) ok = fail('phone portrait took the wide path'); else pass('phone portrait: not wide (unchanged path)');
    }
  } finally {
    try { chrome.ws.close(); } catch (_) {}
    try { chrome.proc.kill('SIGKILL'); } catch (_) {}
  }
  console.log('SUMMARY ' + JSON.stringify(summary));
  if (ok && process.exitCode !== 1) { console.log('ALL PASS'); process.exit(0); }
  console.log('SOME FAILED'); process.exit(1);
}

main().catch(err => { console.error('ERROR', err && err.stack || err); process.exit(2); });

