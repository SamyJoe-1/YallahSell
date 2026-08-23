"use client";

import * as React from "react";
import { useParams } from "next/navigation";
import { Pill } from "@/components/table/cells";
import { useI18n, type MessageKey } from "@/lib/i18n";
import { notify } from "@/lib/notify";
import {
  backToPending,
  fetchCancelReasons,
  fetchOrder,
  fetchOrderActivity,
  formatMoney,
  logOrderContact,
  removeOrderItem,
  resetOrder,
  setOrderPrimaryTotal,
  STATUS_TONE,
  transitionOrder,
  TYPE_LABEL,
  updateOrderItem,
  type ContactChannel,
  type ContactResult,
  type OrderActivityRow,
  type OrderDetail,
  type OrderStatus,
} from "@/lib/api/orders";

/**
 * Order view.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * THE LAYOUT IS FIXED, AND IT IS FOUR ROWS
 * ─────────────────────────────────────────────────────────────────────────────
 *   1  products, full width
 *   2  client info (left)        · calls (right)
 *   3  status management (left)  · finance (right)
 *   4  totals (left)             · activity (right)
 *
 * Everything is deliberately small. This is a screen an agent keeps open while
 * on the phone, so density beats explanation: no helper paragraphs, no
 * descriptions under fields, no card that exists to restate its own title. If a
 * number needs a sentence to be understood, the sentence belongs in a tooltip.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * EVERY CAPABILITY COMES FROM THE SERVER
 * ─────────────────────────────────────────────────────────────────────────────
 * `nextStatuses`, `itemsEditable` and `canBackToPending` are computed by the
 * backend's state machine and rendered as-is. This file contains NO transition
 * table, no "if status === confirmed" gating of the editor, no duplicate of the
 * nine-call rule. Two copies of a state machine drift, and the copy in the
 * browser is the one that offers an illegal move and then eats a 409.
 */

const CHANNELS: ContactChannel[] = ["phone", "whatsapp", "email"];

/** Which results each channel can carry — mirrors ck_contacts_result. */
const RESULTS: Record<ContactChannel, ContactResult[]> = {
  phone: ["answered", "no_answer"],
  whatsapp: ["answered", "no_answer", "sent"],
  email: ["sent"],
};

const KIND_TONE = {
  primary: "neutral",
  up_sell: "info",
  cross_sell: "info",
  free_gift: "success",
} as const;

function Card({
  title,
  action,
  children,
}: {
  title: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)]">
      <header className="flex items-center justify-between border-b border-[var(--border)] px-3 py-2">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
          {title}
        </h2>
        {action}
      </header>
      <div className="p-3">{children}</div>
    </section>
  );
}

/** A label/value pair. The whole vocabulary of rows 2 and 4. */
function Row({
  label,
  value,
  tone,
}: {
  label: string;
  value: React.ReactNode;
  tone?: "muted" | "strong" | "danger";
}) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-1 text-sm">
      <span className="text-xs text-[var(--text-muted)]">{label}</span>
      <span
        className={
          "tabular-nums " +
          (tone === "strong"
            ? "font-semibold text-[var(--text-strong)]"
            : tone === "danger"
              ? "font-semibold text-danger"
              : tone === "muted"
                ? "text-[var(--text-muted)]"
                : "")
        }
      >
        {value}
      </span>
    </div>
  );
}

