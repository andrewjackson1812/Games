// Builds the Sudoku puzzle bank (box tool, not shipped in the app bundle). Deterministic: same seeds give the same bank.
// Usage: node --max-old-space-size=512 tool/sudoku_bank.js [path/to/index.html or logic.js] [bases per level] > bank.json
// Every puzzle has exactly one solution and is graded by SUD.levelOf (technique tier + givens), see index.html.
const fs = require('fs'), path = require('path');
const file = process.argv[2] || path.join(__dirname, '../assets/web/index.html');
let src = fs.readFileSync(file, 'utf8');
if (src.includes('/* ===== SUD LOGIC START ===== */')) src = src.split('/* ===== SUD LOGIC START ===== */')[1].split('/* ===== SUD LOGIC END ===== */')[0];
const m = {exports: {}}; new Function('module', src)(m); const S = m.exports.SUD;
const per = +(process.argv[3] || 300), MAX_TRIES = 200000, bank = {};
for (const [li, lv] of S.LEVELS.entries()) {
  const seen = new Set(), list = []; let seed = (li + 1) * 1000003, tries = 0;
  while (list.length < per) {
    if (++tries > MAX_TRIES) throw new Error(lv + ': gave up after ' + MAX_TRIES + ' tries');
    const r = S.generate(lv, seed++); if (!r || seen.has(r.puzzle)) continue; seen.add(r.puzzle); list.push(r.puzzle);
  }
  bank[lv] = list; process.stderr.write(`${lv}: ${list.length} puzzles from ${tries} tries\n`);
}
process.stdout.write(JSON.stringify(bank));
