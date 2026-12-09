// v1.2.13 auto-check: in wide landscape, Solitaire tableau stacks of 1..13
// face-up cards (v1.2.14: 13 is the rules' max) and with face-down cards up to 6+13 keep a readable rank+suit strip
// and stay inside the table. Expected-red: 1.2.12 bunches/clips. Green: this
// build passes. Runs in headless Chrome when Node.js and Chrome are installed.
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
  test('solitaire wide landscape stack fan (JS, headless Chrome)', () {
    final r = Process.runSync('node', ['test/js/sol_fan_test.js'], environment: {
      ...Platform.environment,
      'FAN_RED_HTML': '/workspace/games_1.2.12_22/source/assets/web/index.html',
    });
    expect(r.exitCode, 0, reason: '${r.stdout}\n${r.stderr}');
    expect('${r.stdout}', contains('ALL PASS'));
    expect('${r.stdout}', contains('expected-red'));
    expect('${r.stdout}', contains('1.2.12 fails'));
    expect('${r.stdout}', contains('readable face-up strip'));
  }, skip: (hasNode && chrome) ? false : 'node or Chrome not installed',
     timeout: const Timeout(Duration(minutes: 3)));
}
