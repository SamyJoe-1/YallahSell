"use client";

import * as React from "react";
import { useSearchParams } from "next/navigation";
import { DataTable } from "@/components/table/DataTable";
import { EditIcon, StatusPill, TrashIcon } from "@/components/table/cells";
import type { Column, FilterDef } from "@/components/table/types";
import { fetchAdminAreas, type AdminAreaRow } from "@/lib/api/admin";
import {
  fetchAllCountryPicks,
  fetchCities,
  placeLabel,
  type CountryPick,
} from "@/lib/api/geo";
import { useI18n } from "@/lib/i18n";
import { useDialog, useRowDialog } from "@/components/table/useRowDialog";
import { useBulkArchive } from "@/components/table/useBulkArchive";
import { ArchiveDialog } from "@/components/form/ArchiveDialog";
import { AreaFormDialog } from "./AreaFormDialog";

/**
 * Areas — the Cities page's twin, one level down.
 *
 * Scoped by `?cityId=` (the Cities page's "Areas" button) and/or `?countryId=`;
 * both are ordinary URL filters, the city one dependent on the country like the
 * Orders filter panel. Writes are gated by `areas.create` / `.edit` / `.delete`.
 */
export default function AreasPage() {
  const { t, locale } = useI18n();
  const params = useSearchParams();
  const create = useDialog();
  const edit = useRowDialog<AdminAreaRow>();
  const remove = useRowDialog<AdminAreaRow>();
  const [refreshKey, setRefreshKey] = React.useState(0);
  const refresh = React.useCallback(() => setRefreshKey((k) => k + 1), []);
  const [countries, setCountries] = React.useState<CountryPick[]>([]);
  const labels = React.useRef(new Map<string, string>());
  const bulkArchive = useBulkArchive<AdminAreaRow>({
    entity: "area",
    permission: "areas.delete",
    onDone: refresh,
  });

  React.useEffect(() => {
    let live = true;
    fetchAllCountryPicks()
      .then((c) => live && setCountries(c))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);

  // Name the city chip when arriving from the Cities page (raw id otherwise).
  const urlCountry = params.get("countryId");
  React.useEffect(() => {
    if (!urlCountry) return;
    void fetchCities(Number(urlCountry))
      .then((cs) => cs.forEach((c) => labels.current.set(c.id, placeLabel(c))))
      .catch(() => undefined);
  }, [urlCountry]);

  const loadCities = React.useCallback(
    async (q: string, ctx: { draft: Record<string, string | string[] | undefined> }) => {
      const countryId = Number(ctx.draft.countryId);
      if (!countryId) return [];
      const cities = await fetchCities(countryId);
      const ql = q.toLowerCase();
      return cities
        .filter((c) => !ql || placeLabel(c).toLowerCase().includes(ql))
        .slice(0, 30)
        .map((c) => {
          labels.current.set(c.id, placeLabel(c));
          return { value: c.id, label: placeLabel(c) };
        });
    },
    [],
  );

  const columns: Array<Column<AdminAreaRow>> = React.useMemo(
    () => [
      {
        key: "name",
        primary: true,
        sortable: true,
        label: t("col.area"),
        render: (a) => (
          <span className="flex flex-col">
            <span className="font-medium">{a.nameEn}</span>
            <span className="text-xs text-[var(--text-muted)]" dir="rtl">{a.nameAr}</span>
          </span>
        ),
      },
      { key: "city", sortable: true, label: t("col.city"), render: (a) => a.cityName },
      { key: "country", label: t("col.country"), render: (a) => a.countryName },
      {
        key: "active",
        sortable: true,
        label: t("col.active"),
        render: (a) => <StatusPill status={a.active ? "active" : "inactive"} />,
      },
    ],
    [t],
  );

  const filters: FilterDef[] = React.useMemo(
    () => [
      { key: "search", label: t("table.filters"), kind: "search", placeholder: "area name…" },
      {
        key: "countryId",
        label: t("col.country"),
        kind: "select",
        searchable: true,
        options: countries.map((c) => ({
          value: String(c.id),
          label: locale === "ar" ? c.nameAr : c.nameEn,
        })),
      },
      {
        key: "cityId",
        label: t("col.city"),
        kind: "asyncselect",
        dependsOn: "countryId",
        loadOptions: loadCities,
        // eslint-disable-next-line react-hooks/rules-of-hooks
        resolveLabel: (v) => labels.current.get(v),
        placeholder: t("col.city"),
      },
      { key: "active", label: t("col.active"), kind: "bool" },
    ],
    [t, locale, countries, loadCities],
  );

  return (
    <>
      <DataTable<AdminAreaRow>
        title={t("page.areas")}
        columns={columns}
        filters={filters}
        rowKey={(a) => a.id}
        load={fetchAdminAreas}
        showDate={false}
        refreshKey={refreshKey}
        bulkActions={[bulkArchive.action]}
        headerActions={[
          {
            key: "create",
            label: "Add area",
            permission: "areas.create",
            onSelect: create.show,
          },
        ]}
        rowActions={[
          {
            key: "edit",
            label: t("act.edit"),
            icon: <EditIcon />,
            tone: "primary",
            onSelect: edit.show,
            permission: "areas.edit",
          },
          {
            key: "delete",
            label: t("act.delete"),
            icon: <TrashIcon />,
            tone: "danger",
            onSelect: remove.show,
            permission: "areas.delete",
          },
        ]}
      />

      <AreaFormDialog
        open={create.open}
        row={null}
        defaultCountryId={params.get("countryId") ?? undefined}
        defaultCityId={params.get("cityId") ?? undefined}
        onClose={create.close}
        onSaved={refresh}
      />
      <AreaFormDialog open={edit.open} row={edit.row} onClose={edit.close} onSaved={refresh} />
      <ArchiveDialog
        open={remove.open}
        onClose={remove.close}
        entity="area"
        id={remove.row ? String(remove.row.id) : null}
        name={remove.row?.nameEn}
        onDone={refresh}
      />
      {bulkArchive.dialog}
    </>
  );
}
