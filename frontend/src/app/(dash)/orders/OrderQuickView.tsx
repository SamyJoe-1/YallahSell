"use client";
import { hasMerchantActions } from "@/lib/dashboard-kind";

import * as React from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { Pill } from "@/components/table/cells";
import { useI18n, type MessageKey } from "@/lib/i18n";
import { notify } from "@/lib/notify";
import { useAppRouter } from "@/components/navigation/NavigationLoader";
import { useOrdersScope } from "@/lib/orders-scope";
import { useDashboardUser } from "@/components/shell/DashboardShell";
import { setOrderAwb } from "@/lib/api/tracking";
import { friendlyMessage } from "@/lib/useResource";
import { ClientCard } from "@/components/orders/ClientCard";
import { MiniTotals, MiniFinance } from "@/components/orders/OrderMiniFacts";
import { OrderStatusMini } from "@/components/orders/OrderStatusMini";
import { ImageZoom } from "@/components/ui/ImageZoom";
import { ChevronRight } from "lucide-react";
import { OrderStatusFlowDialog } from "./OrderStatusFlowDialog";
import { OrderCallsHistoryDialog } from "./OrderCallsHistoryDialog";
import {
  fetchOrder,
  STATUS_TONE,
  TYPE_LABEL,
  type OrderDetail,
} from "@/lib/api/orders";
import { ShipFailMark } from "@/components/orders/ShipFailMark";

/**
 * The quick look at an order — opened by the queue's "View" action.
 *
 * SHORT ON PURPOSE. This is the merchant-facing summary (the full, editable
 * page at `/orders/[id]` stays the operator/admin surface — that split is not
 * enforced yet, hence the single `orders.view` gate on both for now).
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * IT REUSES THE FULL PAGE'S OWN CARDS — IT DOES NOT RE-DRAW THEM
 * ─────────────────────────────────────────────────────────────────────────────
 * The left column is the SKU list, then the page's own <TotalsCard>, its own
 * <FinanceCard>, and a shrunk status switch (<OrderStatusMini>) — the same
 * components `/orders/[id]` renders, so the money reads identically in both
 * places and there is no second hand-rolled copy to drift. The right column is
 * the same editable <ClientCard> as the full page.
 *
 * Anything past that — the call log, the activity feed, the line editors — is
 * on `/orders/[id]` and only there.
 */
interface Props {
  open: boolean;
  orderId: string | null;
  onClose: () => void;
  /** Fired after the order changed inside the pop-up, so the host list can refetch. */
  onChanged?: () => void;
}

const KIND_KEY: Record<string, MessageKey> = {
  primary: "orders.kind.primary",
  up_sell: "orders.kind.up_sell",
  cross_sell: "orders.kind.cross_sell",
  free_gift: "orders.kind.free_gift",
};

