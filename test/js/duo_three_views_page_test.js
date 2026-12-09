#!/usr/bin/env node
/* Games 1.2.15 duo_three_views page check (Tim's rule Nov 22, 2026 19:19 EST,
   app-auto-checks step 11, lesson 191): the game page in all three iPhone Duo views
   (front screen, inner upright, inner sideways), every game tab: no sideways overflow,
   nothing off the edge, every visible button >= 44 pt tall. Expected-red controls per
   view. A missing view is BLOCKED, never a pass.
*/
'use strict';

const fs = require('fs');
const http = require('http');
const path = require('path');
const { spawn } = require('child_process');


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
  const dir = fs.mkdtempSync('/tmp/games1215-3views-');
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

const SRC = process.env.VIEWS_HTML || path.resolve(__dirname, '../../assets/web/index.html');

// iPhone Duo views (safearea.info, Xcode 27.1, Fully Open / Closed, read Nov 22, 2026
// 19:30 EST; same values as Map 0.10.0 (54) duo_three_views). Games wraps its WebView in
// Flutter SafeArea, so the page gets the device size minus the insets. The Flutter side
// (SafeArea keeps the WebView off the status region and camera, 1x and AX5) is checked by
// test/duo_three_views_test.dart; this file checks the page in each view's content area.
const VIEWS = {
  front:    { device: [466, 678], insets: { l: 0, t: 0, r: 84, b: 34 } },
  upright:  { device: [669, 951], insets: { l: 0, t: 82, r: 0, b: 34 } },
  sideways: { device: [951, 669], insets: { l: 0, t: 0, r: 84, b: 34 } },
};
for (const v of Object.values(VIEWS)) { v.w = v.device[0] - v.insets.l - v.insets.r; v.h = v.device[1] - v.insets.t - v.insets.b; }
const GAMES = ['ms', 'sol', 'bj', 'sud'];
const MIN_TARGET = 44;
const KNOWN = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../fixtures/duo_small_targets_known.json'), 'utf8')).known;
const seenKnown = new Set();

// Per game: show it, then measure overflow and every visible button's tap size.
const PROBE = `
(async (spec) => {
  const tab = document.querySelector('#tabs button[data-v="' + spec.game + '"]');
  if (!tab) return { error: 'no tab ' + spec.game };
  tab.click();
  await new Promise(r => setTimeout(r, 400));
  await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
  if (spec.fault === 'wide') { const st = document.createElement('style'); st.textContent = '#tabs{min-width:' + (innerWidth + 60) + 'px !important;max-width:none !important}'; document.head.appendChild(st); }
  if (spec.fault === 'small') { const st = document.createElement('style'); st.textContent = '#tabs button{min-height:0 !important;height:30px !important;padding:0 !important}'; document.head.appendChild(st); }
  await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
  const W = innerWidth, H = innerHeight;
  const de = document.documentElement;
  const vis = el => { const cs = getComputedStyle(el); if (cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity === 0) return false; const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && !el.closest('.hidden'); };
  const out = { W, H, scrollW: de.scrollWidth, bodyScrollW: document.body.scrollWidth, overflowX: [], small: [], buttons: 0, fontPx: [] };
  for (const el of document.querySelectorAll('body *')) {
    if (!vis(el)) continue;
    const r = el.getBoundingClientRect();
    if (r.right > W + 0.5 || r.left < -0.5) {
      // inside a scroll container that clips horizontally is fine
      let p = el.parentElement, clipped = false;
      while (p && p !== document.body) { const cs = getComputedStyle(p); if (/(hidden|auto|scroll|clip)/.test(cs.overflowX)) { const pr = p.getBoundingClientRect(); if (pr.right <= W + 0.5 && pr.left >= -0.5) { clipped = true; break; } } p = p.parentElement; }
      if (!clipped && out.overflowX.length < 8) out.overflowX.push((el.id || el.className || el.tagName) + ' ' + Math.round(r.left) + '..' + Math.round(r.right));
    }
  }
  for (const b of document.querySelectorAll('button')) {
    if (!vis(b)) continue;
    const r = b.getBoundingClientRect();
    if (r.bottom < 0 || r.top > H) continue;
    out.buttons++;
    if (r.height < ${MIN_TARGET} - 0.5 || r.width < ${MIN_TARGET} - 0.5) out.small.push([(b.id || b.dataset.v || b.dataset.l || b.textContent.trim().slice(0, 14)), Math.round(r.width) + 'x' + Math.round(r.height)]);
  }
  return out;
})
`;

