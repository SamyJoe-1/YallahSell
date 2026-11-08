"use client";

import * as React from "react";
import { Eye, Power, PowerOff, Settings2 } from "lucide-react";
import { DataTable } from "@/components/table/DataTable";
import { Num, Pill } from "@/components/table/cells";
import type { Column, FilterDef } from "@/components/table/types";
import { useRowDialog } from "@/components/table/useRowDialog";
import { useAppRouter } from "@/components/navigation/NavigationLoader";
import { LogsDialog } from "@/components/api-access/dialogs";
import { realUrl } from "@/components/custom-platform/shared";
import { notify } from "@/lib/notify";
import { friendlyMessage } from "@/lib/useResource";
import { setApiKeyEnabled } from "@/lib/api/apiAccess";
import { hubStatus, loadHub, type HubRow } from "@/lib/api/apiAccessHub";

const BASE = "/website-integration/api-access";

const when = (iso: string | null): string => (iso ? iso.slice(0, 16).replace("T", " ") : "never");

/**
 * Website Integration → API Access. ONE page for everything an outside system
 * needs from us: the merchant's public-API key AND their Custom Platform
 * store(s) (daily product push + order-status webhook). Each row is a merchant;
 * Manage opens tabs holding every option of both former pages. Server rules are
 * unchanged — this page only drives the same mutations.
 */
export default function ApiAccessPage() {
  const router = useAppRouter();
  const [refreshKey, setRefreshKey] = React.useState(0);
  const refresh = React.useCallback(() => setRefreshKey((k) => k + 1), []);
  const logs = useRowDialog<HubRow>();

  const toggle = React.useCallback(
    async (r: HubRow): Promise<void> => {
      if (!r.apiKey) return;
      try {
        await setApiKeyEnabled(r.apiKey.id, !r.apiKey.enabled);
        notify.success(r.apiKey.enabled ? "Key disabled" : "Key enabled");
        refresh();
      } catch (e) {
        const { message, reference } = friendlyMessage(e);
        notify.error(message, { reference: reference ?? undefined });
      }
    },
    [refresh],
  );

  const columns: Array<Column<HubRow>> = React.useMemo(
    () => [
      {
        key: "name",
        label: "Name",
        primary: true,
        sortable: true,
        render: (r) =>
          r.stores.length ? (
            <span className="flex min-w-0 flex-col">
              <span className="truncate font-medium">{r.stores.map((s) => s.name).join(", ")}</span>
              <span className="truncate text-xs text-[var(--text-body)]" dir="ltr">
                {realUrl(r.stores[0].baseUrl)}
                {r.stores.length > 1 ? ` +${r.stores.length - 1}` : ""}
              </span>
            </span>
          ) : (
            <span className="text-xs text-[var(--text-muted)]">
              {r.merchantName ?? "—"} · no store yet
            </span>
          ),
      },
      {
        key: "merchantId",
        label: "Merchant ID",
        secondary: true,
        render: (r) => (r.merchantId ? <Num>#{r.merchantId}</Num> : <Pill tone="warning">Not linked</Pill>),
      },
      { key: "merchant", label: "Merchant", render: (r) => <span className="text-sm">{r.merchantName ?? "—"}</span> },
      {
        key: "status",
        label: "Status",
        render: (r) => {
          const s = hubStatus(r);
          return s === "blocked" ? (
            <Pill tone="danger">blocked</Pill>
          ) : s === "active" ? (
            <Pill tone="success">active</Pill>
          ) : s === "disabled" ? (
            <Pill tone="neutral">disabled</Pill>
          ) : (
            <Pill tone="warning">no key</Pill>
          );
        },
      },
      {
        key: "lastUsedAt",
        label: "Last used",
        secondary: true,
        sortable: true,
        render: (r) => <span className="text-xs">{when(r.lastUsedAt)}</span>,
      },
      {
        key: "createdAt",
        label: "Created",
        secondary: true,
        sortable: true,
        render: (r) => <span className="text-xs">{r.createdAt.slice(0, 10)}</span>,
      },
    ],
    [],
  );

  const filters: FilterDef[] = React.useMemo(
    () => [
      { key: "search", label: "Search", kind: "search", placeholder: "store, merchant, id, URL, key tail…" },
      {
        key: "status",
        label: "Status",
        kind: "select",
        options: [
          { value: "active", label: "Active" },
          { value: "disabled", label: "Disabled" },
          { value: "blocked", label: "Blocked" },
          { value: "nokey", label: "No key" },
        ],
      },
      {
        key: "store",
        label: "Custom platform store",
        kind: "select",
        options: [
          { value: "1", label: "Has store" },
          { value: "0", label: "No store" },
        ],
      },
    ],
    [],
  );

  return (
    <>
      <DataTable<HubRow>
        title="API Access"
        columns={columns}
        filters={filters}
        rowKey={(r) => r.key}
        load={loadHub}
        showDate={false}
        refreshKey={refreshKey}
        headerActions={[
          { key: "store", label: "Add", href: `${BASE}/new`, variant: "primary", permission: "custom-platform.access" },
        ]}
        rowActions={[
          {
            key: "logs",
            label: "Logs",
            icon: <Eye className="h-4 w-4" />,
            tone: "success",
            onSelect: logs.show,
            disabled: (r) => !r.apiKey,
          },
          {
            key: "manage",
            label: "Manage",
            icon: <Settings2 className="h-4 w-4" />,
            tone: "primary",
            onSelect: (r) => router.push(`${BASE}/${r.key}`),
          },
          {
            key: "disable",
            label: "Disable",
            icon: <PowerOff className="h-4 w-4" />,
            tone: "danger",
            onSelect: (r) => void toggle(r),
            hidden: (r) => !r.apiKey || !r.apiKey.enabled,
          },
          {
            key: "enable",
            label: "Enable",
            icon: <Power className="h-4 w-4" />,
            tone: "warning",
            onSelect: (r) => void toggle(r),
            hidden: (r) => !r.apiKey || r.apiKey.enabled,
          },
        ]}
      />
      <LogsDialog row={logs.open ? (logs.row?.apiKey ?? null) : null} onClose={logs.close} />
    </>
  );
}