export function OrderQuickView({ open, orderId, onClose, onChanged }: Props) {
  const { t } = useI18n();
  const router = useAppRouter();
  const { base } = useOrdersScope();
  // "Full details" links to `/orders/[id]`, the operator/admin surface. A
  // merchant's world ends at this pop-up — hide the button for them, keep it
  // for every other role (admin included).
  const me = useDashboardUser();
  const isMerchant = hasMerchantActions(me?.roleKey);
  // Correcting the AWB: staff with the grant, and only while the order is in
  // DIP — once delivered/returned the parcel is history (server enforces both).
  const canEditAwb = !isMerchant && (me?.permissions.includes("orders.awbEdit") ?? false);
  const [awbOpen, setAwbOpen] = React.useState(false);
  const [awbDraft, setAwbDraft] = React.useState("");
  const [awbSaving, setAwbSaving] = React.useState(false);
  const [flowOpen, setFlowOpen] = React.useState(false);
  const [callsOpen, setCallsOpen] = React.useState(false);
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
      onChanged?.();
    } catch (e) {
      setFailed((e as Error).message);
      notify.error((e as Error).message);
    }
  }, [orderId, onChanged]);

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

  const latest = order?.contacts?.[0] ?? null;

  return (
    <Modal
      open={open}
      onClose={onClose}
      loading={loading}
      size="xl"
      title={
        order ? (
          <span className="flex items-center gap-2">
            <span>#{order.idPrefix ?? ""}{order.id}{order.idSuffix ?? ""}</span>
            <Pill tone="neutral">{TYPE_LABEL[order.type]}</Pill>
            <ShipFailMark message={order.shipFailMessage} at={order.shipFailAt} source={order.shipFailSource} />
          </span>
        ) : (
          t("common.loading")
        )
      }
      footer={
        <>
          <Button size="sm" variant="outline" onClick={onClose}>
            {t("common.close")}
          </Button>
          {order && canEditAwb && order.status === "dip" && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setAwbDraft(order.qsAwb ?? "");
                setAwbOpen(true);
              }}
            >
              {t("orders.editAwb")}
            </Button>
          )}
          {order && !isMerchant && (
            <Button
              size="sm"
              onClick={() => {
                onClose();
                router.push(`${base}/${order.id}`);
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

      {order && (
        <div className="flex flex-col gap-4">
          {/* Status line — full width */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setFlowOpen(true)}
              title={t("statusFlow.title")}
              className="inline-flex cursor-pointer items-center rounded-full leading-none transition hover:brightness-110 active:scale-95"
            >
              <Pill tone={STATUS_TONE[order.status]}>
                {t(order.statusLabelKey)}
                <ChevronRight className="ms-1 h-3.5 w-3.5 rtl:rotate-180" strokeWidth={2.8} aria-hidden="true" />
              </Pill>
            </button>
            {order.cancelReason && (
              <span className="text-xs text-danger" title={order.cancelReason}>
                {order.cancelReason}
              </span>
            )}
            {order.status === "delayed" && order.delayedTo && (
              <span className="text-xs text-orange-600 dark:text-orange-300">
                {t("orders.delayedToBadge", {
                  date: new Date(order.delayedTo).toLocaleDateString(),
                })}
              </span>
            )}
            <button
              type="button"
              onClick={() => setCallsOpen(true)}
              title={t("callsHistory.title")}
              className="inline-flex cursor-pointer items-center rounded-full leading-none transition hover:brightness-110 active:scale-95"
            >
              <Pill tone="neutral">
                {t("orders.calls")}: {order.callAttempts}
                <ChevronRight className="ms-1 h-3.5 w-3.5 rtl:rotate-180" strokeWidth={2.8} aria-hidden="true" />
              </Pill>
            </button>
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

          {/* Two columns at width so the whole thing fits without scrolling.
              LEFT: the basket, then the page's own Totals / Finance / status
              cards. RIGHT: the same editable client form as the full page. */}
          <div className="grid gap-4 lg:grid-cols-2 [&>*]:min-w-0">
            <div className="flex min-w-0 flex-col gap-4">
              {/* Products — SKU (with thumbnail) · Qty · Type only */}
              <div className="overflow-x-auto">
                <table className="w-full min-w-[260px] text-sm">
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
                                <ImageZoom
                                  src={it.thumbnail}
                                  alt={it.skuCode}
                                  wrapperClassName="h-full w-full"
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

              {/* The full page's Totals / Finance numbers, in dense
                  label-value widgets so the pop-up stays one screen. */}
              <MiniTotals order={order} onChanged={reload} />
              <MiniFinance order={order} />
              {/* The status switch is an ACTION surface, not a read. It shows
                  only when this user may actually move THIS order — advance or
                  cancel. Without either grant the whole card is gone (not just
                  disabled): a permanently dead "Status" panel in the pop-up
                  reads as a bug, and it is the same "you can't tell 'no rows'
                  from 'no rights'" trap the full page has. `order.can` is the
                  server's permission × state-machine answer — never re-derived
                  here. */}
              {(order.can.advanceStatus || order.can.cancelOrder) && (
                <OrderStatusMini order={order} onChanged={reload} />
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
      {order && (
        <>
          <OrderStatusFlowDialog
            key={`flow:${flowOpen}`}
            open={flowOpen}
            orderId={order.id}
            onClose={() => setFlowOpen(false)}
          />
          <OrderCallsHistoryDialog
            open={callsOpen}
            order={order}
            onClose={() => setCallsOpen(false)}
          />
        </>
      )}
      {order && (
        <Modal
          open={awbOpen}
          onClose={() => setAwbOpen(false)}
          size="sm"
          title={t("orders.editAwb")}
          footer={
            <>
              <Button size="sm" variant="outline" onClick={() => setAwbOpen(false)}>
                {t("common.cancel")}
              </Button>
              <Button
                size="sm"
                loading={awbSaving}
                disabled={!awbDraft.trim() || awbDraft.trim() === (order.qsAwb ?? "")}
                onClick={async () => {
                  setAwbSaving(true);
                  try {
                    await setOrderAwb(order.id, awbDraft.trim());
                    setAwbOpen(false);
                    notify.success(t("common.save"));
                    await reload();
                  } catch (e) {
                    notify.error(friendlyMessage(e).message);
                  } finally {
                    setAwbSaving(false);
                  }
                }}
              >
                {t("common.save")}
              </Button>
            </>
          }
        >
          <input
            className="h-10 w-full rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] px-3 font-mono text-sm"
            value={awbDraft}
            maxLength={40}
            placeholder="AWB"
            onChange={(e) => setAwbDraft(e.target.value)}
            autoFocus
          />
        </Modal>
      )}
    </Modal>
  );
}
