// Loads the Sudoku bank + logic EMBEDDED in assets/web/index.html (v1.2.9) for Node tests and tools.
const fs = require('fs'), path = require('path');
module.exports = file => {
  const html = fs.readFileSync(file || path.join(__dirname, '../../assets/web/index.html'), 'utf8');
  const cut = (a, b) => { const p = html.split(a); if (p.length !== 2) throw new Error('marker ' + a); return p[1].split(b)[0]; };
  const src = cut('/* ===== SUD BANK START ===== */', '/* ===== SUD BANK END ===== */') + cut('/* ===== SUD LOGIC START ===== */', '/* ===== SUD LOGIC END ===== */');
  const m = {exports: {}}; new Function('module', src)(m); return m.exports.SUD;
};
