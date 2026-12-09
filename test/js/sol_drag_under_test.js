#!/usr/bin/env node
/* Games 1.2.17 auto-check (Tim, Nov 24, 2026 16:24 EST): when you drag the top
   card(s) off a pile, the card(s) underneath stay visible.
   Cases:
     - foundation with 2+ cards (the reported bug: 2♣ lifted, A♣ must stay in the slot)
     - waste with 4 cards (lifting the top must show the next three, including the
       card that was hidden under the 3-card fan)
     - tableau: a 3-card run lifted off a column must leave the card under it
   Expected-red: 1.2.16 leaves the foundation slot empty and never draws the 4th
   waste card. Tableau already kept the under-card in 1.2.16 (still required green
   here). Green: this build passes all three.
   Env: DRAG_NEW_HTML (default: this tree), DRAG_RED_HTML (default: test/fixtures/index_1.2.16.html).
*/
'use strict';

const fs = require('fs');
const http = require('http');
const path = require('path');
const { spawn } = require('child_process');

const SRC = process.env.DRAG_NEW_HTML || path.resolve(__dirname, '../../assets/web/index.html');
const RED = process.env.DRAG_RED_HTML || path.resolve(__dirname, '../fixtures/index_1.2.16.html');
const CHROME = process.env.CHROME || '/usr/bin/google-chrome-stable';
const SHOTS = process.env.DRAG_SHOTS || path.resolve(__dirname, '../../../shots');
const W = 390, H = 844;

