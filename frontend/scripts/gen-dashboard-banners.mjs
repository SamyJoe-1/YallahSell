/**
 * Get Started banner artwork generator.
 *
 * Same reasoning as the storefront's `gen-banners.mjs`: no campaign artwork
 * exists for the dashboard, and a hero that renders nothing is worse than a
 * designed placeholder. Vector output keeps each slide ~2 KB, razor sharp at
 * every breakpoint, and re-themeable by editing three hex values.
 *
 * THESE ARE PLACEHOLDERS. When real artwork lands, drop files into
 * `public/banners/` under the same names (any raster format) and nothing else
 * changes — `lib/dashboard/get-started.ts` points at paths, not at this script.
 *
 * The copy is drawn from the same promises the public site makes, deliberately
 * compressed to banner length. Nothing here states a figure that isn't already
 * published in `lib/marketing/content.ts`.
 *
 * Run:  node scripts/gen-dashboard-banners.mjs
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const OUT = join(dirname(fileURLToPath(import.meta.url)), "..", "public", "banners");

/** Brand tokens, mirrored from globals.css. */
const BRAND = ["#3a88b0", "#2b658a", "#22485f"];
const DEEP = ["#22485f", "#1a3446", "#101f2b"];
const TEAL = ["#2f7f7a", "#245f5c", "#173d3b"];

const SLIDES = [
  {
    id: "dash-dropshipping",
    palette: BRAND,
    accent: "#ffce6b",
    glyph: "cart",
    copy: {
      en: {
        kicker: "Dropshipping",
        title: "Start selling today.\nNo inventory, no upfront cost.",
        sub: "+1,800 ready-to-market products. You set the price.",
        cta: "Start selling",
      },
      ar: {
        kicker: "الدروب شيبينغ",
        title: "ابدأ البيع اليوم.\nبلا مخزون وبلا تكاليف مقدّمة.",
        sub: "أكثر من ١٨٠٠ منتج جاهز للتسويق. أنت تحدّد السعر.",
        cta: "ابدأ البيع",
      },
    },
  },
  {
    id: "dash-yallaship",
    palette: DEEP,
    accent: "#ffb642",
    glyph: "warehouse",
    copy: {
      en: {
        kicker: "YallahShip",
        title: "From the factory floor\nto your customer's door.",
        sub: "Sourcing, warehousing, fulfillment and logistics — handled end-to-end.",
        cta: "Explore YallahShip",
      },
      ar: {
        kicker: "YallahShip",
        title: "من أرض المصنع\nإلى باب عميلك.",
        sub: "توريد وتخزين وتجهيز وشحن — بإدارة داخلية كاملة.",
        cta: "اكتشف YallahShip",
      },
    },
  },
  {
    id: "dash-yallacare",
    palette: TEAL,
    accent: "#ffce6b",
    glyph: "headset",
    copy: {
      en: {
        kicker: "YallahCare",
        title: "Your customers, cared for\n24/7 — in your name.",
        sub: "Order confirmations, support and a B2B sales team under your brand.",
        cta: "Explore YallahCare",
      },
      ar: {
        kicker: "YallahCare",
        title: "عملاؤك في رعاية\nدائمة باسم علامتك.",
        sub: "تأكيد الطلبات ودعم على مدار الساعة وفريق مبيعات شركات.",
        cta: "اكتشف YallahCare",
      },
    },
  },
];

const GLYPHS = {
  cart: '<path d="M6 8h10l8 34h34l8-24H22" fill="none" stroke="currentColor" stroke-width="4" stroke-linejoin="round" stroke-linecap="round"/><circle cx="28" cy="54" r="5" fill="none" stroke="currentColor" stroke-width="4"/><circle cx="54" cy="54" r="5" fill="none" stroke="currentColor" stroke-width="4"/>',
  globe:
    '<circle cx="40" cy="36" r="28" fill="none" stroke="currentColor" stroke-width="4"/><path d="M12 36h56M40 8c9 8 9 48 0 56M40 8c-9 8-9 48 0 56" fill="none" stroke="currentColor" stroke-width="4"/>',
  warehouse:
    '<path d="M8 30 40 10l32 20v34H8z" fill="none" stroke="currentColor" stroke-width="4" stroke-linejoin="round"/><path d="M26 64V42h28v22M26 52h28" fill="none" stroke="currentColor" stroke-width="4" stroke-linejoin="round"/>',
  headset:
    '<path d="M12 44v-6a28 28 0 0 1 56 0v6" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round"/><rect x="4" y="40" width="16" height="24" rx="6" fill="none" stroke="currentColor" stroke-width="4"/><rect x="60" y="40" width="16" height="24" rx="6" fill="none" stroke="currentColor" stroke-width="4"/><path d="M68 64v6a10 10 0 0 1-10 10h-9" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round"/>',
};

