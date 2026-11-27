"use client";

import * as React from "react";
import { DataTable } from "@/components/table/DataTable";
import { EditIcon, EyeIcon, FlagCell, Num, Pill, TrashIcon } from "@/components/table/cells";
import type { Column, FilterDef } from "@/components/table/types";
import {
  deleteProfileFee,
  fetchAgencyProfileFees,
  fetchProfileFees,
  type ProfileFeeRow,
} from "@/lib/api/finance";
import { useDashboardUser } from "@/components/shell/DashboardShell";
import { fetchCountries, type AdminCountryRow } from "@/lib/api/admin";
import { useI18n, type MessageKey } from "@/lib/i18n";
import { Modal, Spinner } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { notify } from "@/lib/notify";
import { friendlyMessage } from "@/lib/useResource";
import { OPERATION_LABEL } from "@/components/finance/ProfileFeeForm";
import { useAppRouter } from "@/components/navigation/NavigationLoader";

/**
 * Finance → Profile Fees.
 *
 * A price list per country per operation: what we charge a client for
 * confirming an order, calling about it, delivering it, taking it back.
 *
 * The table is deliberately DENSE on the fee count rather than the fees
 * themselves. A profile can price ten lines; rendering them inline would make
 * every row a paragraph and the list unscannable. The count is the signal you
 * check at a glance ("this profile prices nothing" is the failure worth
 * spotting), and the amounts are one click away.
 */
export default function ProfileFeesPage() {
  const { t } = useI18n();
  // 128 — an agency sees ONLY its own profiles, read-only, with a View modal.
  const isAgency = useDashboardUser()?.roleKey === "agency";
  const [viewing, setViewing] = React.useState<ProfileFeeRow | null>(null);
  const router = useAppRouter();
  const [removing, setRemoving] = React.useState<ProfileFeeRow | null>(null);
  const [countries, setCountries] = React.useState<AdminCountryRow[]>([]);
  const [refreshKey, setRefreshKey] = React.useState(0);

  // Loaded once for the country filter. The dialog loads its own list rather
  // than receiving this one — it needs the full set even when the filter is
  // narrowed, and threading a "but not filtered" copy through props is how the
  // two quietly diverge.
  React.useEffect(() => {
    const q = new URLSearchParams({ page: "1", perPage: "200", date: "all" });
    fetchCountries(q)
      .then((p) => setCountries(p.rows))
      .catch(() => setCountries([]));
  }, []);

  const columns: Array<Column<ProfileFeeRow>> = React.useMemo(
    () => [
      {
        key: "name",
        primary: true,
        sortable: true,
        label: t("col.profile"),
        render: (r) => (
          <span className="flex items-center gap-2">
            <FlagCell
              code={r.countryCode}
              src={r.flagSvg ?? undefined}
              name={r.countryName}
              showCode={false}
            />
            <span className="font-medium">{r.name}</span>
          </span>
        ),
      },
      {
        key: "country",
        label: t("col.country"),
        render: (r) => (
          <span className="text-xs text-[var(--text-body)]">
            {r.countryName} · {r.currencyCode}
          </span>
        ),
      },
      {
        key: "operation",
        label: t("col.operation"),
        render: (r) => <Pill tone="info">{t(OPERATION_LABEL[r.operation])}</Pill>,
      },
      {
        key: "services",
        label: t("col.services"),
        render: (r) => (
          <span className="flex flex-wrap items-center gap-1">
            {r.payment && <Pill tone="neutral">{t("cell.payment")}</Pill>}
            {r.inventory && <Pill tone="neutral">{t("cell.inventory")}</Pill>}
            {!r.payment && !r.inventory && (
              <span className="text-xs text-[var(--text-body)]">—</span>
            )}
          </span>
        ),
      },
      {
        key: "visibility",
        label: t("col.visibility"),
        render: (r) =>
          r.agencyId ? (
            <Pill tone="warning">Agency · {r.agencyLabel ?? `#${r.agencyId}`}</Pill>
          ) : r.public ? (
            <Pill tone="success">{t("cell.publicProfile")}</Pill>
          ) : (
            // Warning, not neutral: a private profile is one client's
            // negotiated terms, and mistaking it for a standard price list is
            // the expensive misread on this screen.
            <Pill tone="warning">{t("cell.privateProfile")}</Pill>
          ),
      },
      {
        key: "fees",
        label: t("col.fees"),
        align: "end",
        render: (r) =>
          r.lineCount === 0 ? (
            // A profile that prices nothing bills nothing. It is a silent
            // failure — the profile exists, looks configured, and quietly
            // charges zero — so it is called out rather than shown as "0".
            <Pill tone="danger">{t("cell.noFees")}</Pill>
          ) : (
            <Num>{r.lineCount}</Num>
          ),
      },
    ],
    [t],
  );

  const filters: FilterDef[] = React.useMemo(
    () => [
      { key: "search", label: t("table.filters"), kind: "search", placeholder: "profile, country…" },
      {
        key: "countryId",
        label: t("col.country"),
        kind: "select",
        searchable: true,
        options: countries.map((c) => ({ value: String(c.id), label: c.name })),
      },
      {
        key: "operation",
        label: t("col.operation"),
        kind: "select",
        options: [
          { value: "dropshipping", label: t(OPERATION_LABEL.dropshipping) },
          { value: "services", label: `${t("orders.typeGroup.services")} (all)`, group: t("orders.typeGroup.services") },
          ...(["call_center", "logistic", "full_operation"] as const).map((o) => ({
            value: o,
            label: t(OPERATION_LABEL[o]),
            group: t("orders.typeGroup.services"),
          })),
        ],
      },
      { key: "public", label: t("col.visibility"), kind: "bool" },
    ],
    [t, countries],
  );

  return (
    <>
      <DataTable<ProfileFeeRow>
        title={t("page.profileFees")}
        columns={columns}
        filters={filters}
        rowKey={(r) => r.id}
        load={isAgency ? fetchAgencyProfileFees : fetchProfileFees}
        showDate={false}
        refreshKey={refreshKey}
        headerActions={[
          {
            key: "add",
            label: t("act.addProfileFee"),
            // `href`, not an onSelect that opens an overlay: the form is a page
            // now, so this is an ordinary link and middle-click works.
            href: "/profile-fees/create",
            variant: "primary",
            permission: "profile-fees.manage",
          },
        ]}
        rowActions={[
          {
            key: "view",
            label: "View",
            icon: <EyeIcon />,
            tone: "primary",
            hidden: () => !isAgency,
            onSelect: (r) => setViewing(r),
          },
          {
            key: "edit",
            label: t("act.edit"),
            icon: <EditIcon />,
            tone: "primary",
            onSelect: (r) => router.push(`/profile-fees/${r.id}/edit`),
            permission: "profile-fees.manage",
          },
          {
            key: "delete",
            label: t("act.delete"),
            icon: <TrashIcon />,
            tone: "danger",
            onSelect: (r) => setRemoving(r),
            permission: "profile-fees.manage",
          },
        ]}
      />

      <AgencyProfileView row={viewing} onClose={() => setViewing(null)} />

      <DeleteProfileDialog
        row={removing}
        onClose={() => setRemoving(null)}
        onDone={() => {
          setRemoving(null);
          setRefreshKey((k) => k + 1);
        }}
      />
    </>
  );
}