const C = (rank, suit) => (rank - 1) + suit * 13;
// Clubs in slot 0: A♣, 2♣. Waste 7♠ 8♥ 9♠ 10♥ (top). Col 6: 6♠ 5♥ 4♠ 3♥.
const ACE_C = C(1, 3), TWO_C = C(2, 3);
const WASTE = [C(7, 0), C(8, 1), C(9, 0), C(10, 1)]; // 7♠, 8♥, 9♠, 10♥
const TAB = [C(6, 0), C(5, 1), C(4, 0), C(3, 1)]; // 6♠, 5♥, 4♠, 3♥
const NAME = c => {
  const SUITS = ['♠', '♥', '♦', '♣'], RANKS = ['', 'A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
  return RANKS[(c % 13) + 1] + SUITS[(c / 13) | 0];
};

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
  const dir = fs.mkdtempSync('/tmp/games1217-dragchk-');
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

const SETUP_AND_DRAG = `
(async (spec) => {
  const C = (rank, suit) => (rank - 1) + suit * 13;
  const ACE_C = C(1, 3), TWO_C = C(2, 3);
  const WASTE = [C(7, 0), C(8, 1), C(9, 0), C(10, 1)];
  const TAB = [C(6, 0), C(5, 1), C(4, 0), C(3, 1)];
  function showSol() {
    const btn = document.querySelector('#tabs button[data-v="sol"]');
    if (btn) btn.click();
  }
  showSol();
  const t0 = Date.now();
  while ((!window.__sol || window.__sol.dealing || !window.__sol.state) && Date.now() - t0 < 8000) {
    await new Promise(r => setTimeout(r, 50));
    showSol();
  }
  const A = window.__sol;
  if (!A || !A.state) return { error: 'no sol state' };
  if (A.dealing) return { error: 'still dealing' };
  const st = A.state;
  st.stock = [C(13, 0)]; // keep maybeFinish from auto-clearing
  st.waste = WASTE.slice();
  st.grp = [4];
  st.found = [0, 0, 0, 2];
  st.fs = [3, -1, -1, -1];
  st.tab = [];
  for (let i = 0; i < 7; i++) st.tab.push({ down: [], up: [] });
  st.tab[6].up = TAB.slice();
  A.show();
  await new Promise(r => setTimeout(r, 80));

  function faceSrc(c) {
    const d = document.createElement('div');
    d.innerHTML = CARDSKIN.face(c);
    return d.querySelector('img').src;
  }
  function liveCard(c) {
    const want = faceSrc(c);
    return [...document.querySelectorAll('#solTable .card')].find(el => {
      const img = el.querySelector('img.cv');
      return img && img.src === want && el.dataset.k != null && el.dataset.k !== '';
    }) || null;
  }
  function anyCard(c) {
    const want = faceSrc(c);
    return [...document.querySelectorAll('#solTable .card')].find(el => {
      const img = el.querySelector('img.cv');
      return img && img.src === want && !el.classList.contains('drag');
    }) || null;
  }
  function hitAt(x, y) {
    const el = document.elementFromPoint(x, y);
    if (!el) return { kind: 'none' };
    const card = el.closest && el.closest('.card');
    if (card) {
      const img = card.querySelector('img.cv');
      const src = img && img.src;
      let c = null;
      for (let i = 0; i < 52; i++) { if (faceSrc(i) === src) { c = i; break; } }
      return { kind: 'card', c, dragged: card.classList.contains('drag'), transform: card.style.transform || '' };
    }
    const slot = el.closest && el.closest('.slot');
    if (slot) return { kind: 'slot', id: slot.dataset.slot || '' };
    return { kind: 'other', tag: el.tagName, cls: String(el.className || '') };
  }
  function dispatchDrag(el, dx, dy) {
    const r = el.getBoundingClientRect();
    const x = r.left + r.width / 2, y = r.top + Math.min(24, r.height / 2);
    const base = { bubbles: true, cancelable: true, view: window, pointerId: 1, pointerType: 'mouse', isPrimary: true, buttons: 1, button: 0 };
    el.dispatchEvent(new PointerEvent('pointerdown', Object.assign({}, base, { clientX: x, clientY: y })));
    const table = document.getElementById('solTable');
    table.dispatchEvent(new PointerEvent('pointermove', Object.assign({}, base, { clientX: x + dx, clientY: y + dy })));
    return { from: { x, y }, to: { x: x + dx, y: y + dy } };
  }
  function endDrag() {
    const table = document.getElementById('solTable');
    table.dispatchEvent(new PointerEvent('pointercancel', { bubbles: true, pointerId: 1, pointerType: 'mouse', isPrimary: true }));
  }

  const cases = {};
  const slotF0 = document.querySelector('#solTable .slot[data-slot="f0"]');
  if (!slotF0) return { error: 'no foundation slot f0' };
  const fRect = slotF0.getBoundingClientRect();
  const fPt = { x: fRect.left + fRect.width / 2, y: fRect.top + fRect.height / 2 };

  // ----- foundation: lift 2♣, A♣ must remain in the slot -----
  const two = liveCard(TWO_C);
  if (!two) { cases.foundation = { ok: false, detail: '2♣ not on the foundation' }; }
  else {
    const d = dispatchDrag(two, 0, Math.round(two.getBoundingClientRect().height + 30));
    const hit = hitAt(fPt.x, fPt.y);
    const dragged = two.classList.contains('drag') || (two.style.transform || '').includes('translate');
    cases.foundation = {
      ok: dragged && hit.kind === 'card' && hit.c === ACE_C && !hit.dragged,
      dragged,
      hit,
      detail: !dragged ? 'drag of 2♣ did not start'
        : (hit.kind === 'slot' ? 'slot is empty (no card under 2♣)'
          : (hit.kind === 'card' && hit.c === TWO_C ? 'still hitting 2♣ (not moved far enough)'
            : (hit.kind === 'card' && hit.c === ACE_C ? 'A♣ visible under the drag'
              : 'hit ' + JSON.stringify(hit)))),
      drag: d,
    };
    endDrag();
    A.show();
    await new Promise(r => setTimeout(r, 40));
  }

  // ----- waste: lift 10♥, the remaining fan must include 7♠ -----
  const ten = liveCard(WASTE[3]);
  if (!ten) { cases.waste = { ok: false, detail: '10♥ not on the waste' }; }
  else {
    const first = liveCard(WASTE[1]) || anyCard(WASTE[1]); // 8♥, leftmost of the original 3
    const firstRect = (first || ten).getBoundingClientRect();
    // After a correct re-fan, 7♠ sits at the first fan position (where 8♥ was).
    const wPt = { x: firstRect.left + firstRect.width / 2, y: firstRect.top + firstRect.height / 2 };
    const d = dispatchDrag(ten, 0, Math.round(ten.getBoundingClientRect().height + 30));
    const dragged = ten.classList.contains('drag') || (ten.style.transform || '').includes('translate');
    const seven = anyCard(WASTE[0]);
    const hit = hitAt(wPt.x, wPt.y);
    // 7♠ must be present and not dragged, and sitting in the waste fan (hit or overlapping first position).
    let inFan = false;
    if (seven) {
      const r = seven.getBoundingClientRect();
      const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      inFan = Math.abs(cx - wPt.x) < r.width * 0.6 && Math.abs(cy - wPt.y) < r.height * 0.6;
    }
    cases.waste = {
      ok: dragged && !!seven && inFan,
      dragged,
      hasSeven: !!seven,
      inFan,
      hit,
      detail: !dragged ? 'drag of 10♥ did not start'
        : (!seven ? '7♠ was never drawn (still hidden under the old 3-card fan)'
          : (!inFan ? '7♠ is in the DOM but not in the remaining waste fan'
            : '7♠ visible at the start of the remaining waste fan')),
      drag: d,
    };
    endDrag();
    A.show();
    await new Promise(r => setTimeout(r, 40));
  }

  // ----- tableau: lift 5♥ 4♠ 3♥, 6♠ must stay in the column -----
  const five = liveCard(TAB[1]);
  const six = liveCard(TAB[0]);
  if (!five || !six) { cases.tableau = { ok: false, detail: '5♥ or 6♠ missing from column 7' }; }
  else {
    const sixRect = six.getBoundingClientRect();
    const sPt = { x: sixRect.left + sixRect.width / 2, y: sixRect.top + sixRect.height / 2 };
    const d = dispatchDrag(five, -40, Math.round(five.getBoundingClientRect().height + 20));
    const dragged = five.classList.contains('drag') || (five.style.transform || '').includes('translate');
    const three = liveCard(TAB[3]);
    const runDragged = dragged && three && (three.classList.contains('drag') || (three.style.transform || '').includes('translate'));
    const hit = hitAt(sPt.x, sPt.y);
    const sixStill = !six.classList.contains('drag') && !(six.style.transform || '').includes('translate');
    cases.tableau = {
      ok: runDragged && sixStill && hit.kind === 'card' && hit.c === TAB[0] && !hit.dragged,
      dragged: runDragged,
      sixStill,
      hit,
      detail: !runDragged ? '3-card run 5♥-4♠-3♥ did not start dragging'
        : (!sixStill ? '6♠ was dragged too'
          : (hit.kind === 'slot' ? 'column slot is empty (6♠ not visible)'
            : (hit.kind === 'card' && hit.c === TAB[0] ? '6♠ visible under the 3-card run'
              : 'hit ' + JSON.stringify(hit)))),
      drag: d,
    };
    endDrag();
    A.show();
  }

  return { cases, error: null };
})
`;

async function runOn(s, label) {
  const raw = await evalJson(s, `(${SETUP_AND_DRAG})(${JSON.stringify({ label })})`);
  return raw;
}

async function shot(s, name) {
  try {
    fs.mkdirSync(SHOTS, { recursive: true });
    const r = await s('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(SHOTS, name + '.png'), Buffer.from(r.data, 'base64'));
  } catch (e) {
    console.log('SHOT skip ' + name + ': ' + e.message);
  }
}

async function shotDuring(s, label, which, name) {
  // Re-run only the named case and capture mid-drag. Best-effort; the main
  // assertions already ran. We just want a picture for the report.
  const expr = `
  (async () => {
    // leave the last A.show() board; nothing to do
    return true;
  })()
  `;
  await evalJson(s, expr);
}

async function main() {
  if (!fs.existsSync(CHROME)) { fail('chrome not found at ' + CHROME); process.exit(1); }
  if (!fs.existsSync(SRC)) { fail('current html missing: ' + SRC); process.exit(1); }
  if (!fs.existsSync(RED)) { fail('1.2.16 fixture missing: ' + RED); process.exit(1); }

  const chrome = await launchChrome();
  let ok = true;
  try {
    const sRed = await openPage(chrome.cdp, 'file://' + RED, W, H);
    const red = await runOn(sRed, '1.2.16');
    if (red.error) { fail('1.2.16 setup: ' + red.error); return; }
    const rf = red.cases.foundation, rw = red.cases.waste, rt = red.cases.tableau;
    if (rf && !rf.ok) pass('expected-red: 1.2.16 fails foundation (' + rf.detail + ')');
    else { fail('expected-red: 1.2.16 should leave the foundation empty when 2♣ is dragged, but: ' + JSON.stringify(rf)); ok = false; }
    if (rw && !rw.ok) pass('expected-red: 1.2.16 fails waste (' + rw.detail + ')');
    else { fail('expected-red: 1.2.16 should hide 7♠ when the waste top is dragged, but: ' + JSON.stringify(rw)); ok = false; }
    if (rt && rt.ok) pass('1.2.16 already keeps 6♠ under a 3-card tableau drag');
    else console.log('INFO: 1.2.16 tableau: ' + (rt && rt.detail));

    const sNew = await openPage(chrome.cdp, 'file://' + SRC, W, H);
    const neu = await runOn(sNew, '1.2.17');
    if (neu.error) { fail('1.2.17 setup: ' + neu.error); return; }
    for (const [name, c] of [['foundation', neu.cases.foundation], ['waste', neu.cases.waste], ['tableau', neu.cases.tableau]]) {
      if (c && c.ok) pass('1.2.17 ' + name + ': ' + c.detail);
      else { fail('1.2.17 ' + name + ': ' + (c && c.detail) + ' ' + JSON.stringify(c)); ok = false; }
    }

    // Mid-drag screenshots of the fixed page (foundation, then waste, then tableau)
    await evalJson(sNew, `(async () => {
      const C = (rank, suit) => (rank - 1) + suit * 13;
      const st = window.__sol.state;
      st.stock = [C(13, 0)]; st.waste = [C(7,0),C(8,1),C(9,0),C(10,1)]; st.grp = [4];
      st.found = [0,0,0,2]; st.fs = [3,-1,-1,-1];
      st.tab = []; for (let i=0;i<7;i++) st.tab.push({down:[],up:[]});
      st.tab[6].up = [C(6,0),C(5,1),C(4,0),C(3,1)];
      window.__sol.show();
    })()`);
    // helper to drag and freeze
    const freeze = async (cardC, dx, dy, file) => {
      await evalJson(sNew, `(async () => {
        const c = ${cardC};
        function faceSrc(n){ const d=document.createElement('div'); d.innerHTML=CARDSKIN.face(n); return d.querySelector('img').src; }
        const want = faceSrc(c);
        const el = [...document.querySelectorAll('#solTable .card')].find(e => e.querySelector('img.cv') && e.querySelector('img.cv').src===want && e.dataset.k!=null);
        if (!el) throw new Error('no card '+c);
        const r = el.getBoundingClientRect();
        const x = r.left + r.width/2, y = r.top + Math.min(24, r.height/2);
        const base = {bubbles:true,cancelable:true,view:window,pointerId:1,pointerType:'mouse',isPrimary:true,buttons:1,button:0};
        el.dispatchEvent(new PointerEvent('pointerdown', Object.assign({}, base, {clientX:x,clientY:y})));
        document.getElementById('solTable').dispatchEvent(new PointerEvent('pointermove', Object.assign({}, base, {clientX:x+${dx},clientY:y+${dy}})));
        return true;
      })()`);
      await shot(sNew, file);
      await evalJson(sNew, `document.getElementById('solTable').dispatchEvent(new PointerEvent('pointercancel',{bubbles:true,pointerId:1,pointerType:'mouse',isPrimary:true})); window.__sol.show(); true`);
    };
    await freeze(TWO_C, 0, 90, 'drag_foundation_2c');
    await freeze(WASTE[3], 0, 90, 'drag_waste_10h');
    await freeze(TAB[1], -40, 80, 'drag_tableau_run');

    if (ok && process.exitCode !== 1) console.log('ALL PASS: foundation, waste and tableau under-cards stay visible during a drag');
  } finally {
    try { chrome.ws.close(); } catch (_) {}
    try { chrome.proc.kill('SIGKILL'); } catch (_) {}
  }
}

main().catch(e => { console.error(e); process.exit(1); });
