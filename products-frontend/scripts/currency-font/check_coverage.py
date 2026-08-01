"""
Fail the build when a live currency symbol has no glyph anywhere.

    mysql -N -B -e "SELECT DISTINCT currency_symbol FROM countries \
                    WHERE currency_symbol IS NOT NULL" catalog \
      | python scripts/currency-font/check_coverage.py --fonts src/app/fonts

Every codepoint in every live `countries.currency_symbol` must be covered by one
of:

  1. SAFE            — present in effectively every system font.
  2. Arabic letters  — د.ك / ر.ع. style abbreviations; every mobile OS ships an
                       Arabic font and Tajawal covers them on our Arabic locale.
  3. A built face    — actually present in the cmap of a shipped .woff2.

Anything else exits non-zero and names the offending country symbol. This is the
whole point of the exercise: the SAR bug was invisible until a customer on an old
Android saw a box on a price. The next currency must fail in CI instead.
"""

from __future__ import annotations

import argparse
import glob
import pathlib
import sys
import unicodedata

from fontTools.ttLib import TTFont

sys.path.insert(0, str(pathlib.Path(__file__).parent))
from glyphs import SAFE, SHIPPED  # noqa: E402

# Arabic + Arabic Supplement/Extended, plus the punctuation used in these
# abbreviations. Deliberately narrow: this is not "any RTL codepoint".
ARABIC_RANGES = ((0x0600, 0x06FF), (0x0750, 0x077F), (0x08A0, 0x08FF))
PUNCTUATION_OK = {0x002E, 0x0020, 0x002F, 0x00A0, 0x200F, 0x061F}


def is_arabic_letter(cp: int) -> bool:
    return any(lo <= cp <= hi for lo, hi in ARABIC_RANGES)


def is_plain_ascii(cp: int) -> bool:
    """A symbol stored as plain text — "SAR", "Riyal", "MAD" — is always safe.

    This is also the documented escape hatch: if a codepoint ever turns out to be
    unrenderable, the fix is to store the ISO code as the symbol, NOT to null the
    column. The row keeps its meaning either way.
    """
    return 0x20 <= cp <= 0x7E


def font_coverage(font_dir: pathlib.Path) -> dict[int, str]:
    """codepoint -> filename, across every built .woff2."""
    cover: dict[int, str] = {}
    for path in sorted(glob.glob(str(font_dir / "currency-*.woff2"))):
        try:
            cmap = TTFont(path, lazy=True).getBestCmap()
        except Exception as exc:  # a corrupt face must not pass silently
            print(f"ERROR unreadable font {path}: {exc}", file=sys.stderr)
            continue
        for cp in cmap:
            cover.setdefault(cp, pathlib.Path(path).name)
    return cover


def describe(cp: int) -> str:
    try:
        return unicodedata.name(chr(cp))
    except ValueError:
        return SHIPPED.get(cp, ("unnamed codepoint", ""))[0]


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--fonts", required=True, type=pathlib.Path)
    ap.add_argument("--symbol", action="append", default=[],
                    help="check this symbol instead of reading stdin")
    args = ap.parse_args()

    symbols = args.symbol or [
        line.strip() for line in sys.stdin.read().splitlines()
        if line.strip() and line.strip().upper() != "NULL"
    ]
    if not symbols:
        print("No symbols supplied — nothing to check.", file=sys.stderr)
        return 0

    cover = font_coverage(args.fonts)
    if cover:
        print(f"Built faces cover: {', '.join(f'U+{c:04X}' for c in sorted(cover))}\n")
    else:
        print(f"WARNING no currency-*.woff2 found in {args.fonts}\n", file=sys.stderr)

    failures = []
    for sym in symbols:
        verdicts = []
        for ch in sym:
            cp = ord(ch)
            if cp in SAFE:
                verdicts.append((cp, "safe", "system font"))
            elif is_plain_ascii(cp):
                verdicts.append((cp, "safe", "ascii text"))
            elif is_arabic_letter(cp) or cp in PUNCTUATION_OK:
                verdicts.append((cp, "safe", "arabic/punctuation"))
            elif cp in cover:
                verdicts.append((cp, "shipped", cover[cp]))
            else:
                verdicts.append((cp, "UNCOVERED", describe(cp)))
                failures.append((sym, cp))
        status = "FAIL" if any(v[1] == "UNCOVERED" for v in verdicts) else "ok  "
        detail = "  ".join(f"U+{cp:04X}({how})" for cp, how, _ in verdicts)
        print(f"{status} {sym!r:12} {detail}")
        for cp, how, why in verdicts:
            if how == "UNCOVERED":
                print(f"       └─ U+{cp:04X} {why}: no shipped glyph and not "
                      f"system-safe — will render as a tofu box")

    if failures:
        print(f"\n{len(failures)} uncovered codepoint(s). Either add a source font "
              f"and rebuild (build.py), or move the codepoint into SAFE in "
              f"glyphs.py with a reason.", file=sys.stderr)
        return 1

    print("\nAll live currency symbols have a glyph.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
