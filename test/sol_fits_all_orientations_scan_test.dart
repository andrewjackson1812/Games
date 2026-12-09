// fits_all_orientations source scanner (Games 1.2.18; app-auto-checks rule 13,
// Tim, 26 Nov 2026 17:01 EST). Bans width-only Solitaire card sizing and a 700 px
// wide-landscape gate with no short-landscape fit path, and forbids short-landscape
// CSS from dropping tab/toolbar min-height below 44 pt (rule 11).
// GREEN: this tree. RED: the shipped 1.2.17 page (test/fixtures/index_1.2.17.html).
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';

const tool = 'test/tool/sol_fits_all_orientations_scan.py';

void main() {
  final hasPy = (() {
    try {
      return Process.runSync('python3', ['--version']).exitCode == 0;
    } catch (_) {
      return false;
    }
  })();

  test('fits_all_orientations scanner GREEN on this tree', () {
    final r = Process.runSync('python3', [tool, '.']);
    expect(r.exitCode, 0, reason: '${r.stdout}${r.stderr}');
    expect('${r.stdout}', contains('0 findings -> PASS'));
  }, skip: hasPy ? false : 'python3 not installed');

  test('fits_all_orientations scanner RED on the 1.2.17 page (width-only size, 700 px gate)', () {
    final r = Process.runSync('python3', [tool, 'test/fixtures/index_1.2.17.html']);
    expect(r.exitCode, 1, reason: '${r.stdout}${r.stderr}');
    final out = '${r.stdout}';
    expect(out, contains('W1 '));
    expect(out, contains('G1 '));
    expect(out, contains('2 findings -> FAIL'));
  }, skip: hasPy ? false : 'python3 not installed');
}
