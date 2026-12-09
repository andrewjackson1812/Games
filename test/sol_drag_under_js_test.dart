// v1.2.17 auto-check (Tim, Nov 24, 2026 16:24 EST): dragging the top card(s)
// off a Solitaire pile keeps the card(s) underneath visible.
// Expected-red: 1.2.16 leaves a foundation slot empty and hides the 4th waste
// card. Green: this build. Tableau (a 3-card run) is also required green.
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
  final chrome = File('/usr/bin/google-chrome-stable').existsSync() ||
      File('/usr/bin/google-chrome').existsSync();
  test('solitaire keeps the card under a drag (foundation, waste, tableau)', () {
    final r = Process.runSync('node', ['test/js/sol_drag_under_test.js']);
    expect(r.exitCode, 0, reason: '${r.stdout}\n${r.stderr}');
    expect('${r.stdout}', contains('ALL PASS'));
    expect('${r.stdout}', contains('expected-red'));
    expect('${r.stdout}', contains('1.2.16 fails foundation'));
    expect('${r.stdout}', contains('1.2.16 fails waste'));
    expect('${r.stdout}', contains('1.2.17 foundation'));
    expect('${r.stdout}', contains('1.2.17 waste'));
    expect('${r.stdout}', contains('1.2.17 tableau'));
  }, skip: (hasNode && chrome) ? false : 'node or Chrome not installed',
     timeout: const Timeout(Duration(minutes: 3)));
}
