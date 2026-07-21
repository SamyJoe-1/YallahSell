/**
 * Placeholder hero artwork generator.
 *
 * The `banners` table shipped empty and no campaign artwork exists anywhere in
 * either project, so the 2:1 hero rendered as nothing. These slides are
 * deliberately vector (SVG): they stay razor sharp at every breakpoint, weigh
 * ~2 KB instead of ~300 KB, need no image pipeline, and are trivially
 * re-themed when the brand moves.
 *
 * THEY ARE PLACEHOLDERS. When real campaign artwork arrives, drop the files in
 * `public/banners/` under the same names (any raster format) and nothing else
 * has to change — the DB rows point at paths, not at this script.
 *
 * Run:  node scripts/gen-banners.mjs
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const OUT = join(dirname(fileURLToPath(import.meta.url)), "..", "public", "banners");

/** Brand tokens, mirrored from globals.css. */
const BRAND = ["#3a88b0", "#2b658a", "#22485f"];
const ACCENT = ["#ffce6b", "#ffb642", "#fa9c1b"];
const DEEP = ["#22485f", "#1a3446", "#101f2b"];

const SLIDES = [
  {
    id: "dropshipping",
    palette: BRAND,
    accent: "#ffce6b",
    glyph: "truck",
    copy: {
      en: { kicker: "ClickShare Dropshipping", title: "We stock it.\nYou sell it.", sub: "Zero inventory. Local warehouses. Cash on delivery.", cta: "Explore the service" },
      ar: { kicker: "كليك شير دروب شيبينغ", title: "نحن نخزّن.\nأنت تبيع.", sub: "بدون مخزون. مستودعات محلية. الدفع عند الاستلام.", cta: "اكتشف الخدمة" },
      ru: { kicker: "ClickShare Дропшиппинг", title: "Мы храним.\nВы продаёте.", sub: "Без склада. Локальные хабы. Оплата при доставке.", cta: "Узнать о сервисе" },
    },
  },
  {
    id: "winning-products",
    palette: DEEP,
    accent: "#ffb642",
    glyph: "spark",
    copy: {
      en: { kicker: "Updated weekly", title: "This week's\nwinning products", sub: "Validated by real order volume, not guesswork.", cta: "See what's selling" },
      ar: { kicker: "يُحدَّث أسبوعياً", title: "منتجات هذا\nالأسبوع الرابحة", sub: "مثبتة بحجم طلبات حقيقي، لا بالتخمين.", cta: "شاهد الأكثر مبيعاً" },
      ru: { kicker: "Обновляется еженедельно", title: "Хиты продаж\nэтой недели", sub: "Подтверждено реальными заказами, а не догадками.", cta: "Смотреть хиты" },
    },
  },
  {
    id: "gulf-sourcing",
    palette: BRAND,
    accent: "#ffce6b",
    glyph: "globe",
    copy: {
      en: { kicker: "9 countries. One catalog.", title: "Sourcing across\nthe Gulf & beyond", sub: "Real stock, in-country, ready to move today.", cta: "Browse by country" },
      ar: { kicker: "٩ دول. كتالوج واحد.", title: "توريد عبر\nالخليج وأبعد", sub: "مخزون حقيقي داخل كل بلد، جاهز للشحن اليوم.", cta: "تصفّح حسب الدولة" },
      ru: { kicker: "9 стран. Один каталог.", title: "Поставки по\nЗаливу и дальше", sub: "Реальные запасы в стране, готовы к отправке.", cta: "Смотреть по странам" },
    },
  },
  {
    id: "limited-drop",
    palette: ACCENT,
    accent: "#22485f",
    dark: true,
    glyph: "bolt",
    copy: {
      en: { kicker: "Limited quantities", title: "When it's gone,\nit's gone.", sub: "Short-run stock at margins that don't come back.", cta: "Shop limited" },
      ar: { kicker: "كميات محدودة", title: "إذا نفد،\nفلن يعود.", sub: "دفعات محدودة بهوامش لا تتكرر.", cta: "تسوّق المحدود" },
      ru: { kicker: "Ограниченное количество", title: "Закончилось —\nзначит навсегда.", sub: "Малые партии с маржой, которая не вернётся.", cta: "Смотреть лимит" },
    },
  },
];

const GLYPHS = {
  truck: '<path d="M8 46h44V22H8zm44-14h14l10 14H52z" fill="none" stroke="currentColor" stroke-width="4" stroke-linejoin="round"/><circle cx="22" cy="52" r="6" fill="none" stroke="currentColor" stroke-width="4"/><circle cx="58" cy="52" r="6" fill="none" stroke="currentColor" stroke-width="4"/>',
  spark: '<path d="M40 6 47 30l24 7-24 7-7 24-7-24-24-7 24-7z" fill="none" stroke="currentColor" stroke-width="4" stroke-linejoin="round"/>',
  globe: '<circle cx="40" cy="36" r="28" fill="none" stroke="currentColor" stroke-width="4"/><path d="M12 36h56M40 8c9 8 9 48 0 56M40 8c-9 8-9 48 0 56" fill="none" stroke="currentColor" stroke-width="4"/>',
  bolt: '<path d="M44 6 20 40h16l-4 26 26-36H42z" fill="none" stroke="currentColor" stroke-width="4" stroke-linejoin="round"/>',
};

