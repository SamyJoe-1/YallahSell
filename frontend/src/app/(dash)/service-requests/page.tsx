"use client";

import * as React from "react";
import { DataTable } from "@/components/table/DataTable";
import { DateCell, Num, Pill, TwoLine, EditIcon, TrashIcon } from "@/components/table/cells";
import type { Column, FilterDef, RowAction } from "@/components/table/types";
import {
  fetchCountries,
  fetchServiceRequests,
  type AdminCountryRow,
  type AdminServiceRequestRow,
} from "@/lib/api/admin";
import { useI18n } from "@/lib/i18n";
import { useRowDialog } from "@/components/table/useRowDialog";
import { useBulkArchive } from "@/components/table/useBulkArchive";
import { ArchiveDialog } from "@/components/form/ArchiveDialog";
import { ServiceRequestDialog } from "./ServiceRequestDialog";

const PRODUCTS_URL =
  process.env.NEXT_PUBLIC_PRODUCTS_URL ?? "http://localhost:3001";

const STATUS_TONE: Record<string, "info" | "warning" | "neutral"> = {
  new: "info",
  contacted: "warning",
  closed: "neutral",
};

const STATUS_LABEL = {
  new: "sr.status.new",
  contacted: "sr.status.contacted",
  closed: "sr.status.closed",
} as const;

/**
 * Services Requests — the leads the catalog "Services" tab captures (wholesale
 * / full-operation enquiries). Admin-only: the grant behind it
 * (`service-requests.view`) is in no merchant role, and the storefront form
 * that feeds it is a non-auth public surface, so there is nothing to scope
 * per-seller here.
 *
 * Deliberately shallow, like every list page: the row answers "who asked, for
 * what, from which product, where is it in the pipeline". The full note and the
 * status move happen in the Update dialog.
 */
export default function ServiceRequestsPage() {
  const { t } = useI18n();
  const update = useRowDialog<AdminServiceRequestRow>();
  const remove = useRowDialog<AdminServiceRequestRow>();
  const [refreshKey, setRefreshKey] = React.useState(0);
  const refresh = React.useCallback(() => setRefreshKey((k) => k + 1), []);

  const bulkArchive = useBulkArchive<AdminServiceRequestRow>({
    entity: "serviceRequest",
    permission: "service-requests.manage",
    onDone: refresh,
  });

  const [countries, setCountries] = React.useState<AdminCountryRow[]>([]);
  React.useEffect(() => {
    const q = new URLSearchParams({ page: "1", perPage: "200", date: "all" });
    fetchCountries(q)
      .then((p) => setCountries(p.rows))
      .catch(() => setCountries([]));
  }, []);

  const columns: Array<Column<AdminServiceRequestRow>> = React.useMemo(
    () => [
      {
        key: "id",
        primary: true,
        label: t("col.id"),
        sortable: true,
        width: "5rem",
        render: (r) => <Num>{r.id}</Num>,
      },
      {
        key: "name",
        sortable: true,
        label: t("col.contact"),
        render: (r) => (
          <TwoLine
            primary={r.name}
            secondary={
              <span dir="ltr" className="tabular-nums">
                {r.phone}
                {r.email ? ` · ${r.email}` : ""}
              </span>
            }
          />
        ),
      },
      {
        key: "services",
        label: t("col.services"),
        render: (r) =>
          r.wantsLogistics && r.wantsCallcenter ? (
            <Pill tone="success">{t("sr.service.full")}</Pill>
          ) : (
            <span className="flex flex-wrap gap-1">
              {r.wantsLogistics && (
                <Pill tone="info">{t("sr.service.logistics")}</Pill>
              )}
              {r.wantsCallcenter && (
                <Pill tone="info">{t("sr.service.callcenter")}</Pill>
              )}
            </span>
          ),
      },
      {
        key: "product",
        label: t("col.product"),
        secondary: true,
        render: (r) =>
          r.productTitle ? (
            r.productSlug ? (
              <a
                href={`${PRODUCTS_URL}/product/${r.productSlug}`}
                target="_blank"
                rel="noopener noreferrer"
                className="text-[var(--brand)] hover:underline"
                title={r.productTitle}
              >
                {r.productTitle}
              </a>
            ) : (
              <span title={r.productTitle}>{r.productTitle}</span>
            )
          ) : (
            "—"
          ),
      },
      {
        key: "country",
        label: t("col.country"),
        secondary: true,
        render: (r) => r.countryName ?? r.countryCode ?? "—",
      },
      {
        key: "account",
        label: t("col.account"),
        secondary: true,
        render: (r) =>
          r.userLabel ?? (
            <span className="text-[var(--text-muted)]">{t("sr.guest")}</span>
          ),
      },
      {
        key: "status",
        sortable: true,
        label: t("col.status"),
        render: (r) => (
          <Pill tone={STATUS_TONE[r.status] ?? "neutral"}>
            {t(
              STATUS_LABEL[r.status as keyof typeof STATUS_LABEL] ??
                "sr.status.new",
            )}
          </Pill>
        ),
      },
      {
        key: "createdAt",
        sortable: true,
        label: t("col.created"),
        secondary: true,
        render: (r) => <DateCell iso={r.createdAt} />,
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
        placeholder: "Searching...",
      },
      {
        key: "status",
        label: t("sr.filter.status"),
        kind: "select",
        options: [
          { value: "new", label: t("sr.status.new") },
          { value: "contacted", label: t("sr.status.contacted") },
          { value: "closed", label: t("sr.status.closed") },
        ],
      },
      {
        key: "service",
        label: t("sr.filter.service"),
        kind: "select",
        options: [
          { value: "logistics", label: t("sr.service.logistics") },
          { value: "callcenter", label: t("sr.service.callcenter") },
          { value: "full", label: t("sr.service.full") },
        ],
      },
      {
        key: "countryCode",
        label: t("col.country"),
        kind: "select",
        searchable: true,
        options: countries.map((c) => ({ value: c.code, label: c.name })),
      },
      { key: "hasAccount", label: t("sr.filter.account"), kind: "bool" },
    ],
    [t, countries],
  );

  const rowActions: Array<RowAction<AdminServiceRequestRow>> = [
    {
      key: "update",
      label: t("sr.act.update"),
      icon: <EditIcon />,
      tone: "primary",
      permission: "service-requests.manage",
      onSelect: update.show,
    },
    {
      key: "delete",
      label: t("act.delete"),
      icon: <TrashIcon />,
      tone: "danger",
      menu: true,
      permission: "service-requests.manage",
      onSelect: remove.show,
    },
  ];

  return (
    <>
      <DataTable<AdminServiceRequestRow>
        title={t("page.serviceRequests")}
        exportKind="service-requests"
        columns={columns}
        filters={filters}
        rowKey={(r) => r.id}
        load={fetchServiceRequests}
        refreshKey={refreshKey}
        bulkActions={[bulkArchive.action]}
        rowActions={rowActions}
      />

      <ServiceRequestDialog
        open={update.open}
        onClose={update.close}
        row={update.row}
        onDone={refresh}
      />

      <ArchiveDialog
        open={remove.open}
        onClose={remove.close}
        entity="serviceRequest"
        id={remove.row?.id ?? null}
        name={remove.row ? `${remove.row.name} · ${remove.row.phone}` : null}
        onDone={refresh}
      />
      {bulkArchive.dialog}
    </>
  );
}
