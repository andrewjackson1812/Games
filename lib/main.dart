import 'dart:async';
import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:webview_flutter/webview_flutter.dart';

// White status icons on the dark navy page (v1.2.11). iOS reads only
// statusBarBrightness (dark = white glyphs, incl. the iPhone Duo side column);
// Android reads statusBarIconBrightness. Test: test/status_bar_style_test.dart.
const kGamesOverlayStyle = SystemUiOverlayStyle(
  statusBarColor: Color(0xFF0A0F1C),
  systemNavigationBarColor: Color(0xFF0A0F1C),
  statusBarIconBrightness: Brightness.light,
  statusBarBrightness: Brightness.dark,
);

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  SystemChrome.setSystemUIOverlayStyle(kGamesOverlayStyle);
  runApp(const MinesweeperApp());
}

class MinesweeperApp extends StatelessWidget {
  const MinesweeperApp({super.key});
  @override
  Widget build(BuildContext context) => const MaterialApp(
        title: 'Games',
        debugShowCheckedModeBanner: false,
        home: GamePage(),
      );
}

class GamePage extends StatefulWidget {
  const GamePage({super.key});
  @override
  State<GamePage> createState() => _GamePageState();
}

class _GamePageState extends State<GamePage> with WidgetsBindingObserver {
  late final WebViewController _c;
  // v1.2.16 (Tim t5916u, Nov 23, 2026): the page re-lays out from its own size, and the shell also
  // tells it the WebView's current logical size every time that size changes (fold/unfold, rotate),
  // plus twice more while WKWebView settles and when the app comes back. _told only avoids
  // repeating the same message; it is never used for layout (screen_switch, app-auto-checks 12).
  // v1.2.18+29 (Tim t6408u, Nov 27, 2026): also reset the WebView scroll offset after a size
  // change so a leftover landscape width cannot stay scrolled or offset in portrait.
  Size? _told;
  final List<Timer> _relayoutTimers = [];

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _c = WebViewController()
      ..setJavaScriptMode(JavaScriptMode.unrestricted)
      ..setBackgroundColor(const Color(0xFF0A0F1C))
      ..addJavaScriptChannel('Haptics', onMessageReceived: (m) {
        try {
          final p = jsonDecode(m.message);
          if (p is List) {
            HapticFeedback.heavyImpact();
          } else if (p is num && p >= 25) {
            HapticFeedback.mediumImpact();
          } else {
            HapticFeedback.lightImpact();
          }
        } catch (_) {
          HapticFeedback.selectionClick();
        }
      })
      ..loadFlutterAsset('assets/web/index.html');
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    for (final t in _relayoutTimers) {
      t.cancel();
    }
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    final s = _told;
    if (state == AppLifecycleState.resumed && s != null) _tellPage(s);
  }

  /// JavaScript the shell sends so the page lays out again at [s] (tests read this).
  static String relayoutScript(Size s) =>
      'window.__relayout && window.__relayout(${s.width.toStringAsFixed(1)}, ${s.height.toStringAsFixed(1)})';

  void _sizeSeen(Size s) {
    if (s == _told || s.isEmpty) return;
    _told = s;
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) _tellPage(s);
    });
  }

  void _tellPage(Size s) {
    for (final t in _relayoutTimers) {
      t.cancel();
    }
    _relayoutTimers.clear();
    void send() {
      if (!mounted || _told != s) return;
      try {
        _c.runJavaScript(relayoutScript(s)).catchError((_) {});
        // WKWebView can keep a leftover contentOffset after rotation.
        _c.scrollTo(0, 0).catchError((_) {});
      } catch (_) {
        // page not loaded yet or no WebView: the page lays itself out on load anyway
      }
    }

    send();
    for (final ms in const [250, 700]) {
      _relayoutTimers.add(Timer(Duration(milliseconds: ms), send));
    }
  }

  // MaterialApp (no theme) sends dark icons on every build; this region is
  // applied after it each frame, so the light style is the one iOS keeps.
  @override
  Widget build(BuildContext context) => AnnotatedRegion<SystemUiOverlayStyle>(
        value: kGamesOverlayStyle,
        child: Scaffold(
          backgroundColor: const Color(0xFF0A0F1C),
          body: SafeArea(
            child: LayoutBuilder(builder: (context, c) {
              _sizeSeen(c.biggest);
              return WebViewWidget(controller: _c);
            }),
          ),
        ),
      );
}
