// Solitaire tests (v1.2.3; v1.2.4 adds suit-free foundation slots): Tim's flip-each-three redeal + winnable-only random deals (no shipped deal list).
// Runs on the logic EMBEDDED in assets/web/index.html.
// Usage: node test/js/solitaire_winnable_test.js [path/to/index.html]
const fs = require('fs'), path = require('path'), assert = require('assert');
const html = fs.readFileSync(process.argv[2] || path.join(__dirname, '../../assets/web/index.html'), 'utf8');
const between = (a, b) => { const p = html.split(a); assert(p.length === 2, 'marker ' + a); return p[1].split(b)[0]; };
const S = new Function('module', between('/* ===== SOL LOGIC START ===== */', '/* ===== SOL LOGIC END ===== */') + ';return SOL;')(undefined);
let pass = 0; const ok = (c, m) => { assert(c, m); pass++; };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + ' — got ' + JSON.stringify(a) + ' want ' + JSON.stringify(b));
const certOf = moves => moves.map(S.enc).join('');
const N = c => S.RANKS[S.rank(c)];                    // spades A..K = cards 0..12
const talon = (topFirst, flip = true) => ({stock: topFirst.slice().reverse(), waste: [], grp: [], flip});
const drawShow = t => { S.drawT(t); return t.waste.slice(-t.grp[t.grp.length - 1]).map(N); }; // the cards of the draw just dealt
const topFirst = t => t.stock.slice().reverse().map(N);

