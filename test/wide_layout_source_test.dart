// v1.2.12 source check: the wide layout is gated on landscape orientation
// plus a min-width, not on width alone. Red control: 1.2.11 still has the
// hard 560px caps and no isWideLandscape helper.
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';

void main() {
  final html = File('assets/web/index.html').readAsStringSync();
  const oldPath = '/workspace/games_1.2.11_21/source/assets/web/index.html';

  test('wide layout uses landscape + min-width 700, not width alone', () {
    expect(html, contains('@media (orientation: landscape) and (min-width: 700px)'));
    expect(html, contains('window.isWideLandscape'));
    // v1.2.16: the JS rule IS the CSS query (matchMedia), so JS and CSS cannot disagree when
    // WKWebView reports a stale window size (Tim t5916u). The fallback keeps the same numbers.
    expect(html, contains("WIDE_Q = '(orientation: landscape) and (min-width: 700px)'"));
    expect(html, contains('if (mq) return mq.matches;'));
    expect(html, contains('return v.w > v.h && v.w >= 700;'));
    // Must not lift the caps on a width-only query (that would change open-Duo portrait).
    final widthOnly = RegExp(r'@media\s*\(\s*min-width:\s*700px\s*\)\s*\{[^}]*max-width:\s*none');
    expect(widthOnly.hasMatch(html), isFalse, reason: 'caps must not lift on min-width alone');
  });

  test('1.2.11 is the expected-red control (still has the 560px caps)', () {
    final old = File(oldPath);
    expect(old.existsSync(), isTrue, reason: 'need the 1.2.11 page as the red control');
    final oldHtml = old.readAsStringSync();
    expect(oldHtml, contains('#solView{max-width:560px}'));
    expect(oldHtml, contains('#bjView{max-width:560px}'));
    expect(oldHtml, isNot(contains('isWideLandscape')));
    expect(oldHtml, isNot(contains('@media (orientation: landscape) and (min-width: 700px)')));
  });

  test('clipped Minesweeper snapshot is the expected-red control', () {
    final clip = File('test/fixtures/index_1.2.12_ms_scroll.html');
    expect(clip.existsSync(), isTrue, reason: 'need the clipped 1.2.12 Minesweeper page as a red control');
    final clipHtml = clip.readAsStringSync();
    expect(clipHtml, contains('Math.max(24, Math.min(cs, 64))'));
    expect(clipHtml, isNot(contains('#msView #msg:empty')));
  });

  test('landscape Minesweeper sizes to the visible wrap, not a 64px scroll cap', () {
    expect(html, contains('Math.max(24, Math.min(cs, csH))'));
    expect(html, isNot(contains('Math.max(24, Math.min(cs, 64))')));
    expect(html, contains('#msView #wrap { overflow: hidden; }'));
    // Compact header lives inside the landscape + min-width query, not a width-only one.
    expect(html, contains('#msView header'));
  });

  test('wide landscape Solitaire fans then scales; portrait offsets stay 1.2.11', () {
    expect(html, contains('function applyWideTableauFit()'));
    expect(html, contains('function fanLimits(ch)'));
    expect(html, contains('Math.max(16, Math.round(ch * 0.20))'));
    // Portrait path still uses the original 1.2.11 fractions.
    expect(html, contains('dOff = Math.round(L.ch * 0.13); uOff = Math.round(L.ch * 0.30);'));
    expect(html, contains('const uMin = Math.round(L.ch * 0.20);'));
    expect(html, contains('dOff = Math.round(L.ch * 0.07);'));
    // The old wide-only 10px/8% bunching floor must not remain.
    expect(html, isNot(contains('wide ? Math.max(10, Math.round(L.ch * 0.08))')));
  });
}
