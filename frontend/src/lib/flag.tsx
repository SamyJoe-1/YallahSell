"use client";

import * as React from "react";

/**
 * ISO-3166 alpha-2 country code → flag emoji (e.g. "MA" → "🇲🇦").
 *
 * Each ASCII letter maps to its Regional Indicator Symbol (U+1F1E6..U+1F1FF).
 * Windows has no flag glyphs so this renders as the bare letters there — which
 * is why `CountryFlag` below prefers the SVG asset and only falls back to this.
 * Returns "" for anything that is not two A–Z letters.
 */
export function countryFlagEmoji(code?: string | null): string {
  if (!code) return "";
  const cc = code.trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(cc)) return "";
  const A = 0x1f1e6;
  return String.fromCodePoint(
    A + (cc.charCodeAt(0) - 65),
    A + (cc.charCodeAt(1) - 65),
  );
}

/**
 * A small country flag: the SVG from `/public/flags/{cc}.svg` when one exists,
 * falling back to the emoji (then to nothing) when it does not.
 *
 * SVG-first because it is the only option that actually draws a flag on
 * Windows, where the emoji is just two letters. `onError` swaps in the emoji
 * for any code we do not ship an asset for.
 */
export function CountryFlag({
  code,
  className,
  size = 16,
}: {
  code?: string | null;
  className?: string;
  size?: number;
}) {
  const cc = (code ?? "").trim().toUpperCase();
  const [failed, setFailed] = React.useState(false);
  React.useEffect(() => setFailed(false), [cc]);

  if (!/^[A-Z]{2}$/.test(cc)) return null;

  if (failed) {
    const emoji = countryFlagEmoji(cc);
    return emoji ? (
      <span
        className={className}
        title={cc}
        style={{ fontSize: size, lineHeight: 1 }}
      >
        {emoji}
      </span>
    ) : null;
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element -- tiny static SVG from
    // /public; next/image adds a loader round trip and a wrapper for a 16px mark.
    <img
      src={`/flags/${cc.toLowerCase()}.svg`}
      alt={cc}
      title={cc}
      width={size}
      height={Math.round((size * 3) / 4)}
      className={className}
      style={{ borderRadius: 2, objectFit: "cover" }}
      onError={() => setFailed(true)}
    />
  );
}
