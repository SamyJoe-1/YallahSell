"use client";
import { hasMerchantActions } from "@/lib/dashboard-kind";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/cn";
import { Button } from "@/components/ui/Button";
import { EyeIcon } from "@/components/table/cells";
import { useDashboardUser } from "@/components/shell/DashboardShell";
import { fetchProductHeader } from "@/lib/api/product-pages";

/**
 * The storefront app (a separate Next.js property, port 3001 in dev). Same
 * constant every other "open the public page" call site reads — see
 * `InformationPage`/`StatusPage`/the products list.
 */
const PRODUCTS_URL = process.env.NEXT_PUBLIC_PRODUCTS_URL ?? "http://localhost:3001";

/**
 * The buttons that move between a product's dedicated pages.
 *
 * Each page owns one part of the product and one permission. A part the signed
 * in user may not edit is NOT RENDERED — not disabled, not greyed. Offering a
 * button the server will refuse is the same defect as no check at all, only
 * discovered later and more confusingly (the rule `StatusPanel` already
 * follows).
 *
 * Reading is uniform (`products.view`): whoever may open the product may see
 * every tab. The permissions below decide who may CHANGE what, and a per-page
 * read grant would only produce a nav bar with holes in it.
 */

const PARTS = [
  {
    key: "edit",
    label: "Information",
    href: (id: number) => `/products/${id}/edit`,
    permission: "products.manage",
    hint: "Title, description, category, thumbnail, gallery, slug, keywords",
  },
  {
    key: "skus",
    label: "Markets & SKUs",
    href: (id: number) => `/products/${id}/skus`,
    permission: "products.skus",
    hint: "Countries, variants, SKU codes, shipping profiles, prices",
  },
  {
    key: "stock",
    label: "Stock",
    href: (id: number) => `/products/${id}/stock`,
    permission: "products.stock",
    hint: "Units in and out, per SKU, with its movement log",
  },
  {
    key: "status",
    label: "Status",
    href: (id: number) => `/products/${id}/status`,
    // `products.view`, unlike its three neighbours. The approval workflow is
    // gated PER TRANSITION inside ProductStatusService — which gate the product
    // currently sits at decides which permission a move needs, and that is not
    // knowable from here. A reviewer who may not act simply sees an empty list
    // of moves, so the tab itself is open to anyone who may see the product.
    permission: "products.view",
    hint: "Approval workflow — where this product stands and who may move it",
  },
] as const;

/**
 * Just enough of the header to decide whether the public page exists — the
 * same three columns `publicProductSql` (backend `catalog/product-status.ts`)
 * ANDs together for the storefront's own single-product query. Deliberately
 * NOT `availability`: that column means "in stock", and 009 exists precisely
 * because an out-of-stock product must stay visible. Re-adding it here would
 * reintroduce the exact bug that migration fixed.
 */
interface ViewGate {
  status: string;
  isDropshipping: boolean;
  slug: string;
}

export function ProductNav({ productId }: { productId: number }) {
  const pathname = usePathname() ?? "";
  const user = useDashboardUser();
  const permissions = user?.permissions ?? [];

  const [gate, setGate] = React.useState<ViewGate | null>(null);
  React.useEffect(() => {
    let cancelled = false;
    fetchProductHeader(productId)
      .then((h) => {
        if (!cancelled) {
          setGate({ status: h.status, isDropshipping: h.isDropshipping, slug: h.slug });
        }
      })
      // Silent: the "View" button simply stays absent — a product being
      // unreachable here is not this component's error to surface, the page
      // below it already loads (and reports on) the same product.
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [productId]);

  // Live on the public marketplace ⇔ status = accepted_admin AND
  // isDropshipping — the exact predicate `publicProductSql` enforces
  // server-side. A wholesale-only or not-yet-accepted product has no public
  // page to link to, so the button is not rendered at all (not disabled —
  // offering a link the storefront will 404 is the same defect as offering a
  // button the server will refuse).
  const canView = gate?.status === "accepted_admin" && gate.isDropshipping;

  // A merchant never sees the approval workflow — not the tab, not the page
  // (the route guards itself too). They read their product's standing from the
  // status badge on the products list and the product header, nowhere else.
  const isMerchant = hasMerchantActions(user?.roleKey);

  const visible = PARTS.filter(
    (p) =>
      permissions.includes(p.permission) &&
      !(isMerchant && p.key === "status"),
  );

  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="inline-flex flex-wrap items-stretch overflow-hidden max-sm:flex max-sm:w-full rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] shadow-[var(--shadow-xs)]">
        {visible.map((p) => {
          const href = p.href(productId);
          // `startsWith`, so /stock/842 keeps the Stock button lit rather than
          // dropping the whole strip's active state on a detail page.
          const active = pathname === href || pathname.startsWith(`${href}/`);
          return (
            <Link
              key={p.key}
              href={href}
              title={p.hint}
              aria-current={active ? "page" : undefined}
              className={cn(
                // `--brand`, not `--color-primary` — the latter is not a token
                // (only the -50…-950 steps are), so it resolved to nothing and
                // the active tab rendered as white text on the plain surface.
                "h-9 whitespace-nowrap border-e border-[var(--border)] px-4 text-center max-sm:flex-auto max-sm:px-2 text-xs font-semibold leading-9 transition last:border-e-0",
                active
                  ? "bg-[var(--brand)] text-white shadow-[inset_0_-2px_0_0_rgba(0,0,0,0.18)]"
                  : "text-[var(--text-body)] hover:bg-[var(--surface-muted)] hover:text-[var(--text-heading)]",
              )}
            >
              {p.label}
            </Link>
          );
        })}
      </div>

      <div className="ms-auto flex items-center gap-2">
        {canView && (
          <a href={`${PRODUCTS_URL}/product/${gate.slug}`} target="_blank" rel="noreferrer">
            <Button size="sm" variant="outline">
              <EyeIcon />
              View
            </Button>
          </a>
        )}
        <Link href="/products">
          <Button size="sm" variant="outline">
            ← Products
          </Button>
        </Link>
      </div>
    </div>
  );
}

/**
 * The four product pages used to share a title block above their content —
 * "Part 1 — Information", the product's name, its status line. It was removed
 * on the owner's call: the same three facts were already on every page below it
 * (the title field, the Status tab, the SKU counts), and the lit tab now says
 * which part you are on. The nav alone is the page header.
 */
