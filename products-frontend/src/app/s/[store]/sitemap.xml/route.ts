import { fetchStore, storeCanonical } from "@/lib/store";

/**
 * 090 — `/sitemap.xml` on a store's own host: every public page of THIS
 * store, on its canonical origin. Bounded by the store itself (≤200 products).
 */
export const revalidate = 21600;

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export async function GET(_req: Request, { params }: { params: Promise<{ store: string }> }) {
  const { store: param } = await params;
  const store = await fetchStore(param).catch(() => null);
  if (!store) return new Response("Not found", { status: 404 });
  const urls = [
    storeCanonical(store),
    storeCanonical(store, "/c/all"),
    ...store.categories.map((c) => storeCanonical(store, `/c/${c.slug}`)),
    ...store.products.map((p) => storeCanonical(store, `/p/${p.slug}`)),
  ];
  const xml =
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
    urls.map((u) => `  <url><loc>${esc(u)}</loc></url>`).join("\n") +
    `\n</urlset>\n`;
  return new Response(xml, { headers: { "content-type": "application/xml; charset=utf-8" } });
}
