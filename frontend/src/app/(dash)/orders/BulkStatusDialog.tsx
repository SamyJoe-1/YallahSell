"use client";

import * as React from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { DatePicker } from "@/components/ui/DatePicker";
import { useI18n, type MessageKey } from "@/lib/i18n";
import { notify } from "@/lib/notify";
import {
  bulkTransitionOrders,
  fetchCancelReasons,
  STATUS_KEY,
  type BulkTransitionResult,
  type OrderStatus,
} from "@/lib/api/orders";

/**
 * Move a ticked selection of orders to ONE chosen status.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * IT IS THE SINGLE-ORDER FLOW, RUN PER ORDER
 * ─────────────────────────────────────────────────────────────────────────────
 * The operator picks one target. On Apply the server runs the SAME per-order
 * transition the view page (`/orders/:id`) runs — the legality check, the stock
 * gate on the way into `wfd`, fee accrual at the billing points, the activity
 * row. There is no bulk short-cut and no all-or-nothing:
 *
 *   moved   — the transition ran.
 *   skipped — the target is not a legal edge from that order's current status
 *             (e.g. "Confirmed" picked for an order already in WFD). Expected —
 *             a ticked selection is always mixed — so it is reported, not an
 *             error.
 *   failed  — legal, but refused (out of stock, a concurrent change).
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * A REASON ONLY WHEN THE TARGET NEEDS ONE
 * ─────────────────────────────────────────────────────────────────────────────
 * Same rule as the view page's StatusCard: `cancelled` and `returned` need a
 * cancellation reason and nothing else does, so the picker appears only for
 * those two. It is applied to every order in the batch.
 */

/** Target statuses, in the order they read on the view page's chip row. */
const TARGETS: OrderStatus[] = [
  "pending",
  "processing",
  "no_answer",
  "delayed",
  "duplicated",
  "confirmed",
  "wfd",
  "dip",
  "delivered",
  "returned",
  "cancelled",
];

/** The two that cannot be entered without saying why. */
const NEEDS_REASON: OrderStatus[] = ["cancelled", "returned"];

/** The one that cannot be entered without a call-back date. */
const NEEDS_DELAYED_TO: OrderStatus[] = ["delayed"];

interface Props {
  open: boolean;
  /** Orders to move. Empty renders nothing actionable. */
  orderIds: string[];
  onClose: () => void;
  /** Fired after the batch runs so the queue can refetch. */
  onDone: () => void;
}

