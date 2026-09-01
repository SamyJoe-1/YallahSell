"use client";

import * as React from "react";
import { Pill } from "@/components/table/cells";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/cn";
import { formatMoney, type OrderDetail } from "@/lib/api/orders";

/**
 * Totals and Finance, SHRUNK for the queue's View pop-up.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * SAME NUMBERS AS THE FULL PAGE — A DIFFERENT, DENSER DRAW
 * ═════════════════════════════════════════════════════════════════════════════
 * `/orders/[id]` renders <TotalsCard> (six tinted tiles with 3xl figures) and
 * <FinanceCard> (a full table). Neither fits a pop-up that also has to show the
 * basket, the client form and a status switch without scrolling. These two
 * widgets carry the EXACT same data — derived the same way — as flat label /
 * value rows at ~12px, so the pop-up stays one screen.
 *
 * The Finance derivation here MIRRORS <FinanceCard> line for line (drop-shipping
 * vs profile pricing, the three permission-gated sections, projected vs
 * settled). If the rule changes there, change it here too.
 */

type Tone = "danger" | "success" | "strong" | "muted";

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
    default:
      return "text-[var(--text-body)]";
  }
}

/** The shared shell: hairline box, tiny header, optional trailing node. */
function MiniPanel({
  title,
  trailing,
  children,
}: {
  title: string;
  trailing?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)] px-3 py-2">
      <div className="mb-1 flex items-center justify-between gap-2">
        <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
          {title}
        </span>
        {trailing}
      </div>
      {children}
    </div>
  );
}

function Fact({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone?: Tone;
}) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-[1px] text-xs">
      <span className="truncate text-[var(--text-muted)]">{label}</span>
      <span className={cn("shrink-0 tabular-nums", toneClass(tone))}>
        {value}
      </span>
    </div>
  );
}

/* ── Totals ─────────────────────────────────────────────────────────────────── */

export function MiniTotals({ order }: { order: OrderDetail }) {
  const { t } = useI18n();
  const m = order.money;
  const cur = order.currencyCode;
  const money = (v: string): string => formatMoney(v, cur);

  const count = (kind: string): number =>
    order.items.filter((i) => i.kind === kind).reduce((n, i) => n + i.qty, 0);
  const sumLines = (kind: string): number =>
    order.items
      .filter((i) => i.kind === kind)
      .reduce((s, i) => s + Number(i.lineTotal), 0);

  const facts: Array<{ label: string; value: string; tone?: Tone }> = [
    { label: t("orders.tile.primary"), value: money(m.primaryTotal) },
    { label: t("orders.tile.upSell"), value: money(sumLines("up_sell").toFixed(2)) },
    { label: t("orders.tile.crossSell"), value: money(sumLines("cross_sell").toFixed(2)) },
    {
      label: t("orders.tile.gifts"),
      value: t("orders.tile.items", { n: count("free_gift") }),
      tone: "muted",
    },
    {
      label: `${t("orders.tile.lift")} · ${m.liftPercent}%`,
      value: money(m.liftTotal),
    },
    { label: t("orders.tile.final"), value: money(m.payableTotal), tone: "strong" },
  ];

  return (
    <MiniPanel title={t("orders.totals")}>
      <div className="grid gap-x-4 sm:grid-cols-2">
        {facts.map((f) => (
          <Fact key={f.label} label={f.label} value={f.value} tone={f.tone} />
        ))}
      </div>
    </MiniPanel>
  );
}

/* ── Finance ────────────────────────────────────────────────────────────────── */

type Line = { label: string; value: string; tone?: Tone };

export function MiniFinance({ order }: { order: OrderDetail }) {
  const { t } = useI18n();
  const m = order.money;
  const can = order.can;
  const money = (v: string): string => formatMoney(v, order.currencyCode);
  const neg = (v: string): string =>
    Number(v) === 0 ? money(v) : `−${money(v)}`;
  const profitTone = (v: string): Tone => (Number(v) < 0 ? "danger" : "success");

  const isDrop = order.type === "drop_shipping";
  const isTerminal = order.status === "delivered" || order.status === "returned";
  const nothing =
    !can.viewFees && !can.viewMarketerFinance && !can.viewCompanyFinance;

  const operationLines: Line[] = isDrop
    ? !isTerminal
      ? [{ label: t("orders.financePendingOutcome"), value: "—", tone: "muted" }]
      : [
          {
            label:
              order.status === "returned"
                ? t("orders.rtoFee")
                : t("orders.deliveryFee"),
            value: neg(m.operationFee),
            tone: "danger",
          },
        ]
    : order.fees.length === 0
      ? [{ label: t("orders.financeNoFees"), value: "—", tone: "muted" }]
      : order.fees.map((f) => ({
          label: f.label,
          value: neg(f.amount),
          tone: "danger" as const,
        }));

  const merchantLines: Line[] = isDrop
    ? [
        { label: t("orders.productCost"), value: neg(m.productCost), tone: "danger" },
        {
          label: t("orders.primaryProfit"),
          value: money(m.primaryProfit),
          tone: profitTone(m.primaryProfit),
        },
        {
          label: t("orders.totalProfit"),
          value: money(m.totalProfit),
          tone: Number(m.totalProfit) < 0 ? "danger" : "strong",
        },
      ]
    : [
        {
          label: t("orders.merchantProfit"),
          value: money(m.merchantNet),
          tone: Number(m.merchantNet) < 0 ? "danger" : "strong",
        },
      ];

  const showPlatform = isDrop && Number(m.platformShare) > 0;
  const platformLines: Line[] = showPlatform
    ? [{ label: t("orders.platformShare"), value: money(m.platformShare), tone: "success" }]
    : [];

  return (
    <MiniPanel
      title={t("orders.finance")}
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
        <div className="flex flex-col gap-1.5">
          {can.viewFees && (
            <Group title={t("orders.financeOperation")} lines={operationLines} />
          )}
          {can.viewMarketerFinance && (
            <Group title={t("orders.financeMerchant")} lines={merchantLines} />
          )}
          {can.viewCompanyFinance && showPlatform && (
            <Group title={t("orders.financePlatform")} lines={platformLines} />
          )}
        </div>
      )}
    </MiniPanel>
  );
}

function Group({ title, lines }: { title: string; lines: Line[] }) {
  return (
    <div>
      <p className="text-[10px] font-semibold uppercase tracking-wide text-[var(--text-faint)]">
        {title}
      </p>
      {lines.map((l, i) => (
        <Fact key={`${l.label}:${i}`} label={l.label} value={l.value} tone={l.tone} />
      ))}
    </div>
  );
}
