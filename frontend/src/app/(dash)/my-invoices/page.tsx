"use client";

import * as React from "react";
import { DataTable } from "@/components/table/DataTable";
import { Pill, DateCell } from "@/components/table/cells";
import { Button } from "@/components/ui/Button";
import type { Column } from "@/components/table/types";
import { HoldLine } from "@/components/invoices/HoldLine";
import { PayInvoiceModal } from "@/components/invoices/PayInvoiceModal";
import {
  fetchInvoicePayments,
  fetchMyInvoice,
  formatAmount,
  proofHref,
  INVOICE_STATUS_TONE,
  type InvoicePaymentRow,
  type MyInvoice,
} from "@/lib/api/invoices";

/**
 * Merchant → Invoices → All Invoices (046).
 *
 * A merchant has at most ONE invoice — his own negative Withdrawn Balance. The
 * card up top is that live figure; the table below is every payment he has made
 * or requested against it. He can only ASK to pay: the request is `pending`
 * until an admin approves or rejects it.
 */
export default function MyInvoicesPage() {
  const [invoice, setInvoice] = React.useState<MyInvoice | null>(null);
  const [loaded, setLoaded] = React.useState(false);
  const [payOpen, setPayOpen] = React.useState(false);
  const [refreshKey, setRefreshKey] = React.useState(0);

  const load = React.useCallback(() => {
    fetchMyInvoice()
      .then((d) => setInvoice(d))
      .catch(() => setInvoice(null))
      .finally(() => setLoaded(true));
  }, []);
  React.useEffect(load, [load]);

  const refresh = () => {
    load();
    setRefreshKey((k) => k + 1);
  };

  const hasOpen = Boolean(invoice?.openRequest);

  const columns: Array<Column<InvoicePaymentRow>> = React.useMemo(
    () => [
      {
        key: "amount",
        primary: true,
        label: "Amount",
        align: "end",
        width: "12rem",
        render: (r) => (
          <span className="flex flex-col items-end leading-tight">
            <span className="text-[13px] font-semibold tabular-nums">
              {formatAmount(r.amountSrc, r.currencyCode)}
            </span>
            {r.currencyCode !== "USD" && (
              <span className="text-[11px] tabular-nums text-[var(--text-faint)]">
                {formatAmount(r.amountBase, "USD")}
              </span>
            )}
          </span>
        ),
      },
      {
        key: "status",
        label: "Status",
        width: "8rem",
        render: (r) => (
          <Pill tone={INVOICE_STATUS_TONE[r.status]}>{r.status}</Pill>
        ),
      },
      {
        key: "source",
        label: "Source",
        width: "8rem",
        render: (r) => (
          <span className="text-[13px] text-[var(--text-muted)]">
            {r.source === "admin" ? "recorded by admin" : "my request"}
          </span>
        ),
      },
      {
        key: "bank",
        label: "Bank account",
        width: "18rem",
        render: (r) => (
          <span className="break-words text-[13px]">
            {r.bankLabel ?? "—"}
          </span>
        ),
      },
      {
        key: "proof",
        label: "Proof",
        width: "7rem",
        render: (r) =>
          r.proofUrl ? (
            <a
              href={proofHref(r.proofUrl) ?? "#"}
              target="_blank"
              rel="noopener noreferrer"
              className="text-[13px] text-[var(--color-primary)] hover:underline"
            >
              view
            </a>
          ) : (
            <span className="text-[13px] text-[var(--text-faint)]">—</span>
          ),
      },
      {
        key: "note",
        label: "Note",
        render: (r) => (
          <span className="text-[13px] text-[var(--text-muted)]">
            {r.note ?? "—"}
          </span>
        ),
      },
      {
        key: "createdAt",
        label: "Date",
        width: "10rem",
        render: (r) => <DateCell iso={r.createdAt} />,
      },
    ],
    [],
  );

  return (
    <div className="space-y-4">
      {loaded && invoice && (
        <div className="rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)] p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-xs font-semibold text-[var(--color-danger)]">
                Invoice · amount due
              </p>
              <p className="mt-0.5 text-2xl font-extrabold tabular-nums text-[var(--color-danger)]">
                {formatAmount(invoice.amountSrc, invoice.currencyCode)}
              </p>
              {invoice.currencyCode !== "USD" && (
                <p className="text-xs tabular-nums text-[var(--text-faint)]">
                  {formatAmount(invoice.amountBase, "USD")}
                </p>
              )}
              <HoldLine data={invoice} />
            </div>
            <div className="text-end">
              <Button onClick={() => setPayOpen(true)} disabled={hasOpen}>
                Pay
              </Button>
              {hasOpen && (
                <p className="mt-1 text-xs text-[var(--text-faint)]">
                  A request is awaiting review.
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      <DataTable<InvoicePaymentRow>
        title="All Invoices"
        columns={columns}
        filters={[]}
        rowKey={(r) => r.id}
        load={fetchInvoicePayments}
        refreshKey={refreshKey}
        showDate={false}
        emptyHint="No payments yet."
      />

      <PayInvoiceModal
        open={payOpen}
        mode="request"
        ctx={
          invoice
            ? {
                amountSrc: invoice.amountSrc,
                currencyCode: invoice.currencyCode,
                amountBase: invoice.amountBase,
              }
            : null
        }
        onClose={() => setPayOpen(false)}
        onDone={() => {
          setPayOpen(false);
          refresh();
        }}
      />
    </div>
  );
}
