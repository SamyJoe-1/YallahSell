"use client";

import * as React from "react";
import { Pill } from "@/components/table/cells";
import { useI18n } from "@/lib/i18n";
import { symbolLabel } from "@/lib/currency";
import { cn } from "@/lib/cn";
import { TotalEditActions } from "./TotalEditors";
import { formatMoney, type OrderDetail } from "@/lib/api/orders";

/**
 * Totals and Finance, SHRUNK for the queue's View pop-up.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * SAME NUMBERS AS THE FULL PAGE — A DIFFERENT, DENSER DRAW
 * ═════════════════════════════════════════════════════════════════════════════
 * `/orders/[id]` renders <TotalsCard> (six tinted tiles with 3xl figures) and
 * <FinanceCard> (a full table). Neither fits a pop-up that also has to show the
 * basket, the client form and a status switch without scrolling.
 *
 * These two widgets carry the EXACT same data — derived the same way — as the
 * full page, drawn as COMPACT STAT CARDS:
 *   • Totals  → a grid of small tinted stat tiles (label + figure), one per
 *               concept, same palette as <TotalsCard>.
 *   • Finance → one stat card per permission-gated section (Operation /
 *               Merchant / Platform), laid out side by side and collapsing to
 *               one-per-row when they will not fit. The block STRETCHES to the
 *               height of the client form beside it (see `className` /
 *               `flex-1` from OrderQuickView).
 *
 * The Finance derivation here MIRRORS <FinanceCard> line for line (drop-shipping
 * vs profile pricing, the three permission-gated sections, projected vs
 * settled). If the rule changes there, change it here too.
 */

type Tone = "danger" | "success" | "strong" | "muted" | "white";

function toneClass(tone: Tone | undefined): string {
  switch (tone) {
    case "danger":
      return "font-semibold text-danger";
    case "success":
      return "font-semibold text-success";
    case "strong":
      return "font-bold text-[var(--text-strong)]";
    case "muted":
      return "text-[var(--text-muted)]";
    case "white":
      return "font-semibold text-[var(--text-strong)]";
    default:
      return "text-[var(--text-body)]";
  }
}

/** The shared shell: hairline box, tiny header, optional trailing node. */
function MiniPanel({
  title,
  trailing,
  className,
  children,
}: {
  title: string;
  trailing?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div
      className={cn(
        "flex flex-col rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5",
        className,
      )}
    >
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
          {title}
        </span>
        {trailing && (
          <div className="ms-auto flex items-center justify-end gap-1.5 [&_button]:h-6 [&_button]:px-1.5 [&_button]:text-[11px]">
            {trailing}
          </div>
        )}
      </div>
      {children}
    </div>
  );
}

/* ── Totals ─────────────────────────────────────────────────────────────────── */

type Tile = {
  label: string;
  /** Number only — the unit is rendered separately, small, beside it. */
  value: string;
  /** Rendered instead of the currency code (free-gift count). */
  unit?: string;
  skin: string;
  text: string;
};

