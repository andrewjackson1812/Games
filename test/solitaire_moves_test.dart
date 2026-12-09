// Runs the v1.2.6 move counter / best-moves tests (test/js/solitaire_moves_test.js) against the game's embedded
// logic when Node.js is installed; skipped otherwise.
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';

bool _hasNode() {
  try {
    return Process.runSync('node', ['--version']).exitCode == 0;
  } catch (_) {
    return false;
  }
}

void main() {
  final hasNode = _hasNode();
  test('move counter and best/tie/higher per variant (JS, embedded in index.html)', () {
    final r = Process.runSync('node', ['test/js/solitaire_moves_test.js']);
    expect(r.exitCode, 0, reason: '${r.stdout}\n${r.stderr}');
    expect('${r.stdout}', contains('ALL PASS'));
  }, skip: hasNode ? false : 'node not installed', timeout: const Timeout(Duration(minutes: 2)));
}
