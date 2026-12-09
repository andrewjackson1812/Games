#!/usr/bin/env node
/* Games 1.2.13 auto-check: in wide landscape, every face-up tableau card
   shows a readable rank+suit strip, and the stack stays inside the table.
   Covers stacks of 1..13 face-up cards (v1.2.14: 13 is the real face-up max, K..A,
   proven in sol_fixed_size_test.js; 14..19 face-up cannot happen), and the same with
   face-down cards including the 6+13 = 19 worst case.
   Expected-red: 1.2.12 bunches tall columns to 10–12px and clips a 19-card
   stack. Green: current page passes.
*/
'use strict';

const fs = require('fs');
const http = require('http');
const path = require('path');
const { spawn } = require('child_process');

const SRC = path.resolve(__dirname, '../../assets/web/index.html');
const RED = process.env.FAN_RED_HTML || '/workspace/games_1.2.12_22/source/assets/web/index.html';
const CHROME = process.env.CHROME || '/usr/bin/google-chrome-stable';
const W = 867, H = 669;

// Rank+suit index on these skins is ~16.8% of card height (~26px at 155px).
// The app uses max(16, round(ch * 0.20)); allow 1px rounding slack.
function minStrip(ch) { return Math.max(16, Math.round(ch * 0.20) - 1); }

const C = (rank, suit) => (rank - 1) + suit * 13;
function seqUp(n, startRank, startSuit) {
  const out = [];
  let r = startRank, s = startSuit;
  for (let i = 0; i < n; i++) {
    out.push(C(Math.max(1, r), s));
    r -= 1;
    s = (s + (s % 2 === 0 ? 1 : 3)) % 4;
  }
  return out;
}

function fail(msg) { console.log('FAIL: ' + msg); process.exitCode = 1; return false; }
function pass(msg) { console.log('PASS: ' + msg); return true; }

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
  const dir = fs.mkdtempSync('/tmp/games1213-fanchk-');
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

const MEASURE = `
(async (spec) => {
  const $ = id => document.getElementById(id);
  function showSol() {
    const btn = document.querySelector('#tabs button[data-v="sol"]');
    if (btn) btn.click();
  }
  showSol();
  const t0 = Date.now();
  while ((!window.__sol || !window.__sol.state) && Date.now() - t0 < 4000) {
    await new Promise(r => setTimeout(r, 50));
    showSol();
  }
  const st = window.__sol && window.__sol.state;
  if (!st) return { error: 'no sol state' };
  st.stock = [0]; // keep maybeFinish from auto-clearing a fully face-up table
  st.waste = [];
  st.found = [0,0,0,0];
  st.tab = spec.cols.map(c => ({ down: (c.down || []).slice(), up: (c.up || []).slice() }));
  window.__sol.show();
  await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
  const table = $('solTable');
  const slots = [...table.querySelectorAll('.slot')].map(el => ({
    id: el.dataset.slot, top: +el.style.top.replace('px','')
  }));
  const tabY = (slots.find(s => s.id && s.id.startsWith('t')) || {top: 0}).top;
  const cards = [...table.querySelectorAll('.card')].map(el => ({
    left: +el.style.left.replace('px',''),
    top: +el.style.top.replace('px',''),
    w: el.getBoundingClientRect().width,
    h: el.getBoundingClientRect().height,
    faceUp: !el.classList.contains('back'),
  }));
  const tabCards = cards.filter(c => c.top >= tabY - 1).sort((a,b) => a.left - b.left || a.top - b.top);
  const colMap = new Map();
  for (const c of tabCards) {
    const key = Math.round(c.left);
    if (!colMap.has(key)) colMap.set(key, []);
    colMap.get(key).push(c);
  }
  const columns = [...colMap.keys()].sort((a,b)=>a-b).map((x, i) => {
    const cs = colMap.get(x).sort((a,b)=>a.top-b.top);
    const offs = [];
    for (let k = 1; k < cs.length; k++) offs.push(Math.round((cs[k].top - cs[k-1].top)*10)/10);
    const last = cs[cs.length-1];
    const bottom = last.top + last.h;
    const strips = [];
    for (let k = 0; k < cs.length; k++) {
      if (!cs[k].faceUp) continue;
      const vis = (k === cs.length-1) ? cs[k].h : (cs[k+1].top - cs[k].top);
      strips.push({ k, vis: Math.round(vis*10)/10, isTop: k === cs.length-1 });
    }
    const covered = strips.filter(s => !s.isTop);
    return {
      i, n: cs.length,
      down: cs.filter(c => !c.faceUp).length,
      up: cs.filter(c => c.faceUp).length,
      cw: cs[0].w, ch: cs[0].h, offs,
      lastBottom: bottom,
      leftover: Math.round((table.clientHeight - bottom)*10)/10,
      clips: bottom > table.clientHeight + 1,
      minUpStrip: covered.length ? Math.min(...covered.map(s => s.vis)) : null,
      strips: covered,
    };
  });
  return {
    wide: !!(window.isWideLandscape && window.isWideLandscape()),
    tableH: table.clientHeight, tableW: table.clientWidth,
    scrollH: table.scrollHeight, tabY, columns,
  };
})
`;

