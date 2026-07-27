import type { Metadata } from "next";
import { Poppins, JetBrains_Mono, Tajawal } from "next/font/google";
import "./globals.css";
import { I18nProvider } from "@/lib/i18n";
import { SITE } from "@/lib/site";
import { NewsTicker } from "@/components/shell/NewsTicker";
import { Navbar } from "@/components/shell/Navbar";
import { Footer } from "@/components/shell/Footer";
import { ThemeSwitcherDock } from "@/components/shell/ThemeSwitcherDock";
import { WhatsAppDock } from "@/components/shell/WhatsAppDock";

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

export const metadata: Metadata = {
  metadataBase: new URL(SITE.url),
  title: {
    default: "YallaSell Products — Sourcing & Dropshipping Catalog",
    template: "%s · YallaSell Products",
  },
  description:
    "Browse YallaSell's live sourcing catalog — winning products across countries and categories, ready for dropshipping and fulfillment.",
  applicationName: "YallaSell Products",
  openGraph: {
    siteName: "YallaSell Products",
    type: "website",
  },
  icons: {
    icon: "/brand/logo-icon.png",
    shortcut: "/brand/logo-icon.png",
    apple: "/brand/logo-icon.png",
  },
};

// Same pre-paint scripts as project 1 (shared localStorage keys, so a visitor
// crossing properties keeps their theme and language).
const themeInit = `(function(){try{var t=localStorage.getItem('cs-theme');var d=t?t==='dark':window.matchMedia('(prefers-color-scheme: dark)').matches;if(d)document.documentElement.classList.add('dark');}catch(e){}})();`;
const localeInit = `(function(){try{var l=localStorage.getItem('cs-locale');if(l==='ar'){document.documentElement.lang='ar';document.documentElement.dir='rtl';}else if(l==='ru'){document.documentElement.lang='ru';}}catch(e){}})();`;

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${poppins.variable} ${jetbrains.variable} ${tajawal.variable} h-full`}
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
          <NewsTicker />
          <Navbar />
          <main className="flex-1">{children}</main>
          <Footer />
          {/* Floating theme capsule — same widget and same `cs-theme` key as
              project 1, so the choice follows the visitor across properties. */}
          <ThemeSwitcherDock />
          {/* Bottom-end corner; the theme capsule owns bottom-start. */}
          <WhatsAppDock />
        </I18nProvider>
      </body>
    </html>
  );
}
