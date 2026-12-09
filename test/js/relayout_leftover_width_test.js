#!/usr/bin/env node
'use strict';
/**
 * leftover layout width after landscape→portrait (Games 1.2.18+29, Tim t6408u).
 * GREEN: current page recovers from forced 750-in-402 after __relayout, and a
 * clean 402→750→402 rotate stays full width with all four tabs visible.
 * RED: the 1.2.18+28 page stays shifted after the same __relayout.
 */
const fs = require('fs');
const http = require('http');
const path = require('path');
const { spawn } = require('child_process');
const { pathToFileURL } = require('url');

const CHROME = process.env.CHROME || (fs.existsSync('/usr/bin/google-chrome-stable')
  ? '/usr/bin/google-chrome-stable' : '/usr/bin/google-chrome');
const HTML = process.env.LW_HTML || process.argv[2] || 'assets/web/index.html';
const OUT = process.env.LW_OUT || process.argv[3] || '';
const EXPECT_RED = process.env.LW_EXPECT_RED === '1' || process.argv.includes('--expect-red');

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

const METRICS_JS = `(function(){
  var de = document.documentElement;
  var se = document.scrollingElement || de;
  var body = document.body;
  var vv = window.visualViewport;
  var tabs = document.getElementById('tabs');
  var tr = tabs ? tabs.getBoundingClientRect() : null;
  var ons = Array.prototype.map.call(document.querySelectorAll('#tabs button'), function(b){
    var r = b.getBoundingClientRect();
    return {v:b.dataset.v, on:b.classList.contains('on'), x:+r.x.toFixed(1), w:+r.width.toFixed(1), right:+r.right.toFixed(1)};
  });
  return {
    innerW: window.innerWidth, innerH: window.innerHeight,
    viewSize: window.viewSize ? window.viewSize() : null,
    isWide: window.isWideLandscape ? window.isWideLandscape() : null,
    scrollX: window.scrollX,
    se_scrollLeft: se ? se.scrollLeft : null,
    se_scrollWidth: se ? se.scrollWidth : null,
    se_clientWidth: se ? se.clientWidth : null,
    html_clientW: de.clientWidth, html_scrollW: de.scrollWidth,
    body_clientW: body.clientWidth, body_scrollW: body.scrollWidth,
    vv_offsetLeft: vv ? vv.offsetLeft : null,
    tabs: tr && {x:+tr.x.toFixed(1), w:+tr.width.toFixed(1), right:+tr.right.toFixed(1)},
    tabButtons: ons,
    vc: window.__vc || null
  };
})()`;

function fail(msg, failed) { failed.push(msg); console.log('FAIL ' + msg); }
function pass(msg) { console.log('PASS ' + msg); }

function checkFullWidth(m, label, failed) {
  const tabs = m.tabs || {};
  const buttons = m.tabButtons || [];
  if (!((m.innerW === 402) || (m.viewSize && m.viewSize.w === 402))) {
    fail(label + ' viewport not 402 (inner=' + m.innerW + ' view=' + JSON.stringify(m.viewSize) + ')', failed);
  }
  if (Math.abs((tabs.x || 99) - 8) > 4) {
    fail(label + ' tabs.x=' + tabs.x + ' want ~8', failed);
  } else {
    pass(label + ' tabs.x=' + tabs.x);
  }
  if (buttons.length !== 4) fail(label + ' tab button count=' + buttons.length, failed);
  const missing = buttons.filter(b => b.x < -1 || b.right > (m.innerW + 1));
  if (missing.length) {
    fail(label + ' clipped/off-screen tabs ' + JSON.stringify(missing), failed);
  } else if (buttons.length === 4) {
    pass(label + ' all 4 tabs visible (' + buttons.map(b => b.v).join(',') + ')');
  }
  const sw = m.se_scrollWidth;
  if (sw && Math.abs(sw - 402) > 2) fail(label + ' scrollWidth=' + sw + ' want ~402', failed);
  if ((m.scrollX || 0) !== 0 || (m.se_scrollLeft || 0) !== 0 || (m.vv_offsetLeft || 0) !== 0) {
    fail(label + ' leftover scroll/offset scrollX=' + m.scrollX + ' offsetLeft=' + m.vv_offsetLeft, failed);
  }
}

