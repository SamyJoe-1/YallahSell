"use client";

import * as React from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { Pill } from "@/components/table/cells";
import { useI18n, type MessageKey } from "@/lib/i18n";
import { notify } from "@/lib/notify";
import { useAppRouter } from "@/components/navigation/NavigationLoader";
import { ClientCard } from "@/components/orders/ClientCard";
import {
  fetchOrder,
  formatMoney,
  STATUS_TONE,
  TYPE_LABEL,
  type OrderDetail,
} from "@/lib/api/orders";

/**
 * The quick look at an order — opened by the queue's "View" action.
 *
 * SHORT ON PURPOSE. This is the merchant-facing summary (the full, editable
 * page at `/orders/[id]` stays the operator/admin surface — that split is not
 * enforced yet, hence the single `orders.view` gate on both for now). It shows
 * only what answers "is this the order I think it is, and where does it stand":
 * the basket, the client (editable exactly as far as the caller's permission
 * allows — same `<ClientCard>` as the full page), the money, the status and the
 * last call. Marketer profit shows only when the server says the caller may see
 * it.
 */
interface Props {
  open: boolean;
  orderId: string | null;
  onClose: () => void;
}

const KIND_KEY: Record<string, MessageKey> = {
  primary: "orders.kind.primary",
  up_sell: "orders.kind.up_sell",
  cross_sell: "orders.kind.cross_sell",
  free_gift: "orders.kind.free_gift",
};

