"use client";

import { useEffect, useState } from "react";

/**
 * Mirrors scripts/currency-font/glyphs.py. Kept as a literal rather than
 * imported so this page stays a pure client component with no build coupling —
 * if the two drift, check_coverage.py is the authority.
 */
type Row = { cp: number; name: string; bucket: "safe" | "shipped" | "unshipped" };

const ROWS: Row[] = [
  { cp: 0x20c1, name: "SAUDI RIYAL — Unicode 17.0 (2025)", bucket: "unshipped" },
  { cp: 0xfdfc, name: "RIAL SIGN", bucket: "shipped" },
  { cp: 0x060b, name: "AFGHANI SIGN", bucket: "shipped" },
  { cp: 0x20c0, name: "SOM — Unicode 16.0 (2024)", bucket: "shipped" },
  { cp: 0x20bf, name: "BITCOIN — Unicode 10.0 (2017)", bucket: "shipped" },
  { cp: 0x20be, name: "LARI — Unicode 7.0 (2014)", bucket: "shipped" },
  { cp: 0x20bd, name: "RUBLE — Unicode 6.2 (2012)", bucket: "shipped" },
  { cp: 0x20ba, name: "TURKISH LIRA — Unicode 6.2 (2012)", bucket: "shipped" },
  { cp: 0x20b9, name: "INDIAN RUPEE — Unicode 6.0 (2010)", bucket: "shipped" },
  { cp: 0x0e3f, name: "THAI BAHT — not shipped, no Thai source font", bucket: "unshipped" },
  { cp: 0x20ac, name: "EURO", bucket: "safe" },
  { cp: 0x0024, name: "DOLLAR", bucket: "safe" },
];

/**
 * Two codepoints in unassigned planes. No font on earth has these, so their
 * rendered width IS this device's tofu width — the reference we compare against.
 */
const TOFU_REFS = [0xfffd0, 0xfffd1];

type Verdict = "renders" | "tofu" | "?";

function measure(ctx: CanvasRenderingContext2D, text: string, font: string) {
  ctx.font = font;
  return ctx.measureText(text).width;
}

export function CurrencyGlyphProbe() {
  const [results, setResults] = useState<
    { row: Row; verdict: Verdict; width: number; tofuWidth: number }[]
  >([]);
  const [stack, setStack] = useState("");

  useEffect(() => {
    let cancelled = false;

    async function run() {
      // Force the scoped repair faces to fetch. unicode-range means they are not
      // downloaded until something on the page needs them, and a hidden tab may
      // never trigger that on its own.
      await Promise.allSettled(
        ROWS.map((r) =>
          document.fonts.load(`64px "currencyLatin"`, String.fromCodePoint(r.cp)),
        ).concat(
          ROWS.map((r) =>
            document.fonts.load(`64px "currencyArabic"`, String.fromCodePoint(r.cp)),
          ),
        ),
      );
      await document.fonts.ready;
      if (cancelled) return;

      const canvas = document.createElement("canvas");
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      const family = getComputedStyle(document.body).fontFamily;
      const font = `64px ${family}`;
      setStack(family);

      const tofuWidths = TOFU_REFS.map((cp) =>
        measure(ctx, String.fromCodePoint(cp), font),
      );
      // If the two references disagree the heuristic is unreliable on this
      // engine; say so rather than print a confident wrong answer.
      const stable = Math.abs(tofuWidths[0] - tofuWidths[1]) < 0.5;
      const tofuWidth = tofuWidths[0];

      setResults(
        ROWS.map((row) => {
          const w = measure(ctx, String.fromCodePoint(row.cp), font);
          const verdict: Verdict = !stable
            ? "?"
            : Math.abs(w - tofuWidth) < 0.5
              ? "tofu"
              : "renders";
          return { row, verdict, width: w, tofuWidth };
        }),
      );
    }

    void run();
    return () => {
      cancelled = true;
    };
  }, []);

  const broken = results.filter((r) => r.verdict === "tofu");

  return (
    <main style={{ padding: "24px 16px", maxWidth: 860, margin: "0 auto" }}>
      <h1 style={{ fontSize: 22, fontWeight: 700, marginBottom: 4 }}>
        Currency glyph probe
      </h1>
      <p style={{ opacity: 0.7, fontSize: 14, marginBottom: 20 }}>
        Open this on the device you are worried about. A box in the big column is
        the bug your customer sees.
      </p>

      <div
        style={{
          padding: "10px 14px",
          borderRadius: 10,
          marginBottom: 20,
          fontSize: 14,
          background: broken.length ? "rgba(239,68,68,.12)" : "rgba(22,163,74,.12)",
        }}
      >
        {results.length === 0
          ? "measuring…"
          : broken.length === 0
            ? "This device can draw every currency symbol above."
            : `${broken.length} symbol(s) render as tofu on this device: ` +
              broken.map((b) => `U+${b.row.cp.toString(16).toUpperCase()}`).join(", ")}
      </div>

      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}>
        <thead>
          <tr style={{ textAlign: "left", opacity: 0.6 }}>
            <th style={{ padding: "6px 4px" }}>Glyph</th>
            <th style={{ padding: "6px 4px" }}>Codepoint</th>
            <th style={{ padding: "6px 4px" }}>On this device</th>
            <th style={{ padding: "6px 4px" }}>Expected</th>
          </tr>
        </thead>
        <tbody>
          {results.map(({ row, verdict, width, tofuWidth }) => (
            <tr key={row.cp} style={{ borderTop: "1px solid rgba(128,128,128,.25)" }}>
              <td style={{ padding: "10px 4px", fontSize: 40, lineHeight: 1.1 }}>
                {String.fromCodePoint(row.cp)}
              </td>
              <td style={{ padding: "10px 4px", fontFamily: "monospace" }}>
                U+{row.cp.toString(16).toUpperCase().padStart(4, "0")}
                <div style={{ opacity: 0.6, fontSize: 12, fontFamily: "inherit" }}>
                  {row.name}
                </div>
              </td>
              <td style={{ padding: "10px 4px", fontWeight: 600 }}>
                {verdict === "renders" && <span style={{ color: "#16a34a" }}>renders</span>}
                {verdict === "tofu" && <span style={{ color: "#ef4444" }}>TOFU BOX</span>}
                {verdict === "?" && <span style={{ opacity: 0.6 }}>inconclusive</span>}
                <div style={{ opacity: 0.55, fontSize: 11, fontWeight: 400 }}>
                  {width.toFixed(1)}px vs tofu {tofuWidth.toFixed(1)}px
                </div>
              </td>
              <td style={{ padding: "10px 4px", opacity: 0.75 }}>
                {row.bucket === "safe" && "system font"}
                {row.bucket === "shipped" && "our webfont"}
                {row.bucket === "unshipped" && "nothing — known gap"}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <p style={{ marginTop: 22, fontSize: 13, opacity: 0.65, lineHeight: 1.6 }}>
        The width heuristic compares each glyph against two unassigned codepoints
        that no font contains. To confirm <em>which</em> font won, use DevTools →
        Elements → Computed → <strong>Rendered Fonts</strong> (works over
        remote-debugging on a real phone too). Active stack:
        <br />
        <code style={{ fontSize: 11, opacity: 0.8 }}>{stack}</code>
      </p>
    </main>
  );
}
