"use client";

import * as React from "react";
import Link from "next/link";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { Avatar } from "@/components/profile/Avatar";
import { DateCell, TwoLine } from "@/components/table/cells";
import { CountryFlag } from "@/lib/flag";
import { fetchMerchantStats, fetchUsers, type AdminUserRow } from "@/lib/api/admin";
import { MerchantStatusCell, type MerchantRow } from "./merchant-cells";
import { useI18n } from "@/lib/i18n";

const PER_PAGE = 50;

/**
 * The merchants one account manager looks after, as horizontal cards. Uses the
 * users list itself, so PII redaction and caching are the list's.
 */
export function ManagedMerchantsModal({
  manager,
  roleKeys,
  onClose,
}: {
  manager: AdminUserRow | null;
  roleKeys: string[];
  onClose: () => void;
}) {
  const { t } = useI18n();
  const [rows, setRows] = React.useState<MerchantRow[]>([]);
  const [total, setTotal] = React.useState(0);
  const [page, setPage] = React.useState(1);
  // The parent keys this component by manager, so state starts fresh for each.
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const managerId = manager?.id;

  React.useEffect(() => {
    if (!managerId) return;
    let alive = true;
    const q = new URLSearchParams({ accountManagerId: managerId, page: String(page), perPage: String(PER_PAGE) });
    for (const k of roleKeys) q.append("roleKeys", k);
    fetchUsers(q)
      .then(async (res) => {
        // Same status rule as the Merchants page, which needs their 48h orders.
        const stats = await fetchMerchantStats(res.rows.map((r) => r.id)).catch(() => []);
        const byId = new Map(stats.map((x) => [x.merchantId, x]));
        return { ...res, rows: res.rows.map((r): MerchantRow => ({ ...r, stats: byId.get(r.id) })) };
      })
      .then((res) => {
        if (!alive) return;
        setRows((prev) => (page === 1 ? res.rows : [...prev, ...res.rows]));
        setTotal(res.pageInfo.total);
      })
      .catch((e: unknown) => {
        if (alive) setError(e instanceof Error ? e.message : t("table.loadFailed"));
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [managerId, page, roleKeys, t]);

  const name = (u: AdminUserRow): string =>
    u.firstName ? `${u.firstName} ${u.lastName ?? ""}`.trim() : u.username;

  return (
    <Modal
      open={!!manager}
      onClose={onClose}
      size="xl"
      title={manager ? t("users.managedTitle", { name: name(manager) }) : ""}
      loading={loading && rows.length === 0}
    >
      {error && <p className="text-sm text-danger">{error}</p>}
      {/* One grid for all cards: columns line up and each is as wide as its
          longest value, so no name or email is cut off. */}
      <ul className="flex max-h-[60vh] flex-col gap-2 overflow-auto sm:grid sm:grid-cols-[repeat(4,minmax(max-content,auto))] sm:content-start sm:gap-x-4">
        {rows.map((u) => (
          <li
            key={u.id}
            className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border border-[var(--border)] px-3 py-2.5 sm:col-span-4 sm:grid sm:grid-cols-subgrid"
          >
            {/* The table's User cell, so it looks the same as on Merchants. */}
            <span className="flex min-w-0 flex-1 items-center gap-2">
              <Avatar src={u.avatar} firstName={u.firstName} lastName={u.lastName} username={u.username} size={28} />
              <TwoLine
                primary={
                  <Link href={`/users/${u.id}`} className="hover:text-[var(--color-primary)] hover:underline">
                    {name(u)}
                  </Link>
                }
                secondary={`#${u.id} @${u.username}`}
              />
            </span>
            <span className="flex min-w-0 items-center gap-2">
              {/* Flag beside the contact, as in the table's Contact column. */}
              <CountryFlag code={u.countryCode} className="shrink-0 rounded-[2px] ring-1 ring-black/10 dark:ring-white/15" size={18} />
              <span className="flex min-w-0 flex-col text-xs leading-tight">
                {u.email && <span className="truncate">{u.email}</span>}
                {u.phone && (
                  <span dir="ltr" className="text-start text-[var(--text-muted)]">
                    {u.phone}
                  </span>
                )}
              </span>
            </span>
            <span className="justify-self-start">
              <MerchantStatusCell row={u} t={t} />
            </span>
            <DateCell iso={u.createdAt} />
          </li>
        ))}
      </ul>
      {!loading && !error && rows.length === 0 && (
        <p className="py-4 text-center text-sm text-[var(--text-muted)]">{t("users.managedNone")}</p>
      )}
      {rows.length < total && (
        <div className="mt-3 text-center">
          <Button size="sm" variant="outline" disabled={loading} onClick={() => {
            setLoading(true);
            setPage((p) => p + 1);
          }}>
            {t("users.managedMore", { n: total - rows.length })}
          </Button>
        </div>
      )}
    </Modal>
  );
}