function emptyOthers(special) {
  const cols = [];
  for (let i = 0; i < 7; i++) cols.push(i === 2 ? special : { down: [], up: [C(2 + (i % 8), i % 4)] });
  return { cols };
}

function judgeColumns(data, label) {
  const problems = [];
  if (!data || data.error) return [`${label}: ${data && data.error || 'no data'}`];
  if (!data.wide) problems.push(`${label}: isWideLandscape was false`);
  if (data.scrollH > data.tableH + 1) problems.push(`${label}: table scrolls (${data.scrollH} > ${data.tableH})`);
  for (const c of data.columns || []) {
    const need = minStrip(c.ch);
    if (c.clips) problems.push(`${label} col ${c.i}: stack bottom ${c.lastBottom} exceeds table ${data.tableH} (leftover ${c.leftover})`);
    if (c.minUpStrip != null && c.minUpStrip < need) {
      problems.push(`${label} col ${c.i}: face-up strip ${c.minUpStrip}px < min ${need}px (ch=${c.ch}, up=${c.up}, down=${c.down})`);
    }
    if (c.cw < 48) problems.push(`${label} col ${c.i}: card width ${c.cw}px is below the readable floor`);
  }
  return problems;
}

async function measureSpec(s, spec) {
  return evalJson(s, `(${MEASURE})(${JSON.stringify(spec)})`);
}

async function runCases(s, label, cases) {
  const results = [];
  for (const [name, spec] of cases) {
    const data = await measureSpec(s, spec);
    const problems = judgeColumns(data, `${label} ${name}`);
    results.push({ name, data, problems });
  }
  return results;
}

function buildGreenCases() {
  const cases = [];
  // 1..13 face-up in one column (v1.2.14: the rules allow at most 13 face-up, K..A)
  for (let n = 1; n <= 13; n++) {
    cases.push([`up${n}`, emptyOthers({ down: [], up: seqUp(n, 13, 1) })]);
  }
  // face-down + face-up, including the 6+13=19 worst case and shorter mixes
  for (const [d, u] of [[1, 3], [2, 8], [3, 10], [4, 8], [6, 7], [6, 13], [2, 12]]) {
    cases.push([`down${d}_up${u}`, emptyOthers({
      down: Array.from({ length: d }, (_, i) => C(3 + i, 3)),
      up: seqUp(u, 13, 2),
    })]);
  }
  // Tim-like mixed mid-game
  cases.push(['tim_like', { cols: [
    { down: [], up: [C(13,0)] },
    { down: [C(2,3)], up: [C(13,2), C(12,0), C(11,2)] },
    { down: [C(4,0), C(9,3)], up: [C(12,2), C(11,3), C(10,0), C(9,1), C(8,2), C(7,3), C(6,0), C(6,1)] },
    { down: [], up: [C(5,2), C(4,3)] },
    { down: [C(7,0), C(2,1), C(10,3), C(3,0)], up: [C(8,1), C(7,2)] },
    { down: [C(1,0), C(1,1)], up: [C(13,3), C(12,1), C(11,0)] },
    { down: [], up: [C(5,3)] },
  ]}]);
  return cases;
}

