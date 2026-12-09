// v1.2.12 auto-check: landscape CONTENT must grow (Solitaire tableau
// spans >=85% of the table and card width > 1.2.11; Blackjack seats/cards
// bigger than 1.2.11 and span the table; Minesweeper boards for all 3
// levels fit in the visible wrap with no scroll and cs >= 1.2.11).
// Expected-red: 1.2.11, the pre-fix 1.2.12 page, and the clipped
// Minesweeper snapshot fail.
// Green: this build passes, and portrait geometry matches 1.2.11.
// Runs in headless Chrome when Node.js and Chrome are installed; skipped otherwise.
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
  test('wide landscape layout (JS, headless Chrome)', () {
    final r = Process.runSync('node', ['test/js/wide_layout_test.js'], environment: {
      ...Platform.environment,
      'OLD_HTML': '/workspace/games_1.2.11_21/source/assets/web/index.html',
    });
    expect(r.exitCode, 0, reason: '${r.stdout}\n${r.stderr}');
    expect('${r.stdout}', contains('ALL PASS'));
    expect('${r.stdout}', contains('expected-red'));
    expect('${r.stdout}', contains('1.2.12-pre'));
    expect('${r.stdout}', contains('1.2.12-ms-clip'));
    expect('${r.stdout}', contains('tableauSpan'));
    expect('${r.stdout}', contains('board-fit'));
  }, skip: (hasNode && chrome) ? false : 'node or Chrome not installed',
     timeout: const Timeout(Duration(minutes: 3)));
}
