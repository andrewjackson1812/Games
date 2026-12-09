// screen_switch, page side (Games 1.2.16; Tim t5916u Nov 23, 2026 09:59 EST; app-auto-checks 12).
// Runs test/js/screen_switch_games.js (shared helper test/support/screen_switch/screen_switch_web.js)
// in headless Chrome: Minesweeper, Solitaire, Blackjack and Sudoku, fresh start and mid-use, every
// order of the three iPhone Duo views (front 382x644, inner upright 669x835, inner sideways
// 867x635), four switch modes (event, missed, stale-window, shell-only). After every switch the
// layout must equal a fresh start on that view with the same game, state and settings survive,
// nothing is off the table and the page does not scroll sideways.
// Expected-red: the shipped 1.2.15 page (test/fixtures/index_1.2.15.html) on Solitaire: the
// stale-window switch to sideways gives 111x155 portrait-formula cards (Tim's screenshot), and
// missed/shell-only switches keep the previous view's layout.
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
  final ok = _has('node') && File('/usr/bin/google-chrome-stable').existsSync();
  test('screen_switch page GREEN: 4 screens x fresh/mid x 4 modes x 9 Duo orders (608 switches)', () {
    final r = Process.runSync('node', ['test/js/screen_switch_games.js']);
    final out = '${r.stdout}';
    expect(r.exitCode, 0, reason: '$out\n${r.stderr}');
    expect(out, contains('SCREEN_SWITCH: ALL PASS'));
    expect(out, contains('screen_switch: 608 switch checks, 0 failed, 0 blocked'));
  }, skip: ok ? false : 'node or Chrome not installed', timeout: const Timeout(Duration(minutes: 20)));

  test('screen_switch page RED: the 1.2.15 page fails on Solitaire in missed, stale-window and shell-only', () {
    final r = Process.runSync('node', ['test/js/screen_switch_games.js'], environment: {
      'SS_HTML': '${Directory.current.path}/test/fixtures/index_1.2.15.html',
      'SS_SCREENS': 'sol',
      'SS_PHASES': 'mid',
      'SS_MODES': 'missed,stale-window,shell-only',
    });
    final out = '${r.stdout}';
    expect(r.exitCode, 1, reason: out);
    expect(out, contains('SCREEN_SWITCH: FAILED'));
    for (final m in ['missed', 'stale-window', 'shell-only']) {
      expect(RegExp('^FAIL: sol mid $m ', multiLine: true).hasMatch(out), isTrue, reason: 'mode $m did not fail on 1.2.15\n$out');
    }
    // Tim's screenshot: front -> inner sideways gives the portrait-formula 111x155 cards.
    expect(out, contains('layout card.0: 111 (after switch) vs 58 (expected)'));
  }, skip: ok ? false : 'node or Chrome not installed', timeout: const Timeout(Duration(minutes: 10)));
}