const esc = (s) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/**
 * 1600×420 — a short band (3.81:1), not a 2:1 billboard.
 *
 * Height is the whole point of this composition. At 2:1 the hero ate an entire
 * desktop viewport, so the Top Selling rail — the thing the marketing plan
 * actually wants seen first, right after the campaign — started below the fold.
 * A shorter band puts the banner AND the start of the rail in the first screen.
 *
 * Everything is CENTRED, horizontally and vertically, which is what makes the
 * short band survive `object-cover` on a phone. A 375×190 viewport crops this
 * to roughly the middle 830px of the canvas; a left-anchored headline would be
 * sliced clean off, whereas a centred one is always inside the surviving strip.
 * The title is capped at two lines and 46px for the same reason.
 */
const W = 1600;
const H = 420;
const CX = W / 2;

function slide({ palette, accent, glyph, dark }, copy, rtl) {
  const [c0, c1, c2] = palette;
  const ink = dark ? "#12202b" : "#ffffff";
  const inkSoft = dark ? "rgba(18,32,43,.74)" : "rgba(255,255,255,.78)";
  const lines = copy.title.split("\n");

  // Vertical rhythm, measured from a 420px canvas.
  const kickerY = 74; // pill top
  const titleY = 178; // first baseline
  const lineH = 54;
  const subY = titleY + (lines.length - 1) * lineH + 44;
  const ctaY = subY + 22;

  // Kicker pill is sized to its text rather than fixed-width, so short and
  // long locales both sit correctly centred.
  const kickerW = Math.max(200, copy.kicker.length * 11 + 44);

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${esc(copy.title.replace(/\n/g, " "))}">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="${c0}"/><stop offset="55%" stop-color="${c1}"/><stop offset="100%" stop-color="${c2}"/>
    </linearGradient>
    <radialGradient id="halo" cx="50%" cy="50%">
      <stop offset="0%" stop-color="${accent}" stop-opacity=".34"/>
      <stop offset="100%" stop-color="${accent}" stop-opacity="0"/>
    </radialGradient>
    <pattern id="grid" width="48" height="48" patternUnits="userSpaceOnUse">
      <path d="M48 0H0v48" fill="none" stroke="${ink}" stroke-opacity=".07" stroke-width="1.4"/>
    </pattern>
  </defs>

  <rect width="${W}" height="${H}" fill="url(#bg)"/>
  <rect width="${W}" height="${H}" fill="url(#grid)"/>

  <!-- Watermark glyph sits BEHIND the copy, centred, so no crop can orphan it -->
  <circle cx="${CX}" cy="${H / 2}" r="300" fill="url(#halo)"/>
  <g transform="translate(${CX - 60} ${H / 2 - 58}) scale(1.5)" color="${ink}" opacity=".13">${GLYPHS[glyph]}</g>

  <!-- Corner rings, decorative, always outside the mobile crop -->
  <circle cx="150" cy="${H / 2}" r="180" fill="none" stroke="${ink}" stroke-opacity=".12" stroke-width="2"/>
  <circle cx="${W - 150}" cy="${H / 2}" r="180" fill="none" stroke="${ink}" stroke-opacity=".12" stroke-width="2"/>

  <g font-family="Sora, Manrope, Tajawal, system-ui, sans-serif" text-anchor="middle" direction="${rtl ? "rtl" : "ltr"}">
    <rect x="${CX - kickerW / 2}" y="${kickerY}" width="${kickerW}" height="38" rx="19" fill="${accent}" opacity=".24"/>
    <text x="${CX}" y="${kickerY + 26}" font-size="19" font-weight="700" fill="${ink}" letter-spacing="1.2">${esc(copy.kicker)}</text>

    ${lines
      .map(
        (l, i) =>
          `<text x="${CX}" y="${titleY + i * lineH}" font-size="46" font-weight="800" fill="${ink}" letter-spacing="-0.8">${esc(l)}</text>`,
      )
      .join("\n    ")}

    <text x="${CX}" y="${subY}" font-size="19" font-weight="500" fill="${inkSoft}">${esc(copy.sub)}</text>

    <g transform="translate(${CX - 140} ${ctaY})">
      <rect width="280" height="50" rx="25" fill="${ink}"/>
      <text x="140" y="32" font-size="19" font-weight="700" fill="${dark ? "#ffffff" : c1}">${esc(copy.cta)}</text>
    </g>
  </g>
</svg>
`;
}

mkdirSync(OUT, { recursive: true });
let n = 0;
for (const s of SLIDES) {
  for (const [loc, copy] of Object.entries(s.copy)) {
    writeFileSync(join(OUT, `${s.id}-${loc}.svg`), slide(s, copy, loc === "ar"), "utf8");
    n++;
  }
}
console.log(`Wrote ${n} banner slides to public/banners/`);
