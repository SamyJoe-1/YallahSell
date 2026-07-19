import type { Metadata } from "next";
import { ComingSoon } from "@/components/marketing/ComingSoon";

export const metadata: Metadata = {
  title: "Products",
  description: "Browse the ClickShare product catalog — coming soon.",
  robots: { index: false, follow: true },
};

export default function ProductsPage() {
  return <ComingSoon pageTitle="Products" />;
}
