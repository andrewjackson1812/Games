// v1.2.5 Blackjack strategy cards: the Simple and Advanced cards must agree with the engine the in-game hint uses.
// usage: node test/js/blackjack_strategy_test.js [index.html]
const fs = require('fs'), path = require('path'), assert = require('assert');
const file = process.argv[2] || path.join(__dirname, '..', '..', 'assets', 'web', 'index.html');
const txt = fs.readFileSync(file, 'utf8');
const src = txt.split('/* ===== BJ LOGIC START ===== */')[1].split('/* ===== BJ LOGIC END ===== */')[0];
const m = {exports: {}}; new Function('module', src + '\nmodule.exports = BJ;')(m);
const B = m.exports;
let pass = 0; const ok = (c, msg) => { assert(c, msg); pass++; }; const eq = (a, b, msg) => { assert.deepStrictEqual(a, b, msg); pass++; };
const cid = v => (v === 1 || v === 11) ? 0 : v - 1;
const rs = [];
for (const decks of [1, 2, 4, 6, 8]) for (const h17 of [false, true]) for (const das of [true, false]) for (const surrender of [true, false])
  rs.push(Object.assign({}, B.DEFAULTS, {decks, h17, das, surrender}));
const nm = r => B.ruleText(r);
const CAN = (r, pair) => ({H: true, S: true, D: true, P: !!pair, R: !!r.surrender});
const NOD = {H: true, S: true, D: false, P: false, R: false};
// every 2-card hand in a row (suits varied so ids differ), and 3-card hands of the same total
function two(kind, x) {
  if (kind === 'pair') return [[cid(x), cid(x) + 13]];
  if (kind === 'soft') return [[0, cid(x - 11) + 26]];
  const o = []; for (let a = 2; a <= 10; a++) for (let b = a + 1; b <= 10; b++) if (a + b === x) o.push([cid(a), cid(b) + 13]);
  return o;
}
function three(kind, x) {
  const o = [];
  if (kind === 'hard') { for (let a = 2; a <= 10; a++) for (let b = a; b <= 10; b++) for (let c = b; c <= 10; c++) if (a + b + c === x) o.push([cid(a), cid(b) + 13, cid(c) + 26]); }
  else if (kind === 'soft') { o.push([0, 13, cid(x - 12) + 26].filter(() => x - 12 >= 2)); for (let a = 2; a <= 9; a++) for (let b = a; b <= 9; b++) if (11 + a + b === x) o.push([0, cid(a) + 13, cid(b) + 26]); }
  return o.filter(h => h.length === 3);
}
const SEC = s => console.log('  ' + s);

SEC('1. every Advanced chart cell = the engine (basicFor/adviseHand) for every rule set (40 sets)');
let cells = 0, hands = 0;
for (const r of rs) {
  const ch = B.strategyChart(r);
  eq(ch.rules, B.ruleText(r), 'chart shows the current rules');
  eq(ch.ups, ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'A'], 'dealer columns');
  // rows cover hard 5-20, soft 13-20, pairs 2-A, with no gaps
  for (const [k, a, b] of [['hard', 5, 20], ['soft', 13, 20], ['pairs', 2, 11]]) {
    let x = a; for (const row of ch[k]) { eq(row.from, x, `${nm(r)} ${k} row starts at ${x}`); x = row.to + 1; } eq(x, b + 1, `${k} rows end at ${b}`);
  }
  for (const [k, kind] of [['hard', 'hard'], ['soft', 'soft'], ['pairs', 'pair']]) for (const row of ch[k]) for (let x = row.from; x <= row.to; x++) row.cells.forEach((code, i) => {
    const u = B.UPS[i]; cells++;
    eq(code, B.cellFor(r, kind, x, u), 'merged row has identical cells');
    ok(['H', 'S', 'D', 'Ds', 'P', 'R', 'Rs', 'Rp'].includes(code), 'known code ' + code);
    if (code[0] === 'R') ok(r.surrender, 'surrender only shown when it is on');
    for (const h of two(kind, x)) { hands++;
      eq(B.adviseHand(r, h, u, CAN(r, kind === 'pair'), null).action, B.cellFirst(code), `${nm(r)} ${kind} ${x} vs ${u}: 2-card play`);
      eq(B.basicFor(r, h, u, CAN(r, kind === 'pair')).action, B.cellFirst(code), 'basicFor too'); }
    if (kind !== 'pair') for (const h of three(kind, x)) { hands++;   // "else" part: doubling / surrender not available
      eq(B.adviseHand(r, h, u, NOD, null).action, B.cellElse(code), `${nm(r)} ${kind} ${x} vs ${u}: 3-card play (${code})`); }
    if (kind === 'pair' && code === 'D') eq(B.adviseHand(r, two(kind, x)[0], u, Object.assign(CAN(r, true), {D: false}), null).action, 'H', 'pair D else hit');
  });
}
console.log(`     ${cells} cells, ${hands} hands checked`);

