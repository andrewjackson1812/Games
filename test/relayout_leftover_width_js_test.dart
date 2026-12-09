// leftover layout width after landscape→portrait (Games 1.2.18+29,
// Tim t6408u, Nov 27, 2026 15:39 EST; app-auto-checks rule 1/12).
// __relayout must treat scrollWidth / body width mismatch as a leftover
// layout and recover a forced 750-in-402 page to a full-width tab bar.
// Expected-red: the shipped 1.2.18+28 page stays shifted after __relayout.
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';

bool _has(String cmd) {
  try {
    return Process.runSync(cmd, ['--version']).exitCode == 0;
  } catch (_) {
    return false;
  }
}

void main() {
  test('__relayout source checks leftover scrollWidth / body width and resets scroll', () {
    final html = File('assets/web/index.html').readAsStringSync();
    expect(html, contains('Tim t6408u'));
    expect(html, contains('function leftoverWidth(wantW)'));
    expect(html, contains('se.scrollWidth'));
    expect(html, contains('body.clientWidth'));
    expect(html, contains('body.scrollWidth'));
    expect(html, contains('window.scrollTo(0, 0)'));
    expect(html, contains("width=' + Math.round(w)"));
    expect(html, contains('settle-leftover'));
    expect(html, isNot(contains("requestAnimationFrame(() => { m.setAttribute('content', c); schedule('relayout2'); })")));
  });

  final hasNode = _has('node');
  final chrome = File('/usr/bin/google-chrome-stable').existsSync() || File('/usr/bin/google-chrome').existsSync();

  test('leftover width GREEN: forced 750-in-402 recovers after __relayout, clean rotate stays full width', () {
    final r = Process.runSync('node', ['test/js/relayout_leftover_width_test.js', 'assets/web/index.html'], environment: {
      ...Platform.environment,
      if (Platform.environment['LW_OUT'] == null) 'LW_OUT': '/tmp/games1218_lw_green_shots',
    });
    final out = '${r.stdout}\n${r.stderr}';
    expect(r.exitCode, 0, reason: out);
    expect(out, contains('LEFTOVER_WIDTH: ALL PASS'));
    expect(out, contains('clean rotate tabs.x='));
    expect(out, contains('recovered sudoku tabs.x='));
    expect(out, contains('all 4 tabs visible'));
  }, skip: (hasNode && chrome) ? false : 'node or Chrome not installed', timeout: const Timeout(Duration(minutes: 8)));

  test('leftover width RED: the 1.2.18+28 page stays shifted after __relayout', () {
    final r = Process.runSync('node', [
      'test/js/relayout_leftover_width_test.js',
      'test/fixtures/index_1.2.18_28.html',
      '--expect-red',
    ], environment: {
      ...Platform.environment,
      'LW_EXPECT_RED': '1',
    });
    final out = '${r.stdout}\n${r.stderr}';
    expect(r.exitCode, 0, reason: out);
    expect(out, contains('LEFTOVER_WIDTH: expected-red 1.2.18+28 stays shifted after __relayout'));
    expect(out, contains('still shifted after __relayout'));
  }, skip: (hasNode && chrome) ? false : 'node or Chrome not installed', timeout: const Timeout(Duration(minutes: 8)));
}
