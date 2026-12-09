// v1.2.7 Solitaire (Tim, Oct 26 2026): cosmetic moves are free, solver target, grade scale, per-deal + all-time
// records (retries count), post-win analysis, restart = same deal. Runs on the logic EMBEDDED in assets/web/index.html.
// Usage: node test/js/solitaire_v127_test.js [path/to/index.html]
const fs = require('fs'), path = require('path'), assert = require('assert');
const html = fs.readFileSync(process.argv[2] || path.join(__dirname, '../../assets/web/index.html'), 'utf8');
const between = (a, b) => { const p = html.split(a); assert(p.length === 2, 'marker ' + a); return p[1].split(b)[0]; };
const S = new Function('module', between('/* ===== SOL LOGIC START ===== */', '/* ===== SOL LOGIC END ===== */') + ';return SOL;')(undefined);
let pass = 0; const ok = (c, m) => { assert(c, m); pass++; };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + ' — got ' + JSON.stringify(a) + ' want ' + JSON.stringify(b));
const K = s => 12 + 13 * s, Q = s => 11 + 13 * s; // kings / queens by suit (0 ♠, 1 ♥, 2 ♦, 3 ♣)
const blank = () => { const s = S.deal(1, 'flip'); s.tab = []; for (let i = 0; i < 7; i++) s.tab.push({down: [], up: []}); s.stock = []; s.waste = []; s.grp = []; s.found = [0, 0, 0, 0]; s.fs = [-1, -1, -1, -1]; return s; };

// ---------- 1. cosmetic moves ----------
{
  const s = blank(); s.tab[0].up = [K(0)];
  const m = {t: 'tt', from: 0, n: 1, to: 3}; ok(S.legal(s, m), 'lone king to an empty column is legal');
  ok(S.isCosmetic(s, m), 'lone king (nothing under it) to another empty column is cosmetic');
  s.tab[0].up = [K(0), Q(1)]; ok(S.isCosmetic(s, {t: 'tt', from: 0, n: 2, to: 3}), 'king-led pile with nothing under it to an empty column is cosmetic');
  s.tab[0].down = [5]; s.tab[0].up = [K(0)]; ok(!S.isCosmetic(s, m), 'king sitting on face-down cards is a real move (it turns a card over)');
  const s2 = blank(); s2.tab[0].up = [K(0), Q(1)]; s2.tab[2].up = [K(3)];
  ok(!S.isCosmetic(s2, {t: 'tt', from: 0, n: 1, to: 2}), 'moving the queen off the king is a real move');
  const s3 = blank(); s3.waste = [K(2)]; s3.grp = [1]; ok(!S.isCosmetic(s3, {t: 'wt', to: 4}), 'king from the waste to an empty column is a real move');
  const s4 = blank(); s4.found = [1, 0, 0, 0]; s4.fs = [0, -1, -1, -1];
  const ff = {t: 'ff', from: 0, to: 2}; ok(S.legal(s4, ff) && S.isCosmetic(s4, ff), 'ace moved to another foundation spot is cosmetic');
  ok(!S.isCosmetic(s4, {t: 'd'}) && !S.isCosmetic(s4, null), 'draws and nothing are not cosmetic');
  eq(S.countFor(10, 'move', true), 10, 'cosmetic move is free'); eq(S.countFor(10, 'undo', true), 10, 'undoing a cosmetic move is free');
  eq(S.countFor(10, 'move', false), 11, 'real move counts'); eq(S.countFor(10, 'undo', false), 11, 'undo of a real move still costs one');
}
// a real winning line with cosmetic there-and-back moves inserted: same count, same win
const deals = [];
{ const r = S.rng(2026); while (deals.length < 4) { const sd = (Math.floor(r() * 4294967295) + 1) >>> 0, md = deals.length % 2 ? 'std' : 'flip'; const c = S.prove(sd, 30000, md); if (c) deals.push({sd, md, cert: c}); } }
let insertedK = 0, insertedA = 0;
for (const {sd, md, cert} of deals) {
  const s0 = S.deal(sd, md), line = S.dec(cert), plain = S.lineCount(s0, line), s = S.clone(s0), withC = [];
  for (const m of line) {
    const lone = s.tab.findIndex(p => !p.down.length && p.up.length && S.rank(p.up[0]) === 13), empty = s.tab.findIndex(p => !p.down.length && !p.up.length);
    if (lone >= 0 && empty >= 0) { const n = s.tab[lone].up.length; withC.push({t: 'tt', from: lone, n, to: empty}, {t: 'tt', from: empty, n, to: lone}); insertedK++; }
    S.fsOf(s); const one = s.fs.findIndex(f => f >= 0 && s.found[f] === 1), free = s.fs.indexOf(-1);
    if (one >= 0 && free >= 0) { withC.push({t: 'ff', from: one, to: free}, {t: 'ff', from: free, to: one}); insertedA++; }
    withC.push(m); S.apply(s, m);
  }
  let c = 0; const t = S.clone(s0);
  for (const m of withC) { const cz = S.isCosmetic(t, m); ok(S.apply(t, m), 'replay with cosmetic moves'); c = S.countFor(c, 'move', cz); }
  ok(S.won(t), 'still a win'); eq(c, plain, `deal ${sd}: cosmetic moves add nothing to the count`); eq(S.lineCount(s0, withC), plain, 'lineCount skips cosmetic moves');
  const a = S.analyze(sd, md, withC.map(m => ({m: S.enc(m)})).map((e, i) => e), null);
}
ok(insertedK > 0 && insertedA > 0, `cosmetic moves were really exercised (kings ${insertedK}, aces ${insertedA})`);

