"use client";

import * as React from "react";
import { Card, CardBody, CardTitle, CardDescription } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Alert } from "@/components/ui/Alert";
import { Skeleton } from "@/components/shell/Skeleton";
import {
  fetchCatalogShuffleStatus,
  shuffleCatalogOrder,
  type CatalogShuffleStatus,
} from "@/lib/api/settings";
import { notify } from "@/lib/notify";
import { friendlyMessage } from "@/lib/useResource";

const fmt = (iso: string | null): string =>
  iso ? new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : "Never";

/**
 * Storefront product order. One button re-deals the order of every product on
 * catalog.yallahsell.com (home rails, All Products "Featured", filtered lists):
 * random, with the first slots always Top Selling. It also runs by itself
 * monthly. The two-step confirm is because a shuffle overwrites every
 * product's sort number and cannot be undone — only re-rolled.
 */
export function CatalogOrderCard() {
  const [status, setStatus] = React.useState<CatalogShuffleStatus | null>(null);
  const [error, setError] = React.useState<string | undefined>();
  const [confirming, setConfirming] = React.useState(false);
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => {
    fetchCatalogShuffleStatus()
      .then(setStatus)
      .catch((e) => setError(friendlyMessage(e).message));
  }, []);

  const onShuffle = async (): Promise<void> => {
    setBusy(true);
    try {
      setStatus(await shuffleCatalogOrder());
      setConfirming(false);
      notify.success("Product order shuffled — the storefront refreshes within seconds");
    } catch (e) {
      const { message, reference } = friendlyMessage(e);
      notify.error(message, { title: "Could not shuffle", reference: reference ?? undefined });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <CardBody className="space-y-4">
        <div>
          <CardTitle>Storefront product order</CardTitle>
          <CardDescription>
            Re-deals the order of every product on the catalog: random everywhere, with the first{" "}
            {status?.topCount ?? 5} always Top Selling. The order stays the same for everyone until the next
            shuffle, which also runs automatically every {status?.intervalDays ?? 30} days.
          </CardDescription>
        </div>

        {error && <Alert tone="error">{error}</Alert>}
        {!status && !error && <Skeleton className="h-4 w-64" />}

        {status && (
          <dl className="grid gap-1 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-xs text-[var(--text-muted)]">Last shuffled</dt>
              <dd>
                {fmt(status.lastShuffledAt)}
                {status.trigger && ` (${status.trigger === "monthly" ? "automatic" : "manual"})`}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-[var(--text-muted)]">Next automatic shuffle</dt>
              <dd>{status.nextAutoAt ? fmt(status.nextAutoAt) : "Soon (never shuffled yet)"}</dd>
            </div>
          </dl>
        )}

        {!confirming ? (
          <Button variant="secondary" disabled={!status} onClick={() => setConfirming(true)}>
            Shuffle product order now
          </Button>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-sm">This replaces the current order of all products. Continue?</p>
            <Button loading={busy} onClick={() => void onShuffle()}>
              Yes, shuffle
            </Button>
            <Button variant="secondary" disabled={busy} onClick={() => setConfirming(false)}>
              Cancel
            </Button>
          </div>
        )}
      </CardBody>
    </Card>
  );
}
