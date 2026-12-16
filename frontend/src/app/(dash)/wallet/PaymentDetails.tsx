"use client";

import * as React from "react";
import {
  formatMoney,
  formatUsd,
  type WalletTxnBalance,
  type WalletTxnPayment,
  type WalletTxnRow,
} from "@/lib/api/wallet";
import { proofHref } from "@/lib/api/invoices";

const when = (iso: string | null): string =>
  iso ? new Date(iso).toLocaleString() : "—";

/**
 * The wallet's balance around ONE transaction — on every row (order payout,
 * withdrawal, invoice payment…): before, after, and what this row did. Shared by
 * the wallet drawer and the admin Transactions popup.
 */
export function BalanceDetails({
  balance: b,
  row,
}: {
  balance: WalletTxnBalance;
  row: WalletTxnRow;
}) {
  const change = row.status === "approved" ? row.grossBase : null;
  const cur = b.currencyCode;
  const cells: Array<{ label: string; short: string; strong?: boolean; node: React.ReactNode; inline: React.ReactNode }> = [
    {
      label: "Balance before",
      short: "Before",
      strong: true,
      node: <BalanceFigure src={b.beforeSrc} base={b.beforeBase} cur={cur} />,
      inline: <InlineMoney src={b.beforeSrc} base={b.beforeBase} cur={cur} />,
    },
    {
      label: "This transaction",
      short: "Amount",
      inline:
        change == null ? (
          <span className="text-[var(--text-faint)]">not counted ({row.status})</span>
        ) : (
          <InlineMoney src={row.grossSrc} base={change} cur={row.currencyCode} signed />
        ),
      node:
        change == null ? (
          <span className="text-[12px] text-[var(--text-faint)]">
            not counted ({row.status})
          </span>
        ) : (
          <BalanceFigure src={row.grossSrc} base={change} cur={row.currencyCode} signed />
        ),
    },
    {
      label: "Balance after",
      short: "After",
      strong: true,
      node: <BalanceFigure src={b.afterSrc} base={b.afterBase} cur={cur} />,
      inline: <InlineMoney src={b.afterSrc} base={b.afterBase} cur={cur} />,
    },
  ];
  // Three cards side by side — one row of figures instead of three stacked
  // rows, so the block is shorter than the old table. Stays three-across on a
  // phone: each figure is label / amount / USD stacked, so a card only needs
  // the width of its amount.
  return (
    <>
      {/* Phone: the original stacked rows — three cards do not fit a 375px modal. */}
      <table className="w-full text-[13px] sm:hidden">
        <tbody>
          {cells.map((c) => (
            <tr key={c.label} className="border-b border-[var(--border-subtle)] last:border-0">
              <td className="w-36 px-2.5 py-1.5 text-[var(--text-muted)]">{c.label}</td>
              <td className="px-2.5 py-1.5">{c.inline}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {/* sm and up: three cards side by side. */}
    <div className="hidden grid-cols-3 gap-2 p-2 sm:grid">
      {cells.map((c) => (
        <div
          key={c.label}
          className={
            "min-w-0 rounded-[var(--radius-md)] border px-2 py-1.5 sm:px-3 sm:py-2 " +
            (c.strong
              ? "border-[var(--border-strong,var(--border-subtle))] bg-[var(--surface-muted)]"
              : "border-[var(--border-subtle)]")
          }
        >
          <div className="text-[10px] font-bold uppercase tracking-wide text-[var(--text-faint)]">
            <span className="sm:hidden">{c.short}</span>
            <span className="hidden truncate sm:inline">{c.label}</span>
          </div>
          <div className="mt-0.5">{c.node}</div>
        </div>
      ))}
    </div>
    </>
  );
}

/** A compensation / deduction's own details and attachment (141). */
export function ManualDetails({ row }: { row: WalletTxnRow }) {
  const proof = proofHref(row.proofUrl ?? null);
  const isManual = row.kind === "compensate" || row.kind === "deduct";
  if (!isManual || (!row.details && !proof)) return null;
  return (
    <section className="overflow-hidden rounded-[var(--radius-md)] border border-[var(--border-subtle)]">
      <h4 className="border-b border-[var(--border-subtle)] bg-[var(--surface-muted)] px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-[var(--text-faint)]">
        Details
      </h4>
      <table className="w-full text-[13px]">
        <tbody>
          {(row.details ?? []).map((d, i) => (
            <tr key={i} className="border-b border-[var(--border-subtle)] last:border-0">
              <td className="w-40 break-words px-2.5 py-1.5 align-top text-[var(--text-muted)]">
                {d.key}
              </td>
              <td className="break-words px-2.5 py-1.5">{d.value}</td>
            </tr>
          ))}
          {proof && (
            <tr>
              <td className="w-40 px-2.5 py-1.5 text-[var(--text-muted)]">Attachment</td>
              <td className="px-2.5 py-1.5">
                <a
                  href={proof}
                  target="_blank"
                  rel="noreferrer"
                  className="text-[var(--color-primary)] hover:underline"
                >
                  View attachment
                </a>
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </section>
  );
}

/** The original one-line figure: "113.00 SAR ($30.13)" — used in the phone rows. */
function InlineMoney({
  src,
  base,
  cur,
  signed,
}: {
  src: string | null;
  base: string;
  cur: string | null;
  signed?: boolean;
}) {
  const neg = base.trimStart().startsWith("-");
  return (
    <span
      className="font-semibold tabular-nums"
      style={{
        color: neg
          ? "var(--color-danger)"
          : signed
            ? "var(--color-success)"
            : "var(--text-heading)",
      }}
    >
      {formatMoney(src ?? base, src && cur ? cur : "USD")}
      {src && cur && cur !== "USD" && (
        <span className="ms-1.5 text-[11px] font-normal text-[var(--text-faint)]">
          ({formatUsd(base)})
        </span>
      )}
    </span>
  );
}

/** One balance figure: local amount on top, USD underneath (never wider than the amount). */
function BalanceFigure({
  src,
  base,
  cur,
  signed,
}: {
  src: string | null;
  base: string;
  cur: string | null;
  /** Colour by direction: green = money earned, red = money to pay. */
  signed?: boolean;
}) {
  const neg = base.trimStart().startsWith("-");
  const local = src && cur && cur !== "USD";
  const text = formatMoney(src ?? base, src && cur ? cur : "USD");
  // Split "10,164.09 SAR" into the figure and its currency so a phone can stack
  // them (a narrow card must never break a number in the middle).
  const m = /^(-?[\d.,]+)\s*(.*)$/.exec(text.trim());
  const num = m ? m[1] : text;
  const unit = m ? m[2] : "";
  return (
    <div className="tabular-nums leading-tight">
      <div
        className="text-[14px] font-semibold sm:text-[15px]"
        style={{
          color: neg
            ? "var(--color-danger)"
            : signed
              ? "var(--color-success)"
              : "var(--text-heading)",
        }}
      >
        <span className="whitespace-nowrap">{num}</span>
        {unit && (
          <span className="block text-[11px] font-semibold sm:ms-1 sm:inline sm:text-[15px]">
            {unit}
          </span>
        )}
      </div>
      {local && (
        <div className="whitespace-nowrap text-[10px] text-[var(--text-faint)] sm:text-[11px]">
          {formatUsd(base)}
        </div>
      )}
    </div>
  );
}

/**
 * Everything about one withdrawal / invoice payment: what was deducted (local
 * and USD), the balance BEFORE and AFTER, when it was requested and decided and
 * by whom, the note the person typed, and the proof. Shared by the wallet
 * drawer and the admin Transactions popup so the two can never differ.
 */
export function PaymentDetails({ payment: p }: { payment: WalletTxnPayment }) {
  const isWithdrawal = p.direction === "withdrawal";
  const sign = isWithdrawal ? "-" : "+";
  const tone = isWithdrawal ? "var(--color-danger)" : "var(--color-success)";
  const proof = proofHref(p.proofUrl);

  const rows: Array<[string, React.ReactNode]> = [
    [
      isWithdrawal ? "Amount deducted" : "Amount paid in",
      <span key="amt" className="font-semibold tabular-nums" style={{ color: tone }}>
        {sign}
        {formatMoney(p.amountSrc, p.currencyCode)}
        {p.currencyCode !== "USD" && (
          <span className="ms-1.5 text-[11px] font-normal text-[var(--text-faint)]">
            ({sign}
            {formatUsd(p.amountBase)})
          </span>
        )}
      </span>,
    ],
    ["Requested", when(p.requestedAt)],
    ["Decided", when(p.decidedAt)],
    ["Decided by", p.decidedByLabel ?? "—"],
    ["Source", p.source],
    [
      "Bank account",
      p.bankLabel ? (
        <span className="break-words">{p.bankLabel}</span>
      ) : (
        <span className="text-[var(--text-faint)]">—</span>
      ),
    ],
    [
      "Note",
      p.note ? (
        <span className="whitespace-pre-wrap break-words">{p.note}</span>
      ) : (
        <span className="text-[var(--text-faint)]">—</span>
      ),
    ],
    [
      "Proof",
      proof ? (
        <a
          href={proof}
          target="_blank"
          rel="noreferrer"
          className="text-[var(--color-primary)] hover:underline"
        >
          View proof
        </a>
      ) : (
        <span className="text-[var(--text-faint)]">—</span>
      ),
    ],
  ];

  return (
    <table className="w-full text-[13px]">
      <tbody>
        {rows.map(([label, value]) => (
          <tr
            key={label}
            className="border-b border-[var(--border-subtle)] last:border-0"
          >
            <td className="w-40 px-2.5 py-1.5 align-top text-[var(--text-muted)]">
              {label}
            </td>
            <td className="px-2.5 py-1.5">{value}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
