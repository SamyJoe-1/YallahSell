"use client";

import * as React from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { useI18n } from "@/lib/i18n";
import { notify } from "@/lib/notify";
import {
  bulkRefundOrders,
  bulkResetOrders,
  bulkSetOrdersPaid,
  type BulkTransitionResult,
} from "@/lib/api/orders";

/**
 * The selection-only order actions that need nothing but a confirmation:
 *
 *   paid   "Set as paid" — the COD cash for delivered, Payment-on orders has
 *          arrived; profit − fees is released to the wallet. BULK ONLY by the
 *          owner's rule, so there is deliberately no per-order twin of this.
 *   refund "Refund" — a delivered, PAID order is taken back: a negative wallet
 *          transaction mirrors its payout, it becomes `returned`, stock returns.
 *          Bulk only, all-or-nothing per order on the server.
 *   reset  Reset — unwinds stock and money (and `payment`) for every ticked order,
 *          from any status.
 *
 * Both run the server's per-order path in a loop with partial success, so the
 * result view mirrors BulkStatusDialog: moved / skipped / failed, with the
 * notable rows listed. Reset is destructive, so its confirm button is danger.
 */
export type BulkOrdersAction = "paid" | "refund" | "reset";

interface Props {
  open: boolean;
  action: BulkOrdersAction;
  orderIds: string[];
  onClose: () => void;
  onDone: () => void;
}

export function BulkOrdersActionDialog({
  open,
  action,
  orderIds,
  onClose,
  onDone,
}: Props) {
  const { t } = useI18n();
  const [busy, setBusy] = React.useState(false);
  const [result, setResult] = React.useState<BulkTransitionResult | null>(null);

  const count = orderIds.length;
  const countLabel =
    count === 1 ? t("orders.oneOrder") : t("orders.nOrders", { n: count });
  const isReset = action === "reset";
  const isRefund = action === "refund";
  const k = isReset ? "Reset" : isRefund ? "Refund" : "Paid";

  const run = (): void => {
    setBusy(true);
    (isReset ? bulkResetOrders : isRefund ? bulkRefundOrders : bulkSetOrdersPaid)(orderIds)
      .then((res) => {
        setResult(res);
        onDone();
      })
      .catch((e: Error) => notify.error(e.message))
      .finally(() => setBusy(false));
  };

  if (result) {
    const notable = result.outcomes.filter((o) => o.kind !== "moved").slice(0, 8);
    return (
      <Modal
        open={open}
        onClose={onClose}
        title={t(`orders.bulk${k}ResultTitle`)}
        description={t("orders.bulkStatusDone", {
          moved: result.moved,
          skipped: result.skipped,
          failed: result.failed,
        })}
        footer={
          <Button size="sm" onClick={onClose}>
            {t("common.close")}
          </Button>
        }
      >
        <div className="space-y-3 text-sm">
          <div className="flex flex-wrap gap-2">
            <Tally
              tone="success"
              label={t(`orders.bulk${k}DoneLabel`)}
              n={result.moved}
            />
            <Tally tone="muted" label={t("orders.bulkSkipped")} n={result.skipped} />
            <Tally tone="danger" label={t("orders.bulkFailed")} n={result.failed} />
          </div>
          {notable.length > 0 && (
            <div className="rounded-[var(--radius-md)] border border-[var(--border)] divide-y divide-[var(--border)]">
              {notable.map((o) => (
                <div
                  key={o.orderId}
                  className="flex items-start justify-between gap-3 px-3 py-2"
                >
                  <span className="font-mono text-[12.5px] text-[var(--text-muted)]">
                    #{o.orderId}
                  </span>
                  <span
                    className={`min-w-0 flex-1 text-end text-[12.5px] ${
                      o.kind === "skipped" ? "text-[var(--text-muted)]" : "text-danger"
                    }`}
                  >
                    {o.message ??
                      (o.kind === "skipped"
                        ? t("orders.bulkSkippedHint")
                        : t("orders.bulkFailedHint"))}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </Modal>
    );
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      busy={busy}
      busyLabel={t("orders.bulkWorking", { n: count })}
      title={t(`orders.bulk${k}Title`, { n: countLabel })}
      description={t(`orders.bulk${k}Body`)}
      footer={
        <>
          <Button variant="outline" size="sm" onClick={onClose} disabled={busy}>
            {t("common.cancel")}
          </Button>
          <Button
            size="sm"
            variant={isReset || isRefund ? "danger" : "primary"}
            onClick={run}
            disabled={busy || count === 0}
          >
            {t(`orders.bulk${k}Apply`, { n: count })}
          </Button>
        </>
      }
    >
      <p className="text-sm text-[var(--text-muted)]">
        {t(`orders.bulk${k}Note`)}
      </p>
    </Modal>
  );
}

function Tally({
  tone,
  label,
  n,
}: {
  tone: "success" | "danger" | "muted";
  label: string;
  n: number;
}) {
  const color =
    tone === "success"
      ? "text-[var(--color-success)]"
      : tone === "danger"
        ? "text-[var(--color-danger)]"
        : "text-[var(--text-muted)]";
  return (
    <span className="inline-flex items-baseline gap-1.5 rounded-[var(--radius-md)] border border-[var(--border)] px-2.5 py-1">
      <span className={`font-display text-[16px] font-[800] tabular-nums ${color}`}>{n}</span>
      <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-faint)]">
        {label}
      </span>
    </span>
  );
}
