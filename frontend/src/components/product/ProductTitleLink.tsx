"use client";

import * as React from "react";
import { fetchProductPrivateLink } from "@/lib/api/admin";
import { notify } from "@/lib/notify";
import { cn } from "@/lib/cn";

const PRODUCTS_URL = process.env.NEXT_PUBLIC_PRODUCTS_URL ?? "http://localhost:3001";

export type StorefrontKind = "public" | "private" | null | undefined;

/**
 * A product title that opens the product's storefront page, same rule as the
 * /products "View" action:
 *   public  → live on the dropshipping market: `/product/<slug>`
 *   private → approved but unlisted (services): the signed `/p/<token>` link,
 *             fetched on click (tab opened first so it is not popup-blocked)
 *   none    → not approved: plain text, nothing to open.
 */
export function ProductTitleLink({
  productId,
  slug,
  storefront,
  className,
  children,
}: {
  productId: string;
  slug: string | null | undefined;
  storefront: StorefrontKind;
  className?: string;
  children: React.ReactNode;
}): React.JSX.Element {
  if (storefront === "public" && slug) {
    return (
      <a
        href={`${PRODUCTS_URL}/product/${slug}`}
        target="_blank"
        rel="noopener"
        onClick={(e) => e.stopPropagation()}
        className={cn("hover:text-primary-600 hover:underline", className)}
      >
        {children}
      </a>
    );
  }
  if (storefront === "private") {
    const open = async (e: React.MouseEvent): Promise<void> => {
      e.stopPropagation();
      const tab = window.open("", "_blank");
      if (!tab) return;
      tab.opener = null;
      try {
        const path = await fetchProductPrivateLink(Number(productId));
        tab.location.href = `${PRODUCTS_URL}${path}`;
      } catch (err) {
        tab.close();
        notify.error(err instanceof Error ? err.message : "Could not open the product link.");
      }
    };
    return (
      <button
        type="button"
        onClick={open}
        className={cn("text-start hover:text-primary-600 hover:underline", className)}
      >
        {children}
      </button>
    );
  }
  return <>{children}</>;
}
