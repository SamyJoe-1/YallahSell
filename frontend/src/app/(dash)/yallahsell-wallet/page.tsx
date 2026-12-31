"use client";

import * as React from "react";
import { DataTable } from "@/components/table/DataTable";
import { Pill, DateCell, EyeIcon, PrinterIcon, openWalletTxnPrint } from "@/components/table/cells";
import type { Column, FilterDef, TableState } from "@/components/table/types";
import { Icon } from "@/components/shell/icons";
import { useDashboardUser } from "@/components/shell/DashboardShell";
import { useAppRouter } from "@/components/navigation/NavigationLoader";
import { useRowDialog } from "@/components/table/useRowDialog";
import {
  fetchWalletCountries,
  formatMoney,
  WALLET_STATUS_TONE,
  type WalletCountry,
  type WalletTxnRow,
} from "@/lib/api/wallet";
import {
  companyWalletExportArgs,
  fetchCompanyWalletDispatchedCount,
  fetchCompanyWalletFeeOptions,
  fetchCompanyWalletSummary,
  fetchCompanyWalletTransactions,
  startCompanyWalletExport,
  type CompanyWalletFeeOption,
  type CompanyWalletSummary,
} from "@/lib/api/company-wallet";
import { pollExportJob } from "@/lib/api/exports";
import { proofHref } from "@/lib/api/invoices";
import { fetchOrderMarketers } from "@/lib/api/orders";
import { useI18n, type MessageKey } from "@/lib/i18n";
import { WalletTxnDrawer } from "../wallet/WalletTxnDrawer";
import { CompanyDispatchedDialog } from "./CompanyDispatchedDialog";
import { CompanyStatementDialog } from "./CompanyStatementDialog";
import { CompanyWalletCards } from "./CompanyWalletCards";
import { SetCurrencyDialog } from "./SetCurrencyDialog";

/** The Set Currency pick. Kept in memory too, for a browser that blocks storage. */
const CURRENCY_KEY = "cs-company-wallet-currency";
let currency: string | null = null;
const listeners = new Set<() => void>();
const onCurrencyChange = (fn: () => void) => {
  listeners.add(fn);
  return () => void listeners.delete(fn);
};
function readCurrency(): string {
  if (currency === null) {
    try {
      currency = window.localStorage.getItem(CURRENCY_KEY) ?? "";
    } catch {
      currency = "";
    }
  }
  return currency;
}
function saveCurrency(code: string): void {
  currency = code;
  try {
    window.localStorage.setItem(CURRENCY_KEY, code);
  } catch {
    /* applies now, just not remembered */
  }
  listeners.forEach((fn) => fn());
}

const EXPORT_API = { start: startCompanyWalletExport, poll: pollExportJob };

/**
 * Yallahsell Wallet: every merchant's wallet transactions, seen by the company.
 * What a merchant pays in fees is our profit, so there is no commission column.
 *
 * Cards and footer come from ONE summary call with the table's own filters, so
 * they always cover the rows on screen. The Fees filter keeps only orders that
 * have a picked fee, and every fee figure is then the picked fees alone.
 */
