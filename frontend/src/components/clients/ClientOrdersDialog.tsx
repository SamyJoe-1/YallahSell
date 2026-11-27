"use client";

import { symbolLabel } from "@/lib/currency";
import * as React from "react";
import { Modal } from "@/components/ui/Modal";
import { Pill } from "@/components/table/cells";
import { OrderStatusBadge } from "@/app/(dash)/orders/OrderStatusBadge";
import { useI18n } from "@/lib/i18n";
import { notify } from "@/lib/notify";
import { STATUS_KEY, TYPE_LABEL, type OrderStatus, type OrderType } from "@/lib/api/orders";
import { fetchClientOrders, type ClientOrder } from "@/lib/api/clients";

const KIND_TONE: Record<string, "info" | "success" | "orange" | "neutral"> = {
  primary: "info",
  up_sell: "success",
  cross_sell: "orange",
  free_gift: "neutral",
};
const KIND_LABEL: Record<string, string> = {
  primary: "Primary",
  up_sell: "Up-sell",
  cross_sell: "Cross-sell",
  free_gift: "Gift",
};

/**
 * View pop-up: the client's orders, each as a small card — id, COD, status,
 * the product lines (with their kind) and the date. Newest first, capped at 50
 * by the server; a merchant only ever receives his own orders.
 */
export function ClientOrdersDialog({
  clientId,
  clientName,
  onClose,
}: {
  clientId: string | null;
  clientName: string;
  onClose: () => void;
}) {
  const { t, locale } = useI18n();
  const [rows, setRows] = React.useState<ClientOrder[]>([]);
  const [loading, setLoading] = React.useState(true);

  React.useEffect(() => {
    if (!clientId) return;
    let cancelled = false;
    setLoading(true);
    fetchClientOrders(clientId)
      .then((r) => !cancelled && setRows(r))
      .catch((e: Error) => !cancelled && notify.error(e.message))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [clientId]);

  return (
    <Modal
      open={clientId !== null}
      onClose={onClose}
      loading={loading}
      size="xl"
      title={`${t("clients.orders")} · ${clientName}`}
    >
      {rows.length === 0 ? (
        <p className="text-sm text-[var(--text-muted)]">{t("clients.noOrders")}</p>
      ) : (
        <div className="grid max-h-[70vh] grid-cols-1 gap-2.5 overflow-y-auto md:grid-cols-2">
          {rows.map((o) => (
            <div
              key={o.id}
              className="rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] p-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold">{o.idLabel}</span>
                <span className="text-sm font-semibold tabular-nums">
                  {symbolLabel(o.currencySymbol)} {o.payable}
                </span>
              </div>
              <div className="mt-1 flex items-center justify-between gap-2">
                <OrderStatusBadge
                  status={o.status as OrderStatus}
                  label={t(STATUS_KEY[o.status as OrderStatus])}
                />
                <span className="text-[11px] text-[var(--text-muted)]">
                  {TYPE_LABEL[o.type as OrderType] ?? o.type} ·{" "}
                  {new Date(o.createdAt).toLocaleDateString()}
                </span>
              </div>
              {o.lines.length > 0 && (
                <ul className="mt-2 space-y-1">
                  {o.lines.map((l, i) => (
                    <li key={i} className="flex items-center gap-1.5 text-xs">
                      <Pill tone={KIND_TONE[l.kind] ?? "neutral"}>{KIND_LABEL[l.kind] ?? l.kind}</Pill>
                      <span className="min-w-0 flex-1 truncate">
                        {locale === "ar" ? (l.titleAr ?? l.title) : l.title}
                      </span>
                      <span className="shrink-0 tabular-nums text-[var(--text-muted)]">×{l.qty}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ))}
        </div>
      )}
    </Modal>
  );
}
