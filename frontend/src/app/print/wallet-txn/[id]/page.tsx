"use client";

import * as React from "react";
import { useParams } from "next/navigation";
import {
  fetchWalletTransaction,
  formatMoney,
  formatUsd,
  type WalletTxnDetail,
} from "@/lib/api/wallet";
import { proofHref } from "@/lib/api/invoices";
import { feeDetailLines } from "@/lib/wallet-fee-details";

/**
 * One wallet transaction as an official A4 document, opened in its own tab
 * from the wallet / Transactions "Print" action, which prints itself once the
 * data is in.
 *
 * Data first, colour last: black text, thin grey rules, plain tables, the
 * amounts right-aligned — what an accountant files. Everything the details
 * pop-up shows is here: the transaction, the wallet balance before / after it,
 * a withdrawal's or invoice payment's request trail, and for an order its full
 * settlement breakdown and fee details.
 */
export default function WalletTxnPrintPage() {
  const { id } = useParams<{ id: string }>();
  const [detail, setDetail] = React.useState<WalletTxnDetail | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    let cancelled = false;
    fetchWalletTransaction(id)
      .then((d) => !cancelled && setDetail(d))
      .catch((e: Error) => !cancelled && setError(e.message));
    return () => {
      cancelled = true;
    };
  }, [id]);

  // Print once the document is on screen (fonts included).
  React.useEffect(() => {
    if (!detail) return;
    const t = setTimeout(() => {
      void document.fonts?.ready.then(() => window.print());
    }, 250);
    return () => clearTimeout(t);
  }, [detail]);

  if (error) {
    return (
      <main className="slip">
        <p>This transaction could not be loaded: {error}</p>
        <PrintStyles />
      </main>
    );
  }
  if (!detail) {
    return (
      <main className="slip">
        <p>Loading…</p>
        <PrintStyles />
      </main>
    );
  }

  const r = detail.row;
  const cur = r.currencyCode ?? "USD";
  const b = detail.breakdown;
  const p = detail.payment;
  const bal = detail.balance;
  const balCur = bal.currencyCode ?? "USD";
  const local = (src: string | null, base: string): string =>
    src && bal.currencyCode
      ? `${formatMoney(src, balCur)} (${formatUsd(base)})`
      : formatUsd(base);
  const when = (iso: string | null | undefined): string =>
    iso ? new Date(iso).toLocaleString() : "—";

  return (
    <main className="slip">
      <div className="toolbar">
        <button type="button" onClick={() => window.print()}>
          Print
        </button>
      </div>

      <header className="head">
        <div>
          <h1>Wallet Transaction</h1>
          <p className="sub">
            #{r.id} · {r.label}
          </p>
        </div>
        <div className="right">
          <p className="status">{r.status.toUpperCase()}</p>
          <p className="sub">Printed {new Date().toLocaleString()}</p>
        </div>
      </header>

      <div className="cols">
        <Section title="Transaction">
          <Line k="Date" v={when(r.createdAt)} />
          <Line k="Description" v={r.label} />
          <Line k="Type" v={`${r.kind} · ${r.docType}`} />
          {r.userLabel && <Line k="Wallet" v={r.userLabel} />}
          {r.orderId && <Line k="Order" v={`#${r.orderId}`} />}
          {r.epoch != null && r.kind === "order" && <Line k="Epoch" v={String(r.epoch)} />}
          <Line
            k="Amount"
            v={`${formatMoney(r.grossSrc ?? r.grossBase, cur)}${cur !== "USD" ? ` (${formatUsd(r.grossBase)})` : ""}`}
            strong
          />
          <Line k="Decided" v={when(r.decidedAt)} />
          {r.note && !p && <Line k="Note" v={r.note} />}
        </Section>

        <Section title="Wallet balance">
          <Line k="Balance before" v={local(bal.beforeSrc, bal.beforeBase)} />
          <Line k="This transaction" v={local(bal.changeSrc, bal.changeBase)} />
          <Line k="Balance after" v={local(bal.afterSrc, bal.afterBase)} strong />
        </Section>
      </div>

      {(r.details || (r.proofUrl && !p)) && (
        <Section title="Details">
          {(r.details ?? []).map((d, i) => (
            <Line key={i} k={d.key} v={d.value} />
          ))}
          {r.proofUrl && <Line k="Attachment" v={proofHref(r.proofUrl)} />}
        </Section>
      )}

      {p && (
        <Section title={p.direction === "withdrawal" ? "Withdrawal" : "Invoice payment"}>
          <Line
            k={p.direction === "withdrawal" ? "Amount deducted" : "Amount paid in"}
            v={`${formatMoney(p.amountSrc, p.currencyCode)}${p.currencyCode !== "USD" ? ` (${formatUsd(p.amountBase)})` : ""}`}
            strong
          />
          <Line k="Requested" v={when(p.requestedAt)} />
          <Line k="Decided" v={when(p.decidedAt)} />
          <Line k="Decided by" v={p.decidedByLabel ?? "—"} />
          <Line k="Source" v={p.source} />
          <Line k="Bank account" v={p.bankLabel ?? "—"} />
          <Line k="Note" v={p.note ?? "—"} />
          <Line k="Proof" v={p.proofUrl ? (proofHref(p.proofUrl) ?? p.proofUrl) : "—"} />
        </Section>
      )}

      {b && (
        <div className="cols">
          <Section title={`Primary Profit (${cur})`}>
            <Line k="Primary total" v={formatMoney(b.primaryTotal, cur)} />
            <Line k="Primary cost" v={formatMoney(`-${b.primaryCostTotal}`, cur)} />
            <Line
              k={Number(b.callcenterFee) > 0 ? "Operation fees" : "Delivery fee"}
              v={formatMoney(`-${b.deliveryFee}`, cur)}
            />
            {Number(b.rtoFee) > 0 && <Line k="RTO fee" v={formatMoney(`-${b.rtoFee}`, cur)} />}
            <Line k="Primary net" v={formatMoney(b.primaryNet, cur)} strong />
          </Section>
          <Section title={`Profit Lift (${cur})`}>
            <Line k="Lift total" v={formatMoney(b.liftTotal, cur)} />
            <Line k="Lift cost" v={formatMoney(`-${b.liftCostTotal}`, cur)} />
            {Number(b.liftFeesTotal) > 0 && (
              <Line k="Up/cross-sell fees" v={formatMoney(`-${b.liftFeesTotal}`, cur)} />
            )}
            {Number(b.freeGiftCost) > 0 && (
              <Line k="Free-gift cost" v={formatMoney(`-${b.freeGiftCost}`, cur)} />
            )}
            <Line k="Merchant lift net" v={formatMoney(b.liftNetAfterFees, cur)} strong />
          </Section>
        </div>
      )}

      {b && (
        <div className="cols">
          <Section title="Result">
            <Line k="Primary profit" v={formatMoney(b.primaryNet, cur)} />
            <Line k="Lift profit" v={formatMoney(b.liftNetAfterFees, cur)} />
            {Number(b.feesTotal) - Number(b.liftFeesTotal) > 0 && (
              <Line
                k="Other fees charged"
                v={formatMoney(`-${(Number(b.feesTotal) - Number(b.liftFeesTotal)).toFixed(2)}`, cur)}
              />
            )}
            <Line k="Payout" v={`${formatMoney(b.payout, cur)} (${formatUsd(r.grossBase)})`} strong />
            <Line k="FX rate (local per USD)" v={b.exchangeRate} />
          </Section>
          {detail.costLines.length > 0 ? (
            <Section title="Product cost">
              {detail.costLines.map((l, i) => (
                <Line key={i} k={`#${l.productId} · ${l.kind} × ${l.qty}`} v={formatMoney(l.lineCost, cur)} />
              ))}
            </Section>
          ) : (
            <div />
          )}
        </div>
      )}

      {b && (
        <Section title="Fees Details">
          {feeDetailLines(detail).length === 0 ? (
            <Line k="No fees on this order" v="—" />
          ) : (
            feeDetailLines(detail).map((f, i) => (
              <Line key={i} k={f.label} v={formatMoney(`-${f.amount}`, cur)} />
            ))
          )}
        </Section>
      )}

      <footer className="foot">
        Generated from the wallet ledger. Amounts in USD are the authority; local
        amounts are shown for reference.
      </footer>
      <PrintStyles />
    </main>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="sec">
      <h2>{title}</h2>
      <table>
        <tbody>{children}</tbody>
      </table>
    </section>
  );
}

