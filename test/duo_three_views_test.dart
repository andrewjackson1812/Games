// duo_three_views (Games 1.2.15; Tim's rule Nov 22, 2026 19:19 EST, app-auto-checks
// step 11, lesson 191). Every iPhone Duo build checks ALL THREE views at 1x and AX5:
//   front     466x678, L0 T0 R84 B34, status region x 382-466 y 0-174
//             (camera 399.67,29.33 37x37);
//   upright   inner display 669x951, L0 T82 R0 B34, status x 525-669 y 0-82;
//   sideways  inner display 951x669, L0 T0 R84 B34, status x 867-951 y 0-124.
// Source: safearea.info iPhone Duo, Xcode 27.1 (read Nov 22, 2026 19:30 EST), the
// same values as Map 0.10.0 (54) duo_three_views.
//
// Games is one WebView inside a Flutter SafeArea. Here (Flutter side, real
// lib/main.dart with a stand-in WebView platform) the WebView must fill exactly the
// safe area: off the status region and the camera, inside every inset, no overflow,
// at 1x and AX5. The page inside it is checked per view by
// test/js/duo_three_views_page_test.js (overflow and 44 pt targets).
// Expected-red, one per view: the same app without SafeArea (WebView full screen)
// must FAIL the same checks. The last test fails as BLOCKED unless all 3 views x 2
// text sizes passed and all 3 red controls failed in this run.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:minesweeper/main.dart' as app;
import 'package:webview_flutter/webview_flutter.dart';
import 'package:webview_flutter_platform_interface/webview_flutter_platform_interface.dart';

class _FakeController extends PlatformWebViewController {
  _FakeController(super.params) : super.implementation();
  @override
  Future<void> setJavaScriptMode(JavaScriptMode javaScriptMode) async {}
  @override
  Future<void> setBackgroundColor(Color color) async {}
  @override
  Future<void> addJavaScriptChannel(JavaScriptChannelParams javaScriptChannelParams) async {}
  @override
  Future<void> loadFlutterAsset(String key) async {}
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

class DuoView {
  const DuoView(this.name, this.size, this.insets, this.status, {this.camera});
  final String name;
  final Size size;
  final EdgeInsets insets;
  final Rect status;
  final Rect? camera;
  Rect get safe => Rect.fromLTRB(insets.left, insets.top, size.width - insets.right, size.height - insets.bottom);
}

const front = DuoView('front', Size(466, 678), EdgeInsets.fromLTRB(0, 0, 84, 34), Rect.fromLTWH(382, 0, 84, 174),
    camera: Rect.fromLTWH(399.67, 29.33, 37, 37));
const upright = DuoView('upright', Size(669, 951), EdgeInsets.fromLTRB(0, 82, 0, 34), Rect.fromLTWH(525, 0, 144, 82));
const sideways =
    DuoView('sideways', Size(951, 669), EdgeInsets.fromLTRB(0, 0, 84, 34), Rect.fromLTWH(867, 0, 84, 124));
const views = [front, upright, sideways];
const texts = {'1x': 1.0, 'AX5': 3.1};

void setView(WidgetTester t, DuoView v, double text) {
  const dpr = 3.0;
  t.view.devicePixelRatio = dpr;
  t.view.physicalSize = v.size * dpr;
  final p = FakeViewPadding(
      left: v.insets.left * dpr, top: v.insets.top * dpr, right: v.insets.right * dpr, bottom: v.insets.bottom * dpr);
  t.view.padding = p;
  t.view.viewPadding = p;
  t.platformDispatcher.textScaleFactorTestValue = text;
  addTearDown(t.view.reset);
  addTearDown(t.platformDispatcher.clearTextScaleFactorTestValue);
}

/// Problems with the WebView's place in view [v] (empty = pass).
List<String> check(WidgetTester t, DuoView v, double text) {
  final out = <String>[];
  final ex = t.takeException();
  if (ex != null) out.add('exception/overflow: $ex');
  final f = find.byType(WebViewWidget);
  if (f.evaluate().length != 1) return [...out, 'expected one WebView, found ${f.evaluate().length}'];
  final r = t.getRect(f);
  final s = v.safe;
  bool near(double a, double b) => (a - b).abs() <= 0.5;
  if (r.left < s.left - 0.5 || r.top < s.top - 0.5 || r.right > s.right + 0.5 || r.bottom > s.bottom + 0.5) {
    out.add('WebView $r is outside the safe area $s');
  }
  if (r.overlaps(v.status)) out.add('WebView $r sits under the iOS status region ${v.status}');
  if (v.camera != null && r.overlaps(v.camera!)) out.add('WebView $r sits under the camera ${v.camera}');
  if (!(near(r.left, s.left) && near(r.top, s.top) && near(r.right, s.right) && near(r.bottom, s.bottom))) {
    out.add('WebView $r does not fill the safe area $s');
  }
  final mq = MediaQuery.of(t.element(f));
  if ((mq.textScaler.scale(10) / 10 - text).abs() > 0.01) out.add('text scale ${mq.textScaler.scale(10) / 10}, want $text');
  return out;
}

final passed = <String>{};
final redFailed = <String>{};

void main() {
  setUpAll(() => WebViewPlatform.instance = _FakePlatform());

  group('duo_three_views', () {
    for (final v in views) {
      for (final e in texts.entries) {
        final tag = '${v.name} ${e.key}';
        testWidgets('$tag: the game WebView fills the safe area, clear of status and camera', (t) async {
          setView(t, v, e.value);
          await t.pumpWidget(const app.MinesweeperApp());
          await t.pump();
          final p = check(t, v, e.value);
          expect(p, isEmpty, reason: '$tag:\n  ${p.join('\n  ')}');
          passed.add(tag);
        });
      }
      testWidgets('${v.name} 1x RED: without SafeArea the same checks fail', (t) async {
        setView(t, v, 1.0);
        final c = WebViewController();
        await t.pumpWidget(MaterialApp(home: Scaffold(body: WebViewWidget(controller: c))));
        await t.pump();
        final p = check(t, v, 1.0);
        expect(p, isNotEmpty, reason: '${v.name} RED: a full-screen WebView must fail (status region ${v.status})');
        expect(p.join(' '), contains('outside the safe area'));
        redFailed.add(v.name);
      });
    }
    test('BLOCKED: duo_three_views needs all 3 views x 2 text sizes and 3 red controls', () {
      final want = {for (final v in views) for (final k in texts.keys) '${v.name} $k'};
      expect(passed, want, reason: 'BLOCKED: duo_three_views ran/passed only $passed');
      expect(redFailed, {for (final v in views) v.name}, reason: 'BLOCKED: red controls failed only for $redFailed');
    });
  });
}