export default function OrderViewPage() {
  const { t } = useI18n();
  const params = useParams<{ id: string }>();
  const id = params?.id;

  const [order, setOrder] = React.useState<OrderDetail | null>(null);
  const [activity, setActivity] = React.useState<OrderActivityRow[]>([]);
  const [reasons, setReasons] = React.useState<
    Array<{ id: number; content: string }>
  >([]);
  const [busy, setBusy] = React.useState(false);

  const [channel, setChannel] = React.useState<ContactChannel>("phone");
  const [result, setResult] = React.useState<ContactResult>("answered");
  const [note, setNote] = React.useState("");
  const [cancelReasonId, setCancelReasonId] = React.useState<number | "">("");

  const reload = React.useCallback(() => {
    if (!id) return;
    return Promise.all([fetchOrder(id), fetchOrderActivity(id)])
      .then(([o, a]) => {
        setOrder(o);
        setActivity(a);
      })
      .catch((e: Error) => notify.error(e.message));
  }, [id]);

  React.useEffect(() => {
    void reload();
    fetchCancelReasons().then(setReasons).catch(() => setReasons([]));
  }, [reload]);

  // Every mutation funnels through here so the refetch, the error toast and the
  // busy lock can never drift apart between eight call sites.
  const run = React.useCallback(
    async (fn: () => Promise<void>, ok: string) => {
      setBusy(true);
      try {
        await fn();
        notify.success(ok);
        await reload();
      } catch (e) {
        notify.error((e as Error).message);
      } finally {
        setBusy(false);
      }
    },
    [reload],
  );

  if (!order) {
    return (
      <div className="py-16 text-center text-sm text-[var(--text-muted)]">
        {t("common.loading")}
      </div>
    );
  }

  const m = order.money;
  const cur = order.currencyCode;
  const money = (v: string) => formatMoney(v, cur);
  const results = RESULTS[channel];

  return (
    <div className="flex flex-col gap-3">
      {/* Header — reference, type, status, and the two policy flags. The flags
          are here rather than in the finance card because they explain the
          whole page: an order with stock off shows no stock consequences. */}
      <header className="flex flex-wrap items-center gap-2">
        <h1 className="text-lg font-semibold text-[var(--text-strong)]">
          {order.reference}
        </h1>
        <Pill tone={STATUS_TONE[order.status]}>{t(order.statusLabelKey)}</Pill>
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

      {/* ── ROW 1 · products ─────────────────────────────────────────────── */}
      <Card
        title={t("orders.products")}
        action={
          !order.itemsEditable && (
            <span className="text-[11px] text-[var(--text-muted)]">
              {t("orders.itemsLocked")}
            </span>
          )
        }
      >
        <table className="w-full text-sm">
          <thead className="text-xs uppercase text-[var(--text-muted)]">
            <tr>
              <th className="py-1 text-start font-medium">{t("col.sku")}</th>
              <th className="py-1 text-start font-medium">{t("col.kind")}</th>
              <th className="py-1 text-end font-medium">{t("col.qty")}</th>
              <th className="py-1 text-end font-medium">{t("col.cost")}</th>
              <th className="py-1 text-end font-medium">{t("col.unitPrice")}</th>
              <th className="py-1 text-end font-medium">{t("col.total")}</th>
              {order.itemsEditable && <th className="py-1" />}
            </tr>
          </thead>
          <tbody>
            {order.items.map((i) => (
              <tr key={i.id} className="border-t border-[var(--border)]">
                <td className="py-1.5">#{i.skuId}</td>
                <td className="py-1.5">
                  <Pill tone={KIND_TONE[i.kind]}>{t(`orders.kind.${i.kind}`)}</Pill>
                </td>
                <td className="py-1.5 text-end tabular-nums">{i.qty}</td>
                <td className="py-1.5 text-end tabular-nums text-[var(--text-muted)]">
                  {money(i.unitCost)}
                </td>
                <td className="py-1.5 text-end tabular-nums">
                  {/* NULL, not zero. A primary line has no per-piece price —
                      its revenue is the order total the marketer declared. */}
                  {i.unitPrice === null ? (
                    <span className="text-[var(--text-muted)]">—</span>
                  ) : (
                    money(i.unitPrice)
                  )}
                </td>
                <td className="py-1.5 text-end tabular-nums">
                  {i.unitPrice === null ? "—" : money(i.lineTotal)}
                </td>
                {order.itemsEditable && (
                  <td className="py-1.5 text-end">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        run(
                          () => removeOrderItem(i.id),
                          t("orders.lineRemoved"),
                        )
                      }
                      className="rounded-md px-2 py-0.5 text-xs text-danger hover:bg-danger/10 disabled:opacity-50"
                    >
                      {t("common.remove")}
                    </button>
                  </td>
                )}
              </tr>
            ))}
            {order.items.length === 0 && (
              <tr>
                <td
                  colSpan={7}
                  className="py-6 text-center text-xs text-[var(--text-muted)]"
                >
                  {t("orders.noItems")}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </Card>

      {/* ── ROW 2 · client (left) · calls (right) ────────────────────────── */}
      <div className="grid gap-3 lg:grid-cols-2">
        <Card title={t("orders.client")}>
          <Row label={t("field.name")} value={order.clientName} />
          <Row
            label={t("field.phone")}
            value={<span dir="ltr">{order.clientPhone}</span>}
          />
          {order.clientPhoneAlt && (
            <Row
              label={t("field.phoneAlt")}
              value={<span dir="ltr">{order.clientPhoneAlt}</span>}
            />
          )}
          {order.clientEmail && (
            <Row label={t("field.email")} value={order.clientEmail} />
          )}
          {order.clientCity && (
            <Row label={t("field.city")} value={order.clientCity} />
          )}
          {order.clientAddress && (
            <Row label={t("field.address")} value={order.clientAddress} />
          )}
        </Card>

        <Card
          title={t("orders.calls")}
          action={
            <span className="text-[11px] text-[var(--text-muted)]">
              {order.callAttempts} · {order.noAnswerStreak}/9
            </span>
          }
        >
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={channel}
              onChange={(e) => {
                const c = e.target.value as ContactChannel;
                setChannel(c);
                // Keep the pair legal: email can only be `sent`, and the DB
                // CHECK would reject the combination anyway.
                setResult(RESULTS[c][0]);
              }}
              className="h-8 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 text-xs"
            >
              {CHANNELS.map((c) => (
                <option key={c} value={c}>
                  {t(`orders.channel.${c}`)}
                </option>
              ))}
            </select>
            <select
              value={result}
              onChange={(e) => setResult(e.target.value as ContactResult)}
              className="h-8 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 text-xs"
            >
              {results.map((r) => (
                <option key={r} value={r}>
                  {t(`orders.result.${r}`)}
                </option>
              ))}
            </select>
            <input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={t("orders.noteOptional")}
              maxLength={1000}
              className="h-8 min-w-0 flex-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 text-xs"
            />
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                run(async () => {
                  await logOrderContact({
                    orderId: order.id,
                    channel,
                    result,
                    note: note || undefined,
                  });
                  setNote("");
                }, t("orders.contactLogged"))
              }
              className="h-8 rounded-lg bg-primary-500 px-3 text-xs font-medium text-white disabled:opacity-50"
            >
              {t("common.log")}
            </button>
          </div>

          <ul className="mt-2 max-h-40 divide-y divide-[var(--border)] overflow-y-auto text-xs">
            {order.contacts.map((c) => (
              <li key={c.id} className="flex items-center gap-2 py-1.5">
                <Pill
                  tone={
                    c.result === "answered"
                      ? "success"
                      : c.result === "no_answer"
                        ? "warning"
                        : "neutral"
                  }
                >
                  {t(`orders.result.${c.result}`)}
                </Pill>
                <span className="text-[var(--text-muted)]">
                  {t(`orders.channel.${c.channel}`)}
                </span>
                {c.note && <span className="truncate">{c.note}</span>}
                <span className="ms-auto whitespace-nowrap text-[var(--text-muted)]">
                  {new Date(c.createdAt).toLocaleString()}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      </div>

      {/* ── ROW 3 · status (left) · finance (right) ──────────────────────── */}
      <div className="grid gap-3 lg:grid-cols-2">
        <Card title={t("orders.status")}>
          <div className="flex flex-wrap gap-2">
            {order.nextStatuses.map((s: OrderStatus) => {
              const isCancel = s === "cancelled";
              return (
                <button
                  key={s}
                  type="button"
                  disabled={busy || (isCancel && cancelReasonId === "")}
                  onClick={() =>
                    run(
                      () =>
                        transitionOrder(
                          order.id,
                          s,
                          isCancel ? Number(cancelReasonId) : undefined,
                        ),
                      t("orders.statusChanged"),
                    )
                  }
                  className={
                    "rounded-lg px-3 py-1.5 text-xs font-medium text-white disabled:opacity-50 " +
                    (isCancel ? "bg-danger" : "bg-primary-500")
                  }
                >
                  {t(`status.${s}`)}
                </button>
              );
            })}
            {order.nextStatuses.length === 0 && (
              <span className="text-xs text-[var(--text-muted)]">
                {t("orders.terminal")}
              </span>
            )}
          </div>

          {/* Only rendered when cancelling is actually on offer — a reason
              picker on an order that cannot be cancelled is noise. */}
          {order.nextStatuses.includes("cancelled") && (
            <select
              value={cancelReasonId}
              onChange={(e) =>
                setCancelReasonId(e.target.value ? Number(e.target.value) : "")
              }
              className="mt-2 h-8 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 text-xs"
            >
              <option value="">{t("orders.pickReason")}</option>
              {reasons.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.content}
                </option>
              ))}
            </select>
          )}

          <div className="mt-3 flex flex-wrap gap-2 border-t border-[var(--border)] pt-3">
            {order.canBackToPending && (
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  run(() => backToPending(order.id), t("orders.sentBack"))
                }
                className="rounded-lg border border-[var(--border)] px-3 py-1.5 text-xs font-medium disabled:opacity-50"
              >
                {t("orders.backToPending")}
              </button>
            )}
            <button
              type="button"
              disabled={busy}
              title={t("orders.resetHint")}
              onClick={() => {
                if (!window.confirm(t("orders.resetConfirm"))) return;
                void run(() => resetOrder(order.id), t("orders.resetDone"));
              }}
              className="rounded-lg border border-danger px-3 py-1.5 text-xs font-medium text-danger disabled:opacity-50"
            >
              {t("orders.reset")}
            </button>
          </div>
        </Card>

        <Card
          title={t("orders.finance")}
          action={
            <Pill tone={m.isSettled ? "success" : "neutral"}>
              {m.isSettled ? t("orders.settled") : t("orders.projected")}
            </Pill>
          }
        >
          <Row label={t("orders.deliveryFee")} value={money(m.deliveryFee)} />
          {m.feesTotal && (
            <Row label={t("orders.fees")} value={money(m.feesTotal)} />
          )}
          <Row
            label={t("orders.marketerPrimary")}
            value={money(m.marketerPrimaryNet)}
            tone={m.marketerPrimaryNet.startsWith("-") ? "danger" : undefined}
          />
          <Row label={t("orders.marketerLift")} value={money(m.marketerLiftNet)} />
          <Row label={t("orders.companyLift")} value={money(m.companyLiftNet)} />
          <div className="mt-1 border-t border-[var(--border)] pt-1">
            <Row label={t("orders.payout")} value={money(m.payout)} tone="strong" />
          </div>
          {/* Only shown when it happened. A permanent "0.00 absorbed" line is
              a number the reader has to dismiss on every single order. */}
          {m.giftOverflow !== "0.00" && (
            <Row
              label={t("orders.giftOverflow")}
              value={money(m.giftOverflow)}
              tone="danger"
            />
          )}
          {order.fees.length > 0 && (
            <ul className="mt-2 border-t border-[var(--border)] pt-2 text-xs">
              {order.fees.map((f) => (
                <li
                  key={f.feeKey}
                  className="flex justify-between py-0.5 text-[var(--text-muted)]"
                >
                  <span>{f.label}</span>
                  <span className="tabular-nums">{money(f.amount)}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      {/* ── ROW 4 · totals (left) · activity (right) ─────────────────────── */}
      <div className="grid gap-3 lg:grid-cols-2">
        <Card
          title={t("orders.totals")}
          action={
            order.itemsEditable && (
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  const next = window.prompt(
                    t("orders.setPrimaryTotal"),
                    m.primaryTotal,
                  );
                  if (next === null) return;
                  void run(
                    () => setOrderPrimaryTotal(order.id, next.trim()),
                    t("orders.totalUpdated"),
                  );
                }}
                className="text-[11px] font-medium text-primary-600 disabled:opacity-50"
              >
                {t("common.edit")}
              </button>
            )
          }
        >
          <div className="grid grid-cols-2 gap-2">
            {([
              { k: "orders.primaryTotal", v: m.primaryTotal, strong: true },
              { k: "orders.liftTotal", v: m.liftTotal },
              { k: "orders.grandTotal", v: m.grandTotal, strong: true },
              { k: "orders.primaryCost", v: m.primaryCostTotal },
              { k: "orders.liftCost", v: m.liftCostTotal },
              { k: "orders.freeGiftCost", v: m.freeGiftCost },
            ] as Array<{ k: MessageKey; v: string; strong?: boolean }>).map((c) => (
              <div
                key={c.k}
                className="rounded-lg bg-[var(--surface-muted)] px-3 py-2"
              >
                <div className="text-[11px] text-[var(--text-muted)]">
                  {t(c.k)}
                </div>
                <div
                  className={
                    "tabular-nums " +
                    (c.strong ? "text-base font-semibold" : "text-sm")
                  }
                >
                  {money(c.v)}
                </div>
              </div>
            ))}
          </div>
        </Card>

        <Card title={t("orders.activity")}>
          <ul className="max-h-64 divide-y divide-[var(--border)] overflow-y-auto text-xs">
            {activity.map((a) => (
              <li key={a.id} className="py-1.5">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="font-medium">{a.action}</span>
                  <span className="whitespace-nowrap text-[var(--text-muted)]">
                    {new Date(a.occurredAt).toLocaleString()}
                  </span>
                </div>
                {a.summary && (
                  <div className="text-[var(--text-muted)]">{a.summary}</div>
                )}
                {a.actorLabel && (
                  <div className="text-[11px] text-[var(--text-muted)]">
                    {a.actorLabel}
                  </div>
                )}
              </li>
            ))}
            {activity.length === 0 && (
              <li className="py-6 text-center text-[var(--text-muted)]">
                {t("orders.noActivity")}
              </li>
            )}
          </ul>
        </Card>
      </div>
    </div>
  );
}
