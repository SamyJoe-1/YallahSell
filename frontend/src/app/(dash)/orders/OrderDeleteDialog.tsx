"use client";

import * as React from "react";
import { Modal, Spinner } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { useI18n } from "@/lib/i18n";
import { notify } from "@/lib/notify";
import { friendlyMessage } from "@/lib/useResource";
import { archiveManyEntities } from "@/lib/api/admin-mutations";
import {
  fetchOrderDeletePreview,
  type OrderDeletePreview,
} from "@/lib/api/orders";

/**
 * Delete (= archive) one or more orders from the queue.
 *
 * ONE dialog for the row action and the bulk action — both hand it a list of
 * ids and the copy adapts, exactly like AssignOrderDialog.
 *
 * WHY IT ASKS THE SERVER FIRST
 * Archiving an order hides its whole tree — lines, calls, held stock, ledger
 * rows — without touching any of it (the `order` cascade plan is childless, so
 * a restore brings the tree back exactly). The preview reports what is attached
 * so the confirmation is honest, and names the orders it must refuse: once an
 * order is financially settled, hiding it would put a hole in the wallet
 * ledger, so those are excluded from the batch rather than silently archived.
 *
 * Nothing is hard-deleted. The batch this creates is restorable as a unit from
 * the Archive section.
 */
interface Props {
  open: boolean;
  /** Orders to archive. Empty renders nothing actionable. */
  orderIds: string[];
  onClose: () => void;
  /** Fired after a successful archive so the list can refetch + drop selection. */
  onDone: () => void;
}

export function OrderDeleteDialog({ open, orderIds, onClose, onDone }: Props) {
  const { t } = useI18n();
  // The parent keys this component by the selection, so every open is a fresh
  // mount — initial state IS the reset state and the effect only fetches.
  const [preview, setPreview] = React.useState<OrderDeletePreview | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [busy, setBusy] = React.useState(false);
  const [previewError, setPreviewError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!open || orderIds.length === 0) return;
    let cancelled = false;
    fetchOrderDeletePreview(orderIds)
      .then((p) => !cancelled && setPreview(p))
      .catch((e: unknown) => !cancelled && setPreviewError(friendlyMessage(e).message))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [open, orderIds]);

  const blockedIds = React.useMemo(
    () => new Set((preview?.blockers ?? []).map((b) => b.id)),
    [preview],
  );
  const archivableIds = React.useMemo(
    () => orderIds.filter((id) => !blockedIds.has(id)),
    [orderIds, blockedIds],
  );

  const count = archivableIds.length;
  const links = (preview?.links ?? []).filter((l) => l.count > 0);

  const confirm = async (): Promise<void> => {
    if (count === 0) return;
    setBusy(true);
    try {
      await archiveManyEntities("order", archivableIds);
      notify.success(
        count === 1
          ? t("orders.deleteDoneOne")
          : t("orders.deleteDone", { n: count }),
      );
      onDone();
      onClose();
    } catch (e) {
      const { message, reference } = friendlyMessage(e);
      notify.error(message, { reference: reference ?? undefined });
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      busy={busy}
      loading={loading}
      tone="danger"
      title={t("orders.deleteTitle")}
      description={t("orders.deleteSubtitle")}
      footer={
        <>
          <Button size="sm" variant="outline" onClick={onClose} disabled={busy}>
            {t("common.cancel")}
          </Button>
          <Button
            size="sm"
            variant="danger"
            onClick={() => void confirm()}
            disabled={busy || loading || count === 0}
          >
            {busy && <Spinner />}
            {count > 0
              ? t("orders.deleteConfirm", { n: count })
              : t("orders.deleteNothing")}
          </Button>
        </>
      }
    >
      {!loading && preview && (
        <div className="flex flex-col gap-3">
          {count > 0 && (
            <p className="text-sm text-[var(--text-body)]">
              {count === 1
                ? t("orders.deleteBodyOne")
                : t("orders.deleteBody", { n: count })}
            </p>
          )}

          {links.length > 0 && (
            <div className="flex flex-col gap-1">
              <p className="text-xs font-medium text-[var(--text-muted)]">
                {t("orders.deleteLinksTitle")}
              </p>
              <ul className="divide-y divide-[var(--border)] rounded-[var(--radius-md)] border border-[var(--border)]">
                {links.map((l) => (
                  <li
                    key={l.label}
                    className="flex items-center justify-between px-3 py-1.5 text-xs"
                  >
                    <span className="text-[var(--text-body)]">{l.label}</span>
                    <span className="font-semibold tabular-nums">{l.count}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {preview.blockers.length > 0 && (
            <div className="flex flex-col gap-1">
              <p className="text-xs font-medium text-warning">
                {t("orders.deleteBlockedTitle", { n: preview.blockers.length })}
              </p>
              <ul className="rounded-[var(--radius-md)] bg-warning/10 px-3 py-2 text-xs text-warning">
                {preview.blockers.map((b) => (
                  <li key={b.id}>
                    <strong>{b.reference}</strong> — {b.reason}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {previewError && (
        <p className="rounded-[var(--radius-md)] bg-danger/10 px-3 py-2 text-xs text-danger">
          {previewError}
        </p>
      )}
    </Modal>
  );
}
