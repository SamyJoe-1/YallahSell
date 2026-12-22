"use client";

import * as React from "react";
import { useSearchParams } from "next/navigation";
import { DataTable } from "@/components/table/DataTable";
import {
  Pill,
  DateCell,
  EyeIcon,
  PrinterIcon,
  openWalletTxnPrint,
} from "@/components/table/cells";
import { Icon } from "@/components/shell/icons";
import { StatementDialog } from "./StatementDialog";
import type { Column, FilterDef } from "@/components/table/types";
import { useDashboardUser } from "@/components/shell/DashboardShell";
import { useAppRouter } from "@/components/navigation/NavigationLoader";
import { useRowDialog } from "@/components/table/useRowDialog";
import {
  fetchWalletCountries,
  fetchWalletDispatchedCount,
  fetchWalletTotals,
  fetchWalletTransactions,
  formatMoney,
  formatUsd,
  WALLET_STATUS_TONE,
  type WalletCountry,
  type WalletTotal,
  type WalletTxnRow,
} from "@/lib/api/wallet";
import { proofHref } from "@/lib/api/invoices";
import { useI18n } from "@/lib/i18n";
import { VideoPopup } from "@/components/ui/VideoPopup";
import { TUTORIAL_VIDEOS } from "@/lib/tutorial-videos";
import { DispatchedOrdersDialog } from "./DispatchedOrdersDialog";
import { WalletCards } from "./WalletCards";
import { WalletHoldDialog } from "./WalletHoldDialog";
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
  const [dispatchOpen, setDispatchOpen] = React.useState(false);
  const [holdOpen, setHoldOpen] = React.useState(false);
  const closeHold = React.useCallback(() => setHoldOpen(false), []);
  const { locale } = useI18n();

  const [dispatchCount, setDispatchCount] = React.useState(0);
  React.useEffect(() => {
    let cancelled = false;
    fetchWalletDispatchedCount(userId)
      .then((n) => !cancelled && setDispatchCount(n))
      .catch(() => !cancelled && setDispatchCount(0));
    return () => {
      cancelled = true;
    };
  }, [userId, refreshKey]);

  // "Source" filter options: only countries that actually have wallet rows.
  // Footer totals over the WHOLE filtered set (all pages) — null until loaded.
  const [totals, setTotals] = React.useState<WalletTotal[] | null>(null);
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
          const proof = proofHref(r.proofUrl ?? null);
          return (
            <span className="flex flex-col items-start leading-tight">
              {r.orderId && r.kind !== "commission" ? (
                <button
                  type="button"
                  className="text-start text-[13px] text-[var(--color-primary)] hover:underline"
                  onClick={() => router.push(`/orders?search=${encodeURIComponent(String(r.orderId))}&open=1`)}
                >
                  {text}
                </button>
              ) : (
                <span className="text-[13px]">{text}</span>
              )}
              {(r.orderStatus === "returned" || r.orderStatus === "refunded") && (
                <span className="text-[11px] font-bold uppercase tracking-wide text-[var(--color-danger)]">
                  {r.orderStatus === "refunded" ? "Refunded" : "Returned"}
                </span>
              )}
              {/* A withdrawal / invoice payment with a proof file: a small,
                  directly clickable link under the label. */}
              {proof && (
                <a
                  href={proof}
                  target="_blank"
                  rel="noreferrer"
                  className="text-[11px] text-[var(--color-primary)] hover:underline"
                  onClick={(e) => e.stopPropagation()}
                >
                  Proof
                </a>
              )}
            </span>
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
              {/* Returned: the COD was never collected — struck through,
                  hard luck. Only the fees below are real money. */}
              <span
                className={
                  r.orderStatus === "returned" || r.orderStatus === "refunded"
                    ? "font-semibold tabular-nums text-[var(--text-faint)] line-through decoration-[var(--text-faint)] opacity-50"
                    : "font-semibold tabular-nums"
                }
              >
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
        // Order id (number) → that order; a Label word ("returned",
        // "withdraw"…) → that type; any other text → the row's note.
        key: "search",
        label: "Search",
        kind: "search",
        placeholder: "order id, label or note…",
      },
      {
        // What the row IS — same words as the Label column.
        key: "category",
        label: "Type",
        kind: "select",
        options: [
          { value: "delivered", label: "Delivered orders" },
          { value: "returned", label: "Returned orders (fees)" },
          { value: "other_order", label: "Other orders" },
          { value: "withdrawal", label: "Withdrawals" },
          { value: "invoice_payment", label: "Invoice payments" },
          { value: "adjustment", label: "Adjustments" },
          { value: "payout", label: "Payouts" },
          { value: "refunded", label: "Refunded orders" },
          { value: "compensate", label: "Compensations" },
          { value: "deduct", label: "Deductions" },
        ],
      },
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
        label: "Direction",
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

  // Footer: approved rows across ALL pages of the current filters (server
  // totals), per currency and in USD — pending/rejected never count. Falls back
  // to the visible page only until the totals arrive.
  const footer = React.useCallback((rows: WalletTxnRow[]) => {
    const local = new Map<string, number>();
    // COD and Fees totals — order currency, order rows only (null elsewhere).
    const cod = new Map<string, number>();
    const fees = new Map<string, number>();
    let usd = 0;
    for (const r of rows) {
      if (r.status !== "approved") continue;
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
    if (totals) {
      local.clear();
      cod.clear();
      fees.clear();
      usd = 0;
      for (const t of totals) {
        usd += Number(t.commissionBase);
        local.set(t.currencyCode, Number(t.commission));
        if (Number(t.cod) !== 0) cod.set(t.currencyCode, Number(t.cod));
        if (Number(t.fees) !== 0) fees.set(t.currencyCode, Number(t.fees));
      }
    }
    const fmt = (v: number, c: string) => formatMoney(v.toFixed(2), c);
    // One tinted "widget" per currency, in the column's own colour.
    const chip = (key: string, tone: string, text: string) => (
      <span
        key={key}
        dir="ltr"
        className="rounded-[var(--radius-md)] border px-2.5 py-1 text-base font-bold tabular-nums"
        style={{
          color: tone,
          borderColor: `color-mix(in srgb, ${tone} 35%, transparent)`,
          background: `color-mix(in srgb, ${tone} 13%, transparent)`,
        }}
      >
        {text}
      </span>
    );
    const perCurrency = (m: Map<string, number>, tone: string) =>
      m.size === 0 ? null : (
        <span className="flex flex-col items-end gap-1">
          {[...m.entries()].map(([c, v]) => chip(c, tone, fmt(v, c)))}
        </span>
      );
    return {
      cod: perCurrency(cod, "var(--color-info)"),
      fees: perCurrency(fees, "var(--color-warning)"),
      amount: (
        <span className="flex flex-wrap items-center justify-end gap-x-2 gap-y-1">
          {[...local.entries()].map(([c, v]) =>
            chip(
              c,
              v < 0 ? "var(--color-danger)" : "var(--color-success)",
              fmt(v, c),
            ),
          )}
          {(local.size > 1 || !local.has("USD")) && (
            <sub
              dir="ltr"
              className="text-[11px] font-normal tabular-nums text-[var(--text-faint)]"
            >
              {formatUsd(usd.toFixed(2))}
            </sub>
          )}
        </span>
      ),
    };
  }, [totals]);

  // The table's current query (every filter + userId), so "Print statement"
  // prints exactly what is on screen — no separate period picker.
  const lastQuery = React.useRef<URLSearchParams>(new URLSearchParams());
  const [statement, setStatement] = React.useState<{
    query: URLSearchParams;
    tab: Window | null;
  } | null>(null);
  const closeStatement = React.useCallback(() => setStatement(null), []);

  const load = React.useCallback(
    (q: URLSearchParams) => {
      if (userId) q.set("userId", userId);
      lastQuery.current = new URLSearchParams(q);
      // Totals ignore the page, so they ride beside the page request and are
      // cached server-side apart from it. A failed totals call must not break
      // the table — the footer just falls back to the visible page.
      void fetchWalletTotals(q).then(setTotals, () => setTotals(null));
      return fetchWalletTransactions(q);
    },
    [userId],
  );

  return (
    <div className="space-y-4">
      {/* My wallet only — not staff looking at someone else's. */}
      <VideoPopup videoId={userId ? undefined : TUTORIAL_VIDEOS.wallet} onceKey="wallet" />
      <WalletCards key={userId ?? "me"} userId={userId} refreshKey={refreshKey} />

      <DispatchedOrdersDialog
        open={dispatchOpen}
        userId={userId}
        onClose={() => setDispatchOpen(false)}
      />

      {/* 052 — my own wallet only: draw down a positive balance. */}
      {!userId && <WithdrawBar refreshKey={refreshKey} onDone={refresh} />}

      <DataTable<WalletTxnRow>
        title={userId ? "Wallet" : "My Wallet"}
        exportKind="wallet-txn"
        selectable
        exportExtra={userId ? { userId } : undefined}
        columns={columns}
        filters={filters}
        rowKey={(r) => r.id}
        load={load}
        refreshKey={refreshKey}
        showDate
        hideHeader
        footer={footer}
        visibleRows={8}
        toolbarActions={[
          // 143 — staff, on a merchant's wallet.
          ...(userId && canReview
            ? [
                {
                  key: "hold",
                  label: "Hold",
                  icon: <Icon name="lock" size={15} />,
                  onSelect: () => setHoldOpen(true),
                },
              ]
            : []),
          {
            key: "print-statement",
            label: "Print statement",
            icon: <PrinterIcon />,
            onSelect: () => {
              // Open the tab inside the click (popup blockers allow only that);
              // the dialog points it at the PDF when it is ready.
              const tab = window.open("", "_blank");
              if (tab) {
                tab.document.title = "Preparing statement…";
                tab.document.body.style.font = "14px system-ui, sans-serif";
                tab.document.body.textContent = "Preparing your wallet statement…";
              }
              setStatement({ query: new URLSearchParams(lastQuery.current), tab });
            },
          },
          {
            key: "dispatching",
            label: "Dispatching",
            badge: dispatchCount,
            icon: <Icon name="delivery" size={15} />,
            onSelect: () => setDispatchOpen(true),
          },
        ]}
        rowActions={[
          {
            key: "print",
            label: "Print",
            icon: <PrinterIcon />,
            tone: "default",
            onSelect: (r) => openWalletTxnPrint(r.id),
            permission: "wallet.view",
          },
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

      {userId && holdOpen && (
        <WalletHoldDialog
          userId={userId}
          onClose={closeHold}
          onDone={() => {
            closeHold();
            refresh();
          }}
        />
      )}

      <StatementDialog
        query={statement?.query ?? null}
        tab={statement?.tab ?? null}
        onClose={closeStatement}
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
