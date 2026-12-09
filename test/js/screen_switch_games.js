#!/usr/bin/env node
/* Games screen_switch sweep (1.2.16; Tim t5916u Nov 23, 2026 09:59 EST; app-auto-checks step 12).
   Every main screen (Minesweeper, Solitaire, Blackjack, Sudoku), fresh start and mid-use, through
   every order of the three iPhone Duo views (front, inner upright, inner sideways), in all four
   switch modes of the shared helper (test/support/screen_switch/screen_switch_web.js, master copy
   /home/box/shared/app_checks/screen_switch/). After each switch: layout == a fresh start on that
   view with the same saved game, game/settings survive, nothing off the table, no sideways scroll.
   Env: SS_HTML (default this tree's page; the 1.2.15 page is the expected-red control),
        SS_SHOTS (folder for screenshots), SS_SCREENS, SS_MODES, SS_PHASES (comma lists).
*/
'use strict';
const path = require('path');
const SS = require('../support/screen_switch/screen_switch_web.js');
const HTML = process.env.SS_HTML || path.resolve(__dirname, '../../assets/web/index.html');
// Same views as duo_three_views (safearea.info iPhone Duo, Xcode 27.1): the page gets the
// device size minus the Flutter SafeArea insets.
const VIEWS = { front: { w: 382, h: 644 }, upright: { w: 669, h: 835 }, sideways: { w: 867, h: 635 } };
const tab = v => `document.querySelector('#tabs button[data-v="${v}"]').click();`;
const wait = `const sleep = ms => new Promise(r => setTimeout(r, ms));`;
const rr = r => [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)];
const offTable = `const offT = (tEl, sel) => { const tr = tEl.getBoundingClientRect(), p = [];
  for (const e of tEl.querySelectorAll(sel)) { const r = e.getBoundingClientRect(); if (!r.width) continue;
    if (r.bottom > tr.top + tEl.clientHeight + 0.5 || r.right > tr.left + tEl.clientWidth + 0.5 || r.left < tr.left - 0.5 || r.top < tr.top - 0.5) { p.push((e.className || e.tagName) + ' ' + Math.round(r.left - tr.left) + ',' + Math.round(r.top - tr.top) + ' ' + Math.round(r.width) + 'x' + Math.round(r.height) + ' outside ' + tEl.clientWidth + 'x' + tEl.clientHeight); if (p.length > 3) break; } }
  const vr = tEl.getBoundingClientRect(); if (vr.bottom > document.documentElement.clientHeight + 0.5 || vr.right > document.documentElement.clientWidth + 0.5) p.push(tEl.id + ' runs past the screen');
  return p; };`;