SEC('2. chart cells = the live in-game hint (advise on a real dealt round, Basic only) for every rule set');
function rigRound(r, p1, p2, up) {
  const g = B.newGame(Object.assign({}, r, {seed: 5, bank: 5000, deviations: false}));
  const hole = cid(5) + 39;
  g.shoe.cards = [p1, up, p2, hole].concat(Array(300).fill(0).map((_, i) => (i * 7) % 52)); g.shoe.pos = 0; g.shoe.cut = 10000; g.needShuffle = false; g.rc = 0;
  B.startRound(g, [10, 0, 0, 0, 0, 0, 0]);
  if (g.phase === 'insurance') { eq(B.advise(g).action, 'N', 'no insurance (basic)'); B.insure(g, false); }
  return g;
}
let live = 0;
for (const r of rs) {
  const ch = B.strategyChart(r);
  for (const [k, kind] of [['hard', 'hard'], ['soft', 'soft'], ['pairs', 'pair']]) for (const row of ch[k]) for (let x = row.from; x <= row.to; x++) row.cells.forEach((code, i) => {
    const u = B.UPS[i], h = two(kind, x)[0]; if (!h) return;
    const g = rigRound(r, h[0], h[1], cid(u) + 13 * ((i % 3) + 1));
    eq(g.phase, 'play', 'round is in play');
    eq(B.advise(g).action, B.cellFirst(code), `${nm(r)} live hint ${kind} ${x} vs ${u}`); live++;
  });
}
console.log(`     ${live} live rounds`);

SEC('3. count plays list = what the hint actually does when "Count plays on"');
let devChecks = 0;
for (const r of rs) {
  const cp = B.countPlays(r);
  for (const d of cp) {
    if (d.kind === 'I') continue;
    // representative 2-card hand (3-card for stand/hit plays so surrender can't take over)
    let h, can;
    if (d.kind === 'TT') { h = [cid(10), cid(10) + 13]; can = CAN(r, true); }
    else if (d.kind === 'R') { h = two('hard', d.t)[0]; can = CAN(r, false); }
    else if (d.hi === 'D') { h = two('hard', d.t)[0]; can = Object.assign(CAN(r, false), {R: false}); }
    else { h = three('hard', d.t)[0]; can = NOD; }
    eq(B.adviseHand(r, h, d.u, can, d.i).action, d.hi, `${nm(r)} ${d.t} vs ${d.u} at TC ${d.i} -> ${d.hi}`);
    eq(B.adviseHand(r, h, d.u, can, d.i - 1).action, d.lo, `${nm(r)} ${d.t} vs ${d.u} at TC ${d.i - 1} -> ${d.lo}`); devChecks += 2;
  }
  // and the other way round: whenever the hint leaves basic strategy, a listed count play explains it
  for (const kind of ['hard', 'pair']) for (const x of kind === 'hard' ? [...Array(16)].map((_, i) => i + 5) : [...Array(10)].map((_, i) => i + 2)) for (const u of B.UPS)
    for (const h of kind === 'hard' ? two('hard', x).concat(three('hard', x)) : two('pair', x)) for (let tc = -6; tc <= 9; tc++) {
      const can = h.length === 2 ? CAN(r, kind === 'pair') : NOD;
      const a = B.adviseHand(r, h, u, can, tc), basic = B.adviseHand(r, h, u, can, null).action;
      if (a.action === basic) continue;
      const t = B.total(h).total, isTT = kind === 'pair' && x === 10;
      const hit = cp.find(d => d.kind !== 'I' && d.u === u && (isTT ? d.t === 'TT' : d.t === t) && (tc >= d.i ? d.hi : d.lo) === a.action || (d.hi === 'D' && !can.D && a.action === 'H' && d.t === t && d.u === u));
      ok(!!hit && a.dev, `${nm(r)} ${t} vs ${u} TC ${tc}: hint ${a.action} vs basic ${basic} is a listed count play`); devChecks++;
    }
}
{ // insurance
  const r = B.DEFAULTS; const g = B.newGame(Object.assign({}, r, {seed: 2, bank: 1000}));
  g.shoe.cards = [cid(10), 0, cid(9), cid(5)].concat(Array(300).fill(1)); g.shoe.pos = 0; g.shoe.cut = 10000; B.startRound(g, [10, 0, 0, 0, 0, 0, 0]);
  eq(g.phase, 'insurance', 'ace up -> insurance');
  eq(B.advise(g, {tc: 3}).action, 'I', 'take insurance at TC +3 (count plays)'); eq(B.advise(g, {tc: 2}).action, 'N', 'not at +2');
  eq(B.advise(g, {tc: 9, deviations: false}).action, 'N', 'basic only: never insure');
  eq(B.countPlays(r)[0], {kind: 'I', u: 11, i: 3, hi: 'I', lo: 'N'}, 'insurance count play listed');
}
console.log(`     ${devChecks} count-play checks`);

