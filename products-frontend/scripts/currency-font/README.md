# Currency glyph fonts

Prices render `countries.currency_symbol`, which is free-form data. Several
currency signs are recent Unicode additions with thin font support — on a phone
whose system fonts predate them, the symbol renders as a tofu box **on a price**.

This directory builds small self-hosted faces that supply those outlines, scoped
by `unicode-range` so they are consulted for nothing else and downloaded only
when a page actually contains one of the characters.

## Layout

| File | Role |
|---|---|
| `glyphs.py` | The contract: which codepoints are SAFE (trusted to the device) vs SHIPPED (we supply). |
| `build.py` | Subsets source fonts into `src/app/fonts/currency-*.woff2`. |
| `check_coverage.py` | Fails when a live currency symbol has no glyph anywhere. |
| `sources/` | Build inputs. Git-ignored — see below. |

## Build

```bash
npm run currency:build
```

Requires Python with `fonttools` and `brotli`. These are **build-time only** — no
project dependency changes, nothing ships to the client:

```bash
python -m venv .venv && ./.venv/Scripts/pip install fonttools brotli
```

## Source fonts

Not committed (≈850 KB of build inputs). Download into `sources/`:

```bash
B=https://github.com/notofonts/notofonts.github.io/raw/main/fonts
curl -sL -o sources/NotoSans-Regular.ttf       $B/NotoSans/hinted/ttf/NotoSans-Regular.ttf
curl -sL -o sources/NotoSansArabic-Regular.ttf $B/NotoSansArabic/hinted/ttf/NotoSansArabic-Regular.ttf
```

Both are SIL OFL.

### U+20C1 (Saudi Riyal) — source and verification

Verified 2026-08: **no font in the Google Fonts catalog and no Noto build ships
U+20C1.** The Google CSS API advertises `unicode-range: U+20c1` but the kit
request returns HTTP 400 — there is no glyph behind it. Noto Sans stops at
U+20C0 (Som). There is no official SAMA-hosted font download page — a URL for
one was floated during this work and turned out to be a 404; do not trust that
claim if it resurfaces.

The outline actually in use comes from
[emran-alhaddad/Saudi-Riyal-Font](https://github.com/emran-alhaddad/Saudi-Riyal-Font)
(SIL OFL 1.1, attribution required — see `sources/saudi_riyal.ttf` license before
redistributing). Verified before adoption, not assumed:

- cmap maps the glyph **natively to U+20C1** — no `--remap` needed.
- The outline is real: bounds `(50,6)–(1174,1262)` on a 2048-unit em, not an
  empty `.notdef`.
- `document.fonts.load('64px "currencySar"', '⃁')` resolves to `status:
  "loaded"` in a live browser, and the glyph's rendered width differs from a
  known-tofu reference width — it is not silently falling back to a box.

If this source ever needs replacing, **re-run all three checks above** — do
not assume a new candidate is correct because its README says so, and do not
trust a font's claimed Unicode support without checking `getBestCmap()`
yourself. Most riyal fonts in circulation were cut before U+20C1 existed and
map the glyph to a Latin letter or a Private Use codepoint; if so, remap during
the build:

```bash
python scripts/currency-font/build.py --sources scripts/currency-font/sources \
  --out src/app/fonts --remap sar:0xE900=0x20C1
```

Without the remap the `unicode-range` matches nothing and you still get a box —
this is the single most likely way the whole fix silently fails.

## Coverage check

```bash
mysql -N -B -e "SELECT DISTINCT currency_symbol FROM countries \
                WHERE currency_symbol IS NOT NULL" catalog | npm run currency:check
```

Exits non-zero and names the country symbol when a codepoint has no glyph. Run it
in CI. The SAR bug was invisible until a customer saw a box on a price; the next
currency should fail a build instead.

## Adding a country with a new currency

1. Add the symbol to `countries.currency_symbol`.
2. Run the coverage check.
3. If it fails, either add a source font covering the codepoint and extend
   `SHIPPED` in `glyphs.py`, or store the ISO code (`"SAR"`) as the symbol —
   plain ASCII is always safe.

**Do not null the column to work around a missing glyph.** That destroys the
data and only hides the problem for one currency.

## Why the faces sit last in the font stack

Font matching is per-character. Placed *after* Poppins/Tajawal in `--font-sans`,
these faces are reached only for codepoints the primary font lacks, so symbols
Poppins already has (₹, €) keep their properly-matched glyph. Repair, not
override.
