"use client";

import * as React from "react";
import { DataTable } from "@/components/table/DataTable";
import { EditIcon, FlagCell, Num, Pill, StatusPill } from "@/components/table/cells";
import type { Column, FilterDef } from "@/components/table/types";
import { fetchCountries, type AdminCountryRow } from "@/lib/api/admin";
import { useI18n } from "@/lib/i18n";
import { Modal, Spinner } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { useRowDialog } from "@/components/table/useRowDialog";
import { updateCountry } from "@/lib/api/admin-mutations";

/**
 * All Countries — identity and reach.
 *
 * `showDate={false}`: `countries` has no `created_at`, so a date filter would
 * be a control that changes nothing. An inert filter is worse than a missing
 * one, because someone will eventually use it to explain a result.
 */
export default function CountriesPage() {
  const { t } = useI18n();
  const edit = useRowDialog<AdminCountryRow>();
  const [refreshKey, setRefreshKey] = React.useState(0);

  const columns: Array<Column<AdminCountryRow>> = React.useMemo(
    () => [
      {
        key: "name",
        primary: true,
        sortable: true,
        label: t("col.country"),
        render: (c) => (
          <span className="flex items-center gap-2">
            <FlagCell code={c.code} src={c.flagSvg} name={c.name} />
            <span className="font-medium">{c.name}</span>
          </span>
        ),
      },
      { key: "code", label: t("col.code"), sortable: true, render: (c) => <Num>{c.code}</Num> },
      {
        key: "currency",
        sortable: true,
        label: t("col.currency"),
        render: (c) => (
          <span className="text-xs">
            {c.currencyCode}
            {c.currencySymbol ? ` (${c.currencySymbol})` : ""}
          </span>
        ),
      },
      {
        key: "fee",
        label: t("col.fee"),
        align: "end",
        secondary: true,
        // An unconfigured country_fees row renders as a warning, not as a
        // blank: a missing fee shows "0" on the public product page, and this
        // is where that gets noticed before a seller does.
        render: (c) =>
          c.fulfillmentFee ? <Num>{c.fulfillmentFee}</Num> : <Pill tone="warning">—</Pill>,
      },
      {
        key: "products",
        sortable: true,
        label: t("col.products"),
        align: "end",
        render: (c) => <Num>{c.productsCount}</Num>,
      },
      {
        key: "lanesIn",
        sortable: true,
        label: t("col.lanesIn"),
        align: "end",
        render: (c) =>
          c.inboundLanes > 0 ? (
            <Num>{c.inboundLanes}</Num>
          ) : (
            <Pill tone="danger" title={t("cell.unreachable")}>0</Pill>
          ),
      },
      {
        key: "active",
        sortable: true,
        label: t("col.active"),
        render: (c) => <StatusPill status={c.active ? "active" : "inactive"} />,
      },
    ],
    [t],
  );

  const filters: FilterDef[] = React.useMemo(
    () => [
      { key: "search", label: t("table.filters"), kind: "search", placeholder: "name, code, currency…" },
      { key: "active", label: t("col.active"), kind: "bool" },
    ],
    [t],
  );

  return (
    <>
      <DataTable<AdminCountryRow>
      title={t("page.countries")}
      exportKind="countries"
      columns={columns}
      filters={filters}
      rowKey={(c) => c.id}
      load={fetchCountries}
      showDate={false}
      refreshKey={refreshKey}
      rowActions={[
        {
          key: "edit",
          label: t("act.edit"),
          icon: <EditIcon />,
          // Synchronous. The row is already in memory from the table, so the
          // dialog paints populated on the next frame — nothing to await.
          onSelect: edit.show,
          permission: "countries.manage",
        },
      ]}
      />
      <CountryEditDialog
        dialog={edit}
        onSaved={() => setRefreshKey((k) => k + 1)}
      />
    </>
  );
}

/**
 * Country edit.
 *
 * Every field it needs is already on the row the list fetched, so `loading` is
 * never set — the form is complete the instant it opens. Only the SAVE waits,
 * and that wait is visible on the button.
 */
function CountryEditDialog({
  dialog,
  onSaved,
}: {
  dialog: ReturnType<typeof useRowDialog<AdminCountryRow>>;
  onSaved: () => void;
}) {
  const { t } = useI18n();
  const row = dialog.row;
  const [rate, setRate] = React.useState("");
  const [delivery, setDelivery] = React.useState("");
  const [callcenter, setCallcenter] = React.useState("");
  const [active, setActive] = React.useState(true);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (dialog.open && row) {
      setRate(row.exchangeRate);
      // A country with no country_fees row edits from zero rather than from
      // blank — blank would submit as "clear the fee", which is a different
      // instruction from "it was never set".
      setDelivery(row.fulfillmentFee ?? "0.00");
      setCallcenter("0.00");
      setActive(row.active);
      setBusy(false);
      setError(null);
    }
  }, [dialog.open, row]);

  const save = async (): Promise<void> => {
    if (!row) return;
    setBusy(true);
    setError(null);
    try {
      await updateCountry({
        id: Number(row.id),
        // Strings all the way to the DECIMAL column — never parsed to a float.
        exchangeRate: rate,
        active,
        deliveryFee: delivery,
        callcenterFee: callcenter,
      });
      onSaved();
      dialog.close();
    } catch (e) {
      setError(e instanceof Error ? e.message : t("common.error"));
      setBusy(false);
    }
  };

  const field =
    "h-10 w-full rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] px-3 text-sm focus:border-primary-400 focus:outline-none focus:ring-2 focus:ring-[var(--ring)]";

  return (
    <Modal
      open={dialog.open}
      onClose={dialog.close}
      busy={busy}
      title={row ? `${row.name} (${row.code})` : ""}
      description={t("page.countries")}
      footer={
        <>
          <Button size="sm" variant="outline" onClick={dialog.close} disabled={busy}>
            {t("common.cancel")}
          </Button>
          <Button size="sm" onClick={() => void save()} disabled={busy}>
            {busy && <Spinner />}
            {t("common.save")}
          </Button>
        </>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="flex flex-col gap-1.5 sm:col-span-2">
          <span className="text-xs font-semibold uppercase tracking-wide text-[var(--text-body)]">
            {t("col.ratePerUsd")}
          </span>
          <input
            data-autofocus
            className={field}
            value={rate}
            inputMode="decimal"
            onChange={(e) => setRate(e.target.value)}
          />
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="text-xs font-semibold uppercase tracking-wide text-[var(--text-body)]">
            Delivery fee
          </span>
          <input
            className={field}
            value={delivery}
            inputMode="decimal"
            onChange={(e) => setDelivery(e.target.value)}
          />
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="text-xs font-semibold uppercase tracking-wide text-[var(--text-body)]">
            Call centre fee
          </span>
          <input
            className={field}
            value={callcenter}
            inputMode="decimal"
            onChange={(e) => setCallcenter(e.target.value)}
          />
        </label>
        <label className="flex items-center gap-2 sm:col-span-2">
          <input
            type="checkbox"
            checked={active}
            onChange={(e) => setActive(e.target.checked)}
            className="h-4 w-4 accent-[var(--color-primary)]"
          />
          <span className="text-sm">{t("col.active")}</span>
        </label>
      </div>
      {error && (
        <p className="mt-3 rounded-[var(--radius-md)] bg-danger/10 px-3 py-2 text-xs text-danger">
          {error}
        </p>
      )}
    </Modal>
  );
}
