#!/usr/bin/env node
/* screen_switch (web pages inside an app WebView): shared sweep, any app.
   Tim's rule, Nov 23, 2026 09:59 EST (app-auto-checks step 12; Games 1.2.15 Solitaire kept
   front-screen card sizes after fold -> unfold to the inner sideways screen).
   Master copy: /home/box/shared/app_checks/screen_switch/screen_switch_web.js
   Apps vendor a byte-identical copy (test/support/screen_switch/) so their zips are self-contained.

   For every screen, phase (fresh start / mid-use), switch mode and view ORDER it opens the page
   at the first view, prepares the screen, then switches the page size view by view. After each
   switch it checks:
     layout  == a fresh start on that view with the same saved state (new tab, same profile),
     state   == the state before the switch (game, settings survive),
     fits    == the screen's own fit checks (nothing off screen / clipped) + no sideways scroll.
   Switch modes model how an iOS WKWebView can deliver a size change:
     event        normal resize events (what desktop Chrome does)
     missed       no window/visualViewport/orientation/media events for the switch (layout-driven
                  ResizeObserver still runs)
     stale-window events arrive while window.innerWidth/innerHeight still report the old view
     shell-only   no events AND no ResizeObserver callbacks; only the app shell's
                  window.__relayout(w, h) call (what a Flutter shell sends on a size change)
   Which of these an iPhone really does is NOT proven by this box sweep: a real-phone check is
   the final proof. The sweep proves the page recovers in every one of them.
   Usage (library): const SS = require('./screen_switch_web.js'); await SS.run(config)
*/
'use strict';
const fs = require('fs');
const http = require('http');
const path = require('path');
const { spawn } = require('child_process');

const CHROME = process.env.CHROME || '/usr/bin/google-chrome-stable';
const MODES = ['event', 'missed', 'stale-window', 'shell-only'];