// ---------- 2. records: per deal (retries count) + all-time ----------
{
  let recs = {}, bests = {};
  const play = (md, sd, n) => { const d = S.recordDeal(recs, md, sd, n); recs = d.recs; const w = S.recordWin(bests, md, n); bests = w.bests; return [d.kind, d.best, w.kind, w.best]; };
  eq(play('flip', 77, 150), ['first', 150, 'new', 150], 'first win on deal 77');
  eq(play('flip', 77, 130), ['new', 130, 'new', 130], 'retry 2 lower: new deal record and all-time best');
  eq(play('flip', 77, 140), ['higher', 130, 'higher', 130], 'retry 3 higher: deal record stays the best of the three');
  eq(recs[S.dealKey('flip', 77)], 130, 'deal 77 keeps the lowest of three tries');
  eq(play('flip', 88, 120), ['first', 120, 'new', 120], 'other deal: own record, new all-time');
  eq(play('flip', 77, 130), ['tie', 130, 'higher', 120], 'tie on deal 77 while all-time is from deal 88');
  eq(play('std', 77, 160), ['first', 160, 'new', 160], 'same seed under the standard redeal is a different deal and a different all-time');
  eq(S.recordDeal(recs, 'flip', 77, 125).text, 'New deal record! 125 moves (was 130)', 'new record text');
  eq(S.recordDeal(recs, 'flip', 77, 130).text, 'Tied your deal record: 130 moves', 'tie text');
  eq(S.recordDeal(recs, 'flip', 77, 131).text, 'Deal record: 130 moves', 'higher text');
  eq(S.recordDeal({}, 'flip', 5, 99).text, 'First win on this deal: 99 moves', 'first text');
  const before = JSON.stringify(recs); S.recordDeal(recs, 'flip', 77, 1); eq(JSON.stringify(recs), before, 'input not mutated');
  let big = {}; for (let i = 1; i <= 450; i++) big = S.recordDeal(big, 'flip', i, 100 + i).recs;
  eq(Object.keys(big).length, 400, 'per-deal records capped at 400'); ok(big[S.dealKey('flip', 450)] === 550 && !big[S.dealKey('flip', 1)], 'oldest dropped first');
  big = S.recordDeal(big, 'flip', 60, 90).recs; eq(Object.keys(big).pop(), S.dealKey('flip', 60), 'replayed deal becomes most recent');
  eq(S.recordDeal(null, 'flip', 3, 50).best, 50, 'null store'); eq(S.recordDeal({[S.dealKey('flip', 3)]: 'junk'}, 'flip', 3, 50).kind, 'first', 'junk record ignored');
  eq(JSON.parse(JSON.stringify(recs))[S.dealKey('flip', 88)], 120, 'survives a JSON round trip');
}

