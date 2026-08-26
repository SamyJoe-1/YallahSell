import { SITE } from "@/lib/site";
import { ogCard, OG_SIZE, OG_CONTENT_TYPE } from "@/lib/og/card";

/**
 * Default share card for the storefront. Product pages override it with the
 * product's own photo; the homepage, /all-products and every facet landing
 * page inherit this one.
 */
export const alt = "YallahSell Products — winning products for dropshipping and sourcing";
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

export default function Image() {
  return ogCard({
    title: "Winning products, ready to ship across the Gulf.",
    subtitle:
      "Sourced, verified and stocked — with supply price, stock and delivery shown per market.",
    domain: new URL(SITE.url).host,
  });
}
