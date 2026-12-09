// duo_three_views page check (Games 1.2.15; Tim's rule Nov 22, 2026 19:19 EST,
// app-auto-checks step 11, lesson 191): the game page in all three iPhone Duo views
// (front 382x644, inner upright 669x835, inner sideways 867x635 after the real insets),
// every game tab: no sideways overflow, no new tap target under 44 pt, one expected-red
// control per view, BLOCKED if a view is missing. Pre-existing small targets are listed in
// test/fixtures/duo_small_targets_known.json and printed every run (reported to Tim).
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
  test('duo_three_views: game page in front, inner upright and inner sideways (JS, headless Chrome)', () {
    final r = Process.runSync('node', ['test/js/duo_three_views_page_test.js']);
    expect(r.exitCode, 0, reason: '${r.stdout}\n${r.stderr}');
    final out = '${r.stdout}';
    expect(out, contains('ALL PASS'));
    for (final v in ['front', 'upright', 'sideways']) {
      expect(out, contains('PASS: $v RED controls fail as expected'));
      expect(out, contains('PASS: $v view '));
    }
    expect(out, contains('AX5: page has no Dynamic Type font hooks'));
    expect(out, isNot(contains('BLOCKED')));
  }, skip: (hasNode && chrome) ? false : 'node or Chrome not installed',
     timeout: const Timeout(Duration(minutes: 4)));
}