export function MiniTotals({
  order,
  className,
  onChanged,
}: {
  order: OrderDetail;
  className?: string;
  /** Pop-up reload after an edit. Omitted ⇒ read-only (no edit buttons). */
  onChanged?: () => Promise<void> | void;
}) {
  const { t } = useI18n();
  const m = order.money;
  const cur = symbolLabel(order.currencySymbol);
  /** Bare grouped number — the currency chip is drawn separately per tile. */
  const num = (v: string): string => formatMoney(v, "");

  const count = (kind: string): number =>
    order.items.filter((i) => i.kind === kind).reduce((n, i) => n + i.qty, 0);
  const sumLines = (kind: string): number =>
    order.items
      .filter((i) => i.kind === kind)
      .reduce((s, i) => s + Number(i.lineTotal), 0);

  // Same palette as <TotalsCard> — colour carries the concept so the figure is
  // found before it is read.
  const tiles: Tile[] = [
    {
      label: t("orders.tile.primary"),
      value: num(m.primaryTotal),
      skin: "bg-[var(--surface-muted)]",
      text: "text-[var(--text-strong)]",
    },
    {
      label: t("orders.tile.upSell"),
      value: num(sumLines("up_sell").toFixed(2)),
      skin: "bg-sky-50 dark:bg-sky-500/10",
      text: "text-sky-600 dark:text-sky-300",
    },
    {
      label: t("orders.tile.crossSell"),
      value: num(sumLines("cross_sell").toFixed(2)),
      skin: "bg-emerald-50 dark:bg-emerald-500/10",
      text: "text-emerald-700 dark:text-emerald-300",
    },
    {
      label: t("orders.tile.gifts"),
      value: String(count("free_gift")),
      unit: t("orders.tile.item"),
      skin: "bg-rose-50 dark:bg-rose-500/10",
      text: "text-rose-700 dark:text-rose-300",
    },
    {
      label: `${t("orders.tile.lift")} · ${m.liftPercent}%`,
      value: num(m.liftTotal),
      skin: "bg-violet-50 dark:bg-violet-500/10",
      text: "text-violet-700 dark:text-violet-300",
    },
    {
      label: t("orders.tile.final"),
      value: num(m.payableTotal),
      skin: "bg-amber-50 dark:bg-amber-500/10",
      text: "text-amber-700 dark:text-amber-300",
    },
  ];

  return (
    <MiniPanel
      title={t("orders.totals")}
      className={className}
      trailing={
        onChanged ? <TotalEditActions order={order} onChanged={onChanged} /> : undefined
      }
    >
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {tiles.map((tile) => (
          <div
            key={tile.label}
            className={cn(
              "flex flex-col gap-1 rounded-[var(--radius-md)] px-2.5 py-2",
              tile.skin,
            )}
          >
            <span
              className={cn(
                "truncate text-[10px] font-semibold uppercase tracking-wide",
                tile.text,
              )}
              title={tile.label}
            >
              {tile.label}
            </span>
            <span className="flex items-baseline gap-1">
              <span
                className={cn(
                  "text-base font-extrabold leading-none tabular-nums",
                  tile.text,
                )}
              >
                {tile.value}
              </span>
              <span className={cn("text-[10px] font-bold", tile.text)}>
                {tile.unit ?? cur}
              </span>
            </span>
          </div>
        ))}
      </div>
    </MiniPanel>
  );
}

/* ── Finance ────────────────────────────────────────────────────────────────── */

type Line = {
  label: string;
  value: string;
  tone?: Tone;
  /** The section's bottom line — rendered bigger, with a divider above it. */
  big?: boolean;
};

type Group = {
  key: string;
  title: string;
  lines: Line[];
  /** Section tint — matches the meaning: cost, merchant margin, our cut. */
  skin: string;
  head: string;
};

