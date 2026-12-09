// v1.2.11: Games must ask iOS for WHITE status-bar glyphs (clock, Wi-Fi,
// battery, and the iPhone Duo front-screen side column) on its dark navy page.
//
// iOS reads only `statusBarBrightness`: Brightness.dark = white glyphs
// (UIStatusBarStyleLightContent). `statusBarIconBrightness` is Android-only.
// Up to 1.2.10, MaterialApp (no theme) sent SystemUiOverlayStyle.dark on every
// build, which iOS shows as BLACK glyphs on navy (invisible).
//
// Expected red: this file fails against the 1.2.10 lib/main.dart.
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:minesweeper/main.dart' as app;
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

/// Every SystemChrome.setSystemUIOverlayStyle sent to the engine, in order.
List<Map<Object?, Object?>> _record(WidgetTester t) {
  final sent = <Map<Object?, Object?>>[];
  t.binding.defaultBinaryMessenger.setMockMethodCallHandler(SystemChannels.platform, (c) async {
    if (c.method == 'SystemChrome.setSystemUIOverlayStyle') sent.add(Map.of(c.arguments as Map));
    return null;
  });
  addTearDown(() => t.binding.defaultBinaryMessenger.setMockMethodCallHandler(SystemChannels.platform, null));
  return sent;
}

String _describe(List<Map<Object?, Object?>> sent) => sent
    .map((m) => 'statusBarBrightness=${m['statusBarBrightness']} statusBarIconBrightness=${m['statusBarIconBrightness']}')
    .join('\n  ');

void _expectWhiteGlyphs(List<Map<Object?, Object?>> sent, String when) {
  expect(sent, isNotEmpty, reason: '$when: no status-bar style was sent at all');
  // The style the engine currently holds (SystemChrome skips re-sending an equal style).
  expect(
    SystemChrome.latestStyle?.statusBarBrightness,
    Brightness.dark,
    reason: '$when: SystemChrome.latestStyle must ask iOS for white glyphs\n  ${_describe(sent)}',
  );
  final last = sent.last;
  expect(
    last['statusBarBrightness'],
    'Brightness.dark',
    reason: '$when: the LAST style iOS received must be statusBarBrightness: Brightness.dark (white glyphs). '
        'Black glyphs on the navy page hide the clock/Wi-Fi/battery and the Duo side column. '
        'Fix: keep kGamesOverlayStyle in main() AND the AnnotatedRegion in GamePage.build.\n  ${_describe(sent)}',
  );
  expect(last['statusBarIconBrightness'], 'Brightness.light', reason: '$when: Android icons must stay light');
  expect(last['statusBarColor'], 0xFF0A0F1C, reason: '$when: status bar color must stay navy');
}

Future<void> _launch(WidgetTester t, Size logical, EdgeInsets padding) async {
  t.view.devicePixelRatio = 3;
  t.view.physicalSize = logical * 3;
  t.view.padding = FakeViewPadding(
    left: padding.left * 3,
    top: padding.top * 3,
    right: padding.right * 3,
    bottom: padding.bottom * 3,
  );
  t.view.viewPadding = t.view.padding;
  addTearDown(t.view.reset);
  app.main();
  await t.pump();
  await t.pump();
  await t.idle();
}

void main() {
  setUpAll(() => WebViewPlatform.instance = _FakePlatform());

  final cases = <String, (Size, EdgeInsets)>{
    // Duo outer display: 466x678 pt, status column on the right (84 pt).
    'iPhone Duo outer display': (const Size(466, 678), const EdgeInsets.only(right: 84)),
    'regular iPhone portrait': (const Size(402, 874), const EdgeInsets.only(top: 62, bottom: 34)),
  };

  cases.forEach((name, c) {
    testWidgets('$name: last status style is white glyphs after launch, rotation and rebuild', (t) async {
      final sent = _record(t);
      // Forget the style an earlier test left in SystemChrome, as a fresh launch would.
      SystemChrome.handleAppLifecycleStateChanged(AppLifecycleState.detached);
      await t.idle();
      await _launch(t, c.$1, c.$2);
      _expectWhiteGlyphs(sent, '$name launch');

      // MaterialApp re-sends its theme style when MediaQuery changes (rotation).
      final before = sent.length;
      t.view.physicalSize = Size(c.$1.height, c.$1.width) * 3;
      await t.pump();
      await t.pump();
      await t.idle();
      _expectWhiteGlyphs(sent, '$name rotated');
      for (final m in sent.skip(before)) {
        expect(m['statusBarBrightness'], 'Brightness.dark',
            reason: '$name rotated: a dark-glyph style was sent after rotation\n  ${_describe(sent)}');
      }

      expect(find.byType(app.GamePage), findsOneWidget);
    });
  });
}
