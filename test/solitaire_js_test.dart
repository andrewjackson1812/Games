// Runs the JavaScript solver/dealer tests (test/js/solitaire_winnable_test.js) against the game's
// embedded logic when Node.js is installed; skipped otherwise.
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
  test('solver, certificates and dealer (JS, embedded in index.html)', () {
    final r = Process.runSync('node', ['test/js/solitaire_winnable_test.js']);
    expect(r.exitCode, 0, reason: '${r.stdout}\n${r.stderr}');
    expect('${r.stdout}', contains('ALL PASS'));
  }, skip: hasNode ? false : 'node not installed', timeout: const Timeout(Duration(minutes: 5)));
}
