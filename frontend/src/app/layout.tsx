import type { Metadata } from "next";
import { Poppins, JetBrains_Mono, Tajawal } from "next/font/google";
import localFont from "next/font/local";
import "./globals.css";
import "@/components/festive/festive.css";
import { FESTIVE } from "@/lib/festive";
import { ThemeGuard } from "@/components/theme/ThemeGuard";
import { NavigationLoaderProvider } from "@/components/navigation/NavigationLoader";
import { DeferredHosts } from "@/components/feedback/DeferredHosts";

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
  // Dashboard-only (code/ids); never needed to paint a public page.
  preload: false,
});
// Arabic UI font — Poppins carries no Arabic glyphs.
const tajawal = Tajawal({
  variable: "--font-tajawal",
  subsets: ["arabic"],
  weight: ["400", "500", "700", "800"],
  display: "swap",
  // English pages never use it; /ar pages fetch it on first Arabic glyph.
  preload: false,
});

// Currency-glyph repair faces (same files as the catalog app). Phones without a
// U+20C1 (Saudi Riyal) glyph render a tofu box; these supply the outlines. They
// sit LAST in the font stacks and are scoped by unicode-range, so they are only
// fetched/used for those codepoints.
const currencyLatin = localFont({
  src: "./fonts/currency-latin.woff2",
  variable: "--font-currency-latin",
  display: "block",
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
const currencySar = localFont({
  src: "./fonts/currency-sar.woff2",
  variable: "--font-currency-sar",
  display: "block",
  preload: false,
  declarations: [{ prop: "unicode-range", value: "U+20C1" }],
});

export const metadata: Metadata = {
  metadataBase: new URL("https://yallahsell.com"),
  title: {
    default: "YallahSell",
    template: "%s · YallahSell",
  },
  description:
    "YallahSell — the all-in-one COD e-commerce, call-center, fulfillment and logistics platform.",
  applicationName: "YallahSell",
  /**
   * Default X/Twitter card for the whole app.
   *
   * Declared at the ROOT so every page inherits it: only the home page sets its
   * own `twitter` block, and metadata merges shallowly per segment, so anything
   * defined here survives on the ~13 pages that never mention Twitter. Without
   * it those pages fall back to a small summary card — a 120px thumbnail
   * instead of a 1200x630 one, for the same content.
   *
   * `images` is deliberately absent: the file-based `opengraph-image` supplies
   * `og:image`, and X falls back to it when no `twitter:image` is set. Naming
   * the image here too would only create a second URL to keep in step.
   */
  twitter: {
    card: "summary_large_image",
    site: "@YallahSellhq",
  },
};

// Set the theme class before paint to avoid a flash of the wrong theme.
// Reads the cross-property cookie first (see lib/client-prefs.ts), then the
// legacy localStorage mirror, so a visitor arriving from the catalog keeps
// their theme.
const themeInit = `(function(){try{var m=document.cookie.match(/(?:^|; )cs-theme=([^;]*)/);var t=m?decodeURIComponent(m[1]):localStorage.getItem('cs-theme');var d=t?t==='dark':window.matchMedia('(prefers-color-scheme: dark)').matches;if(d)document.documentElement.classList.add('dark');}catch(e){}})();`;

/**
 * Set lang/dir before paint (ar ⇒ rtl) to avoid a layout flip flash.
 *
 * THE URL WINS OVER THE STORED PREFERENCE. Public Arabic pages live at `/ar/*`,
 * and this element is rendered by the root layout, which sits above the locale
 * segment and therefore cannot see it — so the server-rendered attribute always
 * says `en` and this script is what corrects it, before anything is painted.
 * Without the pathname check, a visitor whose last session was English would
 * land on an Arabic page laid out left-to-right.
 *
 * The stored preference still decides everywhere there is no locale in the URL:
 * the dashboard, which is auth-gated and has no SEO reason to carry one.
 */
const localeInit = `(function(){try{var p=location.pathname;var ar=p==='/ar'||p.indexOf('/ar/')===0;var m=document.cookie.match(/(?:^|; )cs-locale=([^;]*)/);var s=m?decodeURIComponent(m[1]):localStorage.getItem('cs-locale');var l=ar?'ar':s;if(l==='ar'){document.documentElement.lang='ar';document.documentElement.dir='rtl';}}catch(e){}})();`;

// Failsafe hide of the boot splash (normally NavigationLoaderProvider hides
// it at hydration — this only fires if hydration never happens). The splash
// is hidden by class toggle, never removed: it is a React-managed node.
const bootSplashFailsafe = `setTimeout(function(){document.documentElement.classList.add('cs-booted');},8000);`;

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
      {/* suppressHydrationWarning: browser extensions (Grammarly & co.) inject
          attributes into <body> before hydration; this silences only that
          attribute diff, never real content mismatches in children. */}
      <body className="min-h-full" suppressHydrationWarning>
        {/* Boot splash — covers full document loads (refresh / first visit).
            Server-rendered so it exists before any JS runs; fades in only
            after 150ms (fast loads never see it); scroll is frozen via CSS
            while it exists; removed by NavigationLoaderProvider at hydration. */}
        <div id="cs-boot" role="status" aria-live="polite">
          <div className="cs-boot-badge">
            <div className="cs-boot-spinner" />
          </div>
          <span className="sr-only">Loading YallahSell…</span>
        </div>
        <noscript>
          <style>{`#cs-boot{display:none}`}</style>
        </noscript>
        <script dangerouslySetInnerHTML={{ __html: bootSplashFailsafe }} />
        {/* Restores `.dark` if React's root reconciliation drops it — the
            theme-class counterpart to LocaleProvider's lang/dir re-assert. */}
        <ThemeGuard />
        <NavigationLoaderProvider>{children}</NavigationLoaderProvider>
        {/* Feedback surfaces live OUTSIDE the page tree on purpose: a toast
            fired while a segment is erroring/unmounting still needs a host,
            and the "backend unreachable" banner must survive the page that
            discovered it. */}
        <DeferredHosts />
      </body>
    </html>
  );
}