// ---------- 1. redeal order: unit tests ----------
ok(S.DRAW === 3, 'draw 3');
ok(S.deal(5).flip === true && S.deal(5, 'flip').flip === true && S.deal(5, 'std').flip === false, 'flip each three is the default redeal');
{ // A..9, no plays
  const t = talon([0, 1, 2, 3, 4, 5, 6, 7, 8]);
  eq([drawShow(t), drawShow(t), drawShow(t)], [['A', '2', '3'], ['4', '5', '6'], ['7', '8', '9']], 'pass 1 draws');
  eq(t.waste[t.waste.length - 1], 8, 'visible card is the last of the draw (9)');
  S.drawT(t); eq(topFirst(t), ['3', '2', 'A', '6', '5', '4', '9', '8', '7'], 'pick-up: each three reversed');
  eq([drawShow(t), drawShow(t), drawShow(t)], [['3', '2', 'A'], ['6', '5', '4'], ['9', '8', '7']], 'pass 2 draws (2 stays in the middle)');
  S.drawT(t); eq([drawShow(t), drawShow(t), drawShow(t)], [['A', '2', '3'], ['4', '5', '6'], ['7', '8', '9']], 'pass 3 back to the original order');
}
{ // standard redeal unchanged
  const t = talon([0, 1, 2, 3, 4, 5, 6, 7, 8], false);
  drawShow(t); drawShow(t); drawShow(t); S.drawT(t);
  eq(topFirst(t), ['A', '2', '3', '4', '5', '6', '7', '8', '9'], 'standard: same order every pass');
}
{ // partial group: the 3 (top of draw 1) is played
  const t = talon([0, 1, 2, 3, 4, 5, 6, 7, 8]);
  drawShow(t); t.waste.pop(); t.grp[t.grp.length - 1]--;          // play 3 (same bookkeeping as apply() wf/wt)
  drawShow(t); drawShow(t); S.drawT(t);
  eq(topFirst(t), ['2', 'A', '6', '5', '4', '9', '8', '7'], 'played 3: A,2 left -> 2,A');
  eq([drawShow(t), drawShow(t), drawShow(t)], [['2', 'A', '6'], ['5', '4', '9'], ['8', '7']], 'pass 2 draws re-form threes');
  S.drawT(t); eq(topFirst(t), ['6', 'A', '2', '9', '4', '5', '7', '8'], 'pass 3 reverses the pass-2 draws');
}
{ // partial group: two cards played from a draw, and a group emptied completely
  const t = talon([0, 1, 2, 3, 4, 5, 6, 7, 8]);
  drawShow(t); drawShow(t); for (let i = 0; i < 2; i++) { t.waste.pop(); t.grp[t.grp.length - 1]--; } // play 6 then 5
  drawShow(t); for (let i = 0; i < 3; i++) { t.waste.pop(); t.grp[t.grp.length - 1]--; if (!t.grp[t.grp.length - 1]) t.grp.pop(); } // play 9,8,7
  S.drawT(t); eq(topFirst(t), ['3', '2', 'A', '4'], 'single card left of a draw stays put; emptied draw vanishes');
}
{ // short last draw (stock not a multiple of 3)
  const t = talon([0, 1, 2, 3, 4]);
  eq([drawShow(t), drawShow(t)], [['A', '2', '3'], ['4', '5']], 'short last draw');
  S.drawT(t); eq(topFirst(t), ['3', '2', 'A', '5', '4'], 'short draw reversed too');
}
{ // real deal through apply(): plays from the waste update the draw groups
  for (const sd of [3, 77, 4242, 99991]) {
    const s = S.deal(sd); const r = S.rng(sd);
    for (let step = 0; step < 400; step++) {
      const opts = [{t: 'd'}, {t: 'wf'}]; for (let j = 0; j < 7; j++) opts.push({t: 'wt', to: j});
      const legal = opts.filter(m => S.legal(s, m)); const m = legal[Math.floor(r() * legal.length)];
      const before = S.clone(s); S.apply(s, m);
      ok(s.grp.reduce((a, b) => a + b, 0) === s.waste.length && s.grp.every(n => n >= 1 && n <= 3), 'groups always cover the waste exactly');
      if (m.t === 'd' && !before.stock.length) eq(s.stock, S.redealOrder(before.waste, before.grp, true), 'recycle = redealOrder');
    }
  }
  const s = S.deal(12345); for (let i = 0; i < 8; i++) S.apply(s, {t: 'd'}); ok(s.stock.length === 0 && s.waste.length === 24, 'stock exhausted');
  for (let p = 0; p < 5; p++) { ok(S.apply(s, {t: 'd'}), 'recycle allowed (unlimited passes) #' + p); for (let i = 0; i < 8; i++) S.apply(s, {t: 'd'}); }
}
// talon walk sees every card the flip rule can bring to the top (vs. brute-force drawing)
for (const sd of [1, 2, 3, 4, 5, 6, 7, 8]) { const s = S.deal(sd); const w = new Set(S.talonWalk(s).map(x => x.card)); const t = S.clone(s), seen = new Set();
  for (let i = 0; i < 200; i++) { S.apply(t, {t: 'd'}); if (t.waste.length) seen.add(t.waste[t.waste.length - 1]); }
  eq([...seen].sort(), [...w].sort(), 'talonWalk covers all reachable waste tops, deal ' + sd); }

// ---------- 2. independent exhaustive search (every legal single move, no pruning) ----------
function rawMoves(s) { const out = [{t: 'd'}, {t: 'wf'}]; for (let j = 0; j < 7; j++) out.push({t: 'wt', to: j});
  for (let i = 0; i < 7; i++) { out.push({t: 'tf', from: i}); for (let n = 1; n <= s.tab[i].up.length; n++) for (let j = 0; j < 7; j++) out.push({t: 'tt', from: i, n, to: j}); }
  for (let f = 0; f < 4; f++) for (let j = 0; j < 7; j++) out.push({t: 'ft', suit: f, to: j}); return out.filter(m => S.legal(s, m)); }
