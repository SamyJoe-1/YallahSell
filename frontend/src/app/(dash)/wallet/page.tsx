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
  fetchWalletCountries,
  fetchWalletTransactions,
  formatMoney,
  formatUsd,
  WALLET_STATUS_TONE,
  type WalletCountry,
  type WalletTxnRow,
} from "@/lib/api/wallet";
import { useI18n } from "@/lib/i18n";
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
  const { locale } = useI18n();

  // "Source" filter options: only countries that actually have wallet rows.
  const [countries, setCountries] = React.useState<WalletCountry[]>([]);
  React.useEffect(() => {
    let cancelled = false;
    fetchWalletCountries(userId)
      .then((c) => !cancelled && setCountries(c))
      .catch(() => !cancelled && setCountries([]));
    return () => {
      cancelled = true;
    };
  }, [userId, refreshKey]);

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
        key: "cod",
        label: "COD Amount",
        align: "end",
        render: (r) =>
          r.codAmount == null ? (
            <span className="text-[13px] text-[var(--text-faint)]">—</span>
          ) : (
            <span className="flex flex-col items-end leading-tight">
              <span className="font-semibold tabular-nums">
                {formatMoney(r.codAmount, r.currencyCode ?? "USD")}
              </span>
              {/* Only when the COD is not just the primary products — i.e.
                  up-sell / cross-sell lines were added on top. */}
              {r.primaryTotal != null && r.primaryTotal !== r.codAmount && (
                <span className="text-[11px] tabular-nums text-[var(--text-faint)]">
                  primary: {formatMoney(r.primaryTotal, r.currencyCode ?? "USD")}
                </span>
              )}
            </span>
          ),
      },
      {
        key: "fees",
        label: "Fees",
        align: "end",
        render: (r) =>
          r.feesTotal == null ? (
            <span className="text-[13px] text-[var(--text-faint)]">—</span>
          ) : (
            <span className="tabular-nums text-[13px]">
              {formatMoney(r.feesTotal, r.currencyCode ?? "USD")}
            </span>
          ),
      },
      {
        key: "amount",
        sortable: true,
        label: "Commission",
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
        // Paste "5219 30490 582912" → one chip per id. Any text is accepted,
        // existing order or not; the server just matches what it can.
        key: "orderIds",
        label: "Order ID",
        kind: "tagselect",
        freeEntry: true,
        placeholder: "paste order ids…",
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
          { value: "payout", label: "Payout" },
          { value: "invoice", label: "Invoice" },
        ],
      },
      {
        key: "countryIds",
        label: "Source",
        kind: "tagselect",
        placeholder: "any country",
        options: countries.map((c) => ({
          value: String(c.id),
          label: locale === "ar" ? c.nameAr : c.nameEn,
        })),
      },
    ],
    [countries, locale],
  );

  // Footer: approved rows on this page only, summed per currency (local) and
  // in USD — pending/rejected never count toward a total.
  const footer = React.useCallback((rows: WalletTxnRow[]) => {
    const local = new Map<string, number>();
    // COD and Fees totals — order currency, order rows only (null elsewhere).
    const cod = new Map<string, number>();
    const fees = new Map<string, number>();
    let usd = 0;
    let n = 0;
    for (const r of rows) {
      if (r.status !== "approved") continue;
      n++;
      usd += Number(r.grossBase);
      const cur = r.currencyCode ?? "USD";
      local.set(cur, (local.get(cur) ?? 0) + Number(r.grossSrc ?? r.grossBase));
      if (r.codAmount != null) {
        cod.set(cur, (cod.get(cur) ?? 0) + Number(r.codAmount));
      }
      if (r.feesTotal != null) {
        fees.set(cur, (fees.get(cur) ?? 0) + Number(r.feesTotal));
      }
    }
    const fmt = (v: number, c: string) => formatMoney(v.toFixed(2), c);
    const perCurrency = (m: Map<string, number>) =>
      m.size === 0 ? null : (
        <span className="flex flex-col items-end leading-tight tabular-nums">
          {[...m.entries()].map(([c, v]) => (
            <span key={c} dir="ltr">
              {fmt(v, c)}
            </span>
          ))}
        </span>
      );
    return {
      label: <span>Total approved ({n})</span>,
      cod: perCurrency(cod),
      fees: perCurrency(fees),
      amount: (
        <span className="flex flex-col items-end leading-tight tabular-nums">
          {[...local.entries()].map(([c, v]) => (
            <span
              key={c}
              dir="ltr"
              style={{
                color: v < 0 ? "var(--color-danger)" : "var(--text-heading)",
              }}
            >
              {fmt(v, c)}
            </span>
          ))}
          {(local.size > 1 || !local.has("USD")) && (
            <span className="text-[11px] font-normal text-[var(--text-faint)]">
              {formatUsd(usd.toFixed(2))}
            </span>
          )}
        </span>
      ),
    };
  }, []);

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
        exportExtra={userId ? { userId } : undefined}
        columns={columns}
        filters={filters}
        rowKey={(r) => r.id}
        load={load}
        refreshKey={refreshKey}
        showDate
        hideHeader
        footer={footer}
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