SEC('4. Hi-Lo bet ramp table = betAdvice()');
for (const [min, max] of [[5, 500], [10, 1000], [25, 1000], [50, 500], [100, 10000], [15, 2000]]) {
  const r = Object.assign({}, B.DEFAULTS, {min, max}), rt = B.rampTable(r);
  eq(rt.map(x => x.units), [1, 2, 4, 6, 8, 10, 12], 'units');
  for (const row of rt) for (const tc of row.tc === 1 ? [-5, -1, 0, 1] : row.tc === 7 ? [7, 8, 12] : [row.tc]) {
    const g = B.newGame(Object.assign({}, r, {seed: 1, bank: 1e7}));
    g.rc = tc * B.decksLeft(g);
    eq(B.tcInt(g), tc, 'rigged true count');
    const a = B.betAdvice(g, 1); eq(a.bet, row.bet, `min ${min} max ${max} TC ${tc}: bet ${row.bet}`); eq(a.units, row.units, 'units');
  }
}
{ const g = B.newGame({seed: 1}); g.rc = 2.9 * B.decksLeft(g); eq(B.tcInt(g), 2, 'TC rounds down (+2.9 -> +2)'); g.rc = -0.4 * B.decksLeft(g); eq(B.tcInt(g), -1, 'TC rounds down (-0.4 -> -1)'); }
for (let c = 0; c < 52; c++) { const v = B.val(c); eq(B.hilo(c), v >= 2 && v <= 6 ? 1 : v >= 7 && v <= 9 ? 0 : -1, 'Hi-Lo card values as printed'); }

SEC('5. Simple card under default rules (6 decks, S17, DAS, late surrender): exact text');
const sc = B.simpleCard(B.DEFAULTS), L = a => a.map(l => l.label + ': ' + l.text);
eq(L(sc.hard), ['17 or more: Always stand', '13–16: Stand vs 2–6, otherwise hit', '12: Stand vs 4–6, otherwise hit', '11: Double vs 2–10, otherwise hit',
  '10: Double vs 2–9, otherwise hit', '9: Double vs 3–6, otherwise hit', '8 or less: Always hit'], 'hard lines');
eq(L(sc.soft), ['A8–A9: Always stand', 'A7: Double vs 3–6 · stand vs 2, 7, 8, otherwise hit', 'A6: Double vs 3–6, otherwise hit',
  'A4–A5: Double vs 4–6, otherwise hit', 'A2–A3: Double vs 5, 6, otherwise hit'], 'soft lines');
eq(L(sc.pairs), ['A-A, 8-8: Always split', '10-10: Never split · always stand', '9-9: Stand vs 7, 10, A, otherwise split', '2-2, 3-3, 7-7: Split vs 2–7, otherwise hit',
  '6-6: Split vs 2–6, otherwise hit', '5-5: Never split · double vs 2–9, otherwise hit', '4-4: Split vs 5, 6, otherwise hit'], 'pair lines');
eq(sc.surrender, 'Hard 15 vs 10 · Hard 16 vs 9–A', 'surrender line');
eq(sc.noDouble, 'Can’t double (3+ cards)? Hit instead — but stand on A7.', 'no-double line');
eq(sc.insurance, 'Never take insurance or even money.', 'insurance line');
// Tim's example rules of thumb that the engine does NOT follow at default rules (the card is phrased by the engine instead)
{ const r = B.DEFAULTS, H = (a, b, u) => B.adviseHand(r, [cid(a), cid(b) + 13], u, CAN(r), null).action;
  eq([H(10, 2, 2), H(10, 2, 3)], ['H', 'H'], 'default: 12 vs 2 and 3 is HIT (not "stand 12-16 vs 2-6")');
  eq(H(9, 2, 11), 'H', 'default 6-deck S17: 11 vs A is HIT (not "double 11 always")');
  eq(B.adviseHand(Object.assign({}, r, {h17: true}), [cid(9), cid(2) + 13], 11, CAN(r), null).action, 'D', 'with H17, 11 vs A is double');
  eq(B.adviseHand(Object.assign({}, r, {h17: true}), [cid(8), cid(8) + 13], 11, CAN(r, true), null).action, 'R', 'with H17 + surrender, 8-8 vs A is surrender, not split');
}

