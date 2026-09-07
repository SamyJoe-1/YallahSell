"use client";

import * as React from "react";
import { DataTable } from "@/components/table/DataTable";
import { EditIcon, FlagCell, Num, Pill, TrashIcon } from "@/components/table/cells";
import type { Column, FilterDef } from "@/components/table/types";
import {
  fetchIntegrations,
  MARKET_LABEL,
  STATE_LABEL,
  STATE_TONE,
  TYPE_LABEL,
  type IntegrationRow,
} from "@/lib/api/integrations";
import { fetchCountries, type AdminCountryRow } from "@/lib/api/admin";
import { useI18n } from "@/lib/i18n";
import { useRowDialog } from "@/components/table/useRowDialog";
import { useBulkArchive } from "@/components/table/useBulkArchive";
import { ArchiveDialog } from "@/components/form/ArchiveDialog";
import { useAppRouter } from "@/components/navigation/NavigationLoader";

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
  const remove = useRowDialog<IntegrationRow>();
  const [countries, setCountries] = React.useState<AdminCountryRow[]>([]);
  const [refreshKey, setRefreshKey] = React.useState(0);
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
          const name =
            r.target.storeName ||
            r.target.shopDomain ||
            r.target.spreadsheetId ||
            "—";
          const sub =
            r.target.shopDomain && r.target.shopDomain !== name
              ? r.target.shopDomain
              : null;
          return (
            <span className="flex items-center gap-2">
              <FlagCell code={r.countryCode} src={r.flagSvg ?? undefined} name={r.countryName} />
              <span className="flex flex-col">
                <span className="font-medium">{name}</span>
                {sub ? (
                  <span className="text-xs text-[var(--text-body)]">{sub}</span>
                ) : null}
              </span>
            </span>
          );
        },
      },
      {
        key: "type",
        label: t("col.platform"),
        render: (r) => <Pill tone="info">{t(TYPE_LABEL[r.type])}</Pill>,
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
        render: (r) => (
          <Pill tone={STATE_TONE[r.state]}>{t(STATE_LABEL[r.state])}</Pill>
        ),
      },
      {
        key: "products",
        label: t("col.products"),
        align: "end",
        secondary: true,
        // A connection with no products attached can never match a line item,
        // so every order it receives is discarded. Same class of silent failure
        // as a fee profile that prices nothing.
        render: (r) =>
          r.productCount === 0 ? (
            <Pill tone="danger">0</Pill>
          ) : (
            <Num>{r.productCount}</Num>
          ),
      },
      {
        key: "received",
        label: t("col.received"),
        align: "end",
        render: (r) =>
          r.ordersReceived === 0 && r.state === "live" ? (
            // Live and silent: the URL is probably not pasted into the store
            // yet. Worth spotting, and invisible if rendered as "0".
            <Pill tone="warning">0</Pill>
          ) : (
            <Num>{r.ordersReceived}</Num>
          ),
      },
      {
        key: "merchant",
        label: t("col.merchant"),
        secondary: true,
        // Blank for a merchant looking at his own list — every row would say
        // his own name, which is a column of noise. Populated for staff.
        render: (r) => (
          <span className="text-xs text-[var(--text-body)]">
            {r.userName ?? "—"}
          </span>
        ),
      },
    ],
    [t],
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
          ["shopify", "easy_order", "custom", "google_sheet"] as const
        ).map((v) => ({ value: v, label: t(TYPE_LABEL[v]) })),
      },
      {
        key: "state",
        label: t("col.state"),
        kind: "select",
        options: (["live", "pending", "paused"] as const).map((v) => ({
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
    ],
    [t, countries],
  );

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
      bulkActions={[bulkArchive.action]}
        headerActions={[
          {
            key: "add",
            label: t("act.addIntegration"),
            href: "/integrations/create",
            variant: "primary",
            permission: "integrations.manage",
          },
        ]}
        rowActions={[
          {
            key: "edit",
            label: t("act.edit"),
            icon: <EditIcon />,
            tone: "primary",
            onSelect: (r) => router.push(`/integrations/${r.id}/edit`),
            permission: "integrations.manage",
          },
          {
            key: "archive",
            label: t("act.delete"),
            icon: <TrashIcon />,
            tone: "danger",
            onSelect: remove.show,
            permission: "integrations.manage",
          },
        ]}
      />

      {/* The SHARED archive dialog, unlike Profile Fees' bespoke one: an
          integration IS soft-deleted (cascade plan `integration`), so the
          promise this dialog makes — that it can be restored from Archive — is
          true here. */}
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
      {bulkArchive.dialog}
    </>
  );
}