const rk = s => JSON.stringify([s.tab, s.waste, s.stock, s.grp, s.found]);
function brute(s0, cap) { const seen = new Set([rk(s0)]), st = [s0]; while (st.length) { if (seen.size > cap) return 'cap'; const s = st.pop();
  for (const m of rawMoves(s)) { const t = S.clone(s); S.apply(t, m); if (S.won(t)) return 'won'; const k = rk(t); if (!seen.has(k)) { seen.add(k); st.push(t); } } } return 'lost'; }
const LOST_FLIP = JSON.parse(fs.readFileSync(path.join(__dirname, 'lost_flip.json'), 'utf8')); // proven unwinnable under the flip rule
for (const sd of LOST_FLIP) {
  ok(brute(S.deal(sd), 3e6) === 'lost', `deal ${sd} exhaustively proven unwinnable (flip)`);
  ok(!S.solve(S.deal(sd), 300000).solved && S.prove(sd, 300000) === null, `solver/prove reject unwinnable deal ${sd}`);
}
// deals that are dead from the start under the standard redeal but winnable Tim's way
for (const sd of [740, 936]) { ok(S.stuck(S.deal(sd, 'std')), `deal ${sd} has no moves at all (standard)`); const c = S.prove(sd, 300000); ok(c && S.verify(sd, c), `deal ${sd} is winnable flipping each three`); }

// ---------- 3. complete replays to a win ----------
const r0 = S.rng(20261024); let won = 0, tried = 0; const sample = [];
while (won < 30) { const sd = (Math.floor(r0() * 4294967295) + 1) >>> 0; tried++; const q = S.solve(S.deal(sd), 150000); if (!q.solved) continue;
  won++; const s = S.deal(sd); let recycles = 0; for (const m of q.moves) { if (m.t === 'd' && !s.stock.length) recycles++; ok(S.apply(s, m), 'solver move legal'); }
  ok(S.won(s), `replay of ${sd} ends with 52 on the foundations`); ok(S.verify(sd, certOf(q.moves)), 'verify accepts certificate'); sample.push([sd, certOf(q.moves), recycles]); }
ok(sample.some(e => e[2] > 0), 'some winning lines use the flip redeal (' + sample.filter(e => e[2] > 0).length + '/30)');
{ const e = sample.find(x => x[2] > 0); ok(!S.verify(e[0], e[1], 'std'), 'a flip certificate that recycles does not verify under standard'); }
ok(won / tried > 0.6, `most random shuffles are provable (${won}/${tried})`);
{ const q = S.solve(S.deal(5, 'std'), 150000); ok(q.solved && S.verify(5, certOf(q.moves), 'std'), 'standard redeal still solvable/verifiable'); }

// ---------- 4. verify() is strict ----------
{ const [sd, c] = sample[0];
  ok(S.verify(sd, c), 'cert ok'); ok(!S.verify(sd, c.slice(0, -1)), 'truncated cert rejected'); ok(!S.verify(sd + 1, c), 'cert for another deal rejected');
  ok(!S.verify(sd, c + 'Z'), 'garbage cert rejected'); ok(!S.verify(0, c) && !S.verify(-1, c) && !S.verify(2 ** 32, c) && !S.verify('abc', c) && !S.verify(sd, '') && !S.verify(sd, null), 'bad inputs rejected'); }

