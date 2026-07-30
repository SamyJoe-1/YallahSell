import type { Metadata } from "next";
import { Poppins, JetBrains_Mono, Tajawal } from "next/font/google";
import "./globals.css";
import { DiagnosticsBoot } from "@/components/dev/DiagnosticsBoot";
import { ThemeGuard } from "@/components/theme/ThemeGuard";
import { NavigationLoaderProvider } from "@/components/navigation/NavigationLoader";
import { NotifyHost } from "@/components/feedback/NotifyHost";
import { ConnectionWatch } from "@/components/feedback/ConnectionWatch";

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
// Arabic UI font — Poppins carries no Arabic glyphs.
const tajawal = Tajawal({
  variable: "--font-tajawal",
  subsets: ["arabic"],
  weight: ["400", "500", "700", "800"],
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL("https://yallasell.store"),
  title: {
    default: "YallaSell",
    template: "%s · YallaSell",
  },
  description:
    "YallaSell — the all-in-one COD e-commerce, call-center, fulfillment and logistics platform.",
  applicationName: "YallaSell",
};

// Set the theme class before paint to avoid a flash of the wrong theme.
const themeInit = `(function(){try{var t=localStorage.getItem('cs-theme');var d=t?t==='dark':window.matchMedia('(prefers-color-scheme: dark)').matches;if(d)document.documentElement.classList.add('dark');}catch(e){}})();`;

// Set lang/dir before paint (ar ⇒ rtl) to avoid a layout flip flash.
const localeInit = `(function(){try{var l=localStorage.getItem('cs-locale');if(l==='ar'){document.documentElement.lang='ar';document.documentElement.dir='rtl';}}catch(e){}})();`;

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
      className={`${poppins.variable} ${jetbrains.variable} ${tajawal.variable} h-full`}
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
          <span className="sr-only">Loading YallaSell…</span>
        </div>
        <noscript>
          <style>{`#cs-boot{display:none}`}</style>
        </noscript>
        <script dangerouslySetInnerHTML={{ __html: bootSplashFailsafe }} />
        {/* Restores `.dark` if React's root reconciliation drops it — the
            theme-class counterpart to LocaleProvider's lang/dir re-assert. */}
        <ThemeGuard />
        <DiagnosticsBoot />
        <NavigationLoaderProvider>{children}</NavigationLoaderProvider>
        {/* Feedback surfaces live OUTSIDE the page tree on purpose: a toast
            fired while a segment is erroring/unmounting still needs a host,
            and the "backend unreachable" banner must survive the page that
            discovered it. */}
        <ConnectionWatch />
        <NotifyHost />
      </body>
    </html>
  );
}