function Line({ k, v, strong }: { k: string; v: React.ReactNode; strong?: boolean }) {
  return (
    <tr className={strong ? "strong" : undefined}>
      <th scope="row">{k}</th>
      <td>{v}</td>
    </tr>
  );
}

/** A4, black on white, thin rules. Scoped to `.slip` so nothing else is touched. */
function PrintStyles() {
  return (
    <style>{`
      @page { size: A4; margin: 14mm; }
      html, body { background: #fff !important; }
      .slip { box-sizing: border-box; max-width: 182mm; margin: 0 auto; padding: 10mm 0;
        color: #111; font: 10.5px/1.35 system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif; }
      .slip .toolbar { display: flex; justify-content: flex-end; margin-bottom: 8px; }
      .slip .toolbar button { border: 1px solid #999; background: #fff; padding: 4px 14px; font: inherit; cursor: pointer; }
      .slip .head { display: flex; justify-content: space-between; align-items: flex-end;
        border-bottom: 1.5px solid #111; padding-bottom: 6px; margin-bottom: 10px; }
      .slip h1 { font-size: 17px; margin: 0; letter-spacing: .2px; }
      .slip .sub { margin: 2px 0 0; color: #555; }
      .slip .right { text-align: right; }
      .slip .status { margin: 0; font-weight: 700; letter-spacing: .6px; }
      .slip .cols { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
      .slip .sec { break-inside: avoid; margin-bottom: 10px; border: 1px solid #c8c8c8; }
      .slip .sec h2 { margin: 0; padding: 3px 7px; font-size: 9px; font-weight: 700; text-transform: uppercase;
        letter-spacing: .6px; color: #333; background: #f2f2f2; border-bottom: 1px solid #c8c8c8; }
      .slip table { width: 100%; border-collapse: collapse; }
      .slip th, .slip td { padding: 3px 7px; border-bottom: 1px solid #e6e6e6; vertical-align: top; }
      .slip tr:last-child th, .slip tr:last-child td { border-bottom: 0; }
      .slip th { text-align: left; font-weight: 400; color: #555; width: 42%; }
      .slip td { text-align: right; font-variant-numeric: tabular-nums; word-break: break-word; }
      .slip tr.strong th, .slip tr.strong td { font-weight: 700; color: #111; }
      .slip .foot { margin-top: 12px; padding-top: 6px; border-top: 1px solid #c8c8c8; color: #666; font-size: 9px; }
      @media print { .slip { padding: 0; } .slip .toolbar { display: none; } }
    `}</style>
  );
}
