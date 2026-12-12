"use client";

import { CalendarPlus } from "lucide-react";
import * as React from "react";
import { DataTable } from "@/components/table/DataTable";
import { PlatformChip } from "@/components/integrations/PlatformChip";
import { DateCell, EditIcon, FlagCell, Num, Pill, TrashIcon } from "@/components/table/cells";
import type { Column, FilterDef } from "@/components/table/types";
import {
  fetchIntegrations,
  fetchIntegrationSheet,
  testIntegration,
  MARKET_LABEL,
  STATE_LABEL,
  STATE_TONE,
  TYPE_LABEL,
  disableIntegration,
  enableIntegration,
  type IntegrationRow,
  type TestResult,
} from "@/lib/api/integrations";
import {
  fetchCountries,
  fetchMerchantOptions,
  type AdminCountryRow,
  type MerchantOption,
} from "@/lib/api/admin";
import { fetchOrderMarketers } from "@/lib/api/orders";
import { useI18n } from "@/lib/i18n";
import { useRowDialog } from "@/components/table/useRowDialog";
import { useBulkArchive } from "@/components/table/useBulkArchive";
import { ArchiveDialog } from "@/components/form/ArchiveDialog";
import { IntakeLogDialog } from "@/components/integrations/IntakeLogDialog";
import { SheetChecklistDialog } from "@/components/integrations/SheetChecklistDialog";
import { SheetResetDialog } from "@/components/integrations/SheetResetDialog";
import { useAppRouter } from "@/components/navigation/NavigationLoader";
import { useDashboardUser } from "@/components/shell/DashboardShell";
import { notify } from "@/lib/notify";
import { friendlyMessage } from "@/lib/useResource";

const iconProps = {
  width: 15,
  height: 15,
  viewBox: "0 0 20 20",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.6,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
};
const DownloadIcon = () => (
  <svg {...iconProps} aria-hidden="true">
    <path d="M10 3v10m0 0 4-4m-4 4-4-4M4 16h12" />
  </svg>
);
const PulseIcon = () => (
  <svg {...iconProps} aria-hidden="true">
    <path d="M2 10h4l2-5 4 10 2-5h4" />
  </svg>
);
const ListIcon = () => (
  <svg {...iconProps} aria-hidden="true">
    <path d="M7 5h10M7 10h10M7 15h10M3.5 5h.01M3.5 10h.01M3.5 15h.01" />
  </svg>
);

const ResetIcon = () => (
  <svg {...iconProps} aria-hidden="true">
    <path d="M4 10a6 6 0 1 0 2-4.5M4 3v3.5h3.5" />
  </svg>
);

const MERCHANT_ROLES = new Set(["seller", "merchant"]);

/** Only ever returns an http(s) URL — the value is user-typed, so a
 * `javascript:` href must never reach an anchor. Bare domains get https://. */
/**
 * Stored store URLs are typed/pasted by merchants and sometimes carry markdown
 * debris — `shop.myshopify.com](https://shop.myshopify.com`. Pull out the one
 * real URL: the target of a `[x](url)` pair if present, else everything up to
 * the first bracket / space / quote.
 */
