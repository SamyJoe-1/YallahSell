import type { Store } from "@/lib/store";
import { storeCopy } from "@/lib/store.copy";
import { themeOf } from "@/lib/store.themes";
import { storeFontClass } from "@/lib/store.fonts";
import { Pixels } from "@/components/landing/Pixels";
import { StoreProvider } from "./StoreClient";
import { StoreFooter, StoreHeader } from "./StoreBlocks";
import { StoreChrome } from "./StoreChrome";

/**
 * The store's outer frame: colours, theme, type, header, footer, cart. Used
 * by the live store layout AND by the editor's live preview, so a theme or
 * colour change in the dashboard is drawn by exactly the code the shoppers
 * get.
 *
 * Colours: three validated hexes from the store (brand, buttons, accent) are
 * the only per-store CSS; everything else is `store.css` + the theme sheet.
 * `preview` leaves out the ad pixels — an editor session is not a visit.
 */
export function StoreFrame({
  store,
  preview = false,
  children,
}: {
  store: Store;
  preview?: boolean;
  children: React.ReactNode;
}) {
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
      data-preview={preview ? "1" : undefined}
      dir={store.locale === "ar" ? "rtl" : "ltr"}
      lang={store.locale}
      style={style}
    >
      {theme.css ? <link rel="stylesheet" href={theme.css} precedence="store-theme" /> : null}
      {/* 085 — the seller's store-wide pixels: page view on every store page,
          purchase fired by the checkout on an order the API accepted. */}
      {preview ? null : <Pixels pixels={store.pixels} />}
      <StoreProvider value={{ slug: store.slug, base: store.base, locale: store.locale, copy, landingMode: store.landingMode }}>
        <StoreChrome landingMode={store.landingMode}>
          <StoreHeader store={store} copy={copy} />
        </StoreChrome>
        <main className="st-main">{children}</main>
        <StoreChrome landingMode={store.landingMode}>
          <StoreFooter store={store} copy={copy} />
        </StoreChrome>
      </StoreProvider>
    </div>
  );
}
