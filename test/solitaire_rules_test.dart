// Independent check of Solitaire (v1.2.3), written in Dart with its own Klondike rules engine (draw 3, unlimited
// passes, Kings to empty columns, cards may come back from foundations, and Tim's flip-each-three redeal), so it
// does not trust the JavaScript solver at all: winning lines found by the JS solver (test fixtures only; the app
// ships no deal list) must replay to a legal win here, and the redeal order is checked card by card.
import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';

int _imul(int a, int b) => (a.toUnsigned(32) * b.toUnsigned(32)).toUnsigned(32);

/// Same seeded shuffle as the game (mulberry32 over the scrambled 32-bit seed).
List<int> shuffledDeck(int seed) {
  var a = (_imul(seed.toUnsigned(32), 2654435761) + 12345).toUnsigned(32);
  double next() {
    a = (a + 0x6D2B79F5).toUnsigned(32);
    var t = a;
    t = _imul(t ^ (t >> 15), t | 1);
    t = (t ^ (t + _imul(t ^ (t >> 7), t | 61)).toUnsigned(32)).toUnsigned(32);
    return ((t ^ (t >> 14)).toUnsigned(32)) / 4294967296.0;
  }

  final deck = List<int>.generate(52, (i) => i);
  for (var i = 51; i > 0; i--) {
    final j = (next() * (i + 1)).floor();
    final x = deck[i];
    deck[i] = deck[j];
    deck[j] = x;
  }
  return deck;
}

class Klondike {
  final down = List.generate(7, (_) => <int>[]);
  final up = List.generate(7, (_) => <int>[]);
  List<int> stock = [];
  List<int> waste = [];
  List<int> grp = []; // sizes of the draws making up the waste, bottom to top
  final found = [0, 0, 0, 0];
  bool flip = true;

  Klondike.deal(int seed, {this.flip = true}) {
    final d = shuffledDeck(seed);
    var k = 0;
    for (var row = 0; row < 7; row++) {
      for (var col = row; col < 7; col++) {
        (row == col ? up[col] : down[col]).add(d[k++]);
      }
    }
    stock = d.sublist(k);
  }

  static int suit(int c) => c ~/ 13;
  static int rank(int c) => c % 13 + 1;
  static bool red(int c) => suit(c) == 1 || suit(c) == 2;
  bool get won => found.reduce((a, b) => a + b) == 52;
  bool canFound(int c) => found[suit(c)] == rank(c) - 1;
  bool canStack(int c, int to) {
    if (up[to].isEmpty) return down[to].isEmpty && rank(c) == 13;
    final t = up[to].last;
    return rank(t) == rank(c) + 1 && red(t) != red(c);
  }

  void _flip(int i) {
    if (up[i].isEmpty && down[i].isNotEmpty) up[i].add(down[i].removeLast());
  }

  /// Applies one encoded move; returns false if it is illegal.
  bool apply(String t, List<int> a) {
    switch (t) {
      case 'd':
        if (stock.isNotEmpty) {
          var n = 0;
          for (var i = 0; i < 3 && stock.isNotEmpty; i++) {
            waste.add(stock.removeLast());
            n++;
          }
          grp.add(n);
        } else if (waste.isNotEmpty) {
          stock = redeal(waste, grp, flip);
          waste = [];
          grp = [];
        } else {
          return false;
        }
        return true;
      case 'wf':
        if (waste.isEmpty || !canFound(waste.last)) return false;
        found[suit(_takeWaste())]++;
        return true;
      case 'wt':
        if (waste.isEmpty || !canStack(waste.last, a[0])) return false;
        up[a[0]].add(_takeWaste());
        return true;
      case 'tf':
        final p = up[a[0]];
        if (p.isEmpty || !canFound(p.last)) return false;
        found[suit(p.removeLast())]++;
        _flip(a[0]);
        return true;
      case 'tt':
        final from = a[0], to = a[1], n = a[2];
        if (from == to || to < 0 || to > 6 || n < 1 || n > up[from].length) return false;
        if (!canStack(up[from][up[from].length - n], to)) return false;
        final run = up[from].sublist(up[from].length - n);
        up[from].removeRange(up[from].length - n, up[from].length);
        up[to].addAll(run);
        _flip(from);
        return true;
      case 'ft':
        final s = a[0], to = a[1];
        if (found[s] == 0 || to < 0 || to > 6) return false;
        final c = s * 13 + found[s] - 1;
        if (!canStack(c, to)) return false;
        up[to].add(c);
        found[s]--;
        return true;
    }
    return false;
  }

  int _takeWaste() {
    final c = waste.removeLast();
    grp[grp.length - 1]--;
    if (grp.last == 0) grp.removeLast();
    return c;
  }