function buildRedCases() {
  // The cases that 1.2.12 is known to fail (bunched 8-up, clipped 12 and 19).
  return [
    ['tim_8up', emptyOthers({ down: [C(4,0), C(9,3)], up: [C(12,2), C(11,3), C(10,0), C(9,1), C(8,2), C(7,3), C(6,0), C(6,1)] })],
    ['long12', emptyOthers({ down: [C(2,3), C(4,0)], up: seqUp(12, 13, 2) })],
    ['worst19', emptyOthers({ down: [C(7,3), C(8,0), C(9,1), C(10,2), C(11,3), C(12,0)], up: seqUp(13, 13, 1) })],
  ];
}

async function main() {
  if (!fs.existsSync(SRC)) { fail('missing current page: ' + SRC); process.exit(1); }
  if (!fs.existsSync(RED)) { fail('missing 1.2.12 red-control page: ' + RED); process.exit(1); }
  if (!fs.existsSync(CHROME)) { fail('chrome not found at ' + CHROME); process.exit(1); }

  console.log('NEW_HTML=' + SRC);
  console.log('RED_HTML=' + RED);
  const chrome = await launchChrome();
  let ok = true;
  try {
    // Expected-red: 1.2.12 must FAIL the readable-strip / no-clip rule
    const sRed = await openPage(chrome.cdp, 'file://' + RED, W, H);
    const redResults = await runCases(sRed, '1.2.12', buildRedCases());
    const redFailed = redResults.filter(r => r.problems.length);
    if (!redFailed.length) {
      ok = fail('expected-red: 1.2.12 unexpectedly passed the readable-strip checks');
    } else {
      const detail = redFailed.map(r => r.name + ': ' + r.problems.join(' | ')).join(' ;; ');
      pass('expected-red: 1.2.12 fails readable-strip/fit as expected (' + redFailed.map(r => r.name).join(', ') + ')');
      console.log('RED_DETAIL ' + detail);
    }

    // Green: current build must pass every 1..13 face-up and mixed stack (up to 6+13)
    const sNew = await openPage(chrome.cdp, 'file://' + SRC, W, H);
    const greenCases = buildGreenCases();
    const greenResults = await runCases(sNew, '1.2.13', greenCases);
    let greenFail = 0;
    for (const r of greenResults) {
      if (r.problems.length) {
        greenFail++;
        ok = fail(r.problems.join('; '));
        const c = (r.data && r.data.columns || []).find(col => col.up > 1);
        if (c) console.log('  measured col', JSON.stringify({ i:c.i, cw:c.cw, ch:c.ch, down:c.down, up:c.up, minUpStrip:c.minUpStrip, leftover:c.leftover, clips:c.clips }));
      }
    }
    if (!greenFail) {
      pass(`1.2.13: all ${greenCases.length} wide-landscape stack cases fit with a readable face-up strip`);
    }

    // Portrait must not take the wide path
    const sPort = await openPage(chrome.cdp, 'file://' + SRC, 390, 844);
    const pData = await measureSpec(sPort, emptyOthers({ down: [], up: seqUp(3, 13, 0) }));
    if (pData.wide) ok = fail('phone portrait: isWideLandscape was true');
    else pass('phone portrait: isWideLandscape is false (fan fit is landscape-only)');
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

main().catch(err => { console.error('ERROR', err && err.stack || err); process.exit(2); });
