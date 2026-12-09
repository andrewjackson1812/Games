// Runs test/js/sudoku_ink_test.js (v1.2.9 Sudoku) against the logic embedded in assets/web/index.html
// when Node.js is installed; skipped otherwise.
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
  test(
    'v1.2.9 Sudoku draw-a-digit recognizer: synthetic handwriting accuracy, refusals, learning (JS, embedded in index.html)',
    () {
      final r = Process.runSync('node', ['--max-old-space-size=512', 'test/js/sudoku_ink_test.js']);
      expect(r.exitCode, 0, reason: '${r.stdout}\n${r.stderr}');
      expect('${r.stdout}', contains('ALL PASS'));
    },
    skip: hasNode ? false : 'node not installed',
    timeout: const Timeout(Duration(minutes: 5)),
  );
}
