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

/** One balance figure in local + USD. */
function Money({ src, base, cur }: { src: string | null; base: string; cur: string | null }) {
  const neg = base.trimStart().startsWith("-");
  return (
    <span
      className="font-semibold tabular-nums"
      style={{ color: neg ? "var(--color-danger)" : "var(--text-heading)" }}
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
  const rows: Array<[string, React.ReactNode]> = [
    ["Balance before", <Money key="b" src={b.beforeSrc} base={b.beforeBase} cur={cur} />],
    [
      "This transaction",
      change == null ? (
        <span className="text-[var(--text-faint)]">
          not counted ({row.status})
        </span>
      ) : (
        <Money key="c" src={row.grossSrc} base={change} cur={row.currencyCode} />
      ),
    ],
    ["Balance after", <Money key="a" src={b.afterSrc} base={b.afterBase} cur={cur} />],
  ];
  return (
    <table className="w-full text-[13px]">
      <tbody>
        {rows.map(([label, value]) => (
          <tr key={label} className="border-b border-[var(--border-subtle)] last:border-0">
            <td className="w-40 px-2.5 py-1.5 text-[var(--text-muted)]">{label}</td>
            <td className="px-2.5 py-1.5">{value}</td>
          </tr>
        ))}
      </tbody>
    </table>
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
