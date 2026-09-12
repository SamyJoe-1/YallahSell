import type { Metadata } from "next";
import { Poppins, JetBrains_Mono, Tajawal } from "next/font/google";
import { notFound } from "next/navigation";
import "../globals.css";
import type { Locale } from "@/content/types";
import { NAV } from "@/content/nav";
import { pageExists, searchIndex } from "@/content/registry";
import { LOCALES, dirOf, isLocale } from "@/lib/locale";
import { ui } from "@/lib/ui-strings";
import { Shell } from "@/components/shell/Shell";
import type { SideSection } from "@/components/shell/Sidebar";

/*
  The root layout lives under `[locale]` so that `<html lang>` and `<html dir>`
  are real server-rendered attributes rather than something JavaScript patches
  after paint. A search engine reading the Arabic pages sees Arabic markup, and
  the RTL layout is correct in the very first frame.
*/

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

// Poppins carries no Arabic glyphs; without this the Arabic pages fall back to
// whatever the operating system happens to have and the two languages stop
// looking like one product.
const tajawal = Tajawal({
  variable: "--font-tajawal",
  subsets: ["arabic"],
  weight: ["400", "500", "700", "800"],
  display: "swap",
});

/**
 * Applies the saved theme before first paint.
 *
 * Reads the cross-property `cs-theme` cookie first (written by the dashboard
 * and the catalog), then the localStorage mirror, then the system preference.
 * Identical to the script in the platform's own root layout — three properties
 * must agree about what "dark" means or the transition between them flashes.
 */
const themeInit = `(function(){try{var m=document.cookie.match(/(?:^|; )cs-theme=([^;]*)/);var t=m?decodeURIComponent(m[1]):localStorage.getItem('cs-theme');var d=t?t==='dark':window.matchMedia('(prefers-color-scheme: dark)').matches;if(d)document.documentElement.classList.add('dark');}catch(e){}})();`;

export async function generateStaticParams() {
  return LOCALES.map((locale) => ({ locale }));
}

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_DOCS_URL ?? "http://localhost:3003"),
  title: {
    default: "YallahSell Merchant Documentation",
    template: "%s · YallahSell Docs",
  },
  applicationName: "YallahSell Docs",
};

/** The sidebar tree, flattened to one language and marked with what exists. */
function sideSections(locale: Locale): SideSection[] {
  return NAV.map((section) => ({
    key: section.key,
    title: section.title[locale],
    nodes: section.nodes.map((node) => ({
      key: node.key,
      title: node.title[locale],
      slug: node.slug,
      exists: node.slug !== undefined && pageExists(node.slug),
      children: node.children?.map((child) => ({
        key: child.key,
        title: child.title[locale],
        slug: child.slug,
        exists: child.slug !== undefined && pageExists(child.slug),
      })),
    })),
  }));
}

export default async function LocaleLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale: raw } = await params;
  if (!isLocale(raw)) notFound();
  const locale: Locale = raw;

  return (
    <html
      lang={locale}
      dir={dirOf(locale)}
      className={`${poppins.variable} ${jetbrains.variable} ${tajawal.variable}`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInit }} />
      </head>
      <body>
        <Shell
          locale={locale}
          sections={sideSections(locale)}
          index={searchIndex(locale)}
          title={ui("docsTitle", locale)}
        >
          {children}
        </Shell>
      </body>
    </html>
  );
}
