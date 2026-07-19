import type { Metadata } from "next";
import { ComingSoon } from "@/components/marketing/ComingSoon";

export const metadata: Metadata = {
  title: "Academy",
  description: "Learn e-commerce with ClickShare Academy — coming soon.",
  robots: { index: false, follow: true },
};

export default function AcademyPage() {
  return <ComingSoon pageTitle="Academy" />;
}