export function BulkStatusDialog({ open, orderIds, onClose, onDone }: Props) {
  const { t } = useI18n();

  // Parent keys this by the selection, so every open is a fresh mount: initial
  // state is the reset state.
  const [target, setTarget] = React.useState<OrderStatus | null>(null);
  const [reasonId, setReasonId] = React.useState<number | "">("");
  const [delayedTo, setDelayedTo] = React.useState<string | undefined>(undefined);
  const [reasons, setReasons] = React.useState<
    Array<{ id: number; content: string }>
  >([]);
  const [busy, setBusy] = React.useState(false);
  const [result, setResult] = React.useState<BulkTransitionResult | null>(null);

  // Gated on `open` for the same reason as AssignOrderDialog: this dialog is
  // always mounted, so an unkeyed `[]` effect made every `/orders` load pay for
  // a reference-list query nobody had asked for yet.
  React.useEffect(() => {
    if (!open) return;
    fetchCancelReasons()
      .then(setReasons)
      .catch(() => setReasons([]));
  }, [open]);

  const count = orderIds.length;
  const countLabel =
    count === 1 ? t("orders.oneOrder") : t("orders.nOrders", { n: count });

  const needsReason = target !== null && NEEDS_REASON.includes(target);
  const needsDelayedTo = target !== null && NEEDS_DELAYED_TO.includes(target);
  const blocked =
    target === null ||
    (needsReason && reasonId === "") ||
    (needsDelayedTo && !delayedTo);
  const targetLabel = target
    ? t(STATUS_KEY[target])
    : "";

  const apply = (): void => {
    if (blocked || !target) return;
    setBusy(true);
    bulkTransitionOrders(
      orderIds,
      target,
      needsReason ? Number(reasonId) : undefined,
      needsDelayedTo ? delayedTo : undefined,
    )
      .then((res) => {
        setResult(res);
        // The queue reflects the moves immediately; the result stays on screen.
        onDone();
      })
      .catch((e: Error) => notify.error(e.message))
      .finally(() => setBusy(false));
  };

  /* ── Result view ─────────────────────────────────────────────────────────── */
  if (result) {
    // Skips and failures first — a moved row tells the operator nothing they
    // did not already expect. Capped; the counts carry the rest.
    const notable = result.outcomes
      .filter((o) => o.kind !== "moved")
      .slice(0, 8);

    return (
      <Modal
        open={open}
        onClose={onClose}
        title={t("orders.bulkStatusResultTitle")}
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
            <Tally tone="success" label={t("orders.bulkMoved")} n={result.moved} />
            <Tally tone="muted" label={t("orders.bulkSkipped")} n={result.skipped} />
            <Tally tone="danger" label={t("orders.bulkFailed")} n={result.failed} />
          </div>

          {result.stockWarnings.length > 0 && (
            <ul className="space-y-1">
              {result.stockWarnings.map((w) => (
                <li
                  key={w.skuId}
                  className="text-[12.5px] text-warning"
                >
                  {w.remaining === 0
                    ? t("orders.bulkStockOut", { sku: w.skuCode })
                    : t("orders.bulkStockLow", {
                        sku: w.skuCode,
                        n: w.remaining,
                      })}
                </li>
              ))}
            </ul>
          )}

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
                  <span className="min-w-0 flex-1 text-end text-[12.5px]">
                    <span
                      className={
                        o.kind === "skipped"
                          ? "text-[var(--text-muted)]"
                          : "text-danger"
                      }
                    >
                      {o.message ??
                        (o.kind === "skipped"
                          ? t("orders.bulkSkippedHint")
                          : t("orders.bulkFailedHint"))}
                    </span>
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </Modal>
    );
  }

  /* ── Pick view ───────────────────────────────────────────────────────────── */
  return (
    <Modal
      open={open}
      onClose={onClose}
      busy={busy}
      busyLabel={t("orders.bulkWorking", { n: count })}
      title={t("orders.bulkStatusTitle", { n: countLabel })}
      description={
        target
          ? t("orders.bulkStatusBody", { status: targetLabel })
          : t("orders.bulkStatusHint")
      }
      footer={
        <>
          <Button variant="outline" size="sm" onClick={onClose} disabled={busy}>
            {t("common.cancel")}
          </Button>
          <Button size="sm" onClick={apply} disabled={busy || blocked}>
            {t("orders.bulkStatusApply", { n: count })}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-[var(--text-muted)]">
            {t("orders.bulkStatusPick")}
          </span>
          <Select
            autoFocus
            placeholder={t("orders.bulkStatusPick")}
            value={
              target
                ? { value: target, label: targetLabel }
                : null
            }
            onChange={(o) =>
              setTarget(((o as { value: string } | null)?.value ?? null) as OrderStatus | null)
            }
            options={TARGETS.map((s) => ({
              value: s,
              label: t(STATUS_KEY[s] as MessageKey),
            }))}
          />
        </label>

        {needsReason && (
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-[var(--text-muted)]">
              {t("orders.reason")}
            </span>
            <Select
              placeholder={t("orders.pickReason")}
              value={
                reasonId === ""
                  ? null
                  : {
                      value: String(reasonId),
                      label:
                        reasons.find((r) => r.id === reasonId)?.content ?? "",
                    }
              }
              onChange={(o) =>
                setReasonId(
                  o ? Number((o as { value: string }).value) : "",
                )
              }
              options={reasons.map((r) => ({
                value: String(r.id),
                label: r.content,
              }))}
            />
          </label>
        )}

        {needsDelayedTo && (
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-[var(--text-muted)]">
              {t("orders.delayedTo")}
            </span>
            <DatePicker
              mode="date"
              value={delayedTo}
              onChange={setDelayedTo}
              placeholder={t("orders.pickDelayedTo")}
              aria-label={t("orders.delayedTo")}
              min={new Date().toISOString().slice(0, 10)}
            />
          </label>
        )}
      </div>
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
      <span className={`font-display text-[16px] font-[800] tabular-nums ${color}`}>
        {n}
      </span>
      <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-faint)]">
        {label}
      </span>
    </span>
  );
}