// ---------- 3. grade ----------
{
  eq(S.gradeCuts(), {A: 10, B: 25, C: 50, D: 100}, 'default scale');
  const g = (n, t, c) => S.grade(n, t, c).letter;
  eq([g(90, 100), g(100, 100), g(110, 100), g(111, 100), g(125, 100), g(150, 100), g(151, 100), g(200, 100), g(201, 100)], ['A', 'A', 'A', 'B', 'B', 'C', 'D', 'D', 'F'], 'default cutoffs');
  ok(S.grade(90, 100).beat && S.grade(100, 100).even && S.grade(118, 100).over === 18, 'beat / even / % over');
  eq([g(104, 100, {A: 5, B: 10, C: 20, D: 30}), g(106, 100, {A: 5, B: 10, C: 20, D: 30}), g(131, 100, {A: 5, B: 10, C: 20, D: 30})], ['A', 'B', 'F'], 'custom scale');
  eq(S.gradeCuts({A: 40, B: 20, C: 'x', D: -5}), {A: 40, B: 40, C: 50, D: 50}, 'scale cleaned: bad values -> default, never decreasing');
  ok(S.grade(10, 0) === null && S.grade(0, 100) === null, 'no target / no moves -> no grade');
}

// ---------- 4. solver target ----------
for (const {sd, md, cert} of deals.slice(0, 3)) {
  const s0 = S.deal(sd, md), cn = S.lineCount(s0, S.dec(cert)); let calls = 0, last = Infinity;
  const b = S.target(sd, md, cert, {nodes: 20000, subNodes: 4000, onBetter: x => { calls++; ok(x.n < last, 'each better line is shorter'); last = x.n; }});
  ok(b && S.verify(sd, b.line, md), `deal ${sd}: target line replays to a legal win`);
  ok(b.n <= cn, `target ${b.n} is never longer than the deal certificate ${cn}`); eq(S.lineCount(s0, S.dec(b.line)), b.n, 'target n = counted moves of its line');
  ok(calls >= 1, 'progress reported'); { const t = S.clone(s0); ok(S.dec(b.line).every(m => { const c = S.isCosmetic(t, m); S.apply(t, m); return !c; }), 'target has no cosmetic moves'); }
}
{ // shorten() cuts a there-and-back loop out of a line
  const {sd, md, cert} = deals[0], s0 = S.deal(sd, md), line = S.dec(cert);
  const t = S.clone(s0); let at = -1, pair = null;
  for (let i = 0; i < line.length && at < 0; i++) { for (const q of S.allMoves(t)) { if (q.length !== 1 || q[0].t !== 'tt') continue; const a = S.clone(t); S.apply(a, q[0]); const back = {t: 'tt', from: q[0].to, n: q[0].n, to: q[0].from}; if (S.legal(a, back)) { at = i; pair = [q[0], back]; break; } } if (at < 0) S.apply(t, line[i]); }
  if (at >= 0) { const looped = line.slice(0, at).concat(pair, line.slice(at)); const cut = S.shorten(s0, looped); ok(cut && cut.length === line.length, 'loop removed'); ok(S.lineCount(s0, looped) === S.lineCount(s0, line) + 2, 'the loop cost two moves');
    // analysis spots it as back-and-forth
    const a = S.analyze(sd, md, looped.map(m => ({m: S.enc(m)})), cert);
    ok(a.pairs.length >= 1 && a.notes.some(n => n.startsWith('Back and forth: ')), 'analysis flags the back-and-forth pair: ' + a.notes[0]);
    eq(a.count, S.lineCount(s0, looped), 'analysis count = counted moves');
  } else assert.fail('no reversible tableau move found on deal ' + sd);
}

