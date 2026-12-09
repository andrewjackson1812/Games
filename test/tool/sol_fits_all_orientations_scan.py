#!/usr/bin/env python3
"""fits_all_orientations source scanner (Games 1.2.18, app-auto-checks rule 13).

Bans:
  W1  width-only Solitaire card sizing with no short-landscape height fit
  G1  a 700 px wide-landscape gate with no defined short-landscape path
  T1  short-landscape CSS that drops tab or toolbar min-height below 44 pt

GREEN: this tree's assets/web/index.html.
RED:  test/fixtures/index_1.2.17.html (the shipped 1.2.17 page).
Usage: python3 test/tool/sol_fits_all_orientations_scan.py [html-or-tree]
Exit 0 if clean, 1 if findings.
"""
from __future__ import annotations

import re
import sys
from pathlib import Path


def find_html(arg: Path) -> Path:
    if arg.is_file():
        return arg
    cand = arg / 'assets/web/index.html'
    if cand.is_file():
        return cand
    raise SystemExit(f'no index.html under {arg}')


def has_short_path(html: str) -> bool:
    return (
        'function applyShortTableauFit' in html
        and 'solShort' in html
        and 'function worstFitsCurrent' in html
        and 'function isLandscapeView' in html
        and re.search(r'if\s*\(\s*!worstFitsCurrent\(\)\s*\)\s*fans\s*=\s*applyShortTableauFit\(\)', html)
        is not None
    )


def has_700_gate(html: str) -> bool:
    return (
        "WIDE_Q = '(orientation: landscape) and (min-width: 700px)'" in html
        or '@media (orientation: landscape) and (min-width: 700px)' in html
    )


def width_only_card_size(html: str) -> bool:
    # Solitaire layout() sizes height from width only (ch from cw * 1.4).
    return bool(re.search(r'ch\s*=\s*Math\.round\(\s*cw\s*\*\s*1\.4\s*\)', html))


def short_css_min_heights(html: str) -> list[tuple[str, int]]:
    """Return (selector, min-height) for solShort rules that set min-height."""
    found: list[tuple[str, int]] = []
    # body.solShort #tabs button{...min-height:Npx...} and #solView.solShort .solBtns button{...}
    for sel, pat in (
        ('tabs button', r'body\.solShort\s+#tabs\s+button\s*\{([^}]*)\}'),
        ('solBtns button', r'#solView\.solShort\s+\.solBtns\s+button\s*\{([^}]*)\}'),
    ):
        for m in re.finditer(pat, html, re.S):
            mm = re.search(r'min-height\s*:\s*(\d+)px', m.group(1))
            if mm:
                found.append((sel, int(mm.group(1))))
    return found


def scan(html: str, label: str) -> list[str]:
    findings: list[str] = []
    short = has_short_path(html)
    if width_only_card_size(html) and not short:
        findings.append(
            f'W1 {label}: layout sizes card height from width only, and there is no '
            f'short-landscape height-fit path (applyShortTableauFit / solShort / worstFitsCurrent)'
        )
    if has_700_gate(html) and not short:
        findings.append(
            f'G1 {label}: a 700 px wide-landscape gate exists, but short landscape '
            f'(width under 700, or a wide table that still cannot hold 19 cards) has no defined fit path'
        )
    if not short:
        # Already reported via W1/G1 when those apply; if neither pattern matches, still flag.
        if not findings:
            findings.append(f'W1 {label}: no short-landscape height-fit path')
    for sel, h in short_css_min_heights(html):
        if h < 44:
            findings.append(
                f'T1 {label}: short-landscape CSS sets {sel} min-height to {h}px (under 44 pt rule 11)'
            )
    return findings


def main(argv: list[str]) -> int:
    if len(argv) > 1:
        target = Path(argv[1])
    else:
        # default: the Flutter project root (cwd or the folder above test/tool)
        here = Path(__file__).resolve()
        target = here.parents[2]  # source/
    html_path = find_html(target)
    html = html_path.read_text(encoding='utf-8')
    findings = scan(html, str(html_path))
    if findings:
        for f in findings:
            print('FINDING', f)
        print(f'{len(findings)} findings -> FAIL')
        return 1
    print(f'0 findings -> PASS ({html_path})')
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv))
