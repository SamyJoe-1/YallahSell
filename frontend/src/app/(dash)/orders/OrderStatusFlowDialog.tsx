"use client";

import * as React from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { useI18n, type MessageKey } from "@/lib/i18n";
import { cn } from "@/lib/cn";
import { fetchShipmentTracking, type TrackingEvent } from "@/lib/api/tracking";
import {
  fetchOrderStatusFlow,
  type OrderStatus,
  type OrderStatusFlowEntry,
} from "@/lib/api/orders";

/**
 * The order's status history, in the MARKETER's vocabulary — opened from the
 * status widget in the quick view.
 *
 * Every status the order passed through is listed (including pending /
 * processing / no answer / delayed); delivery reads as a story
 * ("Waiting For Delivery" → "Delivery in Progress - Label Created" → …), and a
 * Reset is always shown — an order that reached Delivered and was rewound must
 * not look like it went straight to Returned.
 *
 * Labels live HERE (`statusFlow.*`), the server ships codes only. The mover's
 * name arrives null for the order's own merchant, so nothing is hidden by CSS.
 */
const SHOWN: Partial<Record<string, MessageKey>> = {
  pending: "statusFlow.pending",
  processing: "statusFlow.processing",
  no_answer: "statusFlow.no_answer",
  delayed: "statusFlow.delayed",
  confirmed: "statusFlow.confirmed",
  cancelled: "statusFlow.cancelled",
  duplicated: "statusFlow.duplicated",
  wfd: "statusFlow.wfd",
  dip: "statusFlow.dip",
  delivered: "statusFlow.delivered",
  returned: "statusFlow.returned",
  // 094: delivered → returned by a Refund is logged as `refunded`.
  refunded: "statusFlow.refunded",
};

interface Item {
  key: string;
  label: string;
  sub: string | null;
  at: string;
  /** Carrier events carry QS's own "YYYY-MM-DD HH:MM:SS", shown as given. */
  rawAt?: string;
  proofUrl?: string | null;
  by: string | null;
  reset: boolean;
}

interface Props {
  open: boolean;
  orderId: string;
  onClose: () => void;
}

export function OrderStatusFlowDialog({ open, orderId, onClose }: Props) {
  const { t } = useI18n();
  const [rows, setRows] = React.useState<OrderStatusFlowEntry[] | null>(null);
  const [failed, setFailed] = React.useState<string | null>(null);
  const [carrier, setCarrier] = React.useState<TrackingEvent[]>([]);

  React.useEffect(() => {
    if (!open) return;
    let cancelled = false;
    fetchOrderStatusFlow(orderId)
      .then(async (r) => {
        // "Delivery in Progress" is only a label — the story is the carrier's
        // own tracking log. Best effort: no AWB / QS off → keep the plain entry.
        let ev: TrackingEvent[] = [];
        if (r.some((x) => x.kind === "status" && x.status === "dip")) {
          try {
            ev = (await fetchShipmentTracking({ orderId })).events;
          } catch {
            ev = [];
          }
        }
        if (cancelled) return;
        setCarrier(ev);
        setRows(r);
      })
      .catch((e: Error) => !cancelled && setFailed(e.message));
    return () => {
      cancelled = true;
    };
  }, [open, orderId]);

  const items = React.useMemo((): Item[] => {
    const out: Item[] = [];
    // The stored log belongs to the latest shipment, so only the LAST dip entry
    // expands (an order reset and re-dispatched must not repeat it).
    const lastDip = (rows ?? []).reduce(
      (acc, x, k) => (x.kind === "status" && x.status === "dip" ? k : acc),
      -1,
    );
    (rows ?? []).forEach((r, i) => {
      let label: string | null = null;
      let sub: string | null = null;
      if (r.kind === "created") label = t("statusFlow.created");
      else if (r.kind === "dispatch" && r.dispatchStage)
        label = t(`statusFlow.dispatch.${r.dispatchStage}` as MessageKey);
      else if (r.kind === "status" && r.status === "dip" && i === lastDip && carrier.length > 0) {
        // Replace the bare "Delivery in Progress" with every carrier event, oldest
        // first (the tracking API returns newest first).
        [...carrier].reverse().forEach((c, j) => {
          out.push({
            key: `trk-${j}-${c.at}`,
            label: c.status,
            sub: c.reason,
            at: c.at.replace(" ", "T"),
            rawAt: c.at,
            proofUrl: c.proofUrl,
            by: null,
            reset: false,
          });
        });
        return;
      } else if (r.kind === "status" && r.status && SHOWN[r.status]) {
        label = t(SHOWN[r.status] as MessageKey);
        if (r.status === "cancelled") sub = r.cancelReason;
      } else if (r.kind === "reset") {
        label = t("statusFlow.reset");
        const from = r.fromStatus ? SHOWN[r.fromStatus] : undefined;
        if (from) sub = t("statusFlow.resetFrom", { status: t(from) });
      }
      if (!label) return;
      out.push({
        key: `${r.at}-${i}`,
        label,
        sub,
        at: r.at,
        by: r.actorLabel,
        reset: r.kind === "reset",
      });
    });
    // Built chronologically, shown newest first.
    return out.reverse();
  }, [rows, carrier, t]);

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="md"
      loading={rows === null && !failed}
      title={`${t("statusFlow.title")} · #${orderId}`}
      footer={
        <Button size="sm" variant="outline" onClick={onClose}>
          {t("common.close")}
        </Button>
      }
    >
      {failed && <p className="text-xs text-danger">{failed}</p>}
      {rows && items.length === 0 && (
        <p className="py-6 text-center text-sm text-[var(--text-muted)]">
          {t("statusFlow.empty")}
        </p>
      )}
      {items.length > 0 && (
        <ol className="max-h-[60vh] overflow-y-auto pe-1">
          {items.map((it, i) => {
            const last = i === items.length - 1;
            const d = new Date(it.at);
            return (
              <li key={it.key} className="grid grid-cols-[24px_1fr] gap-x-3">
                <span className="relative flex justify-center">
                  <span
                    className={cn(
                      "absolute w-px bg-[var(--border)]",
                      i === 0 ? "top-2" : "top-0",
                      last ? "h-2" : "bottom-0",
                    )}
                  />
                  <span
                    className={cn(
                      "relative mt-1.5 h-2.5 w-2.5 rounded-full",
                      it.reset
                        ? "bg-red-600 ring-4 ring-red-600/15"
                        : i === 0
                          ? "bg-primary-600 ring-4 ring-primary-600/15"
                          : "bg-[var(--text-muted)]",
                    )}
                  />
                </span>
                <div className={last ? "pb-1" : "pb-5"}>
                  <p
                    className={cn(
                      "text-sm font-semibold",
                      it.reset && "text-red-600",
                    )}
                  >
                    {it.label}
                    {it.sub && (
                      <span className="ms-2 text-xs font-normal text-[var(--text-muted)]">
                        {it.sub}
                      </span>
                    )}
                  </p>
                  <p className="mt-0.5 text-xs tabular-nums text-[var(--text-body)]">
                    <time dateTime={it.at} suppressHydrationWarning>
                      {it.rawAt ?? `${d.toLocaleDateString()} ${d.toLocaleTimeString()}`}
                    </time>
                    {it.by && (
                      <span className="text-[var(--text-muted)]">
                        {" · "}
                        {t("statusFlow.by", { name: it.by })}
                      </span>
                    )}
                  </p>
                  {it.proofUrl && (
                    <a
                      className="text-xs text-primary-600 underline"
                      href={it.proofUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {t("tracking.proof")}
                    </a>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </Modal>
  );
}