function cleanUrlText(raw: string): string {
  const md = raw.match(/\]\(\s*(https?:\/\/[^\s)\]]+)/i);
  if (md) return md[1];
  return raw.trim().split(/[\]\[()<>"'\s]/)[0] ?? "";
}

function normalizeUrl(raw?: string | null): string | null {
  const v = raw ? cleanUrlText(raw) : "";
  if (!v) return null;
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(v) ? v : `https://${v}`;
  try {
    const u = new URL(withScheme);
    return u.protocol === "http:" || u.protocol === "https:" ? u.href : null;
  } catch {
    return null;
  }
}

function hostOf(raw: string): string {
  const u = normalizeUrl(raw);
  if (!u) return cleanUrlText(raw) || raw;
  try {
    return new URL(u).host;
  } catch {
    return raw;
  }
}

/**
 * Stores → Integrations.
 *
 * One row per external storefront a merchant has connected. The screen answers
 * three questions in the order people actually ask them:
 *
 *   1. IS IT WORKING?          → the State column, and `pending` is amber
 *   2. IS ANYTHING ARRIVING?   → Orders received, and 0 on a live connection
 *                                is called out rather than shown as a number
 *   3. WHAT DOES IT SELL?      → market + product count
 *
 * The webhook URL is deliberately NOT a column. It is a live credential, and a
 * table is the one place people screenshot and paste into chat. It appears once
 * at creation, and afterwards only behind Regenerate on the edit page.
 */
export default function IntegrationsPage() {
  const { t } = useI18n();
  const router = useAppRouter();
  const me = useDashboardUser();
  const isMerchant = MERCHANT_ROLES.has(me?.roleKey ?? "");
  const remove = useRowDialog<IntegrationRow>();
  const log = useRowDialog<IntegrationRow>();
  const check = useRowDialog<IntegrationRow>();
  const reset = useRowDialog<IntegrationRow>();
  const [countries, setCountries] = React.useState<AdminCountryRow[]>([]);
  const [refreshKey, setRefreshKey] = React.useState(0);
  const [pendingRow, setPendingRow] = React.useState<string | null>(null);
  const [testResult, setTestResult] = React.useState<TestResult | null>(null);

  const runTest = React.useCallback(
    async (r: IntegrationRow) => {
      setPendingRow(r.id);
      // A Google Sheet test returns a whole checklist — show it in the dialog,
      // not a one-line toast. Every other type still gets the toast.
      const isSheet = r.type === "google_sheet";
      if (isSheet) {
        setTestResult(null);
        check.show(r);
      }
      try {
        const res = await testIntegration(r.id);
        if (isSheet && res.checks) {
          setTestResult(res);
        } else if (res.ok) {
          notify.success(res.message);
        } else {
          notify.error(res.message);
        }
        if (res.activated || res.checks) setRefreshKey((k) => k + 1);
      } catch (e) {
        notify.error(friendlyMessage(e).message);
        if (isSheet) check.close();
      } finally {
        setPendingRow(null);
      }
    },
    [check],
  );

  /** Staff: hard-block / unblock the webhook at the server door. */
  const runBlock = React.useCallback(async (r: IntegrationRow, block: boolean) => {
    setPendingRow(r.id);
    try {
      await (block ? disableIntegration(r.id) : enableIntegration(r.id));
      notify.success(
        block
          ? "Disabled — its webhook is now blocked at the server."
          : "Enabled — back to unverified; it must send a fresh valid request.",
      );
      setRefreshKey((k) => k + 1);
    } catch (e) {
      notify.error(friendlyMessage(e).message);
    } finally {
      setPendingRow(null);
    }
  }, []);

  const runFetch = React.useCallback(async (r: IntegrationRow) => {
    setPendingRow(r.id);
    try {
      const res = await fetchIntegrationSheet(r.id);
      const line =
        res.skippedCount > 0
          ? `${res.message} (${res.skippedCount} row${res.skippedCount === 1 ? "" : "s"} skipped)`
          : res.message;
      if (res.ok && res.enqueued > 0) {
        notify.success(line);
        setRefreshKey((k) => k + 1);
      } else if (res.ok) {
        notify.info(line);
      } else {
        notify.error(line);
      }
    } catch (e) {
      notify.error(friendlyMessage(e).message);
    } finally {
      setPendingRow(null);
    }
  }, []);

  const bulkArchive = useBulkArchive<IntegrationRow>({
    entity: "integration",
    permission: "integrations.manage",
    onDone: () => setRefreshKey((k) => k + 1),
  });

  React.useEffect(() => {
    const q = new URLSearchParams({ page: "1", perPage: "200", date: "all" });
    fetchCountries(q)
      .then((p) => setCountries(p.rows))
      .catch(() => setCountries([]));
  }, []);

  const columns: Array<Column<IntegrationRow>> = React.useMemo(
    () => [
      {
        key: "store",
        primary: true,
        label: t("col.store"),
        // The STORE NAME is the connection's identity (049). The "Note" is an
        // optional reminder and is deliberately not a column.
        render: (r) => {
          // For Google Sheets: prefer the spreadsheet file title (stored in
          // r.target.spreadsheetTitle after first verify), fall back to id.
          // The sheet tab name is shown as the subtitle.
          const isSheet = r.type === "google_sheet";
          const name = isSheet
            ? (r.target.spreadsheetTitle || r.target.spreadsheetId || "—")
            : (r.target.storeName || r.target.shopDomain || r.target.spreadsheetId || "—");
          // Store names are free text and some run long. They WRAP inside a
          // capped cell (see `wrap` below) rather than being cut off.
          const wrap = "max-w-full whitespace-normal [overflow-wrap:anywhere]";
          // The line under the name is a link to wherever this connection
          // lives: the spreadsheet for a Google Sheet, otherwise the store's
          // own URL (typed, or auto-fetched from the platform), falling back
          // to its domain.
          const href = isSheet
            ? r.target.spreadsheetId
              ? `https://docs.google.com/spreadsheets/d/${encodeURIComponent(r.target.spreadsheetId)}`
              : null
            : normalizeUrl(r.target.storefrontUrl) ??
              normalizeUrl(r.target.shopDomain);
          const sub = isSheet
            ? (r.target.sheetName ?? (href ? "Open sheet" : null))
            : (r.target.storefrontUrl
                ? hostOf(r.target.storefrontUrl)
                : r.target.shopDomain && r.target.shopDomain !== name
                  ? r.target.shopDomain
                  : null);
          return (
            <span className="flex items-center gap-2">
              <FlagCell code={r.countryCode} src={r.flagSvg ?? undefined} name={r.countryName} showCode={false} />
              <span className="flex min-w-0 max-w-[240px] flex-col">
                <span className={`font-medium ${wrap}`}>{name}</span>
                {sub && href ? (
                  <a
                    href={href}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={(e) => e.stopPropagation()}
                    title={sub}
                    className="block max-w-full truncate text-xs text-[var(--text-body)] underline-offset-2 hover:underline"
                  >
                    {sub}
                  </a>
                ) : sub ? (
                  <span title={sub} className="block max-w-full truncate text-xs text-[var(--text-body)]">{sub}</span>
                ) : null}
              </span>
            </span>
          );
        },
      },
      {
        key: "type",
        label: t("col.platform"),
        // Blank owner line for a merchant looking at his own list — every row
        // would say his own name. Populated for staff.
        render: (r) => (
          <span className="flex min-w-0 max-w-[200px] flex-col items-start gap-1">
            <PlatformChip type={r.type} label={t(TYPE_LABEL[r.type])} />
            {!isMerchant && r.userName ? (
              <span className="max-w-full whitespace-normal text-xs text-[var(--text-body)] [overflow-wrap:anywhere]">{r.userName}</span>
            ) : null}
          </span>
        ),
      },
      {
        key: "market",
        label: t("col.market"),
        secondary: true,
        render: (r) => <Pill tone="neutral">{t(MARKET_LABEL[r.market])}</Pill>,
      },
      {
        key: "state",
        label: t("col.state"),
        sortable: true,
        render: (r) => (
          <span
            className="inline-flex flex-col items-start gap-0.5"
            title={
              r.state === "disabled"
                ? `Blocked at the server (${r.blockedReason ?? "manual"}) — no request reaches us`
                : undefined
            }
          >
            <Pill tone={STATE_TONE[r.state]}>{t(STATE_LABEL[r.state])}</Pill>
            {r.state === "disabled" && r.blockedReason && (
              <span className="text-[10px] text-[var(--text-muted)]">{r.blockedReason}</span>
            )}
          </span>
        ),
      },
      {
        key: "failed",
        label: t("col.failed"),
        align: "end",
        // Deliveries that arrived but could not become an order in the last
        // 48h. Zero is the healthy state and says so (green); anything else is
        // a connection that is losing orders (red).
        render: (r) =>
          r.failedCount === 0 ? (
            <Pill tone="success">0</Pill>
          ) : (
            <Pill tone="danger">{r.failedCount}</Pill>
          ),
      },
      {
        key: "received",
        label: t("col.received"),
        align: "end",
        // Orders ACTUALLY CREATED in the last 48h (never webhooks that failed). Live and silent for
        // 48h is worth spotting, and invisible if rendered as a plain "0".
        render: (r) => {
          const n = r.ordersCreated48h ?? r.ordersReceived;
          return n === 0 && r.state === "live" ? (
            <Pill tone="warning">0</Pill>
          ) : (
            <Num>{n}</Num>
          );
        },
      },
      {
        key: "updatedAt",
        label: t("col.modified"),
        secondary: true,
        sortable: true,
        render: (r) => (
          <span className="flex flex-col gap-0.5">
            {r.updatedAt ? <DateCell iso={r.updatedAt} /> : "—"}
            <span
              className="inline-flex items-center gap-1 text-[11px] text-[var(--text-muted)]"
              title={`Created ${new Date(r.createdAt).toLocaleString()}`}
            >
              <CalendarPlus className="h-3 w-3" aria-label="Created" />
              {new Date(r.createdAt).toLocaleDateString()}
            </span>
          </span>
        ),
      },
    ],
    [t, isMerchant],
  );

  // Merchant filter — staff only (a merchant only ever sees his own rows).
  // Server-searched, with the preloaded list as fallback for callers who lack
  // the order-marketers permission. Same approach as the Products page.
  const [merchants, setMerchants] = React.useState<MerchantOption[]>([]);
  React.useEffect(() => {
    if (isMerchant) return;
    fetchMerchantOptions()
      .then(setMerchants)
      .catch(() => setMerchants([]));
  }, [isMerchant]);
  const merchantLabels = React.useRef(new Map<string, string>());
  const loadMerchants = React.useCallback(
    async (q: string) => {
      const remember = (id: string, label: string) => {
        merchantLabels.current.set(id, label);
        return { value: id, label };
      };
      try {
        const rows = await fetchOrderMarketers(q);
        return rows.map((m) => remember(m.id, m.label));
      } catch {
        const ql = q.trim().toLowerCase();
        return merchants
          .filter((m) => !ql || m.label.toLowerCase().includes(ql))
          .slice(0, 50)
          .map((m) => remember(m.id, m.label));
      }
    },
    [merchants],
  );

  const filters: FilterDef[] = React.useMemo(
    () => [
      {
        key: "search",
        label: t("table.filters"),
        kind: "search",
        placeholder: "connection, store…",
      },
      {
        key: "type",
        label: t("col.platform"),
        kind: "select",
        options: (
          ["shopify", "easy_order", "custom", "google_sheet", "lightfunnels"] as const
        ).map((v) => ({ value: v, label: t(TYPE_LABEL[v]) })),
      },
      {
        key: "state",
        label: t("col.state"),
        kind: "select",
        options: (["live", "pending", "paused", "disabled"] as const).map((v) => ({
          value: v,
          label: t(STATE_LABEL[v]),
        })),
      },
      {
        key: "market",
        label: t("col.market"),
        kind: "select",
        options: (["dropshipping", "wholesale"] as const).map((v) => ({
          value: v,
          label: t(MARKET_LABEL[v]),
        })),
      },
      {
        key: "countryId",
        label: t("col.country"),
        kind: "select",
        searchable: true,
        options: countries.map((c) => ({ value: String(c.id), label: c.name })),
      },
      ...(isMerchant
        ? []
        : [
            {
              key: "userId",
              label: t("col.merchant"),
              kind: "asyncselect" as const,
              loadOptions: loadMerchants,
              resolveLabel: (v: string) =>
                merchantLabels.current.get(v) ??
                merchants.find((m) => m.id === v)?.label,
              placeholder: t("col.merchant"),
            },
          ]),
    ],
    [t, countries, isMerchant, loadMerchants, merchants],
  );

  // Merchant: 3 direct buttons — Test | Edit | Logs. No archive.
  // Admin/staff: original layout — Test direct, Edit+Fetch+Logs in Options menu, Archive direct.
  const rowActions = isMerchant
    ? [
        {
          key: "test",
          label: "Test",
          icon: <PulseIcon />,
          tone: "success" as const,
          disabled: (r: IntegrationRow) => pendingRow === r.id,
          onSelect: (r: IntegrationRow) => void runTest(r),
          permission: "integrations.manage",
        },
        {
          key: "edit",
          label: t("act.edit"),
          icon: <EditIcon />,
          tone: "primary" as const,
          onSelect: (r: IntegrationRow) => router.push(`/integrations/${r.id}/edit`),
          permission: "integrations.manage",
        },
        {
          key: "logs",
          label: "Logs",
          icon: <ListIcon />,
          tone: "default" as const,
          onSelect: log.show,
          permission: "integrations.view",
        },
        // Options-menu only, and only for a merchant an admin granted
        // `integrations.fetch` to as a custom permission override.
        {
          key: "fetch",
          label: "Fetch",
          icon: <DownloadIcon />,
          tone: "warning" as const,
          menu: true,
          hidden: (r: IntegrationRow) => r.type !== "google_sheet",
          disabled: (r: IntegrationRow) => pendingRow === r.id,
          onSelect: (r: IntegrationRow) => void runFetch(r),
          permission: "integrations.fetch",
        },
      ]
    : [
        {
          key: "edit",
          label: t("act.edit"),
          icon: <EditIcon />,
          tone: "primary" as const,
          menu: true,
          onSelect: (r: IntegrationRow) => router.push(`/integrations/${r.id}/edit`),
          permission: "integrations.manage",
        },
        {
          key: "fetch",
          label: "Fetch",
          icon: <DownloadIcon />,
          tone: "success" as const,
          menu: true,
          hidden: (r: IntegrationRow) => r.type !== "google_sheet",
          disabled: (r: IntegrationRow) => pendingRow === r.id,
          onSelect: (r: IntegrationRow) => void runFetch(r),
          permission: "integrations.fetch",
        },
        {
          key: "test",
          label: "Test",
          icon: <PulseIcon />,
          tone: "success" as const,
          disabled: (r: IntegrationRow) => pendingRow === r.id,
          onSelect: (r: IntegrationRow) => void runTest(r),
          permission: "integrations.manage",
        },
        // Admin only (`integrations.reset`, in no merchant/moderation set).
        {
          key: "reset",
          label: "Reset",
          icon: <ResetIcon />,
          tone: "danger" as const,
          menu: true,
          hidden: (r: IntegrationRow) => r.type !== "google_sheet",
          disabled: (r: IntegrationRow) => pendingRow === r.id,
          onSelect: reset.show,
          permission: "integrations.reset",
        },
        {
          key: "logs",
          label: "Logs",
          icon: <ListIcon />,
          tone: "default" as const,
          menu: true,
          onSelect: log.show,
          permission: "integrations.view",
        },
        {
          key: "disable",
          label: "Disable",
          icon: <PulseIcon />,
          tone: "danger" as const,
          menu: true,
          hidden: (r: IntegrationRow) => r.state === "disabled" || r.type === "google_sheet",
          disabled: (r: IntegrationRow) => pendingRow === r.id,
          onSelect: (r: IntegrationRow) => void runBlock(r, true),
          permission: "integrations.manage",
        },
        {
          key: "enable",
          label: "Enable",
          icon: <PulseIcon />,
          tone: "warning" as const,
          menu: true,
          hidden: (r: IntegrationRow) => r.state !== "disabled",
          disabled: (r: IntegrationRow) => pendingRow === r.id,
          onSelect: (r: IntegrationRow) => void runBlock(r, false),
          permission: "integrations.manage",
        },
        {
          key: "archive",
          label: t("act.delete"),
          icon: <TrashIcon />,
          tone: "danger" as const,
          onSelect: remove.show,
          permission: "integrations.manage",
        },
      ];

  return (
    <>
      <DataTable<IntegrationRow>
        title={t("page.integrations")}
        columns={columns}
        filters={filters}
        rowKey={(r) => r.id}
        load={fetchIntegrations}
        showDate={false}
        refreshKey={refreshKey}
        bulkActions={isMerchant ? [] : [bulkArchive.action]}
        headerActions={[
          {
            // 047 intake queue — staff only (was a sidebar row).
            key: "intake",
            label: t("nav.integrationIntake"),
            href: "/integrations/intake",
            variant: "outline",
            permission: "integrations.viewAll",
          },
          {
            key: "add",
            label: t("act.addIntegration"),
            href: "/integrations/create",
            variant: "primary",
            permission: "integrations.manage",
          },
        ]}
        rowActions={rowActions}
      />

      {/* The SHARED archive dialog, unlike Profile Fees' bespoke one: an
          integration IS soft-deleted (cascade plan `integration`), so the
          promise this dialog makes — that it can be restored from Archive — is
          true here. Admin only — merchants have no archive action. */}
      {!isMerchant && (
        <ArchiveDialog
          entity="integration"
          id={remove.row?.id ?? null}
          name={
            remove.row?.target.storeName ??
            remove.row?.target.shopDomain ??
            remove.row?.label ??
            ""
          }
          open={remove.open}
          onClose={remove.close}
          onDone={() => {
            remove.close();
            setRefreshKey((k) => k + 1);
          }}
        />
      )}
      {!isMerchant && bulkArchive.dialog}

      <IntakeLogDialog
        integrationId={log.row?.id ?? null}
        name={
          log.row?.target.storeName ??
          log.row?.target.spreadsheetId ??
          log.row?.label ??
          ""
        }
        open={log.open}
        onClose={log.close}
      />

      {!isMerchant && (
        <SheetResetDialog
          integrationId={reset.row?.id ?? null}
          name={
            reset.row?.target.spreadsheetTitle ??
            reset.row?.target.spreadsheetId ??
            reset.row?.label ??
            ""
          }
          open={reset.open}
          onClose={reset.close}
          onDone={() => setRefreshKey((k) => k + 1)}
        />
      )}

      <SheetChecklistDialog
        result={testResult}
        connectionId={check.row?.id ?? null}
        name={
          check.row?.target.storeName ??
          check.row?.target.spreadsheetId ??
          check.row?.label ??
          ""
        }
        open={check.open}
        onClose={check.close}
        onRetest={() => {
          if (check.row) void runTest(check.row);
        }}
      />
    </>
  );
}
