"use client";

import * as React from "react";
import { DataTable } from "@/components/table/DataTable";
import { EditIcon, FlagCell, Num, Pill } from "@/components/table/cells";
import type { Column, FilterDef } from "@/components/table/types";
import { fetchLanes, type AdminLaneRow, type LaneOrigin } from "@/lib/api/admin";
import { useI18n, type Translate } from "@/lib/i18n";
import { TrashIcon } from "@/components/table/cells";
import { LaneFormDialog } from "./LaneFormDialog";
import { CountryFeesForm } from "./CountryFeesForm";
import { ArchiveDialog } from "@/components/form/ArchiveDialog";

/**
 * Shipping Lanes, grouped by DESTINATION.
 *
 * One row per country you can sell into, with the flags of every origin that
 * reaches it. That is the shape of the question people ask ("what can reach
 * KSA?") and the shape of the SKU form's dropdown, so the screen and the form
 * agree by construction.
 *
 * The Health column exists because the failure here is SILENT: a destination
 * with no lane renders default "0–1 / 1–3 days" on the public product page and
 * nobody finds out until a customer is told the wrong delivery date.
 */
export default function ShippingLanesPage() {
  const { t } = useI18n();
  const [detail, setDetail] = React.useState<AdminLaneRow | null>(null);
  const [refreshKey, setRefreshKey] = React.useState(0);

  const columns: Array<Column<AdminLaneRow>> = React.useMemo(
    () => [
      {
        key: "destination",
        primary: true,
        sortable: true,
        label: t("col.destination"),
        render: (r) => (
          <span className="flex items-center gap-2">
            <FlagCell code={r.countryCode} src={r.flagSvg} name={r.countryName} />
            <span className="font-medium">{r.countryName}</span>
          </span>
        ),
      },
      {
        key: "shipsFrom",
        label: t("col.shipsFrom"),
        render: (r) => (
          <button
            type="button"
            onClick={() => setDetail(r)}
            className="inline-flex flex-wrap items-center gap-1 rounded px-1 py-0.5 hover:bg-[var(--surface-muted)]"
            title={r.origins.map((o) => o.name).join(", ")}
          >
            {r.origins.length === 0 ? (
              <span className="text-xs text-[var(--text-body)]">—</span>
            ) : (
              r.origins.map((o) => (
                <FlagCell key={o.id} code={o.code} src={o.flagSvg} name={o.name} />
              ))
            )}
          </button>
        ),
      },
      {
        key: "origins",
        sortable: true,
        label: t("col.origins"),
        align: "end",
        render: (r) => <Num>{r.originCount}</Num>,
      },
      {
        key: "health",
        label: t("col.health"),
        render: (r) =>
          r.unreachable ? (
            <Pill tone="danger">{t("cell.unreachable")}</Pill>
          ) : r.domesticMissing ? (
            <Pill tone="warning">{t("cell.noDomestic")}</Pill>
          ) : (
            <Pill tone="success">{t("cell.ok")}</Pill>
          ),
      },
    ],
    [t],
  );

  const filters: FilterDef[] = React.useMemo(
    () => [
      { key: "search", label: t("table.filters"), kind: "search", placeholder: "country, code…" },
      { key: "active", label: t("col.active"), kind: "bool" },
    ],
    [t],
  );

  return (
    <>
      <DataTable<AdminLaneRow>
        title={t("page.lanes")}
        exportKind="lanes"
        columns={columns}
        filters={filters}
        rowKey={(r) => r.countryId}
        load={fetchLanes}
        showDate={false}
        refreshKey={refreshKey}
        headerActions={[]}
        rowActions={[
          {
            key: "edit",
            label: t("act.edit"),
            icon: <EditIcon />,
            tone: "primary",
            onSelect: (r) => setDetail(r),
            permission: "shippingLanes.manage",
          },
        ]}
      />
      {detail && (
        <LaneDetail
          row={detail}
          onClose={() => setDetail(null)}
          onChanged={() => setRefreshKey((k) => k + 1)}
          t={t}
        />
      )}
    </>
  );
}

