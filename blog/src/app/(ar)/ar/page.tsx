import type { Metadata } from "next";
import { HomeView } from "@/components/views/HomeView";
import { pageMeta } from "@/lib/seo";
import { localePath, t } from "@/lib/i18n";

export const revalidate = 3600;

export const metadata: Metadata = pageMeta({
  locale: "ar",
  title: `${t("ar").brand} — ${t("ar").tagline}`,
  description: t("ar").tagline,
  path: localePath("ar", "/"),
  alternates: { en: "/", ar: "/ar" },
});

export default function Page() {
  return <HomeView locale="ar" />;
}