function httpGet(url) {
  return new Promise((resolve, reject) => {
    http.get(url, res => { let d = ''; res.on('data', c => d += c); res.on('end', () => { try { resolve(JSON.parse(d)); } catch (e) { reject(e); } }); }).on('error', reject);
  });
}
function waitFor(re, stream, ms) {
  return new Promise((resolve, reject) => {
    let buf = '';
    const t = setTimeout(() => reject(new Error('timeout chrome port: ' + buf.slice(-400))), ms);
    const on = c => { buf += c.toString(); const m = buf.match(re); if (m) { clearTimeout(t); stream.off('data', on); resolve(m); } };
    stream.on('data', on);
  });
}
class Cdp {
  constructor(ws) { this.ws = ws; this.id = 0; this.pending = new Map(); ws.addEventListener('message', ev => this._on(ev.data)); }
  _on(d) {
    const m = JSON.parse(typeof d === 'string' ? d : d.toString());
    if (m.id && this.pending.has(m.id)) { const p = this.pending.get(m.id); this.pending.delete(m.id); m.error ? p.reject(new Error(JSON.stringify(m.error))) : p.resolve(m.result); }
  }
  send(method, params = {}, sessionId) {
    const id = ++this.id; const body = { id, method, params }; if (sessionId) body.sessionId = sessionId;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject }); this.ws.send(JSON.stringify(body));
      setTimeout(() => { if (this.pending.has(id)) { this.pending.delete(id); reject(new Error('CDP timeout ' + method)); } }, 30000);
    });
  }
}
async function launchChrome() {
  const dir = fs.mkdtempSync('/tmp/screen-switch-');
  const proc = spawn(CHROME, ['--headless=new', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', '--no-first-run',
    '--no-default-browser-check', '--disable-extensions', '--allow-file-access-from-files', '--hide-scrollbars',
    `--user-data-dir=${dir}`, '--remote-debugging-port=0', 'about:blank'], { stdio: ['ignore', 'pipe', 'pipe'] });
  const m = await waitFor(/DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)\//, proc.stderr, 20000);
  const ver = await httpGet(`http://127.0.0.1:${Number(m[1])}/json/version`);
  const ws = new WebSocket(ver.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  return { proc, cdp: new Cdp(ws), ws, dir, close() { try { ws.close(); } catch (_) {} try { proc.kill('SIGKILL'); } catch (_) {} try { fs.rmSync(dir, { recursive: true, force: true }); } catch (_) {} } };
}

/* Installed before the app's own scripts, so its listeners run first. */
const CONTROL = `(() => {
  const C = window.__ss = { swallow: false, noRO: false, stale: null, swallowed: 0 };
  const stop = e => { if (C.swallow) { C.swallowed++; e.stopImmediatePropagation(); } };
  for (const t of ['resize', 'orientationchange']) window.addEventListener(t, stop, true);
  const iw = Object.getOwnPropertyDescriptor(window, 'innerWidth') || Object.getOwnPropertyDescriptor(Window.prototype, 'innerWidth');
  const ih = Object.getOwnPropertyDescriptor(window, 'innerHeight') || Object.getOwnPropertyDescriptor(Window.prototype, 'innerHeight');
  Object.defineProperty(window, 'innerWidth', { configurable: true, get() { return C.stale ? C.stale.w : iw.get.call(window); } });
  Object.defineProperty(window, 'innerHeight', { configurable: true, get() { return C.stale ? C.stale.h : ih.get.call(window); } });
  if (window.visualViewport) { const add = window.visualViewport.addEventListener.bind(window.visualViewport);
    window.visualViewport.addEventListener = (t, f, o) => add(t, e => { if (C.swallow) { C.swallowed++; return; } f(e); }, o); }
  const mm = window.matchMedia.bind(window);
  window.matchMedia = q => { const l = mm(q); const ae = l.addEventListener && l.addEventListener.bind(l), al = l.addListener && l.addListener.bind(l);
    if (ae) l.addEventListener = (t, f, o) => ae(t, e => { if (!C.swallow) f(e); }, o);
    if (al) l.addListener = f => al(e => { if (!C.swallow) f(e); });
    return l; };
  if (window.ResizeObserver) { const RO = window.ResizeObserver;
    window.ResizeObserver = class extends RO { constructor(cb) { super((en, o) => { if (C.noRO) { C.swallowed++; return; } cb(en, o); }); } }; }
})();`;

async function newTab(chrome, contextId, url, v) {
  const { targetId } = await chrome.cdp.send('Target.createTarget', { url: 'about:blank', browserContextId: contextId });
  const { sessionId } = await chrome.cdp.send('Target.attachToTarget', { targetId, flatten: true });
  const s = (m, p) => chrome.cdp.send(m, p, sessionId);
  s.targetId = targetId;
  await s('Page.enable'); await s('Runtime.enable');
  await s('Page.addScriptToEvaluateOnNewDocument', { source: CONTROL });
  await setSize(s, v, 0);
  await s('Page.navigate', { url });
  const t0 = Date.now();
  while (Date.now() - t0 < 15000) {
    const r = await s('Runtime.evaluate', { expression: 'document.readyState', returnByValue: true });
    if (r.result && r.result.value === 'complete') break;
    await sleep(50);
  }
  await sleep(250);
  return s;
}
function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }
async function setSize(s, v, wait = 0) {
  await s('Emulation.setDeviceMetricsOverride', { width: v.w, height: v.h, deviceScaleFactor: v.dpr || 2, mobile: true, screenWidth: v.w, screenHeight: v.h });
  if (wait) await sleep(wait);
}
async function ev(s, expr) {
  const r = await s('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true, timeout: 30000 });
  if (r.exceptionDetails) throw new Error('page error: ' + (r.exceptionDetails.exception && r.exceptionDetails.exception.description || JSON.stringify(r.exceptionDetails)).slice(0, 400));
  return r.result.value;
}
const fnCall = (body, arg) => `(async (arg) => { ${body} })(${JSON.stringify(arg === undefined ? null : arg)})`;
/* Generic fit check added to every screen: no sideways page scroll. */
const PAGE_FITS = `(() => { const d = document.documentElement, p = []; const w = d.clientWidth;
  if (d.scrollWidth > w + 1 || document.body.scrollWidth > w + 1) p.push('page scrolls sideways (' + Math.max(d.scrollWidth, document.body.scrollWidth) + ' > ' + w + ')');
  return p; })()`;

async function switchTo(s, prev, v, mode, settleMs) {
  if (mode === 'event') { await setSize(s, v, settleMs); return; }
  if (mode === 'missed') {
    await ev(s, 'window.__ss.swallow = true'); await setSize(s, v, 150); await ev(s, 'window.__ss.swallow = false'); await sleep(settleMs); return;
  }
  if (mode === 'stale-window') {
    await ev(s, `window.__ss.stale = ${JSON.stringify({ w: prev.w, h: prev.h })}`); await setSize(s, v, 400);
    await ev(s, 'window.__ss.stale = null'); await sleep(settleMs); return;
  }
  if (mode === 'shell-only') {
    await ev(s, 'window.__ss.swallow = true; window.__ss.noRO = true'); await setSize(s, v, 150);
    // the app shell (e.g. Flutter LayoutBuilder) tells the page its new size
    await ev(s, `(() => { if (typeof window.__relayout === 'function') window.__relayout(${v.w}, ${v.h}); return 0; })()`);
    await sleep(settleMs);
    await ev(s, 'window.__ss.swallow = false; window.__ss.noRO = false'); return;
  }
  throw new Error('unknown mode ' + mode);
}

function diff(a, b, pfx = '') {
  const out = [];
  const ka = new Set([...Object.keys(a || {}), ...Object.keys(b || {})]);
  for (const k of ka) {
    const x = a ? a[k] : undefined, y = b ? b[k] : undefined;
    if (x && y && typeof x === 'object' && typeof y === 'object') out.push(...diff(x, y, pfx + k + '.'));
    else if (JSON.stringify(x) !== JSON.stringify(y)) out.push(`${pfx}${k}: ${JSON.stringify(x)} (after switch) vs ${JSON.stringify(y)} (expected)`);
  }
  return out;
}

/* Default orders for the iPhone Duo: every ordered pair as a step, every 3-view order, and Tim's
   front -> sideways -> front -> sideways. Other phones pass their own (portrait/landscape...). */
function duoSequences(names = ['front', 'upright', 'sideways']) {
  const [f, u, s] = names;
  return [[f, u, s], [f, s, u], [u, f, s], [u, s, f], [s, f, u], [s, u, f], [f, s, f, s], [s, f, s], [u, s, u]];
}

/* config: { html, views: {name: {w, h, dpr?}}, sequences?, modes?, phases?: ['fresh','mid'],
     screens: [{ name, activate: 'async js body', midUse: 'async js body (changes state)',
                 measure: 'async js body -> {layout:{...}, state:{...}, fits:[problems]}' }],
     settleMs?, concurrency?, shots?: { dir, when(ctx) -> bool }, log? }
   Returns { ok, checks, failures: [..], blocked: [..], perView: {view: n} } */
async function run(cfg) {
  const log = cfg.log || console.log;
  const modes = cfg.modes || MODES, phases = cfg.phases || ['fresh', 'mid'];
  const sequences = cfg.sequences || duoSequences(Object.keys(cfg.views));
  const settleMs = cfg.settleMs || 1100;
  const url = cfg.url || ('file://' + path.resolve(cfg.html));
  const chrome = await launchChrome();
  const res = { ok: true, checks: 0, failures: [], blocked: [], perView: {}, perMode: {}, perScreen: {} };
  const baseCache = new Map();
  async function measureIn(s, sc) { const m = await ev(s, fnCall(sc.measure)); const pf = await ev(s, PAGE_FITS); m.fits = [...(m.fits || []), ...pf]; return m; }
  async function baseline(ctxId, sc, phase, vname, stateKey) {
    // Per-context: mid-use jobs can share a coarse state key (same bank/phase/card count)
    // while the saved hand and chrome (e.g. a wrapping Blackjack tip) differ. A process-wide
    // cache would compare one job's layout to another's.
    const k = [ctxId, sc.name, phase, vname, sc.layoutIgnoresState ? '' : stateKey].join('|');
    if (baseCache.has(k)) return baseCache.get(k);
    const s = await newTab(chrome, ctxId, url, cfg.views[vname]);
    await ev(s, fnCall(sc.activate)); await sleep(300);
    const m = await measureIn(s, sc);
    if (cfg.shots && cfg.shots.when({ kind: 'fresh', screen: sc.name, phase, view: vname })) await shot(s, path.join(cfg.shots.dir, `fresh_${sc.name}_${phase}_${vname}.png`));
    await chrome.cdp.send('Target.closeTarget', { targetId: s.targetId });
    if (sc.layoutIgnoresState || JSON.stringify(m.state) === stateKey) baseCache.set(k, m);
    return m;
  }
  async function shot(s, file) {
    const r = await s('Page.captureScreenshot', { format: 'png' }); fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, Buffer.from(r.data, 'base64'));
  }
  const jobs = [];
  for (const sc of cfg.screens) for (const phase of phases) for (const mode of modes) for (const seq of sequences) jobs.push({ sc, phase, mode, seq });
  async function job({ sc, phase, mode, seq }) {
    const { browserContextId: ctxId } = await chrome.cdp.send('Target.createBrowserContext', { disposeOnDetach: false });
    const tag = `${sc.name} ${phase} ${mode} ${seq.join('>')}`;
    try {
      const s = await newTab(chrome, ctxId, url, cfg.views[seq[0]]);
      await ev(s, fnCall(sc.activate)); await sleep(300);
      if (phase === 'mid') {
        if (!sc.midUse) { res.blocked.push(tag + ': no midUse step'); return; }
        const s0 = JSON.stringify((await measureIn(s, sc)).state);
        await ev(s, fnCall(sc.midUse)); await sleep(300);
        if (JSON.stringify((await measureIn(s, sc)).state) === s0) { res.ok = false; res.blocked.push(tag + ': midUse did not change the state, so this is not a mid-use check'); return; }
      }
      let before = await measureIn(s, sc);
      for (let i = 1; i < seq.length; i++) {
        const prev = cfg.views[seq[i - 1]], v = cfg.views[seq[i]];
        await switchTo(s, prev, v, mode, settleMs);
        const after = await measureIn(s, sc);
        const exp = await baseline(ctxId, sc, phase, seq[i], JSON.stringify(after.state));
        const p = [];
        p.push(...diff(after.layout, exp.layout).map(x => 'layout ' + x));
        p.push(...diff(after.state, before.state).map(x => 'state lost ' + x));
        p.push(...after.fits.map(x => 'fit ' + x));
        res.checks++; res.perView[seq[i]] = (res.perView[seq[i]] || 0) + 1; res.perMode[mode] = (res.perMode[mode] || 0) + 1; res.perScreen[sc.name] = (res.perScreen[sc.name] || 0) + 1;
        const where = `${tag} step ${i} (${seq[i - 1]} -> ${seq[i]})`;
        if (cfg.shots && cfg.shots.when({ kind: 'switch', screen: sc.name, phase, mode, seq, step: i, view: seq[i] })) await shot(s, path.join(cfg.shots.dir, `switch_${sc.name}_${phase}_${mode}_${seq.join('-')}_s${i}.png`));
        if (p.length) { res.ok = false; res.failures.push(where + ': ' + p.slice(0, 6).join('; ')); }
        before = after;
      }
      await chrome.cdp.send('Target.closeTarget', { targetId: s.targetId });
    } catch (e) { res.ok = false; res.blocked.push(tag + ': ' + (e && e.message || e)); }
    finally { try { await chrome.cdp.send('Target.disposeBrowserContext', { browserContextId: ctxId }); } catch (_) {} }
  }
  try {
    const n = cfg.concurrency || 3; let i = 0;
    await Promise.all(Array.from({ length: n }, async () => { while (i < jobs.length) { const j = jobs[i++]; await job(j); } }));
  } finally { chrome.close(); }
  for (const vn of Object.keys(cfg.views)) if (!res.perView[vn]) { res.ok = false; res.blocked.push('BLOCKED: no switch INTO view ' + vn + ' was checked'); }
  log(`screen_switch: ${res.checks} switch checks, ${res.failures.length} failed, ${res.blocked.length} blocked; per view ${JSON.stringify(res.perView)}; per mode ${JSON.stringify(res.perMode)}; per screen ${JSON.stringify(res.perScreen)}`);
  return res;
}
module.exports = { run, duoSequences, MODES, launchChrome, newTab, setSize, ev, fnCall, sleep };
