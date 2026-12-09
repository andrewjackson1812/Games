// fits_all_orientations runtime sweep (Games 1.2.18; app-auto-checks rule 13,
// Tim, 26 Nov 2026 17:01 EST): a 19-card Solitaire tableau column (and Tim's
// mid-game front-landscape deal) must stay inside the felt in every required
// iPhone view, including Duo front sideways and sizes just below/above the
// 700 px wide gate. Toolbar buttons and tabs stay at least 44 pt tall.
// Portrait and an already-fitting inner-sideways table stay identical to 1.2.17.
// Expected-red: the shipped 1.2.17 page overflows short landscape.
// 1x is required. AX5 is noted (the page has no Dynamic Type font hooks).
// Runs in headless Chrome when Node.js and Chrome are installed.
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
  final hasNode = _has('node');
  final chrome = File('/usr/bin/google-chrome-stable').existsSync();
  test('solitaire fits_all_orientations (JS, headless Chrome, 1x)', () {
    final r = Process.runSync('node', ['test/js/sol_fits_all_orientations_test.js']);
    expect(r.exitCode, 0, reason: '${r.stdout}\n${r.stderr}');
    final out = '${r.stdout}';
    expect(out, contains('ALL PASS'));
    expect(out, contains('expected-red: 1.2.17 overflows'));
    expect(out, contains('duo_front_landscape'));
    expect(out, contains('19-card column fits'));
    expect(out, contains('buttons >= 44'));
    expect(out, contains('inner sideways unchanged'));
    expect(out, contains('AX5: page has no Dynamic Type font hooks'));
    expect(out, isNot(contains('BLOCKED')));
  }, skip: (hasNode && chrome) ? false : 'node or Chrome not installed',
     timeout: const Timeout(Duration(minutes: 6)));
}
