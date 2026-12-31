"use client";
import { useDashboardUser } from "@/components/shell/DashboardShell";

import * as React from "react";
import { Pill } from "@/components/table/cells";
import { useI18n, type MessageKey } from "@/lib/i18n";
import { cn } from "@/lib/cn";
import { Card } from "./ui";
import { formatMoney, type OrderDetail } from "@/lib/api/orders";

/**
 * Finance.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * ONE CARD, TWO WORLDS: DROP-SHIPPING vs EVERYTHING ELSE
 * ═════════════════════════════════════════════════════════════════════════════
 * The money on an order reads completely differently depending on whether WE
 * own the operation (drop-shipping) or a fee profile prices it (call centre /
 * logistics / full operation). This card branches on `order.type` once and
 * renders one of two layouts.
 *
 *   OPERATION   — what the fulfilment costs.
 *     drop-shipping   ONE line, and only once the journey has ended:
 *                     "Operation Fees" when the order was delivered (the
 *                     delivery leg + the call-center leg that confirmed it),
 *                     "RTO Fees" when it came back. Nothing before then —
 *                     the outcome that decides which fee applies has not
 *                     happened yet.
 *     otherwise       every accrued profile fee, itemised and labelled, so
 *                     the reader can see WHAT each charge was for
 *                     ("per confirmed order", "per delivered order", …). It
 *                     grows as the order moves through its statuses.
 *
 *   MERCHANT    — the marketer's side.
 *     drop-shipping   Product Cost (what the goods cost us), Primary Profit
 *                     (the base margin), Total Profit (base + the extra from
 *                     up/cross-sells).
 *     otherwise       ONE line: the order value minus every fee we owe him
 *                     against — that is simply what we owe the marketer.
 *
 *   PLATFORM    — our cut of the EXTRA profit, drop-shipping only, and only
 *                 when there is any.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * THREE PERMISSIONS, NOT ONE
 * ═════════════════════════════════════════════════════════════════════════════
 * "Can see the finance card" is not a real permission — it is how a call-center
 * agent ends up reading a merchant's margin. Each block is gated on its own
 * grant, arriving from the server on `order.can`:
 *
 *   viewFees             the OPERATION section.
 *   viewMarketerFinance  the MERCHANT section.
 *   viewCompanyFinance   the PLATFORM section.
 *
 * A caller holding none of them gets a card that says so, not an empty one.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * PROJECTED vs SETTLED
 * ═════════════════════════════════════════════════════════════════════════════
 * Until the billing point every figure here is a PROJECTION computed per
 * request — nothing has moved and nobody is owed anything yet. The badge in the
 * header says which of the two you are reading.
 */

type Tone = "danger" | "success" | "strong" | "muted" | "white";

type Line = {
  /** Pre-resolved label — some come from i18n, some (fee accruals) from the API. */
  label: string;
  /** Pre-formatted money string, or a placeholder like "—". */
  value: string;
  tone?: Tone;
};