export function OrderQuickView({ open, orderId, onClose }: Props) {
  const { t } = useI18n();
  const router = useAppRouter();
  // The parent keys this component by the order id, so every open is a fresh
  // mount — initial state IS the reset state and the effect only fetches.
  const [order, setOrder] = React.useState<OrderDetail | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [failed, setFailed] = React.useState<string | null>(null);

  const reload = React.useCallback(async (): Promise<void> => {
    if (!orderId) return;
    try {
      setOrder(await fetchOrder(orderId));
      setFailed(null);
    } catch (e) {
      setFailed((e as Error).message);
      notify.error((e as Error).message);
    }
  }, [orderId]);

  React.useEffect(() => {
    if (!open || !orderId) return;
    let cancelled = false;
    fetchOrder(orderId)
      .then((o) => !cancelled && setOrder(o))
      .catch((e: Error) => !cancelled && setFailed(e.message))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [open, orderId]);

  const m = order?.money;
  const cur = order?.currencyCode ?? "";
  const latest = order?.contacts?.[0] ?? null;

  const marketerTotal =
    m && m.marketerPrimaryNet != null && m.marketerLiftNet != null
      ? formatMoney(
          String(Number(m.marketerPrimaryNet) + Number(m.marketerLiftNet)),
          cur,
        )
      : null;

  return (
    <Modal
      open={open}
      onClose={onClose}
      loading={loading}
      size="xl"
      title={order ? order.reference : t("common.loading")}
      description={order ? TYPE_LABEL[order.type] : undefined}
      footer={
        <>
          <Button size="sm" variant="outline" onClick={onClose}>
            {t("common.close")}
          </Button>
          {order && (
            <Button
              size="sm"
              onClick={() => {
                onClose();
                router.push(`/orders/${order.id}`);
              }}
            >
              {t("orders.fullDetails")}
            </Button>
          )}
        </>
      }
    >
      {failed && (
        <p className="rounded-[var(--radius-md)] bg-danger/10 px-3 py-2 text-xs text-danger">
          {failed}
        </p>
      )}

      {order && m && (
        <div className="flex flex-col gap-4">
          {/* Status line — full width */}
          <div className="flex flex-wrap items-center gap-2">
            <Pill tone={STATUS_TONE[order.status]}>
              {t(order.statusLabelKey)}
            </Pill>
            <Pill tone="neutral" title={t("orders.calls")}>
              {t("orders.calls")}: {order.callAttempts}
            </Pill>
            {latest ? (
              <span className="text-xs text-[var(--text-muted)]">
                {t(`orders.channel.${latest.channel}` as MessageKey)} ·{" "}
                {t(`orders.result.${latest.result}` as MessageKey)} ·{" "}
                {new Date(latest.occurredAt).toLocaleDateString()}
              </span>
            ) : (
              <span className="text-xs text-[var(--text-muted)]">
                {t("orders.noCallsYet")}
              </span>
            )}
          </div>

          {/* Two columns at width so the whole thing fits without scrolling:
              basket + money on the left, the client form on the right. */}
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="flex flex-col gap-4">
              {/* Products — SKU (with thumbnail) · Qty · Type only */}
              <div className="overflow-x-auto">
                <table className="w-full min-w-[320px] text-sm">
                  <thead>
                    <tr className="text-left text-xs text-[var(--text-muted)]">
                      <th className="pb-1 font-medium">{t("col.sku")}</th>
                      <th className="pb-1 font-medium">{t("col.qty")}</th>
                      <th className="pb-1 font-medium">{t("col.type")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {order.items.map((it) => (
                      <tr
                        key={it.id}
                        className="border-t border-[var(--border)] align-middle"
                      >
                        <td className="py-1.5">
                          <span className="flex items-center gap-2">
                            <span className="h-8 w-8 shrink-0 overflow-hidden rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface-muted)]">
                              {it.thumbnail && (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img
                                  src={it.thumbnail}
                                  alt=""
                                  className="h-full w-full object-cover"
                                />
                              )}
                            </span>
                            <span className="font-medium">{it.skuCode}</span>
                          </span>
                        </td>
                        <td className="py-1.5 tabular-nums">{it.qty}</td>
                        <td className="py-1.5">
                          <Pill tone="neutral">{t(KIND_KEY[it.kind])}</Pill>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Totals */}
              <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-sm">
                <Amount label={t("orders.primaryTotal")} value={formatMoney(m.primaryTotal, cur)} />
                <Amount label={t("orders.liftTotal")} value={formatMoney(m.liftTotal, cur)} />
                <Amount label={t("orders.freeGiftCost")} value={formatMoney(m.freeGiftCost, cur)} />
                <Amount label={t("orders.grandTotal")} value={formatMoney(m.grandTotal, cur)} strong />
                <Amount label={t("orders.payable")} value={formatMoney(m.payableTotal, cur)} strong />
              </dl>

              {/* Marketer profit — only when the server permits it */}
              {order.can.viewMarketerFinance && (
                <div className="rounded-[var(--radius-md)] border border-[var(--border)] p-3">
                  <p className="mb-1.5 text-xs font-medium text-[var(--text-muted)]">
                    {t("orders.financeMarketer")}
                  </p>
                  <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-sm">
                    <Amount
                      label={t("orders.marketerPrimary")}
                      value={m.marketerPrimaryNet != null ? formatMoney(m.marketerPrimaryNet, cur) : "—"}
                    />
                    <Amount
                      label={t("orders.marketerLift")}
                      value={m.marketerLiftNet != null ? formatMoney(m.marketerLiftNet, cur) : "—"}
                    />
                    <Amount
                      label={t("orders.marketerTotal")}
                      value={marketerTotal ?? "—"}
                      strong
                    />
                  </dl>
                </div>
              )}
            </div>

            {/* Client — the SAME editable card as the full page */}
            <ClientCard
              key={`${order.clientPhoneE164}:${order.clientCity?.id ?? ""}:${order.clientArea?.id ?? ""}`}
              order={order}
              onSaved={reload}
            />
          </div>
        </div>
      )}
    </Modal>
  );
}

function Amount({
  label,
  value,
  strong,
}: {
  label: string;
  value: string;
  strong?: boolean;
}) {
  return (
    <div className="flex flex-col">
      <dt className="text-xs text-[var(--text-muted)]">{label}</dt>
      <dd
        className={
          strong
            ? "font-semibold tabular-nums text-[var(--text-strong)]"
            : "tabular-nums text-[var(--text-body)]"
        }
      >
        {value}
      </dd>
    </div>
  );
}
