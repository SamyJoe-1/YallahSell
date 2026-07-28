"use client";

import * as React from "react";
import { DataTable } from "@/components/table/DataTable";
import { EditIcon, FlagCell, Num, Pill } from "@/components/table/cells";
import type { Column, FilterDef } from "@/components/table/types";
import { fetchLanes, type AdminLaneRow, type LaneOrigin } from "@/lib/api/admin";
import { useI18n, type Translate } from "@/lib/i18n";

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
        headerActions={[
          ]}
        rowActions={[
          {
            key: "edit",
            label: t("act.edit"),
            icon: <EditIcon />,
            onSelect: (r) => setDetail(r),
            permission: "countries.manage",
          },
        ]}
      />
      {detail && (
        <LaneDetail row={detail} onClose={() => setDetail(null)} t={t} />
      )}
    </>
  );
}

/** Per-destination breakdown: every origin with its real transit times. */
function LaneDetail({
  row,
  onClose,
  t,
}: {
  row: AdminLaneRow;
  onClose: () => void;
  t: Translate;
}) {
  return (
    <>
      <div className="fixed inset-0 z-40 bg-black/30 backdrop-blur-[2px]" onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        className="fixed inset-x-3 top-24 z-50 mx-auto w-auto max-w-lg overflow-hidden rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)] shadow-2xl"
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
            </li>
          ))}
          {row.origins.length === 0 && (
            <li className="px-5 py-8 text-center text-sm text-[var(--text-body)]">
              {t("cell.unreachable")}
            </li>
          )}
        </ul>
      </div>
    </>
  );
}