/**
 * 128 — the agency's read-only view of one of ITS profiles: the four flags as
 * plain Yes/No, then only the services that actually charge (amount > 0),
 * grouped, in the country's currency.
 */
function AgencyProfileView({ row, onClose }: { row: ProfileFeeRow | null; onClose: () => void }) {
  const yn = (b: boolean): string => (b ? "Yes" : "No");
  const groups: Array<["call_center" | "logistic", string]> = [
    ["call_center", "Call center"],
    ["logistic", "Logistic"],
  ];
  return (
    <Modal
      open={row !== null}
      onClose={onClose}
      size="md"
      title={row?.name ?? "Profile"}
      description={row ? `${row.countryName} · ${row.currencyCode}` : undefined}
      footer={
        <Button size="sm" variant="outline" onClick={onClose}>
          Close
        </Button>
      }
    >
      {row && (
        <div className="flex flex-col gap-4 text-sm">
          <dl className="grid grid-cols-2 gap-x-6 gap-y-2">
            {([
              ["Payment", row.payment],
              ["Deduct product cost", row.deductCost],
              ["Inventory", row.inventory],
              ["Public", row.public],
            ] as const).map(([k, v]) => (
              <div key={k} className="flex items-center justify-between">
                <dt className="text-[var(--text-muted)]">{k}</dt>
                <dd className="font-medium">{yn(v)}</dd>
              </div>
            ))}
          </dl>
          {groups.map(([g, title]) => {
            const lines = row.lines.filter((l) => l.group === g);
            if (lines.length === 0) return null;
            return (
              <div key={g}>
                <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">{title}</div>
                <ul className="divide-y divide-[var(--border)] rounded-[var(--radius-md)] border border-[var(--border)]">
                  {lines.map((l) => (
                    <li key={l.key} className="flex items-center justify-between px-3 py-2">
                      <span>{l.label}</span>
                      <span className="font-medium tabular-nums">
                        {l.amount} {row.currencyCode}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
          {row.lines.length === 0 && (
            <p className="text-[var(--text-muted)]">No service is charged on this profile.</p>
          )}
        </div>
      )}
    </Modal>
  );
}

/**
 * Delete confirmation.
 *
 * NOT the shared ArchiveDialog, which every other section uses: that one calls
 * the soft-delete mutation and promises the row can be restored from Archive.
 * Fee profiles have no tombstone (013) — this delete is real, and a dialog that
 * implies otherwise is a lie the user only discovers when they go looking for
 * the row. So it says what is actually lost, in the row's own numbers.
 */
function DeleteProfileDialog({
  row,
  onClose,
  onDone,
}: {
  row: ProfileFeeRow | null;
  onClose: () => void;
  onDone: () => void;
}) {
  const { t } = useI18n();
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => {
    if (row) setBusy(false);
  }, [row]);

  const confirm = async (): Promise<void> => {
    if (!row) return;
    setBusy(true);
    try {
      await deleteProfileFee(row.id);
      notify.success(`${row.name} deleted`);
      onDone();
    } catch (e) {
      // The dialog stays open holding the context; the reason goes to a toast,
      // like every other failed mutation.
      const { message, reference } = friendlyMessage(e);
      notify.error(message, { reference: reference ?? undefined });
      setBusy(false);
    }
  };

  return (
    <Modal
      open={row !== null}
      onClose={onClose}
      busy={busy}
      tone="danger"
      size="sm"
      title={t("act.delete")}
      description={row?.name}
      footer={
        <>
          <Button size="sm" variant="outline" onClick={onClose} disabled={busy}>
            {t("common.cancel")}
          </Button>
          <Button size="sm" variant="danger" onClick={() => void confirm()} disabled={busy}>
            {busy && <Spinner />}
            {t("act.delete")}
          </Button>
        </>
      }
    >
      <p className="text-sm text-[var(--text-body)]">
        {row?.lineCount
          ? `Its ${row.lineCount} priced fees go with it. This cannot be undone — fee profiles are not archived.`
          : "This cannot be undone — fee profiles are not archived."}
      </p>
    </Modal>
  );
}