/** Per-destination breakdown: every origin with its real transit times. */
function LaneDetail({
  row,
  onClose,
  onChanged,
  t,
}: {
  row: AdminLaneRow;
  onClose: () => void;
  onChanged: () => void;
  t: Translate;
}) {
  const [form, setForm] = React.useState<{
    fromCountryId: number;
    dispatchMinDays: number;
    dispatchMaxDays: number;
    deliveryMinDays: number;
    deliveryMaxDays: number;
    active: boolean;
  } | null | undefined>(undefined);
  const [archiveId, setArchiveId] = React.useState<string | null>(null);

  return (
    <>
      <div className="fixed inset-0 z-[90] bg-black/30 backdrop-blur-[2px]" onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        // Stay beside the desktop sidebar (--cs-shell-inset), never under it.
        style={{ insetInlineStart: "max(0.75rem, var(--cs-shell-inset, 0px))" }}
        className="fixed inset-x-3 top-24 z-[91] mx-auto w-auto max-w-lg overflow-hidden rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)] shadow-2xl"
      >
        <header className="flex items-center gap-2 border-b border-[var(--border)] px-5 py-3">
          <FlagCell code={row.countryCode} src={row.flagSvg} name={row.countryName} />
          <h2 className="text-sm font-semibold">{row.countryName}</h2>
          <button
            type="button"
            onClick={onClose}
            className="ms-auto rounded p-1 hover:bg-[var(--surface-muted)]"
            aria-label={t("common.close")}
          >
            ✕
          </button>
        </header>
        <CountryFeesForm countryId={row.countryId} countryName={row.countryName} />
        <ul className="max-h-[60vh] divide-y divide-[var(--border)] overflow-y-auto">
          {row.origins.map((o: LaneOrigin) => (
            <li key={o.id} className="flex items-center gap-3 px-5 py-3">
              <FlagCell code={o.code} src={o.flagSvg} name={o.name} />
              <span className="flex-1 text-sm">
                {o.name}
                {o.domestic && (
                  <Pill tone="info" title={t("cell.domestic")}>
                    {t("cell.domestic")}
                  </Pill>
                )}
              </span>
              <span className="text-xs text-[var(--text-body)]">
                {t("cell.dispatch")} <b>{o.dispatchDays}</b> · {t("cell.delivery")}{" "}
                <b>{o.deliveryDays}</b> {t("cell.days")}
              </span>
              {/* Blast radius: SKUs pinned to this exact lane by migration 007.
                  Deleting a lane with stock on it is refused by the FK, and
                  this is where you see that before trying. */}
              {o.skuCount > 0 && <Pill>{t("cell.skusPinned", { n: o.skuCount })}</Pill>}
              {!o.active && <Pill tone="neutral">off</Pill>}
              <button
                type="button"
                onClick={() =>
                  setForm({
                    fromCountryId: o.fromCountryId,
                    dispatchMinDays: o.dispatchMinDays,
                    dispatchMaxDays: o.dispatchMaxDays,
                    deliveryMinDays: o.deliveryMinDays,
                    deliveryMaxDays: o.deliveryMaxDays,
                    active: o.active,
                  })
                }
                className="rounded px-2 py-1 text-[11px] font-medium text-[var(--text-body)] hover:bg-[var(--surface-muted)]"
              >
                {t("act.edit")}
              </button>
              <button
                type="button"
                onClick={() => setArchiveId(o.id)}
                aria-label={t("act.delete")}
                className="rounded p-1 text-danger hover:bg-danger/10"
              >
                <TrashIcon />
              </button>
            </li>
          ))}
          {row.origins.length === 0 && (
            <li className="px-5 py-8 text-center text-sm text-[var(--text-body)]">
              {t("cell.unreachable")}
            </li>
          )}
        </ul>
        <footer className="border-t border-[var(--border)] px-5 py-3">
          <button
            type="button"
            onClick={() => setForm(null)}
            className="text-xs font-semibold text-[var(--color-primary)] hover:underline"
          >
            + Add origin
          </button>
        </footer>
      </div>

      <LaneFormDialog
        open={form !== undefined}
        toCountryId={Number(row.countryId)}
        toCountryName={row.countryName}
        initial={form ?? null}
        onClose={() => setForm(undefined)}
        onSaved={onChanged}
      />
      <ArchiveDialog
        open={archiveId !== null}
        onClose={() => setArchiveId(null)}
        entity="lane"
        id={archiveId}
        name={`Lane into ${row.countryName}`}
        onDone={onChanged}
      />
    </>
  );
}