// ---------- 5. dealer: fresh random shuffles only, never unproven ----------
{ const rr = S.rng(99), rand = () => rr(); const good = sample[3];
  let d = S.nextDeal([[LOST_FLIP[0] || 14, sample[0][1]], [sample[1][0], 'x'], 'junk', [sample[2][0] + 1, sample[2][1]], good], rand, 'flip');
  ok(d.from === 'pool' && d.seed === good[0] && S.verify(d.seed, d.cert) && d.pool.length === 0, 'queue: skips unproven, returns proven');
  const seeds = new Set();
  for (let i = 0; i < 40; i++) { d = S.nextDeal([], rand, 'flip', 10000); ok(d.from === 'search' && S.verify(d.seed, d.cert, 'flip'), 'fresh shuffle proven before it is returned'); seeds.add(d.seed); }
  ok(seeds.size === 40, 'every deal is a different random shuffle');
  d = S.nextDeal([], rand, 'std', 10000); ok(S.verify(d.seed, d.cert, 'std'), 'standard-mode deal proven under standard');
  for (const sd of LOST_FLIP) { d = S.nextDeal([[sd, 'xy'], [sd, sample[0][1]]], rand, 'flip'); ok(d.seed !== sd && S.verify(d.seed, d.cert), 'unwinnable deal ' + sd + ' never dealt'); }
  // a rand that keeps proposing an unwinnable seed first: it is discarded and a new shuffle tried
  if (LOST_FLIP.length) { let k = 0; const sdL = LOST_FLIP[0]; const r2 = () => (k++ < 3 ? (sdL - 1 + 0.5) / 4294967295 : rr());
    d = S.nextDeal([], r2, 'flip', 10000); ok(d.seed !== sdL && d.tries > 3 && S.verify(d.seed, d.cert), 'unprovable shuffles discarded, next shuffle tried'); }
}

// ---------- 6. UI wiring ----------
ok(!html.includes('SOL_BANK') && !html.includes('solBank'), 'no bundled deal list in the app');
ok(/S\.nextDeal\(readJ\(poolKey\(md\)\), rnd, md, 10000\)/.test(html), 'new games come from the on-device queue or a fresh proven shuffle');
ok(html.includes("if (!S.verify(sd, proof, md))"), 'load() refuses unproven deals');
ok(html.includes('SOL.prove(sd, e.data.limit, e.data.mode)') && html.includes("if (!S.verify(d.seed, d.cert, wm)) return;"), 'background worker proves fresh random deals; results re-verified');
ok(html.includes("msg('Shuffling…')"), 'empty queue shows Shuffling…');
ok(html.includes('Flip each three (my way)') && html.includes("=== 'std' ? 'std' : 'flip'"), 'redeal setting defaults to flip each three');

