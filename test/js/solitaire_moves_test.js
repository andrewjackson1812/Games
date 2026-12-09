// v1.2.6 Solitaire move counter + best (fewest moves) per variant. Runs on the logic EMBEDDED in assets/web/index.html.
// Usage: node test/js/solitaire_moves_test.js [path/to/index.html]
const fs = require('fs'), path = require('path'), assert = require('assert');
const html = fs.readFileSync(process.argv[2] || path.join(__dirname, '../../assets/web/index.html'), 'utf8');
const between = (a, b) => { const p = html.split(a); assert(p.length === 2, 'marker ' + a); return p[1].split(b)[0]; };
const S = new Function('module', between('/* ===== SOL LOGIC START ===== */', '/* ===== SOL LOGIC END ===== */') + ';return SOL;')(undefined);
let pass = 0; const ok = (c, m) => { assert(c, m); pass++; };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + ' — got ' + JSON.stringify(a) + ' want ' + JSON.stringify(b));

// ---------- counter ----------
eq(S.countAfter(0, 'move'), 1, 'a move adds one');
eq(S.countAfter(5, 'undo'), 6, 'an undo adds one (never lowers the count)');
eq(S.countAfter(5, 'hint'), 5, 'a hint is free');
eq(S.countAfter(undefined, 'move'), 1, 'missing count starts at 0');
eq(S.countAfter(-3, 'move'), 1, 'bad count starts at 0');
{ // move, move, undo, move -> 4 ; the board is back to 2 moves played but the count is 4
  let c = 0; for (const a of ['move', 'move', 'undo', 'move']) c = S.countAfter(c, a); eq(c, 4, 'move+move+undo+move = 4');
  let d = 0; for (let i = 0; i < 10; i++) { d = S.countAfter(d, 'move'); d = S.countAfter(d, 'undo'); } eq(d, 20, 'undo exploring is never free');
}
{ // every applied move (draws, recycles, card moves) is one entry: a real winning line counts one per move
  const t = S.deal(12345, 'std'); const r = S.solve(t, 150000);
  if (r.solved) { let c = 0, draws = 0; const w = S.clone(t); for (const m of r.moves) { ok(S.apply(w, m), 'replay'); c = S.countAfter(c, 'move'); if (m.t === 'd') draws++; }
    ok(S.won(w), 'line wins'); eq(c, r.moves.length, 'count = number of moves in the line (draws and recycles included)'); ok(draws > 0, 'line includes stock draws'); eq(w.moves, c, 'matches the engine\'s own per-move tally'); }
}

// ---------- variants ----------
eq(S.DRAW, 3, 'the app only deals Draw 3');
eq(S.bestKey('flip'), 'd3_flip', 'flip key'); eq(S.bestKey(undefined), 'd3_flip', 'default is flip'); eq(S.bestKey('std'), 'd3_std', 'standard key');
eq(S.variantLabel('flip'), 'Draw 3 · flip each three', 'flip label'); eq(S.variantLabel('std'), 'Draw 3 · standard redeal', 'std label');

// ---------- best / tie / higher ----------
eq(S.judgeBest(undefined, 120), {kind: 'new', best: 120, text: 'Congrats, new best! 120 moves'}, 'first win is a new best');
eq(S.judgeBest(120, 101), {kind: 'new', best: 101, text: 'Congrats, new best! 101 moves'}, 'lower is a new best');
eq(S.judgeBest(101, 101), {kind: 'tie', best: 101, text: 'Tied best! 101 moves'}, 'equal is a tie');
eq(S.judgeBest(101, 140), {kind: 'higher', best: 101, text: '140 moves. Best: 101'}, 'higher shows both counts');
eq(S.judgeBest('junk', 90).kind, 'new', 'corrupt stored best is ignored'); eq(S.judgeBest(0, 90).kind, 'new', 'zero best is ignored');
{
  let b = {};
  const r1 = S.recordWin(b, 'flip', 130); eq([r1.kind, r1.key, r1.label], ['new', 'd3_flip', 'Draw 3 · flip each three'], 'first flip win'); eq(b, {}, 'input not mutated'); b = r1.bests;
  const r2 = S.recordWin(b, 'std', 150); eq(r2.kind, 'new', 'standard has its own best (first std win is new even though higher than flip best)'); b = r2.bests;
  eq(b, {d3_flip: 130, d3_std: 150}, 'two separate bests');
  const r3 = S.recordWin(b, 'flip', 130); eq(r3.kind, 'tie', 'flip tie'); b = r3.bests;
  const r4 = S.recordWin(b, 'flip', 140); eq([r4.kind, r4.text], ['higher', '140 moves. Best: 130'], 'flip higher'); b = r4.bests; eq(b.d3_flip, 130, 'higher keeps best');
  const r5 = S.recordWin(b, 'std', 120); eq(r5.kind, 'new', 'std new best'); b = r5.bests; eq(b, {d3_flip: 130, d3_std: 120}, 'std best lowered, flip untouched');
  const r6 = S.recordWin(JSON.parse(JSON.stringify(b)), 'flip', 129); eq(r6.text, 'Congrats, new best! 129 moves', 'survives a JSON round trip (localStorage)');
  eq(S.recordWin(null, 'std', 50).bests, {d3_std: 50}, 'null store'); eq(S.recordWin([], 'std', 50).bests, {d3_std: 50}, 'array store ignored');
}

// ---------- UI wiring (whitespace-insensitive, lesson 5c; v1.2.7 adds cosmetic moves that are free) ----------
const flat = html.replace(/\s+/g, ' ');
const has = t => flat.includes(t.replace(/\s+/g, ' '));
ok(has("$('solMoves').textContent = 'Moves: ' + mc;"), 'running counter shows the move count');
ok(has("hist.pop(); const uc = cos.pop() === true; log.push(uc ? 'u~' : 'u'); mc = S.countFor(mc, 'undo', uc);"), 'undo adds a move (free only when it undoes a cosmetic move)');
ok((flat.match(/mc = S\.countFor\(mc, 'move', (c|false)\)/g) || []).length === 2, 'taps/drags and auto-finish both count');
ok(has("localStorage.setItem(BEST_KEY") && has("const BEST_KEY = 'sol_best_moves'"), 'bests saved on the device');
ok(has('id="solWinVar"') && has("'All-time best for ' + winRes.label"), 'win dialog names the variant');
ok(has('redeal: mode, mc, log})') && has('load(sv.seed, ms, pf, md, sv.mc, sv.log)'), 'count and action log saved with the game in progress and restored');
ok(!/fetch\(|XMLHttpRequest/.test(between('/* ===== SOL LOGIC START ===== */', '/* ===== SOL LOGIC END ===== */')), 'no network in the logic');

console.log(`ALL PASS: ${pass} assertions`);
