"use client";

import * as React from "react";
import type { LandingPage, LandingSku } from "@/lib/landing";
import { useAddToCart, useStore } from "@/components/store/StoreClient";
import { CartIcon } from "./icons";

/**
 * "Add to cart" inside a landing template, when the template is a STORE product
 * page. Set only by the store route: a standalone `/lp/` page has no store, so
 * no provider, and the button renders nothing there.
 */
const Ctx = React.createContext<string | null>(null);

export function LandingCartProvider({ countryCode, children }: { countryCode: string; children: React.ReactNode }) {
  return <Ctx.Provider value={countryCode}>{children}</Ctx.Provider>;
}

export function LandingAddToCart(props: { page: LandingPage; sku: LandingSku | undefined; qty: number }) {
  const countryCode = React.useContext(Ctx);
  return countryCode === null ? null : <Button {...props} countryCode={countryCode} />;
}

function Button({
  page,
  sku,
  qty,
  countryCode,
}: {
  page: LandingPage;
  sku: LandingSku | undefined;
  qty: number;
  countryCode: string;
}) {
  const { copy } = useStore();
  const addToCart = useAddToCart();
  if (!sku?.inStock) return null;

  return (
    <button
      type="button"
      className="lp-addcart"
      onClick={() =>
        addToCart({
          pageId: page.id,
          slug: page.slug,
          skuCode: sku.code,
          title: page.title,
          variety: page.varieties
            .map((g) => g.values.find((v) => v.value === sku.selection.find((s) => s.key === g.key)?.value)?.label)
            .filter(Boolean)
            .join(" · "),
          image: page.images[sku.imageIndex ?? 0]?.url ?? page.images[0]?.url ?? null,
          unit: sku.price,
          offers: page.offers,
          qty,
          countryCode,
        })
      }
    >
      <CartIcon />
      {copy.addToCart}
    </button>
  );
}
