// v1.2.9 Sudoku draw-a-digit recognizer tests on the logic EMBEDDED in assets/web/index.html.
// Synthetic handwriting: 3-4 hand-made "writer" shapes per digit (made separately from the app's templates), each drawn
// 120 times with random slant, shear, squash, size, position, wobble, jitter, stroke direction and point spacing.
// Prints right, refused and wrong rates per digit and fails if they pass the limits below.
// Usage: node test/js/sudoku_ink_test.js [path/to/index.html]
const assert = require('assert');
const {INK} = require('./sud_load')(process.argv[2]);
let pass = 0; const ok = (c, msg) => { assert(c, msg); pass++; };
let seed = 12345; const rnd = () => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return seed / 4294967296; };
const gauss = () => { let u = 0, v = 0; while (!u) u = rnd(); while (!v) v = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
const arc = (cx, cy, rx, ry, a0, a1, n = 24) => [...Array(n + 1)].map((_, k) => { const a = (a0 + (a1 - a0) * k / n) * Math.PI / 180; return [cx + rx * Math.cos(a), cy + ry * Math.sin(a)]; });
const cat = (...p) => p.reduce((s, x) => s.concat(x), []);
const seg = (pts, n = 8) => { const out = []; for (let i = 0; i < pts.length - 1; i++) for (let k = 0; k < n; k++) out.push([pts[i][0] + (pts[i + 1][0] - pts[i][0]) * k / n, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * k / n]); out.push(pts[pts.length - 1]); return out; };
// Writer shapes (NOT the app's templates): different proportions, hooks, serifs, loops and stroke orders.
const W = {
  1: [[seg([[55, 2], [48, 98]])], [seg([[38, 18], [56, 2], [52, 98]])], [seg([[40, 14], [54, 0], [54, 100]]), seg([[36, 100], [70, 100]])]],
  2: [[cat(arc(48, 28, 28, 26, 200, 390, 20), seg([[70, 44], [16, 98], [84, 96]]))], [cat(arc(52, 30, 30, 28, 185, 395, 20), seg([[72, 48], [22, 96], [80, 98]]))],
      [cat(arc(50, 26, 30, 24, 170, 370, 20), seg([[78, 30], [55, 62], [14, 98], [86, 100]]))]],
  3: [[cat(arc(46, 25, 28, 23, 210, 440, 20), arc(46, 73, 30, 27, 280, 510, 20))], [cat(arc(50, 26, 26, 24, 190, 455, 20), arc(48, 74, 34, 26, 265, 500, 20))],
      [cat(seg([[20, 2], [80, 2], [44, 42]]), arc(46, 70, 30, 28, 255, 495, 20))]],
  4: [[seg([[55, 0], [16, 62], [86, 64]]), seg([[62, 22], [62, 100]])], [seg([[64, 100], [64, 4], [14, 64], [84, 64]])], [seg([[24, 0], [20, 58], [82, 58]]), seg([[66, 6], [66, 100]])],
      [seg([[22, 2], [18, 56], [64, 58], [64, 100]]), seg([[64, 0], [64, 58]])]],
  5: [[seg([[28, 2], [24, 44]]), arc(48, 68, 28, 28, 220, 505, 20), seg([[28, 2], [78, 4]])], [cat(seg([[78, 2], [26, 2], [24, 42]]), arc(46, 68, 30, 29, 210, 500, 20))],
      [cat(seg([[26, 0], [22, 46]]), arc(46, 68, 30, 28, 215, 500, 20)), seg([[26, 0], [82, 0]])]],
  6: [[cat(seg([[70, 0], [44, 16], [26, 46], [22, 72]]), arc(50, 72, 28, 26, 180, 545, 22))], [cat(seg([[64, 2], [32, 42], [26, 72]]), arc(52, 74, 26, 24, 175, 520, 22))],
      [cat(arc(70, 60, 50, 60, 255, 175, 14), arc(48, 74, 26, 24, 160, 520, 22))]],
  7: [[seg([[16, 4], [84, 4], [44, 100]])], [seg([[12, 8], [88, 2], [38, 100]]), seg([[30, 52], [72, 52]])], [seg([[16, 18], [18, 4], [86, 6], [46, 100]])]],
  8: [[arc(50, 24, 20, 22, 0, 360, 22), arc(50, 72, 26, 27, 0, 360, 22)], [cat(arc(50, 25, 22, 24, 90, 450, 22), arc(50, 73, 27, 26, 270, -90, 22))],
      [cat(arc(50, 26, 24, 25, -90, 270, 22), arc(50, 74, 28, 25, -90, 270, 22))]],
  9: [[arc(46, 30, 26, 27, 0, 360, 22), seg([[72, 30], [70, 100]])], [cat(arc(46, 28, 26, 26, 0, -360, 22), seg([[72, 28], [70, 72], [56, 100]]))],
      [arc(44, 26, 25, 22, 10, 370, 22), seg([[69, 30], [66, 100]])]],
};
function draw(strokes) { // random writer: slant, shear, squash, size, place, wobble, jitter, direction, spacing
  const rot = (rnd() - 0.5) * 0.35, sh = (rnd() - 0.5) * 0.3, sx = 0.75 + rnd() * 0.5, size = 40 + rnd() * 200, ox = rnd() * 80, oy = rnd() * 80;
  const wob = rnd() * 4, wf = 2 + rnd() * 4, ph = rnd() * 6, jit = 0.6 + rnd() * 1.2;
  const order = strokes.map((_, i) => i); if (strokes.length > 1 && rnd() < 0.3) order.reverse();
  return order.map(i => { let s = strokes[i].filter(() => rnd() > 0.25); if (s.length < 2) s = strokes[i]; if (rnd() < 0.2) s = s.slice().reverse();
    return s.map(([x, y], k) => { x += wob * Math.sin(wf * k / s.length * 6.28 + ph) + gauss() * jit; y += wob * Math.cos(wf * k / s.length * 6.28 + ph) + gauss() * jit;
      x = (x - 50) * sx + sh * (y - 50); const X = x * Math.cos(rot) - (y - 50) * Math.sin(rot), Y = x * Math.sin(rot) + (y - 50) * Math.cos(rot);
      return [ox + (X + 50) * size / 100, oy + (Y + 50) * size / 100]; }); });
}
const REPS = 120; const per = {}; let tot = 0, right = 0, wrong = 0, refused = 0; const conf = {};
for (let d = 1; d <= 9; d++) { per[d] = {n: 0, right: 0, wrong: 0, refused: 0};
  for (const shape of W[d]) for (let r = 0; r < REPS; r++) { const res = INK.recognize(draw(shape)); per[d].n++; tot++;
    if (!res.digit) { per[d].refused++; refused++; } else if (res.digit === d) { per[d].right++; right++; } else { per[d].wrong++; wrong++; const k = d + '->' + res.digit; conf[k] = (conf[k] || 0) + 1; } } }
for (let d = 1; d <= 9; d++) { const p = per[d]; console.log(`digit ${d}: ${p.n} drawn, ${p.right} right (${(100 * p.right / p.n).toFixed(1)}%), ${p.refused} refused, ${p.wrong} wrong`); }
console.log(`TOTAL: ${tot} drawn, right ${right} (${(100 * right / tot).toFixed(1)}%), refused ${refused} (${(100 * refused / tot).toFixed(1)}%), wrong ${wrong} (${(100 * wrong / tot).toFixed(1)}%)`);
console.log('wrong guesses by pair:', JSON.stringify(conf));
for (let d = 1; d <= 9; d++) { ok(per[d].right / per[d].n >= 0.80, `digit ${d} right rate ${per[d].right}/${per[d].n} below 80%`); ok(per[d].wrong / per[d].n <= 0.05, `digit ${d} wrong rate ${per[d].wrong}/${per[d].n} above 5%`); }
ok(right / tot >= 0.90, 'overall right rate below 90%'); ok(wrong / tot <= 0.02, 'overall wrong rate above 2%');
// Refusals: empty, a dot, a tiny tick, and scribbles must not fill a digit.
ok(INK.recognize([]).digit === 0 && INK.recognize([]).reason === 'empty', 'empty refused');
ok(INK.recognize([[[10, 10]]]).digit === 0, 'single point refused');
ok(INK.recognize([[[10, 10], [12, 11]]]).digit === 0 && INK.recognize([[[10, 10], [12, 11]]]).reason === 'small', 'tiny tick refused');
let junkFilled = 0; const JUNK = 200;
for (let k = 0; k < JUNK; k++) { const s = []; for (let i = 0; i < 40; i++) s.push([rnd() * 200, rnd() * 200]); if (INK.recognize([s]).digit) junkFilled++; }
console.log(`random scribbles filled a digit: ${junkFilled} of ${JUNK}`); ok(junkFilled / JUNK <= 0.10, 'random scribbles fill a digit too often');
// Learned drawings: an unusual personal "7" (hooked top, low crossbar) taught once is then read as 7, also when drawn again with a wobble.
const odd = [seg([[10, 40], [30, 10], [90, 12], [60, 55], [58, 100]]), seg([[40, 60], [85, 60]])];
const before = INK.recognize(odd); const learned = {7: [odd]};
const after = INK.recognize(draw(odd), learned); console.log('learned 7: before', before.digit, before.reason || '', 'after', after.digit);
ok(INK.recognize(odd, learned).digit === 7, 'learned drawing is recognized'); ok(after.digit === 7, 'learned drawing redrawn with a wobble is recognized');
// speed: one recognition stays quick on the box (phone is slower, budget 40 ms here)
const t0 = Date.now(); for (let k = 0; k < 50; k++) INK.recognize(draw(W[8][0]), {1: [odd], 2: [odd], 3: [odd], 4: [odd], 5: [odd], 6: [odd]}); const ms = (Date.now() - t0) / 50;
console.log(`avg recognize time with 6 learned drawings: ${ms.toFixed(1)} ms`); ok(ms < 40, 'recognize too slow');
console.log(`ALL PASS (${pass} checks)`);
