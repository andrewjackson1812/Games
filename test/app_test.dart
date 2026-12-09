import 'dart:io';

import 'package:flutter_test/flutter_test.dart';

void main() {
  test('version is 1.2.18+29', () {
    expect(File('pubspec.yaml').readAsStringSync(), contains('version: 1.2.18+29'));
  });
  test('game page asset is bundled', () {
    expect(File('assets/web/index.html').existsSync(), isTrue);
  });
  test('v1.2.9 Sudoku tab, view, bank and logic are in the page', () {
    final html = File('assets/web/index.html').readAsStringSync().replaceAll(RegExp(r'\s+'), ' ');
    expect(html, contains('<button data-v="sud">'));
    expect(html, contains('<span class="tL">Sudoku</span>'));
    expect(html, contains('id="sudView"'));
    expect(html, contains('/* ===== SUD BANK START ===== */'));
    expect(html, contains('/* ===== SUD LOGIC START ===== */'));
    for (final l in ['Easy', 'Medium', 'Hard', 'Extreme']) {
      expect(html, contains('>$l</button>'));
    }
    expect(html, contains("['ms', 'sol', 'bj', 'sud'].includes(sv)"));
    // no network use was added: the Sudoku parts make no fetch/XHR/WebSocket calls
    final sud = html.substring(
      html.indexOf('id="sudBank"'),
      html.indexOf("const tabs = document.getElementById('tabs')"),
    );
    expect(RegExp(r'fetch\(|XMLHttpRequest|WebSocket|https?://').hasMatch(sud), isFalse);
  });
}
