"use client";

import * as React from "react";
import { DataTable } from "@/components/table/DataTable";
import { Pill } from "@/components/table/cells";
import { Icon } from "@/components/shell/icons";
import type { Column, FilterDef } from "@/components/table/types";
import { PayInvoiceModal } from "@/components/invoices/PayInvoiceModal";
import {
  fetchMerchantInvoices,
  formatAmount,
  type MerchantInvoiceRow,
} from "@/lib/api/invoices";

/**
 * Finance → Invoices (046).
 *
 * Every merchant whose wallet Withdrawn Balance is below zero — a services-only
 * account that owes the platform. The amount is LIVE (the negative rollup), so
 * a merchant drops off this list the moment his balance reaches zero.
 *
 *   Merchant | Bank account | Amount | Actions
 *
 * "Paid" records a payment immediately. When the merchant has already submitted
 * a "Pay" request the action becomes "Review" (approve / reject).
 */
export default function InvoicesPage() {
  const [refreshKey, setRefreshKey] = React.useState(0);
  const refresh = () => setRefreshKey((k) => k + 1);
  const [target, setTarget] = React.useState<{
    mode: "record" | "decide";
    row: MerchantInvoiceRow;
  } | null>(null);

  const columns: Array<Column<MerchantInvoiceRow>> = React.useMemo(
    () => [
      {
        key: "merchant",
        primary: true,
        label: "Merchant",
        width: "14rem",
        render: (r) => (
          <span className="text-[13px] font-semibold text-[var(--text-heading)]">
            {r.userLabel ?? `#${r.userId}`}
          </span>
        ),
      },
      {
        key: "bank",
        label: "Bank account",
        render: (r) =>
          r.bankLabel ? (
            <span className="text-[13px]">{r.bankLabel}</span>
          ) : (
            <span className="text-[13px] text-[var(--text-faint)]">
              no primary account
            </span>
          ),
      },
      {
        key: "amount",
        label: "Amount",
        align: "end",
        width: "12rem",
        render: (r) => (
          <span className="flex flex-col items-end leading-tight">
            <span
              className="text-[13px] font-semibold tabular-nums"
              style={{ color: "var(--color-danger)" }}
            >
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
        key: "request",
        label: "Request",
        width: "9rem",
        render: (r) =>
          r.openRequest ? (
            <Pill tone="warning">pending</Pill>
          ) : (
            <span className="text-[13px] text-[var(--text-faint)]">—</span>
          ),
      },
    ],
    [],
  );

  const filters: FilterDef[] = React.useMemo(
    () => [
      {
        key: "search",
        label: "Filters",
        kind: "search",
        placeholder: "merchant id…",
      },
    ],
    [],
  );

  return (
    <>
      <DataTable<MerchantInvoiceRow>
        title="Invoices"
        columns={columns}
        filters={filters}
        rowKey={(r) => r.userId}
        load={fetchMerchantInvoices}
        refreshKey={refreshKey}
        showDate={false}
        exportKind="invoices"
        emptyHint="No merchant currently owes the platform."
        rowActions={[
          {
            key: "review",
            label: "Review",
            icon: <Icon name="check" size={15} />,
            tone: "warning",
            hidden: (r) => !r.openRequest,
            onSelect: (r) => setTarget({ mode: "decide", row: r }),
          },
          {
            key: "paid",
            label: "Paid",
            icon: <Icon name="check" size={15} />,
            tone: "success",
            hidden: (r) => Boolean(r.openRequest),
            onSelect: (r) => setTarget({ mode: "record", row: r }),
          },
        ]}
      />

      <PayInvoiceModal
        open={target !== null}
        mode={target?.mode ?? "record"}
        ctx={
          target
            ? {
                userId: target.row.userId,
                amountSrc: target.row.amountSrc,
                currencyCode: target.row.currencyCode,
                amountBase: target.row.amountBase,
              }
            : null
        }
        request={target?.mode === "decide" ? target.row.openRequest : null}
        onClose={() => setTarget(null)}
        onDone={() => {
          setTarget(null);
          refresh();
        }}
      />
    </>
  );
}
