"use client";

import * as React from "react";
import { Button } from "@/components/ui/Button";
import { Spinner } from "@/components/ui/Modal";
import { notify } from "@/lib/notify";
import { friendlyMessage } from "@/lib/useResource";
import { ProductNav } from "./ProductNav";
import { StatusPanel } from "./StatusPanel";
import { useDashboardUser } from "@/components/shell/DashboardShell";
import { fetchProductHeader, type ProductHeader } from "@/lib/api/product-pages";
import { publishProduct, setProductAvailability } from "@/lib/api/products";

/**
 * The storefront app (a separate Next.js property, port 3001 in dev). Same
 * constant the products list and marketing nav already read — inlined at build
 * time, so it is a stable domain, not a per-deploy setting. See the Dockerfile.
 */
const PRODUCTS_URL = process.env.NEXT_PUBLIC_PRODUCTS_URL ?? "http://localhost:3001";

/**
 * STATUS — where the product sits in the approval workflow, and the moves this
 * user may make on it.
 *
 * ITS OWN PAGE, not a panel bolted to the information form. Editing a product
 * and deciding whether it goes live are different acts held by different
 * people: the three gates (moderator, call centre, admin) are three separate
 * permissions, and none of them is `products.manage`. A panel sitting above the
 * title field made "fix a typo" and "publish to the marketplace" look like one
 * screen's worth of work.
 *
 * The buttons are whatever the SERVER returned for this user — see
 * `StatusPanel`. Nothing here invents a transition.
 */
