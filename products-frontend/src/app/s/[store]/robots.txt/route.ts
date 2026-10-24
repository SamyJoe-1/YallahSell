import { fetchStore, storeCanonical } from "@/lib/store";

/**
 * 090 — `/robots.txt` on a store's own host (src/proxy.ts rewrites it here).
 * The catalog host keeps its own `app/robots.ts`.
 */
export const revalidate = 21600;

export async function GET(_req: Request, { params }: { params: Promise<{ store: string }> }) {
  const { store: param } = await params;
  const store = await fetchStore(param).catch(() => null);
  const body = store
    ? `User-agent: *\nAllow: /\nDisallow: /cart\nDisallow: /checkout\nDisallow: /order-received\n\nSitemap: ${storeCanonical(store, "/sitemap.xml")}\n`
    : "User-agent: *\nDisallow: /\n";
  return new Response(body, { headers: { "content-type": "text/plain; charset=utf-8" } });
}
