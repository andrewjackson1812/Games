// v1.2.8 Solitaire (Tim, Oct 26 2026): a whole foundation pile (top card plus everything under it) can be moved from
// its foundation spot into any EMPTY foundation spot, for looks. Free (cosmetic), changes no card, never onto a taken spot.
// Runs on the logic EMBEDDED in assets/web/index.html. Usage: node test/js/solitaire_v128_test.js [path/to/index.html]
const fs = require('fs'), path = require('path'), assert = require('assert');
const html = fs.readFileSync(process.argv[2] || path.join(__dirname, '../../assets/web/index.html'), 'utf8');
const between = (a, b) => { const p = html.split(a); assert(p.length === 2, 'marker ' + a); return p[1].split(b)[0]; };
const S = new Function('module', between('/* ===== SOL LOGIC START ===== */', '/* ===== SOL LOGIC END ===== */') + ';return SOL;')(undefined);
let pass = 0; const ok = (c, m) => { assert(c, m); pass++; };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + ' — got ' + JSON.stringify(a) + ' want ' + JSON.stringify(b));
const card = (r, s) => s * 13 + r - 1; // r 1..13, suits 0 ♠, 1 ♥, 2 ♦, 3 ♣
const blank = () => { const s = S.deal(1, 'flip'); s.tab = []; for (let i = 0; i < 7; i++) s.tab.push({down: [], up: []}); s.stock = []; s.waste = []; s.grp = []; s.found = [0, 0, 0, 0]; s.fs = [-1, -1, -1, -1]; return s; };