export function MiniFinance({
  order,
  className,
}: {
  order: OrderDetail;
  className?: string;
}) {
  const { t } = useI18n();
  const m = order.money;
  const can = order.can;
  const money = (v: string): string => formatMoney(v, order.currencySymbol);
  const neg = (v: string): string =>
    Number(v) === 0 ? money(v) : `−${money(v)}`;
  const profitTone = (v: string): Tone => (Number(v) < 0 ? "danger" : "success");
  /**
   * Explicit sign — "+254.00" green, "−254.00" red. Used on Final Price and
   * Primary Profit. The bottom-line profit (Total Profit / collapsed "Profit")
   * stays plain — it is the headline figure, weighted not prefixed.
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
  // Cancelled/duplicated orders never happened operationally — nothing was
  // fulfilled and nothing is owed either way. Both sections show empty rather
  // than a stale pre-delivery estimate. MIRRORS <FinanceCard>.
  const isVoid = order.status === "cancelled" || order.status === "duplicated";
  const nothing =
    !can.viewFees && !can.viewMarketerFinance && !can.viewCompanyFinance;

  const baseOperationLines: Line[] = isVoid
    ? [{ label: t("orders.financeVoid"), value: "—", tone: "muted" }]
    : isDrop
      ? isReturned
        ? isRefunded
          ? [
              { label: t("orders.operationFee"), value: neg(m.operationFee), tone: "danger" },
              ...order.fees.map((f) => ({
                label: f.label,
                value: neg(f.amount),
                tone: "danger" as const,
              })),
            ]
          : [{ label: t("orders.rtoFee"), value: neg(m.operationFee), tone: "danger" }]
        : [
            {
              // Pre-delivery, the settled `operationFee` column is still
              // "0.00" — the server-resolved country/product rate
              // (`estimatedOperationFee`) is the live estimate instead, so
              // the reader is never shown a false zero.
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
            // POS Fees: only exists once the order is delivered AND paid.
            ...order.fees
              .filter((f) => f.feeKey === "order.pos")
              .map((f) => ({
                label: f.label,
                value: neg(f.amount),
                tone: "danger" as const,
              })),
          ]
      : order.fees.length === 0
        ? [{ label: t("orders.financeNoFees"), value: "—", tone: "muted" }]
        : order.fees.map((f) => ({
            label: f.label,
            value: neg(f.amount),
            tone: "danger" as const,
          }));

  // Primary Profit == Total Profit (no up/cross-sell uplift) ⇒ one "Profit" line.
  const profitCollapsed = Number(m.primaryProfit) === Number(m.totalProfit);
  const estimatedProfit = (
    Number(m.payableTotal) -
    Number(m.productCost) -
    Number(m.estimatedOperationFee ?? "0") -
    Number(m.liftFee)
  ).toFixed(2);
  const baseMerchantLines: Line[] = isVoid
    ? [{ label: t("orders.financeVoid"), value: "—", tone: "muted" }]
    : isDrop
      ? isReturned
        ? [
            {
              label: t("orders.merchantInvoice"),
              value: neg(returnedFees),
              tone: "danger",
              big: true,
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
                      big: true,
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
                      big: true,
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
                big: true,
              },
            ]
      : isReturned
        ? [
            {
              label: t("orders.merchantInvoice"),
              value: money(m.merchantNet),
              tone: Number(m.merchantNet) < 0 ? "danger" : "strong",
              big: true,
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
              big: true,
            },
          ];

  // Fee-profile order still on its way: show the SAME estimate the queue badge
  // does (server-projected, fee-projection.ts) — every fee delivery will charge,
  // then by the profile's Payment flag:
  //   Payment ON  → Final price − estimated fees = Estimated profit
  //   Payment OFF → the estimated fees only (nothing is paid out)
  const feeOpen =
    !isDrop && !isVoid && !isReturned && !isDelivered && order.estimatedFees.length > 0;
  const estFees = order.estimatedFees.reduce((n, f) => n + Number(f.amount), 0);
  // 117 — `m.productCost` is already 0 when the order's profile does not deduct
  // product cost, so one subtraction covers both settings.
  const estCost = Number(m.productCost);
  const estProfit = (Number(m.payableTotal) - estFees - estCost).toFixed(2);
  const operationLines: Line[] = feeOpen
    ? order.estimatedFees.map((f) => ({
        label: f.label,
        value: `≈ ${neg(f.amount)}`,
        tone: "danger" as const,
      }))
    : baseOperationLines;
  const merchantLines: Line[] = !feeOpen
    ? baseMerchantLines
    : order.paymentOn
      ? [
          { label: t("orders.tile.final"), value: signed(m.payableTotal), tone: "success" },
          { label: t("orders.estimatedFees"), value: `≈ ${neg(estFees.toFixed(2))}`, tone: "danger" },
          ...(estCost > 0
            ? [{ label: t("orders.productCost"), value: neg(estCost.toFixed(2)), tone: "danger" as const }]
            : []),
          {
            label: t("orders.estimatedProfit"),
            value: `≈ ${money(estProfit.replace(/^-/, ""))}`,
            tone: Number(estProfit) < 0 ? "danger" : "strong",
            big: true,
          },
        ]
      : [
          { label: t("orders.tile.final"), value: money(m.payableTotal), tone: "muted" },
          {
            label: t("orders.feesToPay"),
            value: `≈ ${money(estFees.toFixed(2))}`,
            tone: "danger",
            big: true,
          },
        ];

  const groups: Group[] = [];
  if (can.viewFees) {
    groups.push({
      key: "operation",
      title: t("orders.financeOperation"),
      lines: operationLines,
      skin: "bg-rose-50/60 border-rose-500/25 dark:bg-rose-500/10",
      head: "text-rose-700 dark:text-rose-300",
    });
  }
  if (can.viewMarketerFinance) {
    groups.push({
      key: "merchant",
      title: t("orders.financeMerchant"),
      lines: merchantLines,
      skin: "bg-emerald-50/60 border-emerald-500/25 dark:bg-emerald-500/10",
      head: "text-emerald-700 dark:text-emerald-300",
    });
  }
  // No Platform section in the pop-up — that's the full page's own turf
  // (<FinanceCard>). Keeping the quick view to Operation + Merchant only.

  return (
    <MiniPanel
      title={t("orders.finance")}
      className={className}
      trailing={
        <Pill tone={m.isSettled ? "success" : "neutral"}>
          {m.isSettled ? t("orders.settled") : t("orders.projected")}
        </Pill>
      }
    >
      {nothing ? (
        <p className="py-1 text-xs text-[var(--text-muted)]">
          {t("orders.financeHidden")}
        </p>
      ) : (
        <div
          className={cn(
            // Flex-wrap, not equal grid tracks: the Merchant block is sized to
            // its OWN content (`max-content`) so "Estimated Profit ≈ 685.00"
            // reads in full, and the other blocks take whatever is left (their
            // labels ellipsise first). When the merchant block cannot fit next
            // to the others it wraps onto its own full-width row.
            "flex flex-wrap gap-2",
          )}
        >
          {groups.map((g) => (
            <div
              key={g.key}
              className={cn(
                "flex min-w-0 flex-col rounded-[var(--radius-md)] border p-2.5",
                g.key === "merchant"
                  ? "flex-[1_0_max-content]"
                  : "flex-[1_1_150px]",
                g.skin,
              )}
            >
              <p
                className={cn(
                  "mb-1.5 text-[10px] font-semibold uppercase tracking-wide",
                  g.head,
                )}
              >
                {g.title}
              </p>
              <div className="flex flex-1 flex-col gap-0.5">
                {g.lines.map((l, i) => (
                  <Fact
                    key={`${l.label}:${i}`}
                    label={l.label}
                    value={l.value}
                    tone={l.tone}
                    big={l.big}
                  />
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </MiniPanel>
  );
}

function Fact({
  label,
  value,
  tone,
  big,
}: {
  label: string;
  value: string;
  tone?: Tone;
  big?: boolean;
}) {
  return (
    <div
      className={cn(
        "flex items-baseline justify-between gap-2 text-xs",
        // The section's headline figure: pushed to the bottom, ruled off, and
        // scaled up so it is the first thing the eye lands on in the card.
        big &&
          "mt-auto border-t border-[var(--border)] pt-1.5 text-[13px] font-medium",
      )}
    >
      <span className="min-w-0 truncate text-[var(--text-muted)]" title={label}>
        {label}
      </span>
      <span
        className={cn(
          "shrink-0 tabular-nums",
          toneClass(tone),
          big && "text-lg font-extrabold leading-none",
        )}
      >
        {value}
      </span>
    </div>
  );
}