async function probe(s, spec) {
  const r = await s('Runtime.evaluate', { expression: '(' + PROBE + ')(' + JSON.stringify(spec) + ')', awaitPromise: true, returnByValue: true, timeout: 20000 });
  if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails));
  return r.result.value;
}
function judge(d, view, game) {
  const p = [];
  if (!d || d.error) return [d ? d.error : 'no data'];
  if (d.scrollW > d.W + 1 || d.bodyScrollW > d.W + 1) p.push('page scrolls sideways (' + Math.max(d.scrollW, d.bodyScrollW) + ' > ' + d.W + ')');
  if (d.overflowX.length) p.push('off the right/left edge: ' + d.overflowX.join(', '));
  const fresh = [];
  for (const [id, sz] of d.small) {
    const k = view + '|' + game + '|' + id;
    if (view && KNOWN[k]) { seenKnown.add(k); continue; }
    fresh.push(id + ' ' + sz);
  }
  if (fresh.length) p.push('tap targets under ' + MIN_TARGET + ' pt: ' + fresh.join(', '));
  if (!d.buttons) p.push('no buttons found');
  return p;
}
function fail(msg) { console.log('FAIL: ' + msg); process.exitCode = 1; return false; }
function pass(msg) { console.log('PASS: ' + msg); return true; }

async function main() {
  if (!fs.existsSync(SRC)) { fail('missing page ' + SRC); process.exit(1); }
  console.log('HTML=' + SRC);
  // AX5: the page uses fixed px font sizes and the -apple-system family (not the
  // -apple-system-body Dynamic Type font), so iOS text size does not change the page;
  // the AX5 page render equals 1x. Prove that from the source every run.
  const html = fs.readFileSync(SRC, 'utf8');
  if (/-apple-system-(body|headline|caption|footnote|subheadline|title)/.test(html) || /font\s*:\s*-apple-system/.test(html)) fail('page opts into Dynamic Type fonts: the AX5 page render must be checked separately');
  else pass('AX5: page has no Dynamic Type font hooks (fixed px sizes), so its layout at AX5 equals 1x; the Flutter shell is checked at AX5 in duo_three_views_test.dart');
  const chrome = await launchChrome();
  let ok = true; const done = [];
  try {
    for (const [name, v] of Object.entries(VIEWS)) {
      let viewOk = true;
      for (const g of GAMES) {
        const s = await openPage(chrome.cdp, 'file://' + SRC, v.w, v.h);
        const d = await probe(s, { game: g });
        const p = judge(d, name, g);
        if (p.length) { viewOk = false; ok = fail(`${name} ${g} (${v.w}x${v.h}): ${p.join('; ')}`); }
        else console.log(`  ok ${name} ${g} ${v.w}x${v.h} buttons=${d.buttons}`);
      }
      // Expected-red controls for this view: a planted overflow and planted small targets must fail.
      const sR = await openPage(chrome.cdp, 'file://' + SRC, v.w, v.h);
      const rWide = judge(await probe(sR, { game: 'sol', fault: 'wide' }));
      const sR2 = await openPage(chrome.cdp, 'file://' + SRC, v.w, v.h);
      const rSmall = judge(await probe(sR2, { game: 'sol', fault: 'small' }));
      if (!rWide.some(x => /sideways|edge/.test(x)) || !rSmall.some(x => /tap targets/.test(x))) { viewOk = false; ok = fail(`${name}: expected-red control did not fail (wide: ${rWide.join('|') || 'none'}; small: ${rSmall.join('|') || 'none'})`); }
      else pass(`${name} RED controls fail as expected (planted overflow, planted 30 pt tab buttons)`);
      if (viewOk) { done.push(name); pass(`${name} view ${v.w}x${v.h} (device ${v.device.join('x')}, insets L${v.insets.l} T${v.insets.t} R${v.insets.r} B${v.insets.b}): all 4 games, no sideways overflow, no NEW button under ${MIN_TARGET} pt (pre-existing ones listed in KNOWN_SMALL_TARGETS)`); }
    }
  } finally { try { chrome.ws.close(); } catch (_) {} try { chrome.proc.kill('SIGKILL'); } catch (_) {} }
  const known = Object.keys(KNOWN);
  const stillSmall = known.filter(k => seenKnown.has(k));
  const fixed = known.filter(k => !seenKnown.has(k));
  console.log(`KNOWN_SMALL_TARGETS ${stillSmall.length} still under ${MIN_TARGET} pt (pre-existing, reported to Tim, not passed): ` + stillSmall.join('; '));
  if (fixed.length) console.log('FIXED_SINCE_LEDGER ' + fixed.join('; '));
  if (done.length !== 3) ok = fail('BLOCKED: duo_three_views page check ran ' + done.length + ' of 3 views (' + done.join(', ') + ')');
  if (ok && process.exitCode !== 1) { console.log('ALL PASS'); process.exit(0); }
  console.log('SOME FAILED'); process.exit(1);
}
main().catch(e => { console.error('ERROR', e && e.stack || e); process.exit(2); });
