import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { SITE } from "@/lib/site";
import { fetchStore, type StoreProduct, storeCanonical } from "@/lib/store";
import { fill, storeCopy } from "@/lib/store.copy";
import { localeDigits } from "@/lib/text";
import { Breadcrumbs, ProductCard } from "@/components/store/StoreBlocks";
import { SortSelect } from "@/components/store/StorePageClient";

/**
 * `/s/[store]/c/[category]` — a category, or `all`, with search (`?q=`) and
 * sorting (`?sort=`). The whole store catalogue is already in the cached store
 * document (capped at 200 products server-side), so filtering and sorting are
 * done on the server render from that document — no extra API query per
 * combination, and every combination is crawlable HTML.
 *
 * Search and sort variants are `noindex` with a canonical to the clean
 * category URL: thin near-duplicates must not dilute the page that ranks.
 */
export const revalidate = 21600;

type Sort = "default" | "best" | "new" | "low" | "high";
const SORTS: Sort[] = ["default", "best", "new", "low", "high"];

export async function generateMetadata({
  params,
  searchParams,
}: {
  params: Promise<{ store: string; category: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}): Promise<Metadata> {
  const { store: slug, category } = await params;
  const sp = await searchParams;
  const store = await fetchStore(slug);
  if (!store) return { robots: { index: false, follow: false } };
  const copy = storeCopy(store.locale);
  const cat = store.categories.find((c) => c.slug === category);
  const name = cat?.name ?? copy.allProducts;
  const url = storeCanonical(store, `/c/${category}`);
  const variant = Boolean(sp.q || sp.sort);
  return {
    title: { absolute: `${name} | ${store.name}` },
    description: `${name} — ${store.name}`,
    alternates: { canonical: url },
    robots: variant ? { index: false, follow: true } : undefined,
  };
}

export default async function StoreCategory({
  params,
  searchParams,
}: {
  params: Promise<{ store: string; category: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { store: slug, category } = await params;
  const sp = await searchParams;
  const store = await fetchStore(slug);
  if (!store) notFound();
  const copy = storeCopy(store.locale);
  const base = store.base;

  const cat = category === "all" ? null : store.categories.find((c) => c.slug === category);
  if (category !== "all" && !cat) notFound();

  const q = typeof sp.q === "string" ? sp.q.trim().slice(0, 80) : "";
  const sort: Sort = SORTS.includes(sp.sort as Sort) ? (sp.sort as Sort) : "default";
  const needle = q.toLowerCase();

  let list: StoreProduct[] = store.products.filter(
    (p) => (!cat || p.categoryId === cat.id) && (!needle || p.title.toLowerCase().includes(needle)),
  );
  const num = (p: StoreProduct) => Number(p.price.amount);
  if (sort === "best") list = [...list].sort((a, b) => b.ordersCount - a.ordersCount);
  if (sort === "new") list = [...list].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  if (sort === "low") list = [...list].sort((a, b) => num(a) - num(b));
  if (sort === "high") list = [...list].sort((a, b) => num(b) - num(a));

  const title = q ? `"${q}"` : (cat?.name ?? copy.allProducts);

  return (
    <>
      <section className="st-pagehead">
        <div className="st-wrap">
          <Breadcrumbs
            items={[{ href: base || "/", label: copy.breadcrumbHome }, { label: cat?.name ?? copy.allProducts }]}
          />
          <h1>{title}</h1>
          <nav className="st-pagehead-cats">
            <Link href={`${base}/c/all`} aria-current={!cat ? "page" : undefined}>
              {copy.allProducts}
            </Link>
            {store.categories.map((c) => (
              <Link key={c.id} href={`${base}/c/${c.slug}`} aria-current={cat?.id === c.id ? "page" : undefined}>
                {c.name}
              </Link>
            ))}
          </nav>
        </div>
      </section>

      <section className="st-wrap st-section">
        <div className="st-toolbar">
          <span className="st-count">{fill(copy.results, { n: localeDigits(list.length, store.locale) })}</span>
          <SortSelect
            value={sort}
            options={[
              { value: "default", label: copy.sortDefault },
              { value: "best", label: copy.sortBest },
              { value: "new", label: copy.sortNew },
              { value: "low", label: copy.sortLow },
              { value: "high", label: copy.sortHigh },
            ]}
          />
        </div>
        {list.length ? (
          <div className="st-grid st-grid-cat">
            {list.map((p, i) => (
              <ProductCard key={p.pageId} p={p} store={store} copy={copy} priority={i < 4} />
            ))}
          </div>
        ) : (
          <p className="st-empty-text">{copy.noResults}</p>
        )}
      </section>
    </>
  );
}
