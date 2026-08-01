import { notFound } from "next/navigation";
import { CurrencyGlyphProbe } from "./CurrencyGlyphProbe";

/**
 * Dev-only currency glyph diagnostic.
 *
 * The tofu bug is invisible on a modern desktop: Windows and macOS ship fonts
 * that cover codepoints an older phone has never heard of, so the developer sees
 * a perfect symbol and the customer sees a box. This page removes the guesswork —
 * it renders every currency codepoint we care about and reports, per codepoint,
 * whether *this* device can actually draw it and which font supplied it.
 *
 * Open it on the machine you are worried about. That is the whole point: load it
 * on the old Android, not on your laptop.
 */
export const metadata = { robots: { index: false, follow: false } };

export default function DevCurrencyPage() {
  // Available in dev automatically. On a production build it stays 404 unless
  // NEXT_PUBLIC_ENABLE_DEV_PAGES=1 is set — you need that to probe a real
  // `next build` on staging or on a phone, which is exactly where this matters.
  const enabled =
    process.env.NODE_ENV !== "production" ||
    process.env.NEXT_PUBLIC_ENABLE_DEV_PAGES === "1";
  if (!enabled) notFound();
  return <CurrencyGlyphProbe />;
}
