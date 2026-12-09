// screen_switch (Flutter widget tests): shared sweep, any app.
// Tim's rule, Nov 23, 2026 09:59 EST (app-auto-checks step 12; Games 1.2.15 Solitaire kept
// front-screen sizes after fold -> unfold to the inner sideways screen).
// Master copy: /home/box/shared/app_checks/screen_switch/screen_switch.dart. Apps vendor a
// byte-identical copy in test/support/screen_switch/ (zips stay self-contained).
//
// For each view ORDER (default: every Duo order incl. front -> sideways -> front -> sideways)
// and each phase (fresh start, mid-use) it pumps the app at the first view, optionally changes
// state (midUse), then resizes the test view step by step. After every switch it compares:
//   layout  == a fresh app pumped at that view (same midUse applied),
//   state   == the state before the switch (it must survive),
//   fits    == no problems from the app's fit callback, and no Flutter overflow/exception.
// Use from a testWidgets body:
//   final r = await screenSwitchSweep(tester, views: duoViews, pumpApp: ..., layout: ...);
//   expect(r.failures, isEmpty, reason: r.report());
import 'package:flutter/widgets.dart';
import 'package:flutter_test/flutter_test.dart';

class SwitchView {
  const SwitchView(this.name, this.size, this.insets, {this.dpr = 3.0});
  final String name;
  final Size size; // logical device size
  final EdgeInsets insets; // safe-area insets in logical px
  final double dpr;
  Rect get safe => Rect.fromLTRB(insets.left, insets.top, size.width - insets.right, size.height - insets.bottom);
}

/// iPhone Duo (safearea.info, Xcode 27.1; same values as every app's duo_three_views).
const duoViews = <String, SwitchView>{
  'front': SwitchView('front', Size(466, 678), EdgeInsets.fromLTRB(0, 0, 84, 34)),
  'upright': SwitchView('upright', Size(669, 951), EdgeInsets.fromLTRB(0, 82, 0, 34)),
  'sideways': SwitchView('sideways', Size(951, 669), EdgeInsets.fromLTRB(0, 0, 84, 34)),
};

/// Every ordered pair as a step, every 3-view order, and front -> sideways -> front -> sideways.
List<List<String>> duoSequences([List<String> n = const ['front', 'upright', 'sideways']]) {
  final f = n[0], u = n[1], s = n[2];
  return [
    [f, u, s], [f, s, u], [u, f, s], [u, s, f], [s, f, u], [s, u, f],
    [f, s, f, s], [s, f, s], [u, s, u],
  ];
}

void applyView(WidgetTester t, SwitchView v, {double textScale = 1.0}) {
  t.view.devicePixelRatio = v.dpr;
  t.view.physicalSize = v.size * v.dpr;
  final p = FakeViewPadding(
      left: v.insets.left * v.dpr, top: v.insets.top * v.dpr, right: v.insets.right * v.dpr, bottom: v.insets.bottom * v.dpr);
  t.view.padding = p;
  t.view.viewPadding = p;
  t.platformDispatcher.textScaleFactorTestValue = textScale;
}

class ScreenSwitchResult {
  final List<String> failures = [];
  final Map<String, int> perView = {};
  int checks = 0;
  String report() => 'screen_switch: $checks switch checks, ${failures.length} failed; per view $perView\n'
      '${failures.take(12).join('\n')}';
}

String _j(Object? o) => o.toString();

List<String> _diff(Map<String, Object?> a, Map<String, Object?> b, String what) {
  final out = <String>[];
  for (final k in {...a.keys, ...b.keys}) {
    if (_j(a[k]) != _j(b[k])) out.add('$what $k: ${_j(a[k])} (after switch) vs ${_j(b[k])} (expected)');
  }
  return out;
}

/// [pumpApp] pumps a FRESH app (give it a new key each time). [layout] returns sizes, gaps,
/// scale, positions; [state] returns user state and settings; [fits] returns problems.
Future<ScreenSwitchResult> screenSwitchSweep(
  WidgetTester t, {
  required Map<String, SwitchView> views,
  required Future<void> Function(WidgetTester t) pumpApp,
  required Map<String, Object?> Function(WidgetTester t) layout,
  Map<String, Object?> Function(WidgetTester t)? state,
  List<String> Function(WidgetTester t, SwitchView v)? fits,
  Future<void> Function(WidgetTester t)? midUse,
  List<List<String>>? sequences,
  List<double> textScales = const [1.0],
  Duration settle = const Duration(seconds: 1),
}) async {
  final r = ScreenSwitchResult();
  final seqs = sequences ?? duoSequences(views.keys.toList());
  Map<String, Object?> st() => state == null ? const {} : state(t);
  final phases = midUse == null ? ['fresh'] : ['fresh', 'mid'];
  for (final ts in textScales) {
    final base = <String, Map<String, Object?>>{};
    for (final phase in phases) {
      Future<Map<String, Object?>> fresh(String vn) async {
        final k = '$phase|$vn';
        if (base.containsKey(k)) return base[k]!;
        applyView(t, views[vn]!, textScale: ts);
        await pumpApp(t);
        await t.pump(settle);
        if (phase == 'mid') {
          await midUse!(t);
          await t.pump(settle);
        }
        return base[k] = layout(t);
      }

      for (final seq in seqs) {
        for (final vn in seq) {
          await fresh(vn);
        }
        applyView(t, views[seq.first]!, textScale: ts);
        await pumpApp(t);
        await t.pump(settle);
        if (phase == 'mid') {
          final s0 = _j(st());
          await midUse!(t);
          await t.pump(settle);
          if (state != null && _j(st()) == s0) r.failures.add('$phase ${seq.join('>')}: midUse did not change the state');
        }
        var before = st();
        for (var i = 1; i < seq.length; i++) {
          final v = views[seq[i]]!;
          applyView(t, v, textScale: ts);
          await t.pump();
          await t.pump(settle);
          final where = 'text ${ts}x $phase ${seq.join('>')} step $i (${seq[i - 1]} -> ${seq[i]})';
          final p = <String>[];
          final ex = t.takeException();
          if (ex != null) p.add('exception/overflow: $ex');
          p.addAll(_diff(layout(t), base['$phase|${seq[i]}']!, 'layout'));
          final now = st();
          p.addAll(_diff(now, before, 'state lost'));
          if (fits != null) p.addAll(fits(t, v).map((x) => 'fit $x'));
          r.checks++;
          r.perView[seq[i]] = (r.perView[seq[i]] ?? 0) + 1;
          if (p.isNotEmpty) r.failures.add('$where: ${p.take(6).join('; ')}');
          before = now;
        }
      }
    }
  }
  for (final vn in views.keys) {
    if ((r.perView[vn] ?? 0) == 0) r.failures.add('BLOCKED: no switch into view $vn was checked');
  }
  return r;
}