export function StatusPage({ productId }: { productId: number }) {
  const user = useDashboardUser();
  const canPublish = (user?.permissions ?? []).includes("products.publish");
  const canManage = (user?.permissions ?? []).includes("products.manage");

  const [header, setHeader] = React.useState<ProductHeader | null>(null);
  /** LOAD failure only; the publish action toasts like every other mutation. */
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [confirming, setConfirming] = React.useState(false);
  const [visBusy, setVisBusy] = React.useState(false);

  const load = React.useCallback(() => {
    fetchProductHeader(productId)
      .then((h) => {
        setLoadError(null);
        setHeader(h);
      })
      .catch((e: unknown) => setLoadError(friendlyMessage(e).message));
  }, [productId]);

  React.useEffect(load, [load]);

  /**
   * Direct publish — walks all three gates in one action. A separate grant from
   * the three gate permissions on purpose: those are "I am one reviewer in the
   * chain", this is "skip the chain", which is its own, narrower trust.
   */
  const publish = async (): Promise<void> => {
    setConfirming(false);
    setBusy(true);
    try {
      await publishProduct(productId);
      notify.success("Product published");
      load();
    } catch (e) {
      const { message, reference } = friendlyMessage(e);
      notify.error(message, {
        title: "The publish failed",
        reference: reference ?? undefined,
      });
    } finally {
      setBusy(false);
    }
  };

  /** Show / hide the product in the storefront listings (`availability`). */
  const toggleVisibility = async (next: boolean): Promise<void> => {
    setVisBusy(true);
    try {
      await setProductAvailability(productId, next);
      notify.success(
        next ? "Product shown on the storefront" : "Product hidden from the storefront",
      );
      load();
    } catch (e) {
      const { message, reference } = friendlyMessage(e);
      notify.error(message, {
        title: "Could not change visibility",
        reference: reference ?? undefined,
      });
    } finally {
      setVisBusy(false);
    }
  };

  const live = header?.status === "accepted_admin";

  return (
    <div className="space-y-4">
      <ProductNav productId={productId} />

      {loadError && (
        <p className="rounded-[var(--radius-md)] bg-danger/10 px-3 py-2 text-xs text-danger">
          {loadError}
        </p>
      )}

      {/* The gate-by-gate workflow, drawn in full. Its own component because the
          create wizard and this page both need it and neither owns it. */}
      <StatusPanel productId={productId} onMoved={load} flow />

      {/*
        THE SUMMARY STRIP — three facts and one door.

        It replaced a four-tile "Where this stands" grid that repeated the status
        the panel above already showed and added two numbers (markets, orderable)
        that belong to the Markets and Stock tabs. Removed on the owner's call:
        this page answers "where is it in the workflow, is it public, and how
        many units are behind it" — anything else sends the reader to a tab that
        owns the number properly.
      */}
      <section className="rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)] p-4">
        <div className="flex flex-wrap items-center gap-x-8 gap-y-4">
          <Fact label="Status">
            <span
              className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-bold text-white ${
                live
                  ? "bg-success"
                  : header?.status?.startsWith("rejected")
                    ? "bg-danger"
                    : "bg-[var(--brand)]"
              }`}
            >
              {header?.statusLabel ?? "…"}
            </span>
          </Fact>

          <Fact label="Marketplace">
            <span
              className={`text-sm font-semibold ${live ? "text-success" : "text-[var(--text-muted)]"}`}
            >
              {header ? (live ? "Public" : "Not public") : "…"}
            </span>
          </Fact>

          <Fact label="Units">
            <span
              className={`text-sm font-semibold ${
                header && header.totalStock === 0
                  ? "text-danger"
                  : "text-[var(--text-strong)]"
              }`}
            >
              {header ? header.totalStock.toLocaleString() : "…"}
            </span>
          </Fact>

          {canManage && (
            <Fact label="Listed">
              <button
                type="button"
                role="checkbox"
                aria-checked={header?.availability ?? false}
                disabled={visBusy || !live || !header}
                onClick={() => void toggleVisibility(!(header?.availability ?? false))}
                title={
                  live
                    ? "Show / hide this product in the storefront listings"
                    : "Available once the product is accepted by an admin"
                }
                className={`inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
                  header?.availability
                    ? "bg-success/15 text-success"
                    : "bg-[var(--surface-sunken)] text-[var(--text-muted)]"
                }`}
              >
                <span
                  className={`grid h-4 w-4 place-items-center rounded ${
                    header?.availability ? "bg-success text-white" : "border border-[var(--border)]"
                  }`}
                >
                  {header?.availability ? "✓" : ""}
                </span>
                {header?.availability ? "Shown" : "Hidden"}
              </button>
            </Fact>
          )}

          {/*
            The door to the storefront. Rendered ONLY when the product is really
            live — a "View on marketplace" button on a product the storefront
            will 404 is worse than no button. Cross-property, so a plain <a>
            with target/rel rather than next/link: the storefront is a separate
            Next app on its own domain and there is no client route to it.
          */}
          {live && header?.slug && (
            <a
              href={`${PRODUCTS_URL}/product/${header.slug}`}
              target="_blank"
              rel="noreferrer"
              className="ms-auto"
            >
              <Button size="sm" variant="outline">
                View on marketplace ↗
              </Button>
            </a>
          )}
        </div>

        {/*
          Hidden, not disabled, for a user without `products.publish` — the same
          rule the nav and StatusPanel follow. Offering a button the server will
          refuse is the same defect as no check at all, only later and more
          confusingly.
        */}
        {canPublish && !live && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border)] pt-4">
            <p className="text-xs text-[var(--text-body)]">
              Publish directly — walks all three approval gates in one action.
            </p>
            <Button size="sm" disabled={busy} onClick={() => setConfirming(true)}>
              {busy && <Spinner />}
              Publish now
            </Button>
          </div>
        )}
      </section>

      {confirming && (
        <div className="rounded-[var(--radius-lg)] border border-warning/40 bg-warning/5 p-4">
          <p className="text-sm font-semibold">Publish this product?</p>
          <p className="mt-1 text-xs text-[var(--text-body)]">
            It goes live on the public marketplace immediately, skipping the
            moderator, call-centre and admin reviews.
          </p>
          <div className="mt-3 flex items-center gap-2">
            <Button size="sm" onClick={() => void publish()}>
              Yes, publish
            </Button>
            <Button size="sm" variant="outline" onClick={() => setConfirming(false)}>
              Cancel
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

function Fact({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-body)]">
        {label}
      </p>
      <div className="mt-1">{children}</div>
    </div>
  );
}