  /// New stock (last = top) when the waste is picked back up. Flip: the cards of each draw come back in reverse
  /// (1,2,3 -> 3,2,1); standard: the waste is turned over as one pile.
  static List<int> redeal(List<int> waste, List<int> grp, bool flip) {
    if (!flip) return waste.reversed.toList();
    final dealOrder = <int>[];
    var i = 0;
    for (final n in grp) {
      dealOrder.addAll(waste.sublist(i, i + n).reversed);
      i += n;
    }
    return dealOrder.reversed.toList();
  }

  /// Replays a certificate string; true only if every move is legal and the game ends won.
  static bool replayWins(int seed, String cert, {bool flip = true}) {
    final g = Klondike.deal(seed, flip: flip);
    var i = 0;
    int d(int k) => int.parse(cert[k]);
    while (i < cert.length) {
      final ch = cert[i];
      final code = ch.codeUnitAt(0);
      bool okk;
      if (ch == 'x') {
        okk = g.apply('d', const []);
        i++;
      } else if (ch == 'y') {
        okk = g.apply('wf', const []);
        i++;
      } else if (code >= 65 && code <= 71) {
        okk = g.apply('wt', [code - 65]);
        i++;
      } else if (code >= 97 && code <= 103) {
        okk = g.apply('tf', [code - 97]);
        i++;
      } else if (ch == 'S') {
        okk = g.apply('ft', [d(i + 1), d(i + 2)]);
        i += 3;
      } else {
        okk = g.apply('tt', [d(i), d(i + 1), int.parse(cert[i + 2], radix: 36)]);
        i += 3;
      }
      if (!okk) return false;
    }
    return g.won;
  }
}

String _html() => File('assets/web/index.html').readAsStringSync();

Map<String, dynamic> _fixtures() => jsonDecode(File('test/fixtures/sol_certs.json').readAsStringSync()) as Map<String, dynamic>;

void main() {
  test('game uses draw-3 Klondike rules and ships no deal list', () {
    expect(_html().contains('const DRAW = 3;'), isTrue);
    expect(_html().contains('SOL_BANK'), isFalse);
  });

  test('deal layout matches the game (7 columns, 24 in stock, 52 unique cards)', () {
    for (final seed in [1, 2, 12345, 4294967295]) {
      final g = Klondike.deal(seed);
      for (var i = 0; i < 7; i++) {
        expect(g.down[i].length, i);
        expect(g.up[i].length, 1);
      }
      expect(g.stock.length, 24);
      final all = [...g.stock, for (var i = 0; i < 7; i++) ...g.down[i], for (var i = 0; i < 7; i++) ...g.up[i]]..sort();
      expect(all, List.generate(52, (i) => i));
    }
  });

  test('flip-each-three redeal order (full and partial draws)', () {
    // deck top A..9 = cards 0..8
    List<int> topFirst(List<int> stock) => stock.reversed.toList();
    expect(topFirst(Klondike.redeal([0, 1, 2, 3, 4, 5, 6, 7, 8], [3, 3, 3], true)), [2, 1, 0, 5, 4, 3, 8, 7, 6]);
    expect(topFirst(Klondike.redeal([0, 1, 3, 4, 5, 6, 7, 8], [2, 3, 3], true)), [1, 0, 5, 4, 3, 8, 7, 6]); // 3 was played
    expect(topFirst(Klondike.redeal([0, 1, 2, 3], [3, 1], true)), [2, 1, 0, 3]); // one card left of a draw
    expect(topFirst(Klondike.redeal([0, 1, 2, 3, 4], [3, 2], true)), [2, 1, 0, 4, 3]); // short last draw
    expect(topFirst(Klondike.redeal([0, 1, 2, 3, 4, 5], [3, 3], false)), [0, 1, 2, 3, 4, 5]); // standard
  });

  test('solver lines replay to a win under independent Dart rules (flip each three)', () {
    final f = (_fixtures()['flip'] as List).cast<List<dynamic>>();
    expect(f.length, greaterThanOrEqualTo(30));
    for (final e in f) {
      expect(Klondike.replayWins(e[0] as int, e[1] as String), isTrue, reason: 'deal ${e[0]}');
    }
  });

  test('standard redeal still replays, and the rules really differ', () {
    final fx = _fixtures();
    for (final e in (fx['std'] as List).cast<List<dynamic>>()) {
      expect(Klondike.replayWins(e[0] as int, e[1] as String, flip: false), isTrue, reason: 'deal ${e[0]}');
    }
    final f = (fx['flip'] as List).cast<List<dynamic>>();
    expect(f.where((e) => !Klondike.replayWins(e[0] as int, e[1] as String, flip: false)).length, greaterThan(0));
  });

  test('Dart verifier rejects broken certificates', () {
    final e = (_fixtures()['flip'] as List).first as List<dynamic>;
    final seed = e[0] as int, cert = e[1] as String;
    expect(Klondike.replayWins(seed, cert.substring(0, cert.length - 1)), isFalse);
    expect(Klondike.replayWins(seed + 1, cert), isFalse);
  });
}
