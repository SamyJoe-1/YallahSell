import type { Metadata } from "next";
import { ComingSoon } from "./ComingSoon";

/**
 * Product detail — placeholder BY OWNER INSTRUCTION ("entirely forget about
 * it, just make coming soon"). The route exists so cards, search suggestions
 * and future sitemaps already point at their permanent URLs; the real page
 * drops in here without touching anything that links to it.
 */
export const metadata: Metadata = {
  title: "Coming soon",
  robots: { index: false }, // never index a placeholder
};

export default function ProductPage() {
  return <ComingSoon />;
}
