// screen_switch, Flutter shell side (Games 1.2.16; Tim t5916u Nov 23, 2026; app-auto-checks 12).
// Shared helper: test/support/screen_switch/screen_switch.dart (master copy
// /home/box/shared/app_checks/screen_switch/). Real lib/main.dart with a stand-in WebView
// platform that records what the shell sends to the page. Through every Duo view order
// (front / inner upright / inner sideways, incl. front -> sideways -> front -> sideways), fresh and
// mid-use, at 1x and AX5: after each switch the WebView fills exactly the new safe area (same as a
// fresh start on that view), the page has been told that exact size (window.__relayout), and the
// page was not reloaded (game state survives). Expected-red: the 1.2.15 shell
// (test/fixtures/main_1215_shell.dart) never tells the page, so it must FAIL every switch.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:minesweeper/main.dart' as app;
import 'package:webview_flutter/webview_flutter.dart';
import 'package:webview_flutter_platform_interface/webview_flutter_platform_interface.dart';

import 'fixtures/main_1215_shell.dart';
import 'support/screen_switch/screen_switch.dart';

final _loads = <int>[0];
final _scripts = <String>[];

class _FakeController extends PlatformWebViewController {
  _FakeController(super.params) : super.implementation();
  @override
  Future<void> setJavaScriptMode(JavaScriptMode javaScriptMode) async {}
  @override
  Future<void> setBackgroundColor(Color color) async {}
  @override
  Future<void> addJavaScriptChannel(JavaScriptChannelParams javaScriptChannelParams) async {}
  @override
  Future<void> loadFlutterAsset(String key) async => _loads[0]++;
  @override
  Future<void> runJavaScript(String javaScript) async => _scripts.add(javaScript);
}

class _FakeWidget extends PlatformWebViewWidget {
  _FakeWidget(super.params) : super.implementation();
  @override
  Widget build(BuildContext context) => const SizedBox.expand();
}

class _FakePlatform extends WebViewPlatform {
  @override
  PlatformWebViewController createPlatformWebViewController(PlatformWebViewControllerCreationParams params) =>
      _FakeController(params);
  @override
  PlatformWebViewWidget createPlatformWebViewWidget(PlatformWebViewWidgetCreationParams params) => _FakeWidget(params);
}

final _told = RegExp(r'__relayout\(([\d.]+), ([\d.]+)\)');
Size? lastTold() {
  for (final s in _scripts.reversed) {
    final m = _told.firstMatch(s);
    if (m != null) return Size(double.parse(m.group(1)!), double.parse(m.group(2)!));
  }
  return null;
}

Future<ScreenSwitchResult> sweep(WidgetTester t, Widget Function() home, List<double> scales) async {
  addTearDown(t.view.reset);
  addTearDown(t.platformDispatcher.clearTextScaleFactorTestValue);
  var loadsAtStart = 0;
  return screenSwitchSweep(
    t,
    views: duoViews,
    textScales: scales,
    pumpApp: (t) async {
      _scripts.clear();
      await t.pumpWidget(const SizedBox());
      await t.pumpWidget(home());
      loadsAtStart = _loads[0];
    },
    // mid-use for the shell: the page was in use (state lives in the page); here we mark it by a
    // script the page "ran" so the helper sees a state change that must survive the switch.
    midUse: (t) async => _scripts.add('/* in use */'),
    layout: (t) {
      final r = t.getRect(find.byType(WebViewWidget));
      return {'webview': '${r.left},${r.top} ${r.width}x${r.height}'};
    },
    state: (t) => {'page reloads': _loads[0] - loadsAtStart, 'in use': _scripts.contains('/* in use */')},
    fits: (t, v) {
      final p = <String>[];
      final r = t.getRect(find.byType(WebViewWidget));
      if (r != v.safe) p.add('WebView $r is not the safe area ${v.safe}');
      final told = lastTold();
      if (told != r.size) p.add('page not told its new size ${r.size} (last told: $told)');
      return p;
    },
  );
}

void main() {
  setUp(() {
    WebViewPlatform.instance = _FakePlatform();
    _scripts.clear();
  });

  testWidgets('screen_switch shell: every Duo view order, fresh and mid-use, 1x and AX5 (GREEN)', (t) async {
    final r = await sweep(t, () => app.MinesweeperApp(key: UniqueKey()), const [1.0, 3.1]);
    // 9 orders x 19 steps... per phase and text size: 2 + 2 + 2 + 2 + 2 + 2 + 3 + 2 + 2 = 19 switches
    expect(r.checks, 19 * 2 * 2, reason: r.report());
    expect(r.failures, isEmpty, reason: r.report());
    for (final v in duoViews.keys) {
      expect(r.perView[v], greaterThan(0), reason: 'view $v never switched into');
    }
    // ignore: avoid_print
    debugPrint('SCREEN_SWITCH_SHELL GREEN ${r.report()}');
  }, timeout: const Timeout(Duration(minutes: 4)));

  testWidgets('screen_switch shell: the 1.2.15 shell fails (expected RED)', (t) async {
    final r = await sweep(
        t,
        () => MaterialApp(key: UniqueKey(), debugShowCheckedModeBanner: false, home: const OldGamePage()),
        const [1.0]);
    expect(r.checks, 19 * 2);
    expect(r.failures.length, r.checks, reason: 'every switch must fail on 1.2.15: ${r.report()}');
    expect(r.failures.every((f) => f.contains('page not told its new size')), isTrue, reason: r.report());
    debugPrint('SCREEN_SWITCH_SHELL RED (1.2.15 shell) ${r.failures.length}/${r.checks} failed: ${r.failures.first}');
  }, timeout: const Timeout(Duration(minutes: 4)));
}
