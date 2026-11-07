"use client";

import * as React from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { notify } from "@/lib/notify";
import { friendlyMessage } from "@/lib/useResource";
import {
  bulkDeleteProducts,
  bulkMoveProducts,
  type BulkProductsResult,
} from "@/lib/api/admin-mutations";

export type ProductBulkKind = "delete" | "pending" | "live";

const COPY: Record<ProductBulkKind, { title: string; body: string; confirm: string }> = {
  delete: {
    title: "Delete selected products?",
    body: "Products that are Live or Hidden are skipped automatically. The rest are archived and can be restored from the Archive.",
    confirm: "Delete",
  },
  pending: {
    title: "Move selected products to Moderator Approval?",
    body: "Each product is moved only if your approval permissions allow it. The rest are skipped and listed.",
    confirm: "Move to pending",
  },
  live: {
    title: "Move selected products to Accepted (Live)?",
    body: "Each product is moved only if your approval permissions allow it. The rest are skipped and listed.",
    confirm: "Move to live",
  },
};

/**
 * One confirm + result dialog for the three bulk actions on the Products list.
 * The server decides per product; this only shows what happened.
 */
export function ProductBulkDialog({
  kind,
  ids,
  onClose,
  onDone,
}: {
  kind: ProductBulkKind | null;
  ids: number[];
  onClose: () => void;
  onDone: () => void;
}) {
  const [busy, setBusy] = React.useState(false);
  const [result, setResult] = React.useState<BulkProductsResult | null>(null);
  const copy = kind ? COPY[kind] : COPY.delete;

  React.useEffect(() => {
    if (kind) setResult(null);
  }, [kind]);

  const close = (): void => {
    if (result) onDone();
    onClose();
  };

  const run = (): void => {
    if (!kind) return;
    setBusy(true);
    const call =
      kind === "delete"
        ? bulkDeleteProducts(ids)
        : bulkMoveProducts(ids, kind === "live" ? "accepted_admin" : "moderator_approval");
    call
      .then((r) => {
        if (r.skipped.length === 0) {
          notify.success(`${r.done} product(s) updated.`);
          onDone();
          onClose();
        } else {
          setResult(r);
        }
      })
      .catch((e: unknown) => notify.error(friendlyMessage(e).message))
      .finally(() => setBusy(false));
  };

  return (
    <Modal
      open={kind !== null}
      onClose={close}
      busy={busy}
      size="sm"
      tone={kind === "delete" && !result ? "danger" : undefined}
      title={result ? `${result.done} done, ${result.skipped.length} skipped` : `${copy.title}`}
      footer={
        result ? (
          <Button size="sm" onClick={close}>
            Close
          </Button>
        ) : (
          <>
            <Button variant="outline" size="sm" onClick={close} disabled={busy}>
              Cancel
            </Button>
            <Button
              size="sm"
              variant={kind === "delete" ? "danger" : undefined}
              onClick={run}
              loading={busy}
            >
              {copy.confirm} ({ids.length})
            </Button>
          </>
        )
      }
    >
      {result ? (
        <ul className="flex max-h-64 flex-col gap-2 overflow-y-auto text-sm">
          {result.skipped.map((s) => (
            <li key={s.id}>
              <span className="font-medium">
                #{s.id} · {s.title}
              </span>
              <span className="block text-xs text-[var(--text-muted)]">{s.reason}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-[var(--text-body)]">{copy.body}</p>
      )}
    </Modal>
  );
}