// ---------- 5. analysis ----------
{
  const {sd, md, cert} = deals[1], s0 = S.deal(sd, md), line = S.dec(cert);
  const tg = S.target(sd, md, cert, {nodes: 20000, subNodes: 3000});
  // the certificate played as "my game", with 2 undo detours (move, undo) and a cosmetic king/ace pair if any
  const log = []; line.forEach((m, i) => { if (i === 5 || i === 9) { log.push({m: S.enc(m)}, {u: true}); } log.push({m: S.enc(m)}); });
  const a = S.analyze(sd, md, log, tg.line);
  eq(a.undos, 2, 'undos counted'); eq(a.count, line.length + 4, 'count: every move + each undo (undo detour costs 2)');
  ok(a.notes[0].startsWith('Undo used 2 times: 4 moves'), 'undo note first: ' + a.notes[0]);
  eq(a.target, tg.n, 'analysis compares with the target'); eq(a.diff, a.count - tg.n, 'difference vs target');
  const myD = line.filter((m, i) => m.t === 'd').length; eq(a.draws + a.recycles, myD, 'draws + recycles = stock taps');
  ok(a.notes.length >= 1 && a.notes.every(n => typeof n === 'string' && n.length < 220), 'notes are short sentences');
  const perfect = S.analyze(sd, md, S.dec(tg.line).map(m => ({m: S.enc(m)})), tg.line);
  eq(perfect.notes, ['Clean game: no wasted moves found.'], 'playing the target line itself is clean');
  const cosLog = [{m: 'M02', c: true}, {u: true, c: true}]; eq(S.analyze(sd, md, cosLog, null).count, 0, 'cosmetic moves and their undos are not counted in the analysis');
  ok(S.analyze(sd, md, [], null).notes.length === 1, 'empty log is handled');
}

// ---------- 6. restart = same deal ----------
for (const {sd, md} of deals) { eq(S.key(S.deal(sd, md)), S.key(S.deal(sd, md)), 'dealing a seed again gives the same deal'); eq(JSON.stringify(S.deal(sd, md).stock), JSON.stringify(S.deal(sd, md).stock), 'same stock order'); }

// ---------- 7. UI wiring (whitespace-insensitive) ----------
const flat = html.replace(/\s+/g, ' '), has = t => flat.includes(t.replace(/\s+/g, ' '));
ok(has('<button id="solRestart">↺ Restart</button>') && has('<button id="solNew">🔀 New game</button>'), 'Restart + New game buttons');
ok(has("ask('Do you want a new game? This game will be lost.', '🔀 New game', newGame)"), 'New game asks first');
ok(has("ask('Restart this deal from the beginning? Your moves so far will be lost.', '↺ Restart', restartDeal)"), 'Restart asks first');
ok(has('function restartDeal() { if (dealing || !st) return; load(seed, [], cert, mode, 0, []); }'), 'Restart reloads the same seed, style and certificate with 0 moves');
ok(has('<button id="solRetry">↺ Retry</button><button id="solNext">🔀 New game</button>'), 'win screen: Retry + New game');
ok(has("$('solRetry').addEventListener('click', () => { if (!busy) restartDeal(); });"), 'Retry replays the same deal');
ok(has('dealRes = S.recordDeal(readO(DEAL_KEY), mode, seed, mc); writeO(DEAL_KEY, dealRes.recs);'), 'per-deal record saved on every win (retries too)');
ok(has("const DEAL_KEY = 'sol_deal_best', CUTS_KEY = 'sol_grade_cuts'"), 'records and grade scale stored on the phone');
ok(has('id="solCuts"') && has("$('solCutReset')"), 'grade scale in Solitaire settings');
ok(has('not a proven perfect game'), 'target is labelled as not a proven minimum');
ok(!/perfect game: \d|fewest possible/i.test(flat), 'never claims a perfect / fewest-possible count');
console.log(`ALL PASS: ${pass} assertions`);