export default function YallahsellWalletPage() {
  const router = useAppRouter();
  const user = useDashboardUser();
  const canReview = (user?.permissions ?? []).includes("wallet.review");
  const canExport = (user?.permissions ?? []).includes("exports.create");
  const { t, locale } = useI18n();

  const [refreshKey, setRefreshKey] = React.useState(0);
  const refresh = React.useCallback(() => setRefreshKey((k) => k + 1), []);
  const drawer = useRowDialog<WalletTxnRow>();

  const [countries, setCountries] = React.useState<WalletCountry[]>([]);
  const [feeOptions, setFeeOptions] = React.useState<CompanyWalletFeeOption[]>([]);
  React.useEffect(() => {
    let cancelled = false;
    fetchWalletCountries().then((c) => !cancelled && setCountries(c), () => undefined);
    fetchCompanyWalletFeeOptions().then((f) => !cancelled && setFeeOptions(f), () => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  // Set Currency: display only, remembered on this browser. "" = original.
  const showIn = React.useSyncExternalStore(onCurrencyChange, readCurrency, () => "");
  const [currencyOpen, setCurrencyOpen] = React.useState(false);
  const pickCurrency = (code: string) => {
    saveCurrency(code);
    setCurrencyOpen(false);
  };
  const exportArgs = React.useCallback(
    (state: TableState) => ({ ...companyWalletExportArgs(state), showIn: showIn || undefined }),
    [showIn],
  );

  const [summary, setSummary] = React.useState<CompanyWalletSummary | null>(null);
  const [failed, setFailed] = React.useState(false);
  // The table's current query: Print statement and Dispatching follow its filters.
  const lastQuery = React.useRef(new URLSearchParams());
  const [picked, setPicked] = React.useState("");
  const merchantIds = React.useMemo(() => (picked ? picked.split(",") : []), [picked]);
  const latest = React.useRef(0);
  const load = React.useCallback((q: URLSearchParams) => {
    // A slow answer to an older filter must not overwrite the current one.
    const call = ++latest.current;
    if (showIn) q.set("showIn", showIn);
    lastQuery.current = new URLSearchParams(q);
    setPicked(q.getAll("merchantIds").join(","));
    const settle = (s: CompanyWalletSummary | null) => {
      if (call !== latest.current) return;
      setSummary(s);
      setFailed(s === null);
    };
    void fetchCompanyWalletSummary(q).then(settle, () => settle(null));
    return fetchCompanyWalletTransactions(q);
  }, [showIn]);

  const [dispatchOpen, setDispatchOpen] = React.useState(false);
  const [dispatchCount, setDispatchCount] = React.useState(0);
  React.useEffect(() => {
    let cancelled = false;
    fetchCompanyWalletDispatchedCount(merchantIds).then(
      (n) => !cancelled && setDispatchCount(n),
      () => !cancelled && setDispatchCount(0),
    );
    return () => {
      cancelled = true;
    };
  }, [merchantIds, refreshKey]);

  const [statement, setStatement] = React.useState<{
    query: URLSearchParams;
    tab: Window | null;
  } | null>(null);
  const closeStatement = React.useCallback(() => setStatement(null), []);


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
        key: "merchant",
        label: "Merchant",
        render: (r) => (
          <span className="block max-w-[9rem] truncate text-[13px]" title={r.userLabel ?? undefined}>
            {r.userLabel ?? `#${r.userId}`}
          </span>
        ),
      },
      {
        key: "label",
        label: "Label",
        render: (r) => {
          const proof = proofHref(r.proofUrl ?? null);
          return (
            <span className="flex min-w-[6rem] flex-col items-start leading-tight">
              {r.orderId && r.kind !== "commission" ? (
                <button
                  type="button"
                  className="text-start text-[13px] text-[var(--color-primary)] hover:underline"
                  onClick={() => router.push(`/orders?search=${encodeURIComponent(String(r.orderId))}&open=1`)}
                >
                  {r.label}
                </button>
              ) : (
                <span className="text-[13px]">{r.label}</span>
              )}
              {(r.orderStatus === "returned" || r.orderStatus === "refunded") && (
                <span className="text-[11px] font-bold uppercase tracking-wide text-[var(--color-danger)]">
                  {r.orderStatus === "refunded" ? "Refunded" : "Returned"}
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
        key: "cod",
        label: "COD",
        align: "end",
        render: (r) =>
          r.codAmount == null ? (
            <span className="text-[13px] text-[var(--text-faint)]">—</span>
          ) : (
            <span className="flex flex-col items-end leading-tight">
              {/* Owner's rule, this page only: struck through unless approved. */}
              <span
                className={
                  r.status === "approved"
                    ? "font-semibold tabular-nums"
                    : "font-semibold tabular-nums text-[var(--text-muted)] line-through"
                }
              >
                {formatMoney(r.codAmount, r.currencyCode ?? "USD")}
              </span>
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
        render: (r) => {
          if (r.feesTotal == null) {
            return <span className="text-[13px] text-[var(--text-faint)]">—</span>;
          }
          const n = Number(r.feesTotal);
          return (
            <span
              dir="ltr"
              className="font-semibold tabular-nums"
              style={{
                color:
                  n > 0 ? "var(--color-success)" : n < 0 ? "var(--color-danger)" : "var(--text-faint)",
              }}
            >
              {n > 0 ? "+" : ""}
              {formatMoney(r.feesTotal, r.currencyCode ?? "USD")}
            </span>
          );
        },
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

  // Names of picked merchants, kept as the list is searched (for the pills).
  const merchantLabels = React.useRef(new Map<string, string>());
  const loadMerchants = React.useCallback(async (q: string) => {
    const rows = await fetchOrderMarketers(q, 50);
    return rows.map((m) => {
      merchantLabels.current.set(m.id, m.label);
      return { value: m.id, label: m.label };
    });
  }, []);

  const filters: FilterDef[] = React.useMemo(
    () => [
      { key: "search", label: "Search", kind: "search", placeholder: "order id, label or note…" },
      {
        key: "merchantIds",
        label: "Merchant",
        kind: "asyncmultiselect",
        inlineCell: true,
        loadOptions: loadMerchants,
        resolveLabel: (v) => merchantLabels.current.get(v) ?? `#${v}`,
        placeholder: "any merchant",
      },
      {
        key: "feeKeys",
        label: "Fees",
        kind: "tagselect",
        placeholder: "any fee",
        options: feeOptions.map((f) => ({
          value: f.key,
          label: f.labelKey ? t(f.labelKey as MessageKey) : f.label,
        })),
      },
      {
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
    [countries, feeOptions, loadMerchants, locale, t],
  );

  // The whole filtered set, not the page: the same money as the cards.
  const footer = React.useCallback(() => {
    const chips = (field: "cod" | "fees", tone: string) => {
      const rows = (summary?.totals ?? []).filter((x) => Number(x[field]) !== 0);
      return rows.length === 0 ? null : (
        <span className="flex items-center justify-end gap-1">
          {rows.map((x) => (
            <span
              key={x.currencyCode}
              dir="ltr"
              className="whitespace-nowrap rounded-[var(--radius-sm)] border px-1 py-0.5 text-[11px] font-semibold tabular-nums"
              style={{
                color: tone,
                borderColor: `color-mix(in srgb, ${tone} 35%, transparent)`,
                background: `color-mix(in srgb, ${tone} 13%, transparent)`,
              }}
            >
              {formatMoney(x[field], x.currencyCode)}
            </span>
          ))}
        </span>
      );
    };
    return {
      cod: chips("cod", "var(--color-info)"),
      fees: chips("fees", "var(--color-success)"),
    };
  }, [summary]);

  return (
    <div className="space-y-4">
      <CompanyWalletCards data={summary} failed={failed} />

      <DataTable<WalletTxnRow>
        title={t("nav.companyWallet")}
        columns={columns}
        filters={filters}
        rowKey={(r) => r.id}
        load={load}
        refreshKey={refreshKey}
        showDate
        hideHeader
        footer={footer}
        visibleRows={8}
        selectable
        exportKind={canExport ? "company-wallet" : undefined}
        exportArgs={exportArgs}
        exportApi={EXPORT_API}
        toolbarActions={[
          {
            key: "currency",
            label: showIn ? `Set Currency: ${showIn}` : "Set Currency",
            icon: <Icon name="coins" size={15} />,
            onSelect: () => setCurrencyOpen(true),
          },
          {
            key: "print-statement",
            label: "Print statement",
            icon: <PrinterIcon />,
            onSelect: () => {
              // Open the tab inside the click (popup blockers allow only that).
              const tab = window.open("", "_blank");
              if (tab) {
                tab.document.title = "Preparing statement…";
                tab.document.body.style.font = "14px system-ui, sans-serif";
                tab.document.body.textContent = "Preparing the statement…";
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

      {dispatchOpen && (
        <CompanyDispatchedDialog
          merchantIds={merchantIds}
          showIn={showIn}
          onClose={() => setDispatchOpen(false)}
        />
      )}

      {currencyOpen && (
        <SetCurrencyDialog
          value={showIn}
          onPick={pickCurrency}
          onClose={() => setCurrencyOpen(false)}
        />
      )}

      <CompanyStatementDialog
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
