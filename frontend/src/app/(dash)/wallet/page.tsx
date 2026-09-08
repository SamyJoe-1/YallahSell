"use client";

import * as React from "react";
import { useSearchParams } from "next/navigation";
import { DataTable } from "@/components/table/DataTable";
import { Pill, DateCell, EyeIcon } from "@/components/table/cells";
import type { Column, FilterDef } from "@/components/table/types";
import { useDashboardUser } from "@/components/shell/DashboardShell";
import { useAppRouter } from "@/components/navigation/NavigationLoader";
import { useRowDialog } from "@/components/table/useRowDialog";
import {
  fetchWalletTransactions,
  formatMoney,
  formatUsd,
  WALLET_STATUS_TONE,
  type WalletTxnRow,
} from "@/lib/api/wallet";
import { WalletCards } from "./WalletCards";
import { WalletTxnDrawer } from "./WalletTxnDrawer";
import { WithdrawBar } from "./WithdrawBar";


/**
 * Wallet (031).
 *
 * One wallet per user. `?userId=` opens someone else's — staff only, gated by
 * `wallet.viewAll` server-side (the service pins everyone else to their own id
 * whatever the URL says). No arg = my wallet.
 *
 * Three cards (`<WalletCards>`) over the standard `<DataTable>` — same shell as
 * every other section. "Details" opens the drawer; the accountant's approve /
 * hold / reject lives in that drawer, behind `wallet.review`.
 */
export default function WalletPage() {
  const params = useSearchParams();
  const router = useAppRouter();
  const user = useDashboardUser();
  const perms = React.useMemo(() => user?.permissions ?? [], [user]);
  const canReview = perms.includes("wallet.review");

  const userId = params.get("userId");

  const [refreshKey, setRefreshKey] = React.useState(0);
  const refresh = React.useCallback(() => setRefreshKey((k) => k + 1), []);
  const drawer = useRowDialog<WalletTxnRow>();

  const columns: Array<Column<WalletTxnRow>> = React.useMemo(
    () => [
      {
        key: "createdAt",
        primary: true,
        sortable: true,
        label: "Date",
        width: "10rem",
        render: (r) => <DateCell iso={r.createdAt} />,
      },
      {
        key: "label",
        label: "Label",
        render: (r) => {
          // Built server-side (WalletService.labelFor) so the grid, the drawer
          // and the exported sheet cannot word the same row differently.
          const text = r.label;
          return r.orderId ? (
            <button
              type="button"
              className="text-start text-[13px] text-[var(--color-primary)] hover:underline"
              onClick={() => router.push(`/orders/${r.orderId}`)}
            >
              {text}
            </button>
          ) : (
            <span className="text-[13px]">{text}</span>
          );
        },
      },
      {
        key: "amount",
        sortable: true,
        label: "Amount",
        align: "end",
        render: (r) => {
          const neg = r.grossBase.startsWith("-");
          return (
            <span className="flex flex-col items-end leading-tight">
              <span
                className="font-semibold tabular-nums"
                style={{
                  color: neg ? "var(--color-danger)" : "var(--text-heading)",
                }}
              >
                {formatMoney(r.grossSrc ?? r.grossBase, r.currencyCode ?? "USD")}
              </span>
              <span className="text-[11px] tabular-nums text-[var(--text-faint)]">
                {formatUsd(r.grossBase)}
              </span>
            </span>
          );
        },
      },
      {
        key: "status",
        sortable: true,
        label: "Status",
        render: (r) => (
          <Pill tone={WALLET_STATUS_TONE[r.status]}>{r.status}</Pill>
        ),
      },
    ],
    [router],
  );

  const filters: FilterDef[] = React.useMemo(
    () => [
      {
        key: "search",
        label: "Filters",
        kind: "search",
        placeholder: "order id…",
      },
      {
        key: "status",
        label: "Status",
        kind: "select",
        options: [
          { value: "approved", label: "approved" },
          { value: "pending", label: "pending" },
          { value: "rejected", label: "rejected" },
        ],
      },
      {
        // payout vs invoice — the sign of the amount, and the question an
        // accountant actually opens this page with ("what do we owe / what are
        // we owed").
        key: "docType",
        label: "Type",
        kind: "select",
        options: [
          { value: "payout", label: "Payout — we owe" },
          { value: "invoice", label: "Invoice — they owe" },
        ],
      },
      {
        key: "kind",
        label: "Source",
        kind: "select",
        options: [
          { value: "order", label: "order" },
          { value: "adjustment", label: "adjustment" },
          { value: "payout", label: "payout" },
        ],
      },
    ],
    [],
  );

  const load = React.useCallback(
    (q: URLSearchParams) => {
      if (userId) q.set("userId", userId);
      return fetchWalletTransactions(q);
    },
    [userId],
  );

  return (
    <div className="space-y-4">
      <WalletCards key={userId ?? "me"} userId={userId} refreshKey={refreshKey} />

      {/* 052 — my own wallet only: draw down a positive balance. */}
      {!userId && <WithdrawBar refreshKey={refreshKey} onDone={refresh} />}

      <DataTable<WalletTxnRow>
        title={userId ? "Wallet" : "My Wallet"}
        exportKind="wallet-txn"
        columns={columns}
        filters={filters}
        rowKey={(r) => r.id}
        load={load}
        refreshKey={refreshKey}
        showDate
        hideHeader
        rowActions={[
          {
            key: "details",
            label: "Details",
            icon: <EyeIcon />,
            tone: "primary",
            onSelect: drawer.show,
            permission: "wallet.view",
          },
        ]}
      />

      <WalletTxnDrawer
        key={drawer.row?.id ?? "none"}
        open={drawer.open}
        txn={drawer.row}
        canReview={canReview}
        onClose={drawer.close}
        onChanged={refresh}
      />
    </div>
  );
}
