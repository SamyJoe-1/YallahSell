"use client";

import * as React from "react";
import { useParams } from "next/navigation";
import { DataTable } from "@/components/table/DataTable";
import { DateCell, EyeIcon, Pill, PrinterIcon } from "@/components/table/cells";
import type { Column, FilterDef } from "@/components/table/types";
import { useRowDialog } from "@/components/table/useRowDialog";
import { Icon } from "@/components/shell/icons";
import { useDashboardUser } from "@/components/shell/DashboardShell";
import { useAppRouter } from "@/components/navigation/NavigationLoader";
import { ErrorState } from "@/components/feedback/ErrorState";
import { CountryFlag } from "@/lib/flag";
import { useI18n } from "@/lib/i18n";
import { friendlyMessage } from "@/lib/useResource";
import { proofHref } from "@/lib/api/invoices";
import { formatMoney, formatUsd, WALLET_STATUS_TONE } from "@/lib/api/wallet";
import {
  fetchTraderTotals,
  fetchTraderTxns,
  fetchTraderWallet,
  fetchTraderWalletCountries,
  fetchTraderWalletProducts,
  type TraderTxnRow,
  type TraderWalletCountry,
  type TraderWalletOverview,
  type TraderWalletProduct,
  type TraderWalletTotal,
} from "@/lib/api/trader-wallet";
import { TraderDeliveredTable } from "./TraderDeliveredTable";
import { TraderDispatchedDialog } from "./TraderDispatchedDialog";
import { TraderStatementDialog } from "./TraderStatementDialog";
import { TraderTxnDrawer } from "./TraderTxnDrawer";
import { TraderWalletCards } from "./TraderWalletCards";
import { TraderWithdrawBar } from "./TraderWithdrawBar";

/** The table filters that narrow the cards too (the date is checked apart). */
const FILTER_KEYS = ["search", "kind", "orderIds", "status", "countryIds", "productIds"];

/**
 * A trader's wallet (140). Its own ledger and API: nothing here reads or moves
 * a merchant wallet. Traders have no login, so staff open it from /traders and
 * record the withdrawals.
 */
export default function TraderWalletPage() {
  const { id } = useParams<{ id: string }>();
  // Keyed, so another trader is a fresh mount with nothing left over.
  return <TraderWallet key={id} traderId={Number(id)} />;
}

