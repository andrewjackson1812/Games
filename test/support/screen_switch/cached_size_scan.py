#!/usr/bin/env python3
"""screen_switch scanner: ban layout sizes computed once and cached (shared, any app).

Tim's rule, Nov 23, 2026 09:59 EST (app-auto-checks step 12). Master copy:
/home/box/shared/app_checks/screen_switch/cached_size_scan.py; apps vendor a byte-identical copy.

Usage: cached_size_scan.py <app root> [--dart DIR ...] [--web DIR ...]   (default lib/ and assets/)
       cached_size_scan.py --self-test
Exit 0 = clean, 1 = findings (each line says what is wrong and what to do instead).
Silence one line only with a reason:   // screen_switch:allow <why>   (or /* ... */ in web code)

Dart rules (lib/**.dart):
  D1 size read in initState (MediaQuery/View/PlatformDispatcher/physicalSize/constraints): runs once,
     so the value never follows a fold, unfold or rotation. Read it in build()/LayoutBuilder.
  D2 late final field holding a size (MediaQuery/View/physicalSize/constraints/getSize): frozen forever.
  D3 ??= from a size source: keeps the FIRST layout's size.
  D4 'if (x == null) x = <size>' once-guard: same as D3.
Web rules (assets/**.html|.js, outside the  screen_switch:helper begin/end  block):
  W1 raw addEventListener('resize'): WKWebView can skip it or send it before the final size.
     Use window.onViewChange(fn, element) from the screen_switch helper.
  W2 window.innerWidth/innerHeight: can be stale in WKWebView and disagree with CSS. Use
     window.viewSize(), an element's clientWidth/Height, or matchMedia.
  W3 ||= / ??= from a size read (clientWidth, innerWidth, getBoundingClientRect, offsetWidth...).
"""
import os
import re
import sys

SIZE_SRC = r'(MediaQuery\.|View\.of|PlatformDispatcher|physicalSize|\bconstraints\.|\.getSize\(|\bsizeOf\(|\.size\b)'
ALLOW = re.compile(r'screen_switch:allow\s+\S')


def _block(src, start):
    """Return the text of the {...} block that starts at the first '{' at or after start."""
    i = src.find('{', start)
    if i < 0:
        return ''
    depth = 0
    for j in range(i, len(src)):
        c = src[j]
        if c == '{':
            depth += 1
        elif c == '}':
            depth -= 1
            if depth == 0:
                return src[i:j + 1]
    return src[i:]


def _line(src, pos):
    return src.count('\n', 0, pos) + 1


def scan_dart(path, src):
    out = []
    lines = src.split('\n')

    def add(rule, pos, msg):
        ln = _line(src, pos)
        if ALLOW.search(lines[ln - 1]):
            return
        out.append(f'{path}:{ln}: {rule} {msg}')

    for m in re.finditer(r'void\s+initState\s*\(\s*\)', src):
        body = _block(src, m.end())
        base = src.find(body, m.end())
        for s in re.finditer(SIZE_SRC, body):
            add('D1', base + s.start(), f"size read in initState ('{s.group(0)}'): it runs once, so the size never follows a "
                'fold/unfold/rotation. Read it in build() or a LayoutBuilder.')
    for m in re.finditer(r'\blate\s+final\b[^;{]*;', src):
        decl = m.group(0)
        name = re.search(r'(\w+)\s*(=|;)', decl)
        n = name.group(1) if name else ''
        if re.search(SIZE_SRC, decl) or (re.search(r'(?i)(size|width|height|scale|cardw|cardh|gap)$', n) and
                                         re.search(rf'\b{re.escape(n)}\s*=\s*[^=;][^;]*{SIZE_SRC}', src)):
            add('D2', m.start(), f"late final '{n}' holds a size: it is frozen at the first value. Compute it from the current "
                'constraints/MediaQuery on every build.')
    for m in re.finditer(rf'\?\?=\s*[^;]*{SIZE_SRC}', src):
        add('D3', m.start(), "'??=' from a size source keeps the FIRST layout's size. Assign from the current size every layout.")
    for m in re.finditer(rf'if\s*\(\s*(\w+)\s*==\s*null\s*\)\s*\{{?\s*\1\s*=\s*[^;]*{SIZE_SRC}', src):
        add('D4', m.start(), f"'if ({m.group(1)} == null) {m.group(1)} = <size>' caches the first size. Use the current size.")
    return out