const W = 1600;
const H = 420;

const esc = (s) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/**
 * One slide.
 *
 * Text is anchored from the reading edge and the whole text block mirrors for
 * Arabic, so the RTL slide is a genuine mirror rather than Arabic glyphs poured
 * into a left-aligned Latin layout. The title is capped at two lines — the
 * component crops this artwork to as little as 172px tall on mobile, and a
 * third line is the first thing that gets cut.
 */
function slide(spec, copy, rtl) {
  const [c0, c1, c2] = spec.palette;
  const ink = "#ffffff";
  const lines = copy.title.split("\n").slice(0, 2);
  const lineH = 58;
  const titleY = 176;
  const subY = titleY + (lines.length - 1) * lineH + 46;
  // Text hugs the reading edge; the glyph sits on the opposite side.
  const CX = rtl ? W - 96 : 96;
  const anchor = rtl ? "end" : "start";
  const glyphX = rtl ? 180 : W - 340;

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${esc(
    copy.title.replace(/\n/g, " "),
  )}">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${c0}"/>
      <stop offset="0.55" stop-color="${c1}"/>
      <stop offset="1" stop-color="${c2}"/>
    </linearGradient>
    <radialGradient id="glow" cx="${rtl ? "0.15" : "0.85"}" cy="0.3" r="0.6">
      <stop offset="0" stop-color="${spec.accent}" stop-opacity="0.28"/>
      <stop offset="1" stop-color="${spec.accent}" stop-opacity="0"/>
    </radialGradient>
  </defs>

  <rect width="${W}" height="${H}" fill="url(#bg)"/>
  <rect width="${W}" height="${H}" fill="url(#glow)"/>

  <!-- Depth: two soft arcs, low contrast, never crossing the text column. -->
  <g fill="none" stroke="${ink}" stroke-opacity="0.07" stroke-width="2">
    <circle cx="${glyphX + 80}" cy="${H / 2}" r="200"/>
    <circle cx="${glyphX + 80}" cy="${H / 2}" r="290"/>
  </g>

  <g transform="translate(${glyphX}, ${H / 2 - 36})" color="${spec.accent}" opacity="0.5">
    ${GLYPHS[spec.glyph]}
  </g>

  <g text-anchor="${anchor}" font-family="system-ui, -apple-system, 'Segoe UI', sans-serif">
    <text x="${CX}" y="112" font-size="22" font-weight="700" fill="${
      spec.accent
    }" letter-spacing="2.4">${esc(copy.kicker.toUpperCase())}</text>
    ${lines
      .map(
        (l, i) =>
          `<text x="${CX}" y="${
            titleY + i * lineH
          }" font-size="46" font-weight="800" fill="${ink}" letter-spacing="-0.8">${esc(l)}</text>`,
      )
      .join("\n    ")}
    <text x="${CX}" y="${subY}" font-size="23" font-weight="500" fill="${ink}" fill-opacity="0.82">${esc(
      copy.sub,
    )}</text>
  </g>

  <!-- CTA is drawn, not a real button: the whole banner is the click target. -->
  <g transform="translate(${rtl ? CX - 250 : CX}, ${subY + 34})">
    <rect width="250" height="54" rx="27" fill="${spec.accent}"/>
    <text x="125" y="35" text-anchor="middle" font-family="system-ui, -apple-system, 'Segoe UI', sans-serif" font-size="21" font-weight="800" fill="${
      c2
    }">${esc(copy.cta)}</text>
  </g>
</svg>
`;
}

mkdirSync(OUT, { recursive: true });
let n = 0;
for (const s of SLIDES) {
  for (const loc of ["en", "ar"]) {
    writeFileSync(join(OUT, `${s.id}-${loc}.svg`), slide(s, s.copy[loc], loc === "ar"), "utf8");
    n++;
  }
}
console.log(`Wrote ${n} banner(s) to ${OUT}`);