SEC('6. Simple card lines agree with the engine for every rule set');
let simple = 0;
for (const r of rs) {
  const c = B.simpleCard(r), r0 = Object.assign({}, r, {surrender: false});
  const covered = {hard: new Set(), soft: new Set(), pair: new Set()};
  for (const l of [...c.hard, ...c.soft, ...c.pairs]) {
    const acts = B.UPS.map(u => l.cells.find(z => z.u === u).a);
    eq(l.text.replace(/^Never split · ./, s => s.slice(-1).toUpperCase()), l.text.startsWith('Never split') ? B.sayActs(acts).replace(/^./, s => s) : B.sayActs(acts), 'text from the cells');
    if (l.text.startsWith('Never split')) ok(!acts.includes('P'), 'never split -> no split cell');
    for (const z of l.cells) { covered[z.kind].add(z.x);
      for (const h of two(z.kind, z.x)) { eq(B.adviseHand(r0, h, z.u, CAN(r0, z.kind === 'pair'), null).action, z.a, `${nm(r)} simple: ${l.label} vs ${z.u}`); simple++; }
      // with surrender on, the play is the same unless the surrender line lists it
      if (r.surrender) for (const h of two(z.kind, z.x)) { const a = B.adviseHand(r, h, z.u, CAN(r, z.kind === 'pair'), null).action;
        if (a !== z.a) { eq(a, 'R', 'only surrender differs'); ok(c.surrenderCells.some(s => s.kind === z.kind && s.x === z.x && s.us.includes(z.u)), `${nm(r)} ${z.kind} ${z.x} vs ${z.u} is on the surrender line`); } }
    }
  }
  eq(covered.hard.size, 16, 'simple card covers hard 5-20'); eq(covered.soft.size, 8, 'covers soft 13-20'); eq(covered.pair.size, 10, 'covers all pairs');
  // surrender line: every listed cell really is surrender, and nothing missing
  for (const s of c.surrenderCells) for (const u of s.us) eq(B.adviseHand(r, two(s.kind, s.x)[0], u, CAN(r, s.kind === 'pair'), null).action, 'R', 'listed surrender');
  if (!r.surrender) eq(c.surrender, null, 'no surrender line when off');
  // "can't double: hit, but stand on <dsSoft>"
  for (const kind of ['hard', 'soft']) for (let x = kind === 'hard' ? 6 : 15; x <= 20; x++) for (const u of B.UPS) {
    const code = B.cellFor(r, kind, x, u); if (code[0] !== 'D') continue;
    const want = kind === 'soft' && c.dsSoft.includes(x) ? 'S' : 'H';
    for (const h of three(kind, x)) { eq(B.adviseHand(r, h, u, NOD, null).action, want, `${nm(r)} can't double ${kind} ${x} vs ${u}`); simple++; }
  }
  ok(c.rules === B.ruleText(r) && c.bet.includes('$' + r.min), 'rules + bet line');
}
console.log(`     ${simple} simple-card hand checks`);

SEC('7. rules change the chart (examples)');
const cellOf = (r, kind, x, u) => B.cellFor(Object.assign({}, B.DEFAULTS, r), kind, x, u);
eq(cellOf({}, 'hard', 11, 11), 'H', '6D S17: 11 vs A hit'); eq(cellOf({h17: true}, 'hard', 11, 11), 'D', '6D H17: 11 vs A double');
eq(cellOf({}, 'hard', 16, 10), 'R', 'LS: 16 vs 10 surrender'); eq(cellOf({surrender: false}, 'hard', 16, 10), 'H', 'no LS: 16 vs 10 hit');
eq(cellOf({}, 'pair', 2, 2), 'P', 'DAS: 2-2 vs 2 split'); eq(cellOf({das: false}, 'pair', 2, 2), 'H', 'no DAS: 2-2 vs 2 hit');
eq(cellOf({h17: true}, 'soft', 19, 6), 'Ds', 'H17: A8 vs 6 double else stand'); eq(cellOf({h17: true}, 'hard', 17, 11), 'Rs', 'H17 + LS: 17 vs A surrender else stand');
eq(cellOf({h17: true}, 'pair', 8, 11), 'Rp', 'H17 + LS: 8-8 vs A surrender else split');
eq(cellOf({decks: 1}, 'hard', 8, 5), 'D', '1 deck: 8 vs 5 double');

console.log(`blackjack strategy cards: ${pass} checks passed`);
