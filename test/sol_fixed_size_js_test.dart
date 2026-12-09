// v1.2.14 auto-check (Tim, Nov 22, 2026): with the open iPhone Duo inner screen
// sideways, Solitaire keeps ONE card size for the whole game: the size at which the
// longest possible tableau column (6 face-down + 13 face-up = 19, proven from the
// rules engine) fits. Card size must not change from a fresh deal through a column
// growing from 1 to 19 cards, and the 19-card column must fit with no overflow.
// Short landscape tables (regular iPhones) must fit a 19-card column (v1.2.18).
// v1.2.15: the face-down and face-up gaps are fixed too (red: the 1.2.14 page).
// Expected-red: the shipped 1.2.13 page (test/fixtures/index_1.2.13.html) rescales
// and overflows short landscape. Runs in headless Chrome when Node.js and Chrome
// are installed.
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
  test('solitaire wide landscape: one fixed card size for the whole game (JS, headless Chrome)', () {
    final r = Process.runSync('node', ['test/js/sol_fixed_size_test.js']);
    expect(r.exitCode, 0, reason: '${r.stdout}\n${r.stderr}');
    final out = '${r.stdout}';
    expect(out, contains('ALL PASS'));
    expect(out, contains('expected-red: 1.2.13 fails constant card size'));
    expect(out, contains('longest possible column = 6 face-down + 13 face-up = 19'));
    expect(out, contains('duo_inner_landscape: one card size 58x81'));
    expect(out, contains('duo_inner_landscape_nobottom: one card size 62x87'));
    // v1.2.15: gaps are fixed too (red on the shipped 1.2.14 page).
    expect(out, contains('expected-red: 1.2.14 fails fixed gaps'));
    expect(out, contains('duo_inner_landscape: fixed gaps for all 28 states and every column: face-down 8px, face-up 16px'));
    expect(out, contains('duo_inner_landscape_nobottom: fixed gaps for all 28 states and every column: face-down 10px, face-up 17px'));
    expect(out, contains('19-card column fits'));
    expect(out, contains('expected-red: 1.2.13 overflows'));
  }, skip: (hasNode && chrome) ? false : 'node or Chrome not installed',
     timeout: const Timeout(Duration(minutes: 4)));
}
