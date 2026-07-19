import type { Metadata } from "next";
import { ComingSoon } from "@/components/marketing/ComingSoon";

export const metadata: Metadata = {
  title: "Affiliate Program",
  description: "Earn with the ClickShare affiliate program — coming soon.",
  robots: { index: false, follow: true },
};

export default function AffiliatePage() {
  return <ComingSoon pageTitle="Affiliate Program" />;
}
