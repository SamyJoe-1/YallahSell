"use client";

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
 * ▲ THREE PERMISSIONS, NOT ONE
 * ═════════════════════════════════════════════════════════════════════════════
 * This card shows three different people's money and it is gated in three
 * pieces, because "can see the finance card" is not a real permission — it is
 * how a call-centre agent ends up reading a merchant's margin:
 *
 *   viewFees             the OPERATION's costs — delivery fee, per-event
 *                        accruals. The widest of the three; a logistics lead
 *                        needs it to argue about a lane's pricing.
 *   viewMarketerFinance  the MARKETER's payout lines. His business, and the
 *                        numbers that reveal his sourcing margin.
 *   viewCompanyFinance   the company's cut of the lift. Management only.
 *
 * A caller holding none of them gets a card that says so, not an empty one:
 * "you cannot see this" and "there is nothing here" are different facts, and
 * conflating them sends people to support over a working permission model.
 *
 * The flags arrive from the server on `order.can` — this file never asks "what
 * role is this?", and there is no client-side permission table to drift.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * PROJECTED vs SETTLED
 * ═════════════════════════════════════════════════════════════════════════════
 * Until the billing point, every figure here is a PROJECTION computed per
 * request — nothing has moved and nobody is owed anything yet. The badge in the
 * header says which of the two you are reading, because a projection mistaken
 * for a payout is a support ticket that starts "where is my money".
 */

type Line = {
  key: MessageKey;
  value: string;
  tone?: "danger" | "strong";
  hint?: MessageKey;
};

export function FinanceCard({ order }: { order: OrderDetail }) {
  const { t } = useI18n();
  const m = order.money;
  const can = order.can;
  const money = (v: string): string => formatMoney(v, order.currencyCode);

  const nothing =
    !can.viewFees && !can.viewMarketerFinance && !can.viewCompanyFinance;

  const feeLines: Line[] = [
    { key: "orders.deliveryFee", value: money(m.deliveryFee) },
    ...(m.feesTotal ? [{ key: "orders.fees" as MessageKey, value: money(m.feesTotal) }] : []),
  ];

  const marketerLines: Line[] = [
    {
      key: "orders.marketerPrimary",
      value: money(m.marketerPrimaryNet),
      // Negative is not an error state to hide: a marketer who declared a price
      // below cost sold at a loss, and the wallet has to say so.
      tone: m.marketerPrimaryNet.startsWith("-") ? "danger" : undefined,
    },
    { key: "orders.marketerLift", value: money(m.marketerLiftNet) },
    { key: "orders.payout", value: money(m.payout), tone: "strong" },
  ];

  const companyLines: Line[] = [
    { key: "orders.companyLift", value: money(m.companyLiftNet) },
    ...(m.giftOverflow !== "0.00"
      ? [
          {
            key: "orders.giftOverflow" as MessageKey,
            value: money(m.giftOverflow),
            tone: "danger" as const,
          },
        ]
      : []),
  ];

  return (
    <Card
      title={t("orders.finance")}
      actions={
        <Pill tone={m.isSettled ? "success" : "neutral"}>
          {m.isSettled ? t("orders.settled") : t("orders.projected")}
        </Pill>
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
              <Section title={t("orders.financeOperation")} lines={feeLines} />
            )}
            {can.viewMarketerFinance && (
              <Section title={t("orders.financeMarketer")} lines={marketerLines} />
            )}
            {can.viewCompanyFinance && (
              <Section title={t("orders.financeCompany")} lines={companyLines} />
            )}

            {/* The individual accruals, itemised — same permission as the fee
                total they add up to. */}
            {can.viewFees && order.fees.length > 0 && (
              <>
                <tr className="bg-[var(--surface-muted)]">
                  <th
                    colSpan={2}
                    className="px-4 py-1.5 text-start text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]"
                  >
                    {t("orders.feeBreakdown")}
                  </th>
                </tr>
                {order.fees.map((f) => (
                  <tr key={f.feeKey} className="border-t border-[var(--border)]">
                    <td className="px-4 py-1.5 text-xs text-[var(--text-muted)]">
                      {f.label}
                    </td>
                    <td className="px-4 py-1.5 text-end text-xs tabular-nums">
                      {money(f.amount)}
                    </td>
                  </tr>
                ))}
              </>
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
      {lines.map((l) => (
        <LineRow key={l.key} line={l} />
      ))}
    </>
  );
}

function LineRow({ line }: { line: Line }) {
  const { t } = useI18n();
  return (
    <tr className="border-t border-[var(--border)]">
      <td className="px-4 py-2 text-[var(--text-muted)]">{t(line.key)}</td>
      <td
        className={cn(
          "px-4 py-2 text-end tabular-nums",
          line.tone === "danger" && "font-semibold text-danger",
          line.tone === "strong" && "text-base font-bold text-[var(--text-strong)]",
        )}
      >
        {line.value}
      </td>
    </tr>
  );
}
