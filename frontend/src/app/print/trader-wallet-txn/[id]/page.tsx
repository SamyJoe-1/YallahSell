"use client";

import * as React from "react";
import { useParams } from "next/navigation";
import { formatMoney, formatUsd } from "@/lib/api/wallet";
import { proofHref } from "@/lib/api/invoices";
import { fetchTraderTxn, type TraderTxnDetail } from "@/lib/api/trader-wallet";

/** One trader wallet transaction as an A4 document that prints itself. */
export default function TraderTxnPrintPage() {
  const { id } = useParams<{ id: string }>();
  const [detail, setDetail] = React.useState<TraderTxnDetail | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    let cancelled = false;
    fetchTraderTxn(id)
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

  if (error || !detail) {
    return (
      <main className="slip">
        <p>{error ? `This transaction could not be loaded: ${error}` : "Loading…"}</p>
        <PrintStyles />
      </main>
    );
  }

  const r = detail.row;
  const cur = r.currencyCode;
  const when = (iso: string | null): string => (iso ? new Date(iso).toLocaleString() : "—");
  const balance = (src: string | null, base: string): string =>
    src && detail.balanceCurrency && detail.balanceCurrency !== "USD"
      ? `${formatMoney(src, detail.balanceCurrency)} (${formatUsd(base)})`
      : formatUsd(base);

  return (
    <main className="slip">
      <div className="toolbar">
        <button type="button" onClick={() => window.print()}>
          Print
        </button>
      </div>

      <header className="head">
        <div>
          <h1>Trader Wallet Transaction</h1>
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
          <Line k="Trader" v={`${detail.traderName} (${detail.traderCode})`} />
          <Line k="Date" v={when(r.createdAt)} />
          {r.orderId && <Line k="Order" v={`#${r.orderId}`} />}
          {r.countryName && <Line k="Country" v={r.countryName} />}
          <Line
            k="Amount"
            v={`${formatMoney(r.grossSrc, cur)}${cur !== "USD" ? ` (${formatUsd(r.grossBase)})` : ""}`}
            strong
          />
          {cur !== "USD" && r.kind !== "withdrawal" && (
            <Line k={`Exchange rate (${cur} per USD)`} v={String(Number(r.exchangeRate))} />
          )}
          {detail.createdByLabel && <Line k="Recorded by" v={detail.createdByLabel} />}
          {r.decidedAt && (
            <Line
              k="Reviewed"
              v={[when(r.decidedAt), detail.decidedByLabel].filter(Boolean).join(" · ")}
            />
          )}
          {r.note && <Line k="Note" v={r.note} />}
          {r.proofUrl && <Line k="Proof" v={proofHref(r.proofUrl)} />}
        </Section>

        <Section title="Wallet balance">
          <Line k="Balance before" v={balance(detail.balanceBeforeSrc, detail.balanceBeforeBase)} />
          <Line
            k="Balance after"
            v={balance(detail.balanceAfterSrc, detail.balanceAfterBase)}
            strong
          />
        </Section>
      </div>

      {r.details && (
        <Section title="Details">
          {r.details.map((d, i) => (
            <Line key={i} k={d.key} v={d.value} />
          ))}
        </Section>
      )}

      {detail.lines.length > 0 && (
        <Section title={`Products (${cur})`}>
          {detail.lines.map((l, i) => (
            <Line
              key={i}
              k={`${l.title ?? `#${l.productId}`}${l.skuCode ? ` · ${l.skuCode}` : ""} · ${l.qty} × ${formatMoney(l.unit)}`}
              v={formatMoney(l.total)}
            />
          ))}
        </Section>
      )}

      <footer className="foot">Generated from the trader wallet.</footer>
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