const SCREENS = [
  { name: 'sol',
    activate: `${wait} ${tab('sol')} const t0 = Date.now(); while (!(window.__sol.state) && Date.now() - t0 < 20000) await sleep(100); await sleep(300);`,
    midUse: `${wait} const S = window.SOL, A = window.__sol; let n = 0;
      for (let k = 0; k < 40 && n < 10; k++) { const st = A.state; const ms = [];
        for (let f = 0; f < 7; f++) { ms.push({t: 'tf', from: f}); for (let t = 0; t < 7; t++) for (let c = 1; c <= st.tab[f].up.length; c++) ms.push({t: 'tt', from: f, n: c, to: t}); }
        ms.push({t: 'wf'}); for (let t = 0; t < 7; t++) ms.push({t: 'wt', to: t});
        const m = ms.find(m => S.legal(st, m)) || {t: 'd'}; if (A.doMove(m)) n += m.t === 'd' ? 0 : 1; await sleep(20); }
      await sleep(300);`,
    measure: `${offTable} const t = document.getElementById('solTable'), tr = t.getBoundingClientRect();
      const cards = [...t.querySelectorAll('.card')].map(e => { const r = e.getBoundingClientRect(); return [Math.round(r.left - tr.left), Math.round(r.top - tr.top + t.scrollTop), Math.round(r.width), Math.round(r.height)]; });
      const slots = {}; for (const e of t.querySelectorAll('.slot')) { const r = e.getBoundingClientRect(); slots[e.dataset.slot] = [Math.round(r.left - tr.left), Math.round(r.top - tr.top + t.scrollTop), Math.round(r.width), Math.round(r.height)]; }
      const tabY = slots.t0 ? slots.t0[1] : -1; const cols = {};
      for (const c of cards) if (c[1] >= tabY) { const k = Object.keys(slots).find(s => /^t\\d$/.test(s) && Math.abs(slots[s][0] - c[0]) <= 1); if (k) (cols[k] = cols[k] || []).push(c[1]); }
      const colGaps = {}; for (const k of Object.keys(cols).sort()) { const ys = cols[k].sort((a, b) => a - b); colGaps[k] = ys.slice(1).map((y, i) => y - ys[i]); }
      const st = window.__sol.state;
      return { layout: { table: [t.clientWidth, t.clientHeight], wide: window.isWideLandscape(), fixed: t.dataset.fixed, gapsAttr: t.dataset.gaps || '', card: cards.length ? [cards[0][2], cards[0][3]] : null, slots, colGaps },
        state: { seed: window.__sol.seed, moves: window.__sol.hist.length, mc: window.__sol.moveCount, redeal: window.__sol.redeal, view: localStorage.getItem('app_view'),
          tab: st.tab.map(p => p.down.length + '/' + p.up.length), stock: st.stock.length, waste: st.waste.length, found: st.found.join(',') },
        fits: offT(t, '.card,.slot') };` },
  { name: 'ms', layoutIgnoresState: true,
    activate: `${wait} ${tab('ms')} await sleep(400);`,
    midUse: `${wait} const g = window.__ms.game; window.__ms.primary(Math.floor(g.cells.length / 2) + Math.floor(g.cols / 2)); await sleep(300);`,
    measure: `${offTable} const w = document.getElementById('wrap'), b = document.getElementById('board'), br = b.getBoundingClientRect(), g = window.__ms.game;
      return { layout: { cs: getComputedStyle(document.documentElement).getPropertyValue('--cs').trim(), board: [Math.round(br.width), Math.round(br.height)], wrap: [w.clientWidth, w.clientHeight], wide: window.isWideLandscape() },
        state: { level: localStorage.getItem('ms_level') || 'beginner', rows: g.rows, cols: g.cols, open: g.cells.filter(c => c.open).length, state: g.state, view: localStorage.getItem('app_view') },
        fits: (br.right > document.documentElement.clientWidth + 0.5 && w.scrollWidth <= w.clientWidth) ? ['board runs past the screen'] : [] };` },
  { name: 'bj',
    activate: `${wait} ${tab('bj')} await sleep(500);`,
    midUse: `${wait} window.__bj.deal(); const t0 = Date.now(); await sleep(1500); while (window.__bj.busy && Date.now() - t0 < 8000) await sleep(100); await sleep(500);`,
    measure: `${offTable} const t = document.getElementById('bjTable'), tr = t.getBoundingClientRect();
      const cards = [...t.querySelectorAll('.card')].map(e => { const r = e.getBoundingClientRect(); return [Math.round(r.left - tr.left), Math.round(r.top - tr.top), Math.round(r.width), Math.round(r.height)]; });
      const g = window.__bj.g;
      return { layout: { table: [t.clientWidth, t.clientHeight], wide: window.isWideLandscape(), cards },
        state: { bank: g.bank, phase: g.phase, bets: window.__bj.bets.join(','), view: localStorage.getItem('app_view'), cards: cards.length },
        fits: offT(t, '.card') };` },
  { name: 'sud',
    activate: `${wait} ${tab('sud')} const t0 = Date.now(); while (!window.__sud.game && Date.now() - t0 < 10000) await sleep(100); await sleep(500);`,
    midUse: `${wait} const A = window.__sud, g = A.game; const i = g.v.findIndex(v => !v); A.sel = i; await sleep(50);
      document.querySelector('#sudNums button[data-n="' + A.solution[i] + '"]').click(); await sleep(400);`,
    measure: `const v = document.getElementById('sudView'), cs = getComputedStyle(v), b = document.getElementById('sudBoard') || v.querySelector('.sudBoard') || v;
      const br = b.getBoundingClientRect(), A = window.__sud;
      const p = []; if (br.bottom > document.documentElement.clientHeight + 0.5 || br.right > document.documentElement.clientWidth + 0.5) p.push('board runs past the screen');
      for (const e of v.querySelectorAll('button')) { const r = e.getBoundingClientRect(); if (r.width && (r.right > document.documentElement.clientWidth + 0.5)) { p.push('button ' + (e.id || e.textContent.trim().slice(0, 8)) + ' past the right edge'); break; } }
      return { layout: { S: cs.getPropertyValue('--sudS').trim(), C: cs.getPropertyValue('--sudC').trim(), land: v.classList.contains('land'), short: v.classList.contains('short'), board: [Math.round(br.width), Math.round(br.height)] },
        state: { level: A.level, v: A.game.v.join(''), sel: A.sel, view: localStorage.getItem('app_view') }, fits: p };` },
];

(async () => {
  const only = process.env.SS_SCREENS ? process.env.SS_SCREENS.split(',') : null;
  const modes = process.env.SS_MODES ? process.env.SS_MODES.split(',') : SS.MODES;
  console.log('HTML=' + HTML);
  console.log('views ' + JSON.stringify(VIEWS) + ' modes ' + modes.join(',') + ' orders ' + SS.duoSequences().map(s => s.join('>')).join(' | '));
  const shotsDir = process.env.SS_SHOTS;
  const res = await SS.run({
    html: HTML, views: VIEWS, modes, phases: process.env.SS_PHASES ? process.env.SS_PHASES.split(',') : ['fresh', 'mid'], concurrency: Number(process.env.SS_CONC || 4),
    screens: SCREENS.filter(s => !only || only.includes(s.name)),
    shots: shotsDir ? { dir: shotsDir, when: c => c.screen === 'sol' && (c.kind === 'fresh' ? c.view === 'sideways' :
      (c.view === 'sideways' && ['event', 'stale-window', 'missed'].includes(c.mode) && c.seq.join('>') === 'front>sideways>front>sideways' && c.step === 3)) } : null,
  });
  for (const f of res.failures) console.log('FAIL: ' + f);
  for (const b of res.blocked) console.log('BLOCKED: ' + b);
  const byMode = {}; for (const f of res.failures) { const m = f.split(' ')[2]; byMode[m] = (byMode[m] || 0) + 1; }
  console.log('FAILED_BY_MODE ' + JSON.stringify(byMode));
  console.log(res.ok ? 'SCREEN_SWITCH: ALL PASS' : 'SCREEN_SWITCH: FAILED');
  process.exit(res.ok ? 0 : 1);
})().catch(e => { console.error('ERROR', e && e.stack || e); process.exit(2); });
