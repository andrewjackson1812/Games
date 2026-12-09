#!/usr/bin/env node
/* Blackjack tip height must not change the felt height on the narrow Duo front
   (382x644). A two-line mid-game strategy tip used to grow #bjTip from 38 px to
   43.75 px and shrink #bjTable by 6 px (screen_switch mid Blackjack 320 vs 326).
   Expected-red: the shipped 1.2.17 page (test/fixtures/index_1.2.17.html).
   Green: this tree reserves a 44 px tip box. Tabs and action buttons stay >= 44 pt.
   solShort leftover chrome is not involved (body/solView stay clean). */
'use strict';
const path = require('path');
const SS = require('../support/screen_switch/screen_switch_web.js');

const CUR = path.resolve(__dirname, '../../assets/web/index.html');
const RED = path.resolve(__dirname, '../fixtures/index_1.2.17.html');
const FRONT = { w: 382, h: 644 };
const SHORT = '💡 <b>Hit</b> · 12 vs 6';
// Real mid-hand text that wraps to two lines at 382 pt (measured 43.75 px tip, table 320 on 1.2.17).
const TWO = '💡 <b>Hit</b> · count −1 deviation (15 vs 10: surrender only from 0)';
const LONG = '💡 <b>Stand</b> · a hard 16 against a 10 is a loser either way — standing loses less than hitting, so the book stays put.';

const measure = `
  const t = document.getElementById('bjTable');
  const tip = document.getElementById('bjTip');
  const ctl = document.getElementById('bjCtl');
  const tabs = document.getElementById('tabs');
  const minBtn = Math.min(...[...ctl.querySelectorAll('button'), ...tabs.querySelectorAll('button')].map(b => b.getBoundingClientRect().height));
  const tabH = [...tabs.querySelectorAll('button')].map(b => b.getBoundingClientRect().height);
  return {
    tableH: t.clientHeight,
    tipH: tip.getBoundingClientRect().height,
    tipMin: getComputedStyle(tip).minHeight,
    minBtn,
    tabH,
    bodyClass: document.body.className,
    solShort: !!(document.getElementById('solView') && document.getElementById('solView').classList.contains('solShort')) || document.body.classList.contains('solShort'),
  };
`;

async function measures(chrome, html) {
  const { browserContextId: ctxId } = await chrome.cdp.send('Target.createBrowserContext', { disposeOnDetach: false });
  try {
    const s = await SS.newTab(chrome, ctxId, 'file://' + html, FRONT);
    await SS.ev(s, `(async () => { const sleep = ms => new Promise(r => setTimeout(r, ms)); document.querySelector('#tabs button[data-v="bj"]').click(); await sleep(500); })()`);
    const out = {};
    for (const [name, htmlTip] of [['short', SHORT], ['two', TWO], ['long', LONG]]) {
      out[name] = await SS.ev(s, `(async () => { const el = document.getElementById('bjTip'); el.className=''; el.innerHTML = ${JSON.stringify(htmlTip)}; void el.offsetHeight; await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); ${measure} })()`);
    }
    return out;
  } finally {
    try { await chrome.cdp.send('Target.disposeBrowserContext', { browserContextId: ctxId }); } catch (_) {}
  }
}

(async () => {
  const chrome = await SS.launchChrome();
  try {
    const cur = await measures(chrome, CUR);
    const red = await measures(chrome, RED);
    const problems = [];
    // expected-red 1.2.17: two-line tip shrinks the table by 6 px
    const redDelta = red.short.tableH - red.two.tableH;
    if (!(red.short.tableH === 326 && red.two.tableH === 320 && redDelta === 6 && red.short.tipH === 38 && red.two.tipH >= 43)) {
      problems.push('expected-red 1.2.17 did not shrink the table by 6 px on a two-line tip: ' + JSON.stringify(red));
    } else {
      console.log('expected-red: 1.2.17 two-line tip shrinks #bjTable by 6 px (326 -> 320)');
    }
    if (red.solShort || red.short.solShort || red.two.solShort) problems.push('1.2.17 unexpected solShort');

    // green current: table height stable across short / two-line / long tips
    if (cur.short.solShort || cur.two.solShort || cur.long.solShort || cur.short.bodyClass || cur.two.bodyClass) {
      problems.push('current page leaked solShort / body class: ' + JSON.stringify(cur));
    }
    if (!(cur.short.tableH === cur.two.tableH && cur.two.tableH === cur.long.tableH)) {
      problems.push('current #bjTable height changed with tip wrap: ' + JSON.stringify({ short: cur.short, two: cur.two, long: cur.long }));
    } else {
      console.log('GREEN: #bjTable height stable at ' + cur.short.tableH + ' px for short, two-line, and long tips');
    }
    for (const k of ['short', 'two', 'long']) {
      if (cur[k].tipH !== 44) problems.push(k + ' tipH ' + cur[k].tipH + ' != 44');
      if (cur[k].minBtn < 44) problems.push(k + ' control shorter than 44 pt: ' + cur[k].minBtn);
      if (cur[k].tabH.some(h => h < 44)) problems.push(k + ' tab shorter than 44 pt: ' + JSON.stringify(cur[k].tabH));
    }
    if (problems.length) {
      for (const p of problems) console.log('FAIL: ' + p);
      console.log('BJ_TIP_TABLE: FAILED');
      process.exit(1);
    }
    console.log('buttons >= 44');
    console.log('tabs >= 44');
    console.log('no solShort leak');
    console.log('BJ_TIP_TABLE: ALL PASS');
    process.exit(0);
  } finally { chrome.close(); }
})().catch(e => { console.error(e && e.stack || e); process.exit(2); });