// ---------- v1.2.4: suit-free foundation slots (Tim) ----------
{ const A = su => su * 13; // ace of suit su (0 ♠, 1 ♥, 2 ♦, 3 ♣)
  const mkS = (tops, waste) => ({tab: tops.map(c => ({down: [], up: c === null ? [] : [].concat(c)})), stock: [], waste: waste || [], grp: waste && waste.length ? [waste.length] : [], flip: true, found: [0, 0, 0, 0], fs: [-1, -1, -1, -1], moves: 0});
  eq(S.deal(7).fs, [-1, -1, -1, -1], 'a fresh deal has four empty, suit-free foundation slots');
  // tap/auto-move: an ace goes to the first (leftmost) empty slot, whatever its suit
  let s = mkS([A(3), A(1), [A(0) + 1, A(2)], null, null, null, null], [A(0)]);
  ok(S.apply(s, {t: 'tf', from: 0}), '♣ ace up'); eq(s.fs, [3, -1, -1, -1], '♣ ace lands in slot 1');
  ok(S.apply(s, {t: 'wf'}), '♠ ace up from waste'); eq(s.fs, [3, 0, -1, -1], '♠ ace lands in the next empty slot (2)');
  // drag: an ace may name any EMPTY slot
  ok(S.apply(s, {t: 'tf', from: 1, slot: 3}), '♥ ace dragged to slot 4'); eq(s.fs, [3, 0, -1, 1], '♥ ace sits in slot 4');
  ok(!S.legal(s, {t: 'tf', from: 2, slot: 0}), 'an ace cannot be dropped on an occupied slot');
  ok(S.apply(s, {t: 'tf', from: 2, slot: 2}), '♦ ace dragged to slot 3'); eq(s.fs, [3, 0, 2, 1], 'all four slots taken by whatever suits arrived');
  // once started, a foundation takes only its own suit, ascending
  ok(S.apply(s, {t: 'tf', from: 2}), '2♠ goes on the ♠ pile (slot 2), wherever that pile is'); eq(s.found, [2, 1, 1, 1], 'found counts by suit');
  eq(s.fs, [3, 0, 2, 1], 'non-aces never move piles between slots');
  { const t = mkS([A(1) + 2, null, null, null, null, null, null]); t.found = [0, 1, 0, 0]; t.fs = [1, -1, -1, -1];
    ok(!S.legal(t, {t: 'tf', from: 0}), '3♥ cannot go on a lone A♥'); t.tab[0].up = [A(1) + 1]; ok(S.legal(t, {t: 'tf', from: 0}) && !S.canFound(t, A(2) + 1), '2♥ can, 2♦ cannot'); }
  // a lone ace (v1.2.8: or a whole pile) can be moved to any other empty slot; onto a taken slot it cannot
  { const t = mkS([null, null, null, null, null, null, null]); t.found = [1, 2, 0, 0]; t.fs = [0, -1, 1, -1];
    ok(S.legal(t, {t: 'ff', from: 0, to: 3}) && S.legal(t, {t: 'ff', from: 0, to: 1}), 'lone A♠ may move to any empty slot');
    ok(!S.legal(t, {t: 'ff', from: 0, to: 2}), 'not onto a taken slot'); ok(S.legal(t, {t: 'ff', from: 2, to: 1}), 'v1.2.8: a ♥ pile of 2 cards may move to an empty slot too');
    ok(!S.legal(t, {t: 'ff', from: 1, to: 3}), 'an empty slot has nothing to move'); ok(!S.legal(t, {t: 'ff', from: 0, to: 0}), 'same slot is not a move');
    const k0 = S.key(t); ok(S.apply(t, {t: 'ff', from: 0, to: 3}), 'move A♠ to slot 4'); eq(t.fs, [-1, -1, 1, 0], 'A♠ now in slot 4, slot 1 empty');
    ok(S.key(t) === k0, 'solver key ignores slot positions (foundations by suit content)');
    eq(t.found, [1, 2, 0, 0], 'moving a pile between slots changes no card'); }
  // an ace moved back down frees its slot; the next ace takes the first empty slot
  { const t = mkS([A(1) + 1, null, null, null, null, null, null]); t.found = [1, 0, 1, 0]; t.fs = [0, 2, -1, -1];
    ok(S.apply(t, {t: 'ft', suit: 0, to: 0}), 'A♠ back down onto 2♥'); eq(t.fs, [-1, 2, -1, -1], 'its slot is free again');
    ok(S.apply(t, {t: 'tf', from: 0}), 'A♠ up again by tap'); eq(t.fs, [0, 2, -1, -1], 'it takes the first empty slot'); }
  // clone keeps slots independent; legacy states without fs get a sensible suit-order layout
  { const t = mkS([null, null, null, null, null, null, null]); t.found = [1, 0, 1, 0]; t.fs = [2, -1, -1, 0];
    const c = S.clone(t); c.fs[0] = -1; eq(t.fs, [2, -1, -1, 0], 'clone copies fs'); eq(S.clone(t).fs, [2, -1, -1, 0], 'clone keeps the layout');
    const old = {tab: t.tab, stock: [], waste: [], grp: [], flip: true, found: [3, 0, 5, 0], moves: 0}; eq(S.fsOf(old), [0, 2, -1, -1], 'pre-1.2.4 state gets slots in suit order'); }
  // encoding: old codes unchanged; slot moves round-trip
  const mvs = [{t: 'wf'}, {t: 'tf', from: 4}, {t: 'wf', slot: 2}, {t: 'tf', from: 6, slot: 3}, {t: 'ff', from: 0, to: 3}, {t: 'ft', suit: 1, to: 5}, {t: 'tt', from: 2, to: 5, n: 11}, {t: 'd'}];
  ok(certOf(mvs) === 'yeY2T63M03S1525bx', 'encoding ' + certOf(mvs)); eq(S.dec(certOf(mvs)), mvs, 'decode round-trip');
  // certificates (solver lines, no slots) still verify; the slots fill left to right in arrival order
  for (const [sd, c] of sample.slice(0, 10)) { ok(S.verify(sd, c), 'certificate still verifies ' + sd);
    const t = S.deal(sd), order = []; for (const m of S.dec(c)) { const before = t.found.slice(); ok(S.apply(t, m), 'replay'); for (let f = 0; f < 4; f++) if (!before[f] && t.found[f]) order.push(f); }
    eq(t.fs, order, 'aces filled slots 1-4 in arrival order (' + sd + ')'); ok(S.won(t), 'win detected regardless of slot order'); }
  // a line with Tim's own slot choices (drag targets + lone-ace moves) replays, saves (enc/dec) and wins the same
  { const [sd, c] = sample[0], base = S.dec(c), t = S.deal(sd), mine = []; let moved = false;
    for (const m of base) { let mm = m;
      if ((m.t === 'wf' || m.t === 'tf') && !t.found[S.suit(m.t === 'wf' ? t.waste[t.waste.length - 1] : t.tab[m.from].up.slice(-1)[0])]) { const e = []; for (let k = 3; k >= 0; k--) if (S.fsOf(t)[k] === -1) e.push(k); mm = Object.assign({}, m, {slot: e[0]}); }
      ok(S.apply(t, mm), 'slot-chosen replay'); mine.push(mm);
      if (!moved) { const k = t.fs.findIndex(su => su >= 0 && t.found[su] === 1), to = t.fs.indexOf(-1); if (k >= 0 && to >= 0) { const f = {t: 'ff', from: k, to}; ok(S.apply(t, f), 'lone ace moved'); mine.push(f); moved = true; } } }
    ok(moved && S.won(t), 'win with rightmost-first drags and a lone-ace move');
    const enc = certOf(mine); ok(/[YTM]/.test(enc), 'slot moves are saved'); ok(S.verify(sd, enc), 'saved game with slot moves replays to a win (restore)');
    const u = S.deal(sd); S.dec(enc).slice(0, 40).forEach(m => S.apply(u, m));
    const r = S.solve(u, 200000); if (r.solved) { const w = S.clone(u); ok(r.moves.every(m => S.apply(w, m)) && S.won(w), 'solver line from a custom-slot state wins'); }
    ok(S.key(u) === S.key((() => { const z = S.deal(sd); base.slice(0, 40 - (mine.slice(0, 40).filter(m => m.t === 'ff').length)).forEach(m => S.apply(z, m)); return z; })()), 'custom slots do not change the solver position');
    { const all = S.dec(enc), i = all.findIndex(m => m.t === 'ff'), a1 = S.deal(sd), a0 = S.deal(sd); all.slice(0, i + 1).forEach(m => S.apply(a1, m)); all.slice(0, i).forEach(m => S.apply(a0, m));
      ok(JSON.stringify(a1.fs) !== JSON.stringify(a0.fs) && a1.fs[all[i].to] === a0.fs[all[i].from] && a1.fs[all[i].from] === -1, 'undo of a lone-ace move (rebuild without it) puts the ace back in its old slot'); } }
  // UI wiring
  ok(!html.includes("slot(fx, y0, S.SUITS[f]") && html.includes("slot(fx, y0, '', 'f' + k)"), 'empty foundation slots show no suit');
  ok(html.includes("{t: 'ff', from: src.fslot, to: k}") && html.includes('{slot: k}'), 'drag to a chosen slot / lone-ace move wired');
  ok(html.includes("S.slotFor(st, S.suit(c), m.slot)"), 'hints point at the slot the card will land in');
}

console.log(`ALL PASS: ${pass} assertions (${LOST_FLIP.length} unwinnable deals rejected, ${sample.length} random deals replayed to a win)`);