export function FinanceCard({ order: orderIn }: { order: OrderDetail }) {
  const { t } = useI18n();
  const viewer = useDashboardUser();
  // 130 — Billing on agency. The merchant "notices nothing": for HIM the operation
  // fees simply do not exist (the server already zeroed his payout / profit / net).
  // Staff and the agency see the TRUE fees, labelled as billed to the agency.
  const billedToAgency = orderIn.money.feePayerId != null;
  const hideFees = billedToAgency && viewer?.roleKey === "merchant";
  const order: OrderDetail = hideFees
    ? {
        ...orderIn,
        // POS Fees are the merchant's own even when an agency pays the rest.
        fees: orderIn.fees.filter((f) => f.feeKey === "order.pos"),
        money: {
          ...orderIn.money,
          operationFee: "0.00",
          estimatedOperationFee: "0.00",
          liftFee: "0.00",
          liftFeeLines: [],
          feesTotal: null,
        },
      }
    : orderIn;
  const m = order.money;
  const can = order.can;
  const money = (v: string): string => formatMoney(v, order.currencySymbol);
  /**
   * Fees / costs are stored positive; they are money leaving, so they read with
   * a leading "−". A zero is just "0.00" — "−0.00" reads like a bug.
   */
  const neg = (v: string): string =>
    Number(v) === 0 ? money(v) : `−${money(v)}`;
  /** A profit line is green — unless it is actually a loss, which is not. */
  const profitTone = (v: string): Tone =>
    Number(v) < 0 ? "danger" : "success";
  /**
   * Explicit sign — "+254.00" green, "−254.00" red — so direction reads at a
   * glance. Used on Final Price and Primary Profit. The bottom-line profit
   * (Total Profit / the collapsed "Profit" line) is deliberately LEFT PLAIN:
   * it is the headline figure and takes its emphasis from weight, not a prefix.
   */
  const signed = (v: string): string =>
    Number(v) === 0
      ? money(v)
      : Number(v) < 0
        ? `−${money(v.replace(/^-/, ""))}`
        : `+${money(v)}`;

  const isDrop = order.type === "drop_shipping";
  const isReturned = order.status === "returned";
  const isDelivered = order.status === "delivered";
  // Refunded: delivered first, so it keeps its operation fees plus every other fee
  // still charged. A plain return has the RTO fee only.
  const isRefunded = order.payment === "refunded";
  const returnedFees = isRefunded
    ? order.fees.reduce((n, f) => n + Number(f.amount), Number(m.operationFee)).toFixed(2)
    : m.operationFee;
  const isTerminal = isDelivered || isReturned;
  // Cancelled/duplicated orders never happened operationally — nothing was
  // fulfilled and nothing is owed either way. Both sections show empty rather
  // than a stale pre-delivery estimate.
  const isVoid = order.status === "cancelled" || order.status === "duplicated";

  const nothing =
    !can.viewFees && !can.viewMarketerFinance && !can.viewCompanyFinance;

  // ── Operation ─────────────────────────────────────────────────────────────
  const operationLines: Line[] = React.useMemo(() => {
    if (hideFees) {
      return order.fees.length > 0
        ? order.fees.map((f) => ({ label: f.label, value: neg(f.amount), tone: "danger" as const }))
        : [{ label: t("orders.financeNoFees"), value: "—", tone: "muted" }];
    }
    if (isVoid) {
      return [{ label: t("orders.financeVoid"), value: "—", tone: "muted" }];
    }
    if (isDrop) {
      if (isReturned) {
        return isRefunded
          ? [
              { label: t("orders.operationFee"), value: neg(m.operationFee), tone: "danger" },
              ...order.fees.map((f) => ({
                label: f.label,
                value: neg(f.amount),
                tone: "danger" as const,
              })),
            ]
          : [{ label: t("orders.rtoFee"), value: neg(m.operationFee), tone: "danger" }];
      }
      // Pre-delivery, the settled `operationFee` column is still "0.00" — the
      // server-resolved country/product rate (`estimatedOperationFee`) is the
      // live estimate instead, so the reader is never shown a false zero.
      return [
        {
          label: t("orders.operationFee"),
          value: neg(isDelivered ? m.operationFee : (m.estimatedOperationFee ?? "0.00")),
          tone: "danger",
        },
        // Per-item up-sell / cross-sell fee, straight from the fee profile.
        ...m.liftFeeLines.map((f) => ({
          label: f.label,
          value: neg(f.amount),
          tone: "danger" as const,
        })),
        // POS Fees: a real accrued row, present only once the order is delivered
        // AND paid — so nothing shows here before then.
        ...order.fees
          .filter((f) => f.feeKey === "order.pos")
          .map((f) => ({
            label: f.label,
            value: neg(f.amount),
            tone: "danger" as const,
          })),
      ];
    }
    if (order.fees.length === 0) {
      return [{ label: t("orders.financeNoFees"), value: "—", tone: "muted" }];
    }
    return order.fees.map((f) => ({
      label: f.label,
      value: neg(f.amount),
      tone: "danger" as const,
    }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hideFees, isVoid, isDrop, isReturned, isRefunded, isDelivered, order.fees, m.operationFee, m.estimatedOperationFee, m.liftFeeLines]);

  // ── Merchant ──────────────────────────────────────────────────────────────
  // When up/cross-sells added nothing, Primary Profit and Total Profit are the
  // same number — showing both is just a repeated row. Collapse to one "Profit"
  // line in that case.
  const profitCollapsed =
    Number(m.primaryProfit) === Number(m.totalProfit);
  const estimatedProfit = (
    Number(m.payableTotal) -
    Number(m.productCost) -
    Number(m.estimatedOperationFee ?? "0") -
    Number(m.liftFee)
  ).toFixed(2);
  const merchantLines: Line[] = isVoid
    ? [{ label: t("orders.financeVoid"), value: "—", tone: "muted" }]
    : isDrop
      ? isReturned
        ? [
            {
              label: t("orders.merchantInvoice"),
              value: neg(returnedFees),
              tone: "danger",
            },
          ]
        : isDelivered
          ? [
              { label: t("orders.tile.final"), value: signed(m.payableTotal), tone: "success" },
              { label: t("orders.productCost"), value: neg(m.productCost), tone: "danger" },
              ...(profitCollapsed
                ? [
                    {
                      label: t("orders.merchantProfit"),
                      value: money(m.totalProfit),
                      tone: Number(m.totalProfit) < 0 ? "danger" : "strong",
                    } as Line,
                  ]
                : [
                    {
                      label: t("orders.primaryProfit"),
                      value: signed(m.primaryProfit),
                      tone: profitTone(m.primaryProfit),
                    } as Line,
                    {
                      label: t("orders.totalProfit"),
                      value: money(m.totalProfit),
                      tone: Number(m.totalProfit) < 0 ? "danger" : "strong",
                    } as Line,
                  ]),
            ]
          : [
              { label: t("orders.tile.final"), value: signed(m.payableTotal), tone: "success" },
              { label: t("orders.productCost"), value: neg(m.productCost), tone: "danger" },
              {
                label: t("orders.estimatedProfit"),
                value: money(estimatedProfit),
                tone: Number(estimatedProfit) < 0 ? "danger" : "strong",
              },
            ]
      : isReturned
        ? [
            {
              label: t("orders.merchantInvoice"),
              value: money(m.merchantNet),
              tone: Number(m.merchantNet) < 0 ? "danger" : "strong",
            },
          ]
        : [
            { label: t("orders.tile.final"), value: signed(m.payableTotal), tone: "success" },
            ...(Number(m.productCost) > 0
              ? [{ label: t("orders.productCost"), value: neg(m.productCost), tone: "danger" as const }]
              : []),
            {
              label: !m.isSettled
                ? t("orders.expectedProfit")
                : Number(m.merchantNet) < 0
                  ? t("orders.merchantInvoice")
                  : t("orders.merchantProfit"),
              value: money(m.merchantNet),
              tone: Number(m.merchantNet) < 0 ? "danger" : "strong",
            },
          ];

  // ── Platform ──────────────────────────────────────────────────────────────
  const showPlatform = isDrop && !isVoid && Number(m.platformShare) > 0;
  const platformLines: Line[] = showPlatform
    ? [{ label: t("orders.platformShare"), value: money(m.platformShare), tone: "success" }]
    : [];

  return (
    <Card
      title={t("orders.finance")}
      actions={
        order.payment === "refunded" ? (
          <Pill tone="danger" title={t("orders.refundedTip")}>
            {t("orders.refunded")}
          </Pill>
        ) : order.awaitingPayment ? (
          <Pill tone="warning" title={t("orders.unpaidTip")}>
            {t("orders.unpaid")}
          </Pill>
        ) : (
          <Pill tone={m.isSettled ? "success" : "neutral"}>
            {m.isSettled ? t("orders.settled") : t("orders.projected")}
          </Pill>
        )
      }
      bodyClassName="p-0"
    >
      {nothing ? (
        <p className="px-4 py-10 text-center text-sm text-[var(--text-muted)]">
          {t("orders.financeHidden")}
        </p>
      ) : (
        <table className="w-full text-sm">
          <tbody>
            {can.viewFees && (
              <Section
                title={
                  billedToAgency && !hideFees
                    ? `${t("orders.financeOperation")} · Billed to agency`
                    : t("orders.financeOperation")
                }
                lines={operationLines}
              />
            )}
            {can.viewMarketerFinance && (
              <Section title={t("orders.financeMerchant")} lines={merchantLines} />
            )}
            {can.viewCompanyFinance && showPlatform && (
              <Section title={t("orders.financePlatform")} lines={platformLines} />
            )}
          </tbody>
        </table>
      )}
    </Card>
  );
}

function Section({ title, lines }: { title: string; lines: Line[] }) {
  return (
    <>
      <tr className="bg-[var(--surface-muted)]">
        <th
          colSpan={2}
          className="px-4 py-1.5 text-start text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]"
        >
          {title}
        </th>
      </tr>
      {lines.map((l, i) => (
        <LineRow key={`${l.label}:${i}`} line={l} />
      ))}
    </>
  );
}

function LineRow({ line }: { line: Line }) {
  return (
    <tr className="border-t border-[var(--border)]">
      <td className="px-4 py-2 text-[var(--text-muted)]">{line.label}</td>
      <td
        className={cn(
          "px-4 py-2 text-end tabular-nums",
          line.tone === "danger" && "font-semibold text-danger",
          line.tone === "success" && "font-semibold text-success",
          line.tone === "strong" && "text-base font-bold text-success",
          line.tone === "muted" && "text-[var(--text-muted)]",
          line.tone === "white" && "font-semibold text-[var(--text-strong)]",
        )}
      >
        {line.value}
      </td>
    </tr>
  );
}