// ---------- Tim's screenshot: 2♦ pile in spot 1, 3♥ pile in spot 2, spots 3 and 4 empty ----------
{
  const s = blank(); s.found = [0, 3, 2, 0]; s.fs = [2, 1, -1, -1];
  const k0 = S.key(s), f0 = s.found.slice();
  ok(S.legal(s, {t: 'ff', from: 0, to: 2}) && S.legal(s, {t: 'ff', from: 0, to: 3}), '2♦ pile may move to spot 3 or 4');
  ok(S.legal(s, {t: 'ff', from: 1, to: 2}) && S.legal(s, {t: 'ff', from: 1, to: 3}), '3♥ pile may move to spot 3 or 4');
  ok(!S.legal(s, {t: 'ff', from: 0, to: 1}) && !S.legal(s, {t: 'ff', from: 1, to: 0}), 'never onto a taken spot');
  ok(!S.legal(s, {t: 'ff', from: 2, to: 3}), 'an empty spot has nothing to move'); ok(!S.legal(s, {t: 'ff', from: 1, to: 1}), 'same spot is not a move');
  ok(!S.legal(s, {t: 'ff', from: 0, to: 4}) && !S.legal(s, {t: 'ff', from: -1, to: 2}), 'out-of-range spots refused');
  ok(S.isCosmetic(s, {t: 'ff', from: 1, to: 3}), 'pile move is cosmetic (free)');
  ok(S.apply(s, {t: 'ff', from: 1, to: 3}), '3♥ pile to spot 4'); eq(s.fs, [2, -1, -1, 1], '♥ pile now in spot 4, spot 2 empty');
  ok(S.apply(s, {t: 'ff', from: 0, to: 2}), '2♦ pile to spot 3'); eq(s.fs, [-1, -1, 2, 1], '♦ pile now in spot 3');
  eq(s.found, f0, 'whole piles moved, no card added or lost'); ok(S.key(s) === k0, 'solver position unchanged');
  // normal rules still apply to the moved piles
  s.tab[0].up = [card(3, 2)]; ok(S.legal(s, {t: 'tf', from: 0}), '3♦ still goes up onto the moved ♦ pile');
  ok(S.apply(s, {t: 'tf', from: 0}) && s.fs[2] === 2 && s.found[2] === 3, '…and lands in spot 3 where the ♦ pile now is');
  s.tab[1].up = [card(5, 1)]; ok(!S.legal(s, {t: 'tf', from: 1}), '5♥ cannot go on the 3♥ pile');
  s.tab[2].up = [card(1, 0)]; ok(S.legal(s, {t: 'tf', from: 2, slot: 0}) && !S.legal(s, {t: 'tf', from: 2, slot: 3}), 'A♠ may take the freed spot 1, not the taken spot 4');
  // moving back down to the tableau still works as before
  const t = blank(); t.found = [0, 3, 2, 0]; t.fs = [-1, -1, 2, 1]; t.tab[0].up = [card(4, 0)];
  ok(S.apply(t, {t: 'ft', suit: 1, to: 0}), '3♥ back down onto 4♠ from the moved pile'); eq(t.found, [0, 2, 2, 0], '♥ pile now 2 high'); eq(t.fs, [-1, -1, 2, 1], 'pile stays in spot 4');
  // undo = rebuild from the start without the last move
  const u0 = blank(); u0.found = [0, 3, 2, 0]; u0.fs = [2, 1, -1, -1]; const line = [{t: 'ff', from: 1, to: 3}, {t: 'ff', from: 0, to: 2}];
  const u = S.clone(u0); line.slice(0, 1).forEach(m => S.apply(u, m)); eq(u.fs, [2, -1, -1, 1], 'undo of the second pile move puts ♦ back in spot 1');
  // encoding round trip + counted length
  eq(S.dec(line.map(S.enc).join('')), line, 'pile moves save and restore'); eq(S.lineCount(u0, line), 0, 'pile moves add nothing to the count');
  eq(S.countFor(42, 'move', true), 42, 'free move'); eq(S.countFor(42, 'undo', true), 42, 'free undo');
}
// ---------- a full K pile can move too, and a won game stays won ----------
{
  const s = blank(); s.found = [13, 13, 13, 12]; s.fs = [0, 1, 3, -1]; s.tab[0].up = [card(13, 3)];
  ok(S.apply(s, {t: 'ff', from: 0, to: 3}), 'complete ♠ pile (to K) moves to the empty spot'); eq(s.fs, [-1, 1, 3, 0], 'moved');
  ok(S.apply(s, {t: 'tf', from: 0}) && S.won(s), 'last card goes up: win detected with any spot order'); eq(s.fs, [-1, 1, 3, 0], 'K♣ lands on the ♣ pile, spots unchanged');
}
// ---------- real games: pile moves inserted into proved winning lines still win with the same count ----------
{
  const r = S.rng(1288); let n = 0, inserted = 0;
  while (n < 4) {
    const sd = (Math.floor(r() * 4294967295) + 1) >>> 0, md = n % 2 ? 'std' : 'flip', cert = S.prove(sd, 30000, md); if (!cert) continue; n++;
    const s0 = S.deal(sd, md), line = S.dec(cert), plain = S.lineCount(s0, line), s = S.clone(s0), withP = [];
    for (const m of line) {
      S.fsOf(s); const big = s.fs.findIndex(f => f >= 0 && s.found[f] >= 2), free = s.fs.indexOf(-1);
      if (big >= 0 && free >= 0) { const mv = {t: 'ff', from: big, to: free}; ok(S.legal(s, mv), 'pile move legal mid-game'); S.apply(s, mv); withP.push(mv); inserted++; }
      ok(S.apply(s, m), 'solver move still legal after pile moves'); withP.push(m);
    }
    ok(S.won(s), `deal ${sd}: still won`); eq(S.lineCount(s0, withP), plain, `deal ${sd}: pile moves are free`);
    ok(S.verify(sd, withP.map(S.enc).join(''), md) !== false, 'saved line with pile moves replays');
  }
  ok(inserted > 0, 'pile moves (2+ cards) were really exercised: ' + inserted);
}
// ---------- UI wiring ----------
{
  const flat = html.replace(/\s+/g, '');
  ok(flat.includes("su>=0&&s.found[su]>=1&&s.fs[m.to]===-1"), 'legal ff allows any non-empty pile into an empty spot');
  ok(flat.includes("{t:'ff',from:src.fslot,to:k}"), 'dragging a foundation card to another spot tries the pile move');
  ok(html.includes('Move the pile to another foundation spot'), 'hint text says pile');
}
console.log('v1.2.8 pile-move tests: ALL PASS (' + pass + ' checks)');
