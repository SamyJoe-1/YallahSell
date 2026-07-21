import { redirect } from "next/navigation";

/**
 * "Products" is not a page of this property — it is the products SUBDOMAIN
 * (its own Next app in products-frontend/, products.<domain> in production).
 * This route survives only as a server-side redirect so old links, typed URLs
 * and the navbar entry all land on the real catalog.
 */
const PRODUCTS_URL =
  process.env.NEXT_PUBLIC_PRODUCTS_URL ?? "http://localhost:3001";

export default function ProductsPage() {
  redirect(PRODUCTS_URL);
}