function TraderWallet({ traderId }: { traderId: number }) {
  const router = useAppRouter();
  const { locale } = useI18n();
  const user = useDashboardUser();
  const canManage = (user?.permissions ?? []).includes("traders.wallet.manage");

  const [refreshKey, setRefreshKey] = React.useState(0);
  const refresh = React.useCallback(() => setRefreshKey((k) => k + 1), []);
  // The whole wallet: what can be withdrawn never depends on the filters.
  const [overview, setOverview] = React.useState<TraderWalletOverview | null>(null);
  // The cards: the same wallet narrowed by the table's filters.
  const [cards, setCards] = React.useState<{
    data: TraderWalletOverview | null;
    filtered: boolean;
  }>({ data: null, filtered: false });
  const [error, setError] = React.useState<string | null>(null);
  const [countries, setCountries] = React.useState<TraderWalletCountry[]>([]);
  const [products, setProducts] = React.useState<TraderWalletProduct[]>([]);
  const [totals, setTotals] = React.useState<TraderWalletTotal[]>([]);
  const [dispatchOpen, setDispatchOpen] = React.useState(false);
  const drawer = useRowDialog<TraderTxnRow>();

  React.useEffect(() => {
    let cancelled = false;
    fetchTraderWallet(traderId)
      .then((o) => {
        if (cancelled) return;
        setOverview(o);
        setError(null);
      })
      .catch((e: unknown) => !cancelled && setError(friendlyMessage(e).message));
    fetchTraderWalletCountries(traderId)
      .then((c) => !cancelled && setCountries(c))
      .catch(() => undefined);
    fetchTraderWalletProducts(traderId)
      .then((p) => !cancelled && setProducts(p))
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [traderId, refreshKey]);

  const columns: Array<Column<TraderTxnRow>> = React.useMemo(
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
          const proof = proofHref(r.proofUrl);
          return (
            <span className="flex flex-col items-start leading-tight">
              {r.orderId ? (
                <button
                  type="button"
                  className="text-start text-[13px] text-[var(--color-primary)] hover:underline"
                  onClick={() =>
                    router.push(`/orders?search=${encodeURIComponent(r.orderId ?? "")}&open=1`)
                  }
                >
                  {r.label}
                </button>
              ) : (
                <span className="text-[13px]">{r.label}</span>
              )}
              {r.kind === "refund" && (
                <span className="text-[11px] font-bold uppercase tracking-wide text-[var(--color-danger)]">
                  Refunded
                </span>
              )}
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
        key: "country",
        label: "Country",
        render: (r) =>
          r.countryCode ? (
            <span className="inline-flex items-center gap-1.5 text-[13px]">
              <CountryFlag code={r.countryCode} />
              {r.countryName}
            </span>
          ) : (
            <span className="text-[13px] text-[var(--text-faint)]">—</span>
          ),
      },
      {
        key: "qty",
        label: "Pieces",
        align: "end",
        render: (r) => (
          <span className="text-[13px] tabular-nums">{r.qty === 0 ? "—" : r.qty}</span>
        ),
      },
      {
        key: "amount",
        sortable: true,
        label: "Due Amount",
        align: "end",
        render: (r) => (
          <span className="flex flex-col items-end leading-tight">
            <span
              className="font-semibold tabular-nums"
              style={{
                color: r.grossBase.startsWith("-")
                  ? "var(--color-danger)"
                  : "var(--text-heading)",
              }}
            >
              {formatMoney(r.grossSrc, r.currencyCode)}
            </span>
            {r.currencyCode !== "USD" && (
              <span className="text-[11px] tabular-nums text-[var(--text-faint)]">
                {formatUsd(r.grossBase)}
              </span>
            )}
          </span>
        ),
      },
      {
        key: "status",
        sortable: true,
        label: "Status",
        render: (r) => <Pill tone={WALLET_STATUS_TONE[r.status]}>{r.status}</Pill>,
      },
    ],
    [router],
  );

  const filters: FilterDef[] = React.useMemo(
    () => [
      { key: "search", label: "Search", kind: "search", placeholder: "order id or note…" },
      {
        key: "kind",
        label: "Type",
        kind: "select",
        options: [
          { value: "order", label: "Delivered orders" },
          { value: "refund", label: "Refunded orders" },
          { value: "withdrawal", label: "Withdrawals" },
          { value: "compensate", label: "Compensations" },
          { value: "deduct", label: "Deductions" },
        ],
      },
      {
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
        key: "countryIds",
        label: "Country",
        kind: "tagselect",
        placeholder: "any country",
        options: countries.map((c) => ({
          value: String(c.id),
          label: locale === "ar" ? c.nameAr : c.nameEn,
        })),
      },
      {
        key: "productIds",
        label: "Products",
        kind: "tagselect",
        placeholder: "any product",
        options: products.map((p) => ({
          value: String(p.id),
          label: `#${p.id} ${locale === "ar" ? p.titleAr : p.titleEn}`,
        })),
      },
    ],
    [countries, products, locale],
  );

  // Approved rows over ALL pages of the current filters, one chip per currency.
  const footer = React.useCallback(() => {
    if (totals.length === 0) return {};
    const usd = totals.reduce((a, t) => a + Number(t.amountBase), 0).toFixed(2);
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
    return {
      qty: chip("qty", "var(--color-info)", String(totals.reduce((a, t) => a + t.qty, 0))),
      amount: (
        <span className="flex flex-wrap items-center justify-end gap-x-2 gap-y-1">
          {totals.map((t) =>
            chip(
              t.currencyCode,
              t.amount.startsWith("-") ? "var(--color-danger)" : "var(--color-success)",
              formatMoney(t.amount, t.currencyCode),
            ),
          )}
          {(totals.length > 1 || totals[0].currencyCode !== "USD") && (
            <sub
              dir="ltr"
              className="text-[11px] font-normal tabular-nums text-[var(--text-faint)]"
            >
              {formatUsd(usd)}
            </sub>
          )}
        </span>
      ),
    };
  }, [totals]);

  // The statement prints exactly what the table is filtered to.
  const lastQuery = React.useRef<URLSearchParams>(new URLSearchParams());
  const [statement, setStatement] = React.useState<{
    query: URLSearchParams;
    tab: Window | null;
  } | null>(null);
  const closeStatement = React.useCallback(() => setStatement(null), []);

  const cardsCall = React.useRef(0);
  // The filters the delivered table follows (page and sort are the grid's own).
  const [deliveredQuery, setDeliveredQuery] = React.useState<string | null>(null);
  const load = React.useCallback(
    (q: URLSearchParams) => {
      q.set("traderId", String(traderId));
      lastQuery.current = new URLSearchParams(q);
      const filters = new URLSearchParams(q);
      ["page", "perPage", "sort", "dir"].forEach((k) => filters.delete(k));
      setDeliveredQuery(filters.toString());
      // Only the newest answer may reach the cards: filters can change faster.
      const call = ++cardsCall.current;
      const filtered =
        FILTER_KEYS.some((k) => q.get(k)) || (q.get("date") ?? "all") !== "all";
      const show = (data: TraderWalletOverview | null): void => {
        if (call === cardsCall.current) setCards({ data, filtered });
      };
      void fetchTraderWallet(traderId, q).then(show, () => show(null));
      // A failed totals call must not break the table.
      void fetchTraderTotals(q).then(setTotals, () => setTotals([]));
      return fetchTraderTxns(q);
    },
    [traderId],
  );

  if (error && !overview) {
    return (
      <ErrorState
        code={500}
        title="This wallet could not be opened"
        description={error}
        reset={refresh}
        showBack
      />
    );
  }

  return (
    <div className="space-y-4">
      <TraderWalletCards data={cards.data} filtered={cards.filtered} />
      {canManage && <TraderWithdrawBar data={overview} onDone={refresh} />}

      <DataTable<TraderTxnRow>
        title="Trader wallet"
        exportKind="trader-wallet-txn"
        selectable
        exportExtra={{ traderId: String(traderId) }}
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
          {
            key: "print-statement",
            label: "Print statement",
            icon: <PrinterIcon />,
            onSelect: () => {
              // Opened inside the click: popup blockers allow only that.
              const tab = window.open("", "_blank");
              if (tab) {
                tab.document.title = "Preparing statement…";
                tab.document.body.style.font = "14px system-ui, sans-serif";
                tab.document.body.textContent = "Preparing the trader statement…";
              }
              setStatement({ query: new URLSearchParams(lastQuery.current), tab });
            },
          },
          {
            key: "transit",
            label: "Transit",
            badge: overview?.transitPieces,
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
            onSelect: (r) =>
              window.open(`/print/trader-wallet-txn/${r.id}`, "_blank", "noopener"),
          },
          {
            key: "details",
            label: "Details",
            icon: <EyeIcon />,
            tone: "primary",
            onSelect: drawer.show,
          },
        ]}
      />

      {deliveredQuery !== null && (
        <TraderDeliveredTable query={deliveredQuery} refreshKey={refreshKey} />
      )}

      <TraderDispatchedDialog
        open={dispatchOpen}
        traderId={traderId}
        onClose={() => setDispatchOpen(false)}
      />
      <TraderStatementDialog
        query={statement?.query ?? null}
        tab={statement?.tab ?? null}
        onClose={closeStatement}
      />
      <TraderTxnDrawer
        key={drawer.row?.id ?? "none"}
        open={drawer.open}
        txn={drawer.row}
        canManage={canManage}
        onClose={drawer.close}
        onChanged={refresh}
      />
    </div>
  );
}
