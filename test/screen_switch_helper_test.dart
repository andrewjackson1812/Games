// Self-test of the shared screen_switch helper (test/support/screen_switch/screen_switch.dart):
// a widget that caches its size once (late final in didChangeDependencies, the Games 1.2.15 bug
// class) must FAIL the sweep (expected RED); the same widget sizing from MediaQuery on every
// build must PASS (GREEN). Also proves a mid-use state change that is lost on a switch is caught.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import 'support/screen_switch/screen_switch.dart';

class CachedBox extends StatefulWidget {
  const CachedBox({super.key});
  @override
  State<CachedBox> createState() => _CachedBoxState();
}

class _CachedBoxState extends State<CachedBox> {
  double? _w; // cached once: the bug the sweep must catch
  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    _w ??= MediaQuery.sizeOf(context).width / 7;
  }

  @override
  Widget build(BuildContext context) => Align(alignment: Alignment.topLeft, child: SizedBox(key: const Key('card'), width: _w, height: 40));
}

class LiveBox extends StatefulWidget {
  const LiveBox({super.key, this.forget = false});
  final bool forget;
  @override
  State<LiveBox> createState() => _LiveBoxState();
}

class _LiveBoxState extends State<LiveBox> {
  int moves = 0;
  @override
  Widget build(BuildContext context) {
    final w = MediaQuery.sizeOf(context).width / 7;
    if (widget.forget && MediaQuery.sizeOf(context).width > 900) moves = 0; // loses state on a switch
    return Align(
        alignment: Alignment.topLeft,
        child: GestureDetector(
            onTap: () => setState(() => moves++),
            child: SizedBox(key: const Key('card'), width: w, height: 40, child: Text('$moves'))));
  }
}

Future<ScreenSwitchResult> run(WidgetTester t, Widget Function() w) {
  addTearDown(t.view.reset);
  addTearDown(t.platformDispatcher.clearTextScaleFactorTestValue);
  return screenSwitchSweep(t,
      views: duoViews,
      pumpApp: (t) async {
        await t.pumpWidget(const SizedBox());
        await t.pumpWidget(MaterialApp(home: w()));
      },
      midUse: (t) async => t.tap(find.byKey(const Key('card'))),
      layout: (t) => {'card': t.getSize(find.byKey(const Key('card'))).toString()},
      state: (t) => {'text': find.byType(Text).evaluate().isEmpty ? '' : (t.widget<Text>(find.byType(Text)).data ?? '')});
}

void main() {
  testWidgets('helper RED: size cached once fails', (t) async {
    final r = await run(t, () => CachedBox(key: UniqueKey()));
    expect(r.failures.where((f) => f.contains('layout card')), isNotEmpty, reason: r.report());
    debugPrint('HELPER RED cached size: ${r.failures.where((f) => f.contains('layout card')).length}/${r.checks} switches failed on card size');
  });
  testWidgets('helper RED: state lost on a switch fails', (t) async {
    final r = await run(t, () => LiveBox(key: UniqueKey(), forget: true));
    expect(r.failures.where((f) => f.contains('state lost')), isNotEmpty, reason: r.report());
    debugPrint('HELPER RED lost state: ${r.failures.where((f) => f.contains('state lost')).length} failed');
  });
  testWidgets('helper GREEN: size from MediaQuery passes', (t) async {
    final r = await run(t, () => LiveBox(key: UniqueKey()));
    expect(r.failures, isEmpty, reason: r.report());
    debugPrint('HELPER GREEN ${r.checks} checks');
  });
}
