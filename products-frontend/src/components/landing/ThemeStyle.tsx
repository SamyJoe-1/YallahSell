import type { LandingTheme } from "@/lib/landing";

/**
 * Per-merchant palette, emitted as a scoped style block.
 *
 * WHY NOT AN INLINE `style` PROP. Inline styles beat everything in the
 * cascade, so writing `--lp-brand` onto the element would also beat the dark
 * scheme's override and the page would keep its light-mode accent on a dark
 * ground. A scoped block participates in the cascade normally, so the dark
 * rule can win where it should.
 *
 * DARK IS KEYED ON `html.dark` ALONE, with no `prefers-color-scheme` query —
 * because that is how the rest of this app works. `themeInit` in the root
 * layout resolves the stored choice AND the OS preference before paint and
 * stamps `.dark` (or leaves it off). Adding a media query here would re-apply
 * the OS preference a second time and override a visitor who explicitly chose
 * light on a dark-set device.
 *
 * The scope is a per-page id rather than `.lp`, so two landing pages could
 * coexist in one document (a preview grid in the merchant editor) without
 * bleeding palettes into each other.
 *
 * Hex values are validated before they reach the stylesheet: this is
 * merchant-supplied data being written into CSS, and anything that is not a
 * plain colour falls back to the recipe's own default rather than being
 * interpolated. Without that check a theme field is a stylesheet injection.
 */
export function ThemeStyle({ id, theme }: { id: string; theme: LandingTheme }) {
  const c = (v: string | undefined, fallback: string) =>
    v && /^#[0-9a-fA-F]{3,8}$/.test(v.trim()) ? v.trim() : fallback;

  const light = [
    `--lp-brand:${c(theme.brand, "#00697f")}`,
    `--lp-brand-deep:${c(theme.brandDeep, "#004e5f")}`,
    `--lp-brand-tint:${c(theme.brandTint, "#e2f0f4")}`,
    `--lp-cta:${c(theme.cta, "#e05e00")}`,
    `--lp-cta-hi:${c(theme.ctaHover, "#f57209")}`,
  ].join(";");

  const dark = [
    `--lp-brand:${c(theme.brandDark, "#54c4dd")}`,
    `--lp-brand-deep:${c(theme.brandDeepDark, "#8adcef")}`,
    `--lp-brand-tint:${c(theme.brandTintDark, "#0f2f38")}`,
    `--lp-cta:${c(theme.ctaDark, "#f5760d")}`,
    `--lp-cta-hi:${c(theme.ctaHoverDark, "#ff8d2e")}`,
  ].join(";");

  const css = `#${id}{${light}}html.dark #${id}{${dark}}`;

  return <style dangerouslySetInnerHTML={{ __html: css }} />;
}
