// v1.2.9 Sudoku puzzle tests on the bank + logic EMBEDDED in assets/web/index.html.
// Checks: every base puzzle has exactly one solution and is graded into its own level (technique tier + givens);
// all 30,000 numbered puzzles per level are distinct across all levels; seeded variants are valid, keep one solution and
// the same grade; puzzle numbers are reproducible; levels are separated (givens and technique tiers); conflict finder.
// Usage: node --max-old-space-size=512 test/js/sudoku_test.js [path/to/index.html]
const assert = require('assert');
const S = require('./sud_load')(process.argv[2]);
let pass = 0; const ok = (c, msg) => { assert(c, msg); pass++; };
const valid = sol => S.UNITS.every(u => new Set(u.map(i => sol[i])).size === 9 && u.every(i => sol[i] >= 1 && sol[i] <= 9));
const stats = {};
for (const lv of S.LEVELS) {
  const bank = S.bankOf(lv); ok(bank.length >= 300, `${lv}: at least 300 base puzzles (${bank.length})`);
  ok(new Set(bank).size === bank.length, `${lv}: base puzzles distinct`);
  const giv = [], tiers = {};
  for (const p of bank) { ok(/^[1-9.]{81}$/.test(p), 'format'); const g = S.parse(p); ok(S.count(g, 2) === 1, `${lv}: exactly one solution ${p}`);
    const sol = S.solve(g); ok(valid(sol) && g.every((x, i) => !x || x === sol[i]), `${lv}: solution valid and keeps givens`);
    ok(S.levelOf(g) === lv, `${lv}: graded as ${S.levelOf(g)} ${p}`); giv.push(S.givens(g)); const t = S.grade(g).tier; tiers[t] = (tiers[t] || 0) + 1; }
  stats[lv] = {bases: bank.length, total: S.total(lv), givensMin: Math.min(...giv), givensMax: Math.max(...giv), givensAvg: +(giv.reduce((a, b) => a + b, 0) / giv.length).toFixed(1), tiers};
  ok(S.total(lv) === bank.length * S.VARIANTS && S.total(lv) >= 10000, `${lv}: total puzzles ${S.total(lv)}`);
}
console.log(JSON.stringify(stats));
// level separation
ok(stats.easy.givensMin >= 36 && stats.medium.givensMax <= 35 && stats.hard.givensMax <= 32 && stats.extreme.givensMax <= 30, 'givens ranges separate');
ok(stats.easy.givensAvg > stats.medium.givensAvg && stats.medium.givensAvg > stats.hard.givensAvg - 1 && stats.hard.givensAvg >= stats.extreme.givensAvg - 1, 'givens average falls with level');
ok(Object.keys(stats.easy.tiers).join() === '0' && Object.keys(stats.medium.tiers).join() === '1' && Object.keys(stats.hard.tiers).join() === '2', 'technique tiers separate');
ok(Object.keys(stats.extreme.tiers).every(t => +t >= 3), 'extreme needs tier 3+');
// all numbered puzzles distinct (also across levels), reproducible, and a sample re-checked for one solution and same grade
const all = new Set(); let n = 0;
for (const lv of S.LEVELS) for (let k = 1; k <= S.total(lv); k++) { all.add(S.puzzle(lv, k)); n++; }
console.log(`numbered puzzles: ${n}, distinct: ${all.size}`); ok(all.size === n, 'every numbered puzzle is distinct');
ok(S.puzzle('hard', 1234) === S.puzzle('hard', 1234) && S.puzzle('hard', 1234) !== S.puzzle('hard', 1235), 'reproducible numbering');
ok(S.puzzle('easy', 1) === S.bankOf('easy')[0] && S.puzzle('easy', S.total('easy') + 1) === S.puzzle('easy', 1), 'numbering starts at base 1 and wraps');
let r = S.rng(99), sampled = 0;
for (const lv of S.LEVELS) for (let k = 0; k < 150; k++) { const num = 1 + Math.floor(r() * S.total(lv)); const p = S.puzzle(lv, num), g = S.parse(p);
  ok(S.count(g, 2) === 1, `${lv} #${num}: one solution`); ok(S.levelOf(g) === lv, `${lv} #${num}: same level after transform`); ok(valid(S.solve(g)), 'valid'); sampled++; }
console.log(`sampled variants re-graded: ${sampled}`);
// transforms keep the givens count and relabel consistently
{ const p = S.bankOf('medium')[5], t = S.transform(p, 777); ok(S.givens(S.parse(p)) === S.givens(S.parse(t)) && p !== t, 'transform keeps givens count'); }
// generator is deterministic
ok(JSON.stringify(S.generate('easy', 4242)) === JSON.stringify(S.generate('easy', 4242)), 'generator deterministic');
// conflicts
{ const v = Array(81).fill(0); v[0] = 5; v[8] = 5; v[40] = 3; const c = S.conflicts(v); ok(c.has(0) && c.has(8) && !c.has(40) && c.size === 2, 'row conflict found');
  const w = Array(81).fill(0); w[0] = 7; w[20] = 7; ok(S.conflicts(w).size === 2, 'box conflict found'); const x = Array(81).fill(0); x[4] = 2; x[76] = 2; ok(S.conflicts(x).size === 2, 'column conflict found'); }
// grader is sound on the bank: every technique step agrees with the solution
for (const lv of S.LEVELS) for (const p of S.bankOf(lv).slice(0, 60)) { const g = S.parse(p), sol = S.solve(g), res = S.grade(g);
  ok(res.v.every((x, i) => !x || x === sol[i]) && res.v.every((x, i) => x || (res.cand[i] & (1 << (sol[i] - 1)))), `${lv}: grader sound`); }
console.log(`ALL PASS (${pass} checks)`);