def scan_web(path, src):
    out = []
    lines = src.split('\n')
    helper = [(a.start(), (src.find('screen_switch:helper end', a.end()) + 1) or len(src))
              for a in re.finditer(r'screen_switch:helper begin', src)]

    def inside(pos):
        return any(a <= pos <= b for a, b in helper)

    def add(rule, pos, msg):
        if inside(pos):
            return
        ln = _line(src, pos)
        if ALLOW.search(lines[ln - 1]):
            return
        out.append(f'{path}:{ln}: {rule} {msg}')

    for m in re.finditer(r'''addEventListener\(\s*['"]resize['"]''', src):
        if src[max(0, m.start() - 15):m.start()].rstrip().endswith('visualViewport.'):
            add('W1', m.start(), "visualViewport resize listener outside the helper: register with window.onViewChange(fn, el).")
        else:
            add('W1', m.start(), "raw addEventListener('resize'): WKWebView can skip it or fire it before the final size, so "
                'the layout stays stale. Register with window.onViewChange(fn, element) (screen_switch helper).')
    for m in re.finditer(r'\bwindow\.inner(Width|Height)\b|(?<![\w.])inner(Width|Height)\b', src):
        add('W2', m.start(), f"'{m.group(0)}' can be stale in WKWebView and disagree with CSS. Use window.viewSize(), the "
            "element's clientWidth/clientHeight, or matchMedia.")
    for m in re.finditer(r'(\|\||\?\?)=\s*[^;\n]*(clientWidth|clientHeight|innerWidth|innerHeight|offsetWidth|offsetHeight|getBoundingClientRect)', src):
        add('W3', m.start(), f"'{m.group(1)}=' from a size read caches the first size. Measure on every layout.")
    return out


def scan(root, dart_dirs=('lib',), web_dirs=('assets',)):
    found, files = [], 0
    for d in dart_dirs:
        for dp, _, fs in os.walk(os.path.join(root, d)):
            for f in fs:
                if f.endswith('.dart'):
                    p = os.path.join(dp, f)
                    files += 1
                    found += scan_dart(os.path.relpath(p, root), open(p, encoding='utf-8').read())
    for d in web_dirs:
        for dp, _, fs in os.walk(os.path.join(root, d)):
            for f in fs:
                if f.endswith(('.html', '.htm', '.js')):
                    p = os.path.join(dp, f)
                    files += 1
                    found += scan_web(os.path.relpath(p, root), open(p, encoding='utf-8', errors='replace').read())
    return found, files


RED_DART = {
    'D1': "class _S extends State<W> { double w = 0; @override void initState() { super.initState(); w = MediaQuery.sizeOf(context).width; } }",
    'D2': "class _S extends State<W> { late final double cardWidth = MediaQuery.of(context).size.width / 7; }",
    'D3': "class _S extends State<W> { double? _w; Widget build(BuildContext c) { _w ??= MediaQuery.sizeOf(c).width; return SizedBox(width: _w); } }",
    'D4': "class _S { Size? _s; void layout(BoxConstraints constraints) { if (_s == null) _s = constraints.biggest; } }",
}
GREEN_DART = ("class _S extends State<W> { Size? _told; @override void initState() { super.initState(); load(); }\n"
              "Widget build(BuildContext c) => LayoutBuilder(builder: (c, k) { final w = k.maxWidth / 7; if (k.biggest == _told) {} _told = k.biggest; return SizedBox(width: w); }); }\n"
              "double ok() => 1; // screen_switch:allow read once on purpose for a test\n")
RED_WEB = {
    'W1': "<script>window.addEventListener('resize', () => render());</script>",
    'W2': "<script>function narrow() { return window.innerWidth < 700; }</script>",
    'W3': "<script>let W; function f(t) { W ||= t.clientWidth; }</script>",
}
GREEN_WEB = ("<script>/* screen_switch:helper begin */ window.addEventListener('resize', s); const w = window.innerWidth; "
             "/* screen_switch:helper end */\nwindow.onViewChange(() => render(), table); const W = table.clientWidth;</script>")


def self_test():
    ok = True
    for rule, src in RED_DART.items():
        f = scan_dart('red.dart', src)
        good = any(f' {rule} ' in x for x in f)
        print(('RED ok ' if good else 'RED MISSED ') + rule + ': ' + (f[0] if f else 'no finding'))
        ok &= good
    for rule, src in RED_WEB.items():
        f = scan_web('red.html', src)
        good = any(f' {rule} ' in x for x in f)
        print(('RED ok ' if good else 'RED MISSED ') + rule + ': ' + (f[0] if f else 'no finding'))
        ok &= good
    g = scan_dart('green.dart', GREEN_DART) + scan_web('green.html', GREEN_WEB)
    print('GREEN ok (no findings)' if not g else 'GREEN WRONG: ' + '; '.join(g))
    ok &= not g
    print('SELF-TEST ' + ('PASS' if ok else 'FAIL'))
    return ok


def main(argv):
    if '--self-test' in argv:
        return 0 if self_test() else 1
    if not argv:
        print(__doc__)
        return 2
    root = argv[0]
    dart = [argv[i + 1] for i, a in enumerate(argv) if a == '--dart'] or ['lib']
    web = [argv[i + 1] for i, a in enumerate(argv) if a == '--web'] or ['assets']
    found, files = scan(root, dart, web)
    for f in found:
        print('FINDING ' + f)
    print(f'CACHED_SIZE_SCAN: {files} files, {len(found)} findings -> ' + ('PASS' if not found else 'FAIL'))
    return 0 if not found else 1


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
