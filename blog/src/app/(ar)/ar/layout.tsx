import { Poppins, Tajawal } from "next/font/google";

// Fonts live HERE, not in RootShell: next/font preloads per declaring module,
// so the ar tree preloads only the Arabic faces. The other script still loads on
// demand (unicode-range) when a page actually contains it.
const poppins = Poppins({ subsets: ["latin"], weight: ["400", "600", "700"], variable: "--font-poppins", display: "swap", preload: false });
const tajawal = Tajawal({ subsets: ["arabic"], weight: ["400", "700"], variable: "--font-tajawal", display: "optional", preload: true });
import type { Metadata, Viewport } from "next";
import { RootShell } from "@/components/shell/RootShell";
import { SITE } from "@/lib/site";
import { t } from "@/lib/i18n";

export const metadata: Metadata = {
  metadataBase: new URL(SITE.mainUrl),
  title: { default: t("ar").brand, template: `%s · ${t("ar").brand}` },
  description: t("ar").tagline,
  applicationName: SITE.name,
  icons: { icon: "/blog/brand/logo-icon.png", apple: "/blog/brand/logo-icon.png" },
  verification: process.env.NEXT_PUBLIC_GSC_VERIFICATION ? { google: process.env.NEXT_PUBLIC_GSC_VERIFICATION } : undefined,
};
export const viewport: Viewport = {
  themeColor: "#ffffff",
  colorScheme: "light",
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <RootShell locale="ar" fontClass={`${poppins.variable} ${tajawal.variable}`}>
      {children}
    </RootShell>
  );
}
