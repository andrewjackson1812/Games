// Blackjack tip wrap must not change the felt height on the narrow Duo front
// (Games 1.2.18; 26 Nov 2026). A two-line mid-game strategy tip used to grow
// #bjTip from 38 px to ~44 px and shrink #bjTable by 6 px, which made
// screen_switch mid Blackjack report table.1 320 vs 326. Expected-red: the
// shipped 1.2.17 page still jumps. Green here: reserved 44 px tip box; tabs
// and controls stay at least 44 pt. Runs in headless Chrome when Node.js and
// Chrome are installed.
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
  test('blackjack tip wrap leaves #bjTable height stable (JS, headless Chrome); expected-red on 1.2.17', () {
    final r = Process.runSync('node', ['test/js/bj_tip_table_stable_test.js']);
    final out = '${r.stdout}';
    expect(r.exitCode, 0, reason: '$out\n${r.stderr}');
    expect(out, contains('BJ_TIP_TABLE: ALL PASS'));
    expect(out, contains('expected-red: 1.2.17 two-line tip shrinks #bjTable by 6 px'));
    expect(out, contains('GREEN: #bjTable height stable'));
    expect(out, contains('buttons >= 44'));
    expect(out, contains('tabs >= 44'));
    expect(out, contains('no solShort leak'));
    expect(out, isNot(contains('BLOCKED')));
  }, skip: ok ? false : 'node or Chrome not installed',
     timeout: const Timeout(Duration(minutes: 3)));
}
