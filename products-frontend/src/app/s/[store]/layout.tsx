import { notFound } from "next/navigation";
import { fetchStore } from "@/lib/store";
import { storeCopy } from "@/lib/store.copy";
import { StoreProvider } from "@/components/store/StoreClient";
import { StoreFooter, StoreHeader } from "@/components/store/StoreBlocks";
import { Pixels } from "@/components/landing/Pixels";
import { themeOf } from "@/lib/store.themes";
import { storeFontClass } from "@/lib/store.fonts";

/**
 * Every page of a merchant store shares this shell: announcement bar, header,
 * cart drawer, footer, mobile tab bar — under the merchant's brand, never ours
 * (`ShellGate` hides the platform chrome on `/s/*`).
 *
 * The store document is fetched here AND in each page; Next dedupes the two
 * identical cached fetches into one request per render.
 *
 * Colours: three validated hexes from the store (brand, buttons, accent) are
 * the only per-store CSS; everything else is `store.css` in our type scale.
 */
export default async function StoreShell({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ store: string }>;
}) {
  const { store: slug } = await params;
  const store = await fetchStore(slug);
  if (!store) notFound();

  const copy = storeCopy(store.locale);
  const hex = (v: string, d: string) => (/^#[0-9a-fA-F]{6}$/.test(v) ? v : d);
  const style = {
    ["--st-brand" as string]: hex(store.brandColor, "#2563ff"),
    ["--st-btn" as string]: hex(store.layout.buttonColor, "#2563ff"),
    ["--st-accent" as string]: hex(store.layout.accentColor, "#ffb642"),
  };

  // 087 — the theme: a data attribute every theme rule is scoped under, its
  // typeface's variable, and its stylesheet. React hoists the <link> into
  // <head> and holds paint until it has loaded, so there is no flash of the
  // base look; only the chosen theme's file is ever requested.
  const theme = themeOf(store.theme);
  return (
    <div
      className={`st ${storeFontClass(theme.font)}`}
      data-theme={theme.id}
      data-font={theme.font}
      dir={store.locale === "ar" ? "rtl" : "ltr"}
      lang={store.locale}
      style={style}
    >
      {theme.css ? <link rel="stylesheet" href={theme.css} precedence="store-theme" /> : null}
      {/* 085 — the seller's store-wide pixels: page view on every store page,
          purchase fired by the checkout on an order the API accepted. */}
      <Pixels pixels={store.pixels} />
      <StoreProvider value={{ slug: store.slug, locale: store.locale, copy }}>
        <StoreHeader store={store} copy={copy} />
        <main className="st-main">{children}</main>
        <StoreFooter store={store} copy={copy} />
      </StoreProvider>
    </div>
  );
}
