"""
Single source of truth for which currency codepoints this platform ships glyphs
for, and which it trusts the device to already have.

Why this file exists
--------------------
`countries.currency_symbol` is free-form data (varchar(8)). Every time someone
adds a country, they can introduce a codepoint that the visitor's device has no
glyph for — which renders as a tofu box, on a price, on a storefront. That is a
data problem masquerading as a CSS problem, so it is solved with a data contract
plus a build-time check (see check_coverage.py), not with per-component CSS.

Two buckets:

SAFE      Codepoints present in essentially every system font shipped in the
          last 15 years. We do NOT ship these — overriding them would replace a
          well-matched Poppins/Tajawal glyph with a mismatched Noto one.

SHIPPED   Codepoints at real risk of being missing. We self-host these, scoped
          by unicode-range so they are only ever consulted for these characters
          and only downloaded when a page actually contains one.

Anything in neither bucket fails the coverage check. That is deliberate: an
unknown currency symbol must be an explicit decision, not a silent tofu.
"""

# ── Bucket 1: trusted to exist everywhere; never shipped, never overridden ──
SAFE = {
    0x0024: "DOLLAR SIGN",
    0x00A2: "CENT SIGN",
    0x00A3: "POUND SIGN",
    0x00A4: "CURRENCY SIGN",
    0x00A5: "YEN SIGN",
    0x20AC: "EURO SIGN",
}

# Arabic-script currency abbreviations (KWD "د.ك", AED "د.إ", OMR "ر.ع.", …) are
# ordinary Arabic letters plus full stops, not special currency codepoints.
# Every mobile OS ships an Arabic font, and on our Arabic locale Tajawal covers
# them outright. Treated as safe; see ARABIC_LETTER_RANGE in check_coverage.py.

# ── Bucket 2: self-hosted, scoped by unicode-range ──────────────────────────
# value = (human name, source key from SOURCES in build.py)
SHIPPED = {
    0x20C1: ("SAUDI RIYAL SIGN (Unicode 17.0, 2025)", "sar"),
    0xFDFC: ("RIAL SIGN", "arabic"),
    0x060B: ("AFGHANI SIGN", "arabic"),
    0x20BD: ("RUBLE SIGN (Unicode 6.2, 2012)", "latin"),
    0x20BA: ("TURKISH LIRA SIGN (Unicode 6.2, 2012)", "latin"),
    0x20B9: ("INDIAN RUPEE SIGN (Unicode 6.0, 2010)", "latin"),
    0x20B8: ("TENGE SIGN (Unicode 6.2, 2012)", "latin"),
    0x20BE: ("LARI SIGN (Unicode 7.0, 2014)", "latin"),
    0x20BF: ("BITCOIN SIGN (Unicode 10.0, 2017)", "latin"),
    0x20C0: ("SOM SIGN (Unicode 16.0, 2024)", "latin"),
}


def css_unicode_range(codepoints) -> str:
    """Render a sorted codepoint iterable as a CSS unicode-range value."""
    return ", ".join(f"U+{c:04X}" for c in sorted(codepoints))


def shipped_by_source(source: str):
    """All codepoints that a given source font is responsible for."""
    return sorted(c for c, (_, src) in SHIPPED.items() if src == source)
