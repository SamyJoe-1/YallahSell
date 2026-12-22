import type { Metadata } from "next";
import { Poppins, JetBrains_Mono, Tajawal } from "next/font/google";
import localFont from "next/font/local";
import "./globals.css";
import "@/components/festive/festive.css";
import { FestiveSnow } from "@/components/festive/FestiveSnow";
import { FESTIVE } from "@/lib/festive";
import { I18nProvider } from "@/lib/i18n";
import { SITE } from "@/lib/site";
import { NewsTicker } from "@/components/shell/NewsTicker";
import { Navbar } from "@/components/shell/Navbar";
import { Footer } from "@/components/shell/Footer";
import { ThemeSwitcherDock } from "@/components/shell/ThemeSwitcherDock";
import { WhatsAppDock } from "@/components/shell/WhatsAppDock";
import { ShellGate } from "@/components/shell/ShellGate";
import { MetaPixel } from "@/components/analytics/MetaPixel";

const poppins = Poppins({
  variable: "--font-poppins",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
});
const jetbrains = JetBrains_Mono({
  variable: "--font-jetbrains",
  subsets: ["latin"],
  display: "swap",
});
const tajawal = Tajawal({
  variable: "--font-tajawal",
  subsets: ["arabic"],
  weight: ["400", "500", "700", "800"],
  display: "swap",
});

/**
 * Currency-glyph repair faces.
 *
 * `countries.currency_symbol` is free-form data, and several currency signs are
 * recent Unicode additions that older phones have no glyph for — they render as
 * a tofu box on a price. These faces supply the missing outlines, scoped by
 * `unicode-range` so they are consulted for nothing else.
 *
 * They sit LAST in the font stack, after Poppins/Tajawal: font matching is
 * per-character, so a symbol the primary font already has (₹, €) keeps its
 * properly-matched glyph, and these only step in where there would otherwise be
 * a box. Repair, not override.
 *
 * `preload: false` because most pages contain none of these codepoints — the
 * unicode-range means the file is fetched only when one is actually on the page.
 *
 * Built by scripts/currency-font/build.py; coverage enforced by check_coverage.py.
 */
const currencyLatin = localFont({
  src: "./fonts/currency-latin.woff2",
  variable: "--font-currency-latin",
  display: "block", // never paint a box first, then correct
  preload: false,
  declarations: [{ prop: "unicode-range", value: "U+20B8-20BA, U+20BD-20C0" }],
});
const currencyArabic = localFont({
  src: "./fonts/currency-arabic.woff2",
  variable: "--font-currency-arabic",
  display: "block",
  preload: false,
  declarations: [{ prop: "unicode-range", value: "U+060B, U+FDFC" }],
});
/**
 * SAUDI RIYAL SIGN, U+20C1 (SAMA, Feb 2025). No system font and no Google
 * Fonts build ships this glyph as of 2026-08 — confirmed by probing Google's
 * own CSS API, which advertises the unicode-range but returns HTTP 400 for the
 * actual font file. Source: emran-alhaddad/Saudi-Riyal-Font (SIL OFL 1.1),
 * which maps the glyph natively to U+20C1 — no remap needed. Verified before
 * building: real outline, bounds (50,6)–(1174,1262) on a 2048-unit em, not an
 * empty placeholder.
 */
const currencySar = localFont({
  src: "./fonts/currency-sar.woff2",
  variable: "--font-currency-sar",
  display: "block",
  preload: false,
  declarations: [{ prop: "unicode-range", value: "U+20C1" }],
});

export const metadata: Metadata = {
  metadataBase: new URL(SITE.url),
  title: {
    default: "YallahSell Catalog — Sourcing & Dropshipping Products",
    template: "%s · YallahSell Catalog",
  },
  description:
    "Browse YallahSell's live sourcing catalog — winning products across countries and categories, ready for dropshipping and fulfillment.",
  applicationName: "YallahSell Catalog",
  openGraph: {
    siteName: "YallahSell Catalog",
    type: "website",
  },
  icons: {
    icon: "/brand/logo-icon.png?v=2",
    shortcut: "/brand/logo-icon.png?v=2",
    apple: "/brand/logo-icon.png?v=2",
  },
};

// Same pre-paint scripts as project 1. The theme/locale choice is carried in a
// cross-property cookie (see lib/client-prefs.ts) with a localStorage mirror
// for backward compatibility, so a visitor crossing between the dashboard and
// this catalog keeps their theme and language.
const themeInit = `(function(){try{var m=document.cookie.match(/(?:^|; )cs-theme=([^;]*)/);var t=m?decodeURIComponent(m[1]):localStorage.getItem('cs-theme');var d=t?t==='dark':window.matchMedia('(prefers-color-scheme: dark)').matches;if(d)document.documentElement.classList.add('dark');}catch(e){}})();`;
/**
 * Pre-paint lang/dir. THE URL WINS OVER THE STORED PREFERENCE.
 *
 * Arabic pages live at `/ar/*`, and this element is rendered by the root
 * layout, which sits above the locale segment and cannot see it — so the
 * server-rendered attribute always says `en` and this script is what corrects
 * it, before anything is painted. Without the pathname check a visitor whose
 * last session was English would land on an Arabic page laid out left-to-right.
 *
 * Russian still comes from localStorage: it has a complete dictionary but no
 * URLs yet (see `lib/routes.ts`).
 */
const localeInit = `(function(){try{var p=location.pathname;var m=document.cookie.match(/(?:^|; )cs-locale=([^;]*)/);var s=m?decodeURIComponent(m[1]):localStorage.getItem('cs-locale');var l=(p==='/ar'||p.indexOf('/ar/')===0)?'ar':s;if(l==='ar'){document.documentElement.lang='ar';document.documentElement.dir='rtl';}else if(l==='ru'){document.documentElement.lang='ru';}}catch(e){}})();`;

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${poppins.variable} ${jetbrains.variable} ${tajawal.variable} ${currencyLatin.variable} ${currencyArabic.variable} ${currencySar.variable} h-full${FESTIVE ? " festive" : ""}`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInit }} />
        <script dangerouslySetInnerHTML={{ __html: localeInit }} />
      </head>
      <body
        className="flex min-h-full flex-col bg-[var(--bg)] text-[var(--text)] antialiased"
        suppressHydrationWarning
      >
        <I18nProvider>
          {/* The COD landing pages (/lp/*) own the whole screen — no navbar,
              no footer, no docks. A conversion page must have exactly one
              exit, and it is the order form. See ShellGate. */}
          <ShellGate>
            <NewsTicker />
            <Navbar />
          </ShellGate>
          <main className="flex-1">{children}</main>
          {/* Platform pixel — skipped on /lp/* (sellers' pages) by ShellGate. */}
          <ShellGate>
            <MetaPixel />
          </ShellGate>
          <ShellGate>
            <Footer />
            {/* Floating theme capsule — same widget and same `cs-theme` key as
                project 1, so the choice follows the visitor across properties. */}
            <ThemeSwitcherDock />
            {/* Bottom-end corner; the theme capsule owns bottom-start. */}
            <WhatsAppDock />
            {/* Under the sticky navbar (z-40); inside the gate, so merchants'
                stores and landing pages never get our decorations. */}
            {FESTIVE && <FestiveSnow className="z-30" />}
          </ShellGate>
        </I18nProvider>
      </body>
    </html>
  );
}
