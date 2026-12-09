// Expected-red control for screen_switch: the Games 1.2.15 shell (lib/main.dart at 1.2.15+25,
// zip 2ee32efd…1381) never told the page its new size after a fold/unfold or rotation.
import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:webview_flutter/webview_flutter.dart';

class OldGamePage extends StatefulWidget {
  const OldGamePage({super.key});
  @override
  State<OldGamePage> createState() => _OldGamePageState();
}

class _OldGamePageState extends State<OldGamePage> {
  late final WebViewController _c;

  @override
  void initState() {
    super.initState();
    _c = WebViewController()
      ..setJavaScriptMode(JavaScriptMode.unrestricted)
      ..setBackgroundColor(const Color(0xFF0A0F1C))
      ..addJavaScriptChannel('Haptics', onMessageReceived: (m) {
        try {
          jsonDecode(m.message);
        } catch (_) {
          HapticFeedback.selectionClick();
        }
      })
      ..loadFlutterAsset('assets/web/index.html');
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        backgroundColor: const Color(0xFF0A0F1C),
        body: SafeArea(child: WebViewWidget(controller: _c)),
      );
}
