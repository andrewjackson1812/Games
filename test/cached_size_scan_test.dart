// screen_switch scanner (Games 1.2.16; app-auto-checks 12): bans sizes computed once and cached
// (initState, late final, ??=, first-layout once-guards in Dart; raw 'resize' listeners,
// window.innerWidth/innerHeight and ||= size caches in the page). Shared tool:
// test/support/screen_switch/cached_size_scan.py (master /home/box/shared/app_checks/screen_switch/).
// GREEN: this tree (lib/ + assets/). RED: the 1.2.15 page (test/fixtures/index_1.2.15.html) and the
// tool's own planted samples (--self-test).
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';

const tool = 'test/support/screen_switch/cached_size_scan.py';

void main() {
  final hasPy = (() {
    try {
      return Process.runSync('python3', ['--version']).exitCode == 0;
    } catch (_) {
      return false;
    }
  })();

  test('cached_size_scan self-test: every rule catches its planted sample, clean sample passes', () {
    final r = Process.runSync('python3', [tool, '--self-test']);
    expect(r.exitCode, 0, reason: '${r.stdout}${r.stderr}');
    expect('${r.stdout}', contains('SELF-TEST PASS'));
  }, skip: hasPy ? false : 'python3 not installed');

  test('cached_size_scan GREEN on this tree (lib/ and assets/)', () {
    final r = Process.runSync('python3', [tool, '.']);
    expect(r.exitCode, 0, reason: '${r.stdout}${r.stderr}');
    expect('${r.stdout}', contains('0 findings -> PASS'));
  }, skip: hasPy ? false : 'python3 not installed');

  test('cached_size_scan RED on the 1.2.15 page (raw resize listeners, window.innerWidth)', () {
    final d = Directory.systemTemp.createTempSync('ss_red_');
    addTearDown(() => d.deleteSync(recursive: true));
    Directory('${d.path}/assets/web').createSync(recursive: true);
    File('test/fixtures/index_1.2.15.html').copySync('${d.path}/assets/web/index.html');
    final r = Process.runSync('python3', [tool, d.path]);
    expect(r.exitCode, 1, reason: '${r.stdout}');
    final out = '${r.stdout}';
    expect(RegExp(r' W1 ').allMatches(out).length, 4, reason: out); // ms, sol, bj, sud resize listeners
    expect(out, contains(' W2 '));
  }, skip: hasPy ? false : 'python3 not installed');
}