function checkShifted(m, label, failed) {
  const tabs = m.tabs || {};
  const sud = (m.tabButtons || []).find(b => b.v === 'sud');
  if (!((tabs.x || 0) > 80)) {
    fail(label + ' expected a shifted tab bar (tabs.x=' + tabs.x + ')', failed);
  } else {
    pass(label + ' shifted as expected tabs.x=' + tabs.x);
  }
  if (sud && sud.x > (m.innerW || 402) - 1) {
    pass(label + ' Sudoku tab off-screen x=' + sud.x);
  }
  if (m.se_scrollWidth && m.se_scrollWidth < 700) {
    fail(label + ' expected leftover scrollWidth ~750, got ' + m.se_scrollWidth, failed);
  }
}

async function main() {
  const htmlPath = path.resolve(HTML);
  if (!fs.existsSync(htmlPath)) throw new Error('missing html ' + htmlPath);
  if (OUT) fs.mkdirSync(OUT, { recursive: true });
  const dir = fs.mkdtempSync('/tmp/games1218_lw_');
  const proc = spawn(CHROME, [
    '--headless=new', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage',
    '--no-first-run', '--no-default-browser-check', '--disable-extensions',
    '--allow-file-access-from-files', '--hide-scrollbars',
    `--user-data-dir=${dir}`, '--remote-debugging-port=0', 'about:blank',
  ], { stdio: ['ignore', 'pipe', 'pipe'] });
  let cdp, ws;
  const failed = [];
  const steps = [];
  try {
    const mport = await waitFor(/DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)\//, proc.stderr, 20000);
    const ver = await httpGet(`http://127.0.0.1:${Number(mport[1])}/json/version`);
    ws = new WebSocket(ver.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    cdp = new Cdp(ws);
    const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
    const s = (method, params) => cdp.send(method, params, sessionId);
    await s('Page.enable');
    await s('Runtime.enable');

    async function setSize(w, h) {
      await s('Emulation.setDeviceMetricsOverride', {
        width: w, height: h, deviceScaleFactor: 2, mobile: true,
        screenWidth: w, screenHeight: h,
      });
    }
    async function ev(expr) {
      const r = await s('Runtime.evaluate', { expression: expr, returnByValue: true, timeout: 15000 });
      if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails));
      return r.result && r.result.value;
    }
    async function metrics(label) {
      const v = await ev(METRICS_JS);
      console.log('METRICS ' + label + ' ' + JSON.stringify({
        inner: [v.innerW, v.innerH], viewSize: v.viewSize, isWide: v.isWide,
        scrollX: v.scrollX, se_scrollWidth: v.se_scrollWidth, se_clientWidth: v.se_clientWidth,
        body: {clientW:v.body_clientW, scrollW:v.body_scrollW},
        tabs: v.tabs, tabButtons: v.tabButtons, vc: v.vc && {calls:v.vc.relayoutCalls, mismatch:v.vc.sizeMismatch, leftover:v.vc.leftoverFixes},
      }));
      steps.push({ label, ...v });
      return v;
    }
    async function shot(name) {
      if (!OUT) return;
      const cap = await s('Page.captureScreenshot', { format: 'png', fromSurface: true, captureBeyondViewport: false });
      const dest = path.join(OUT, name);
      fs.writeFileSync(dest, Buffer.from(cap.data, 'base64'));
      console.log('SHOT ' + name + ' bytes=' + fs.statSync(dest).size);
    }
    async function relayout(w, h) {
      await ev('window.__relayout && window.__relayout(' + w + ', ' + h + ')');
    }
    async function openTab(v) {
      await ev(`(function(){ var b=document.querySelector('#tabs button[data-v="${v}"]'); if(b) b.click(); return !!(b && b.classList.contains('on')); })()`);
      await new Promise(r => setTimeout(r, 200));
    }
    function force750() {
      return ev(`(function(){
        var m = document.querySelector('meta[name=viewport]');
        if (m) {
          var c = m.getAttribute('content') || '';
          m.setAttribute('content', c.replace(/,\s*width\s*=\s*[^,]+/g, '') + ', width=750');
        }
        window.scrollTo(0,0);
        return document.documentElement.scrollWidth;
      })()`);
    }
    async function plantAndMeasure() {
      // Plant a leftover layout viewport (width=750) and read metrics in the
      // same turn, before a settle timer can fix it. This is the WKWebView
      // class of fault, not an element min-width the page should not leave set.
      const expr = `(function(){
        var m = document.querySelector('meta[name=viewport]');
        if (m) {
          var c = m.getAttribute('content') || '';
          m.setAttribute('content', c.replace(/,\s*width\s*=\s*[^,]+/g, '') + ', width=750');
        }
        window.scrollTo(0,0);
        return (${METRICS_JS});
      })()`;
      const v = await ev(expr);
      console.log('METRICS forced_750_before ' + JSON.stringify({
        inner: [v.innerW, v.innerH], viewSize: v.viewSize, isWide: v.isWide,
        scrollX: v.scrollX, se_scrollWidth: v.se_scrollWidth, se_clientWidth: v.se_clientWidth,
        body: {clientW:v.body_clientW, scrollW:v.body_scrollW},
        tabs: v.tabs, tabButtons: v.tabButtons, vc: v.vc && {calls:v.vc.relayoutCalls, mismatch:v.vc.sizeMismatch, leftover:v.vc.leftoverFixes},
      }));
      steps.push({ label: 'forced_750_before', ...v });
      return v;
    }

    console.log('HTML=' + htmlPath);
    await setSize(402, 778);
    await s('Page.navigate', { url: pathToFileURL(htmlPath).href });
    const t0 = Date.now();
    while (Date.now() - t0 < 10000) {
      const st = await ev('document.readyState');
      if (st === 'complete') break;
      await new Promise(r => setTimeout(r, 50));
    }
    await new Promise(r => setTimeout(r, 300));
    await openTab('sol');
    await relayout(402, 778);
    await new Promise(r => setTimeout(r, 300));

    // Clean rotate: 402 -> 750 -> 402
    await setSize(750, 382);
    for (let i = 0; i < 4; i++) { await relayout(750, 382); await new Promise(r => setTimeout(r, 150)); }
    const land = await metrics('clean_landscape');
    await shot('clean_landscape.png');
    if (!(land.innerW === 750 && land.isWide === true)) fail('clean landscape not 750x382 wide', failed);

    await setSize(402, 778);
    for (let i = 0; i < 6; i++) { await relayout(402, 778); await new Promise(r => setTimeout(r, 150)); }
    const after = await metrics('clean_portrait_after');
    await shot('clean_portrait_after.png');
    checkFullWidth(after, 'clean rotate', failed);

    await openTab('ms');
    const msClean = await metrics('clean_portrait_ms');
    await shot('clean_portrait_ms.png');
    checkFullWidth(msClean, 'clean minesweeper', failed);

    // Forced leftover 750-in-402, then __relayout(402,778)
    await openTab('sud');
    const forced = await plantAndMeasure();
    await shot('forced_750_before.png');
    checkShifted(forced, 'forced before relayout', failed);

    for (let i = 0; i < 8; i++) { await relayout(402, 778); await new Promise(r => setTimeout(r, 80)); }
    await openTab('sud');
    const recovered = await metrics('forced_750_after');
    await shot('forced_750_after.png');
    await openTab('ms');
    const recoveredMs = await metrics('forced_750_after_ms');
    await shot('forced_750_after_ms.png');
    await openTab('bj');
    const recoveredBj = await metrics('forced_750_after_bj');
    await shot('forced_750_after_bj.png');

    if (!EXPECT_RED) {
      checkFullWidth(recovered, 'recovered sudoku', failed);
      checkFullWidth(recoveredMs, 'recovered minesweeper', failed);
      checkFullWidth(recoveredBj, 'recovered blackjack', failed);
    } else {
      checkShifted(recovered, '1.2.18+28 still shifted after __relayout (sudoku)', failed);
      checkShifted(recoveredMs, '1.2.18+28 still shifted after __relayout (minesweeper)', failed);
    }

    if (OUT) {
      fs.writeFileSync(path.join(OUT, '..', 'metrics.json'), JSON.stringify({ html: htmlPath, expectRed: EXPECT_RED, steps }, null, 2));
    }
  } finally {
    try { if (ws) ws.close(); } catch (_) {}
    try { proc.kill('SIGKILL'); } catch (_) {}
  }

  if (!EXPECT_RED) {
    if (failed.length) {
      console.log('LEFTOVER_WIDTH: FAILED ' + failed.length);
      process.exit(1);
    }
    console.log('LEFTOVER_WIDTH: ALL PASS');
    process.exit(0);
  } else {
    // For the old page, we require the "still shifted after relayout" checks to have passed
    // (i.e. it did NOT recover). checkShifted pushes to failed if it unexpectedly recovered.
    if (failed.length) {
      console.log('LEFTOVER_WIDTH: RED CONTROL FAILED (old page recovered or force failed) ' + failed.join(' | '));
      process.exit(1);
    }
    console.log('LEFTOVER_WIDTH: expected-red 1.2.18+28 stays shifted after __relayout');
    process.exit(0);
  }
}

main().catch(e => { console.error(e); process.exit(2); });
