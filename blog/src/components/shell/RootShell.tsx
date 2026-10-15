import { type Locale, dir, t } from "@/lib/i18n";
import { Footer } from "./Footer";
import { Analytics } from "../islands/Analytics";
import { Enhance } from "../islands/Enhance";
import { AdblockGate } from "../ads/AdblockGate";
import { AdSlot } from "../ads/AdSlot";
import { getAdConfig, getCategories } from "@/lib/api";
import "../../app/globals.css";

/**
 * Pre-paint theme. LIGHT BY DEFAULT: dark only if the reader chose it on the
 * blog (`blog-theme` cookie). Deliberately ignores the OS preference and the
 * dashboard's shared `cs-theme` — the blog's look is an editorial decision.
 */
const themeInit = `(function(){try{if(/(?:^|; )blog-theme=dark/.test(document.cookie))document.documentElement.classList.add('dark')}catch(e){}})();`;

/**
 * The <html> for ONE locale. Two root layouts call this — app/(en) and
 * app/(ar)/ar — so lang/dir are right in the server HTML itself.
 *
 * No loading screen exists to notice: pages are statically generated (ISR) and
 * links prefetch, so a navigation is typically a cached-RSC swap. The only
 * "loading" UI is each route's skeleton (loading.tsx) for a cold page.
 */
export async function RootShell({
  locale,
  fontClass,
  children,
}: {
  locale: Locale;
  /** next/font variable classes — declared in each locale's layout so each
   *  language PRELOADS only its own script's faces. */
  fontClass: string;
  children: React.ReactNode;
}) {
  const [ads, categories] = await Promise.all([getAdConfig(), getCategories(locale).catch(() => [])]);
  const d = t(locale);
  return (
    <html lang={locale} dir={dir(locale)} className={fontClass} suppressHydrationWarning>
      {/* App Router root layout: a literal <head> is the documented way. */}
      {/* eslint-disable-next-line @next/next/no-head-element */}
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInit }} />
        <link rel="preconnect" href={process.env.NEXT_PUBLIC_ASSET_ORIGIN ?? "http://127.0.0.1:4000"} />
      </head>
      {/* suppressHydrationWarning: browser extensions (password managers,
          translators, ad blockers) stamp attributes onto <body> before React
          hydrates. Without this, that mismatch makes React discard the server
          HTML and re-render the whole document client-side. Attribute-only;
          children are still checked. */}
      <body className="min-h-dvh antialiased" suppressHydrationWarning>
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:fixed focus:start-3 focus:top-3 focus:z-[70] focus:rounded-lg focus:bg-[var(--brand)] focus:px-4 focus:py-2 focus:text-[var(--brand-ink)]"
        >
          {d.skip}
        </a>
        {children}
        <Footer locale={locale} categories={categories} />
        {/* Sticky mobile anchor — only when the slot is live. */}
        <div className="fixed inset-x-0 bottom-0 z-40 flex justify-center bg-[var(--surface)]/90 backdrop-blur md:hidden empty:hidden">
          <AdSlot slot="mobile_anchor" config={ads} locale={locale} />
        </div>
        <Analytics locale={locale} />
        <Enhance />
        <AdblockGate title={d.adblockTitle} body={d.adblockBody} closeLabel={d.adblockClose} reloadLabel={d.adblockReload} />
      </body>
    </html>
  );
}
