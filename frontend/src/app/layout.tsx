import type { Metadata } from "next";
import { Sora, Manrope, JetBrains_Mono } from "next/font/google";
import "./globals.css";
import { DiagnosticsBoot } from "@/components/dev/DiagnosticsBoot";
import { NavigationLoaderProvider } from "@/components/navigation/NavigationLoader";

const sora = Sora({
  variable: "--font-sora",
  subsets: ["latin"],
  display: "swap",
});
const manrope = Manrope({
  variable: "--font-manrope",
  subsets: ["latin"],
  display: "swap",
});
const jetbrains = JetBrains_Mono({
  variable: "--font-jetbrains",
  subsets: ["latin"],
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "Clickshare",
    template: "%s · Clickshare",
  },
  description:
    "Clickshare — the all-in-one COD e-commerce, call-center, fulfillment and logistics platform.",
  applicationName: "Clickshare",
};

// Set the theme class before paint to avoid a flash of the wrong theme.
const themeInit = `(function(){try{var t=localStorage.getItem('cs-theme');var d=t?t==='dark':window.matchMedia('(prefers-color-scheme: dark)').matches;if(d)document.documentElement.classList.add('dark');}catch(e){}})();`;

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${sora.variable} ${manrope.variable} ${jetbrains.variable} h-full`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInit }} />
      </head>
      {/* suppressHydrationWarning: browser extensions (Grammarly & co.) inject
          attributes into <body> before hydration; this silences only that
          attribute diff, never real content mismatches in children. */}
      <body className="min-h-full" suppressHydrationWarning>
        <DiagnosticsBoot />
        <NavigationLoaderProvider>{children}</NavigationLoaderProvider>
      </body>
    </html>
  );
}
