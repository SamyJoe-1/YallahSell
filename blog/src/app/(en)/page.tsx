import type { Metadata } from "next";
import { HomeView } from "@/components/views/HomeView";
import { pageMeta } from "@/lib/seo";
import { localePath, t } from "@/lib/i18n";

export const revalidate = 3600;

export const metadata: Metadata = pageMeta({
  locale: "en",
  title: `${t("en").brand} — ${t("en").tagline}`,
  description: t("en").tagline,
  path: localePath("en", "/"),
  alternates: { en: "/", ar: "/ar" },
});

export default function Page() {
  return <HomeView locale="en" />;
}
