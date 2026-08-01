"""
Build the self-hosted currency-glyph webfonts.

    python scripts/currency-font/build.py --sources <dir> --out src/app/fonts

One .woff2 is emitted per source key rather than one merged file. That is
deliberate: each face carries its own unicode-range, so a Saudi page downloads
only the ~1 KB SAR face and never the others, and a source font can be swapped
without rebuilding the rest.

Remapping
---------
Most "Saudi Riyal" fonts in circulation were cut BEFORE U+20C1 existed and map
the glyph to a Latin letter or a Private Use codepoint. Passing

    --remap sar:0xE900=0x20C1

rewrites the cmap so the glyph answers to the real codepoint. Without this the
@font-face unicode-range matches nothing and you still get tofu — which is the
single most likely way this whole fix silently fails.
"""

from __future__ import annotations

import argparse
import pathlib
import sys

from fontTools.subset import Subsetter, Options
from fontTools.ttLib import TTFont

sys.path.insert(0, str(pathlib.Path(__file__).parent))
from glyphs import SHIPPED, shipped_by_source, css_unicode_range  # noqa: E402

# source key -> candidate filenames, first match wins
SOURCES = {
    "latin": ["NotoSans-Regular.ttf", "NotoSans-Regular.otf"],
    "arabic": ["NotoSansArabic-Regular.ttf", "NotoSansArabic-Regular.otf"],
    "sar": ["saudi_riyal.woff2", "saudi-riyal.woff2", "SaudiRiyal.ttf", "saudi_riyal.ttf"],
}


def parse_remap(items: list[str]) -> dict[str, dict[int, int]]:
    out: dict[str, dict[int, int]] = {}
    for item in items:
        key, _, pair = item.partition(":")
        src, _, dst = pair.partition("=")
        out.setdefault(key, {})[int(src, 0)] = int(dst, 0)
    return out


def apply_remap(font: TTFont, mapping: dict[int, int]) -> None:
    """Point `dst` at whatever glyph `src` currently resolves to."""
    best = font.getBestCmap()
    for src, dst in mapping.items():
        if src not in best:
            raise SystemExit(
                f"  remap source U+{src:04X} is not in this font's cmap; "
                f"available: {', '.join(f'U+{c:04X}' for c in sorted(best)[:24])}"
            )
        glyph = best[src]
        for table in font["cmap"].tables:
            if table.isUnicode():
                table.cmap[dst] = glyph


def build_one(src_path: pathlib.Path, codepoints: list[int], out: pathlib.Path,
              remap: dict[int, int]) -> tuple[int, list[int]]:
    font = TTFont(src_path, fontNumber=0)
    if remap:
        apply_remap(font, remap)

    have = [c for c in codepoints if c in font.getBestCmap()]
    missing = [c for c in codepoints if c not in font.getBestCmap()]
    if not have:
        raise SystemExit(f"  {src_path.name} covers none of its assigned codepoints")

    opts = Options()
    opts.flavor = "woff2"
    # Keep the font renderable but strip everything a currency glyph never needs.
    opts.desubroutinize = True
    opts.drop_tables += ["DSIG"]
    opts.notdef_outline = False
    opts.recalc_bounds = True

    sub = Subsetter(options=opts)
    sub.populate(unicodes=have)
    sub.subset(font)
    font.flavor = "woff2"
    out.parent.mkdir(parents=True, exist_ok=True)
    font.save(out)
    return out.stat().st_size, missing


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--sources", required=True, type=pathlib.Path)
    ap.add_argument("--out", required=True, type=pathlib.Path)
    ap.add_argument("--remap", action="append", default=[])
    args = ap.parse_args()

    remaps = parse_remap(args.remap)
    built, skipped = [], []

    for key in SOURCES:
        codepoints = shipped_by_source(key)
        if not codepoints:
            continue
        src = next((args.sources / n for n in SOURCES[key] if (args.sources / n).exists()), None)
        if src is None:
            skipped.append((key, codepoints))
            print(f"SKIP  {key:7} no source font in {args.sources} "
                  f"(looked for: {', '.join(SOURCES[key])})")
            continue

        out = args.out / f"currency-{key}.woff2"
        size, missing = build_one(src, codepoints, out, remaps.get(key, {}))
        built.append(key)
        print(f"OK    {key:7} {out.name:26} {size:>6} B  "
              f"range: {css_unicode_range(c for c in codepoints if c not in missing)}")
        if missing:
            print(f"      {'':7} NOT COVERED by {src.name}: {css_unicode_range(missing)}")

    if skipped:
        print("\nUnbuilt sources leave these codepoints with no shipped glyph:")
        for key, cps in skipped:
            for c in cps:
                print(f"  U+{c:04X}  {SHIPPED[c][0]}   (source '{key}')")
        print("\nRun check_coverage.py to see whether that breaks any live currency.")

    return 0 if built else 1


if __name__ == "__main__":
    raise SystemExit(main())
