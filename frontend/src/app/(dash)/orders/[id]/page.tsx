"use client";

import * as React from "react";
import { useParams } from "next/navigation";
import { Pill } from "@/components/table/cells";
import { useI18n } from "@/lib/i18n";
import { notify } from "@/lib/notify";
import { ProductsCard } from "@/components/orders/ProductsCard";
import { ClientCard } from "@/components/orders/ClientCard";
import { CallsCard } from "@/components/orders/CallsCard";
import { StatusCard } from "@/components/orders/StatusCard";
import { FinanceCard } from "@/components/orders/FinanceCard";
import { TotalsCard } from "@/components/orders/TotalsCard";
import { ActivityCard } from "@/components/orders/ActivityCard";
import {
  fetchOrder,
  fetchOrderActivity,
  STATUS_TONE,
  TYPE_LABEL,
  type OrderActivityRow,
  type OrderDetail,
} from "@/lib/api/orders";

/**
 * Order view.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * THIS FILE COMPOSES. IT DOES NOT DECIDE
 * ═════════════════════════════════════════════════════════════════════════════
 * Every section is its own component with its own dialogs, its own loading and
 * its own rules. What lives here is the layout, the two fetches, and ONE
 * refetch function passed down — so a status change and a line edit converge on
 * the same reload path instead of eight components each inventing one.
 *
 * The previous version of this page was ~620 lines holding all six sections,
 * three inline dialogs and a `window.prompt`. Splitting it is not tidiness: the
 * products table and the call log have nothing to say to each other, and the
 * only thing they shared was a `busy` flag they both fought over.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * THE LAYOUT, AND WHY IT IS THIS ORDER
 * ─────────────────────────────────────────────────────────────────────────────
 *   1  products                        full width — the basket is the order
 *   2  client (left) · totals (right)
 *   3  status (left) · calls   (right)
 *   4  finance (left) · activity (right)
 *
 * Totals sits beside the client because that is the pair read out loud on the
 * call — "your order comes to X, delivered to Y" — and the tiles are short
 * enough to fit the client form's height without leaving a hole.
 *
 * Calls sits beside Status because both are worked in the same motion — the
 * agent logs the attempt and moves the status right after, on one screen with
 * no scrolling between them. Finance drops down beside Activity: both are
 * read-only history a manager checks after the fact, not something touched
 * mid-call.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * EVERY CAPABILITY COMES FROM THE SERVER
 * ─────────────────────────────────────────────────────────────────────────────
 * `order.can` is permissions × state machine, resolved server-side. Nothing in
 * this tree computes "may I?" from a status or a role — two copies of a
 * transition table drift, and the copy in the browser is the one that offers an
 * illegal move and then eats a 409.
 */
export default function OrderViewPage() {
  const { t } = useI18n();
  const params = useParams<{ id: string }>();
  const id = params?.id;

  const [order, setOrder] = React.useState<OrderDetail | null>(null);
  const [activity, setActivity] = React.useState<OrderActivityRow[]>([]);
  const [failed, setFailed] = React.useState<string | null>(null);

  /**
   * The one reload path.
   *
   * Both requests go together and land together: the timeline explains the
   * document, and refreshing one without the other produces a page whose
   * activity feed disagrees with the status above it for a few hundred
   * milliseconds — which reads as a bug every single time.
   */
  const reload = React.useCallback(async (): Promise<void> => {
    if (!id) return;
    try {
      const [o, a] = await Promise.all([fetchOrder(id), fetchOrderActivity(id)]);
      setOrder(o);
      setActivity(a);
      setFailed(null);
    } catch (e) {
      const message = (e as Error).message;
      // Only toast when there is already something on screen. On the FIRST
      // load a toast over an empty page says nothing about what to do next —
      // the inline message does.
      if (order) notify.error(message);
      setFailed(message);
    }
  }, [id, order]);

  React.useEffect(() => {
    void reload();
    // Deliberately keyed on the id alone. `reload` closes over `order` so that
    // it can decide between a toast and an inline error; depending on it here
    // would refetch on every successful fetch, forever.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  if (!order) {
    return (
      <div className="py-16 text-center text-sm text-[var(--text-muted)]">
        {failed ?? t("common.loading")}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      {/* Header. Reference, status and the two policy flags — the flags belong
          here rather than in the finance card because they explain the whole
          page: an order with stock off shows no stock consequences anywhere. */}
      <header className="flex flex-wrap items-center gap-2">
        <h1 className="text-lg font-semibold text-[var(--text-strong)]">
          {order.reference}
        </h1>
        <Pill tone={STATUS_TONE[order.status]}>{t(order.statusLabelKey)}</Pill>
        {/* Dispatch sub-stage — only ever set on a logistic order in wfd. Sits
            right after the status because it IS the status, at finer grain. */}
        {order.dispatchStageLabelKey && (
          <Pill tone="neutral">{t(order.dispatchStageLabelKey)}</Pill>
        )}
        <span className="text-xs text-[var(--text-muted)]">
          {TYPE_LABEL[order.type]}
        </span>
        {order.stockManaged && <Pill tone="info">{t("orders.stockOn")}</Pill>}
        {order.financeManaged && <Pill tone="info">{t("orders.financeOn")}</Pill>}
        {order.epoch > 1 && (
          <Pill tone="warning" title={t("orders.epochHint")}>
            {t("orders.resetCount", { n: order.epoch - 1 })}
          </Pill>
        )}
      </header>

      <ProductsCard order={order} onChanged={reload} />

      <div className="grid gap-3 xl:grid-cols-2">
        {/* KEYED ON THE SAVED CLIENT STATE. A refetch that changed the client
            remounts the form with the new values; a refetch caused by a status
            move or a logged call does not, so it cannot wipe what the agent is
            half way through typing. */}
        <ClientCard
          key={`${order.clientPhoneE164}:${order.clientCity?.id ?? ""}:${order.clientArea?.id ?? ""}`}
          order={order}
          onSaved={reload}
        />
        <TotalsCard order={order} onChanged={reload} />
      </div>

      <div className="grid gap-3 xl:grid-cols-2">
        {/* Keyed on the status so a move clears the pending selection and its
            reason picker without an effect chasing the change. */}
        <StatusCard
          key={`${order.status}:${order.epoch}`}
          order={order}
          activity={activity}
          onChanged={reload}
        />
        <CallsCard order={order} onLogged={reload} />
      </div>

      <div className="grid gap-3 xl:grid-cols-2">
        <FinanceCard order={order} />
        <ActivityCard rows={activity} />
      </div>
    </div>
  );
}
