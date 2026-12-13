"use client";

import * as React from "react";
import Link from "next/link";
import { StatusPill } from "@/components/table/cells";
import { fetchAgentUncalledOrders } from "@/lib/api/agents-team";
import { Modal } from "@/components/ui/Modal";
import type { MerchantStats } from "@/lib/api/admin";
import { useI18n } from "@/lib/i18n";

/** The order types an agent's calls should all reach in a day. */
const TYPES = [
  ["call_center", "calls.type.callCenter"],
  ["full_operation", "calls.type.fullOperation"],
  ["drop_shipping", "calls.type.dropShipping"],
] as const;

/**
 * The daily task is at least one call today in each of the order types above.
 * "!" only when it is not done (no calls at all included); it opens the per-type
 * counts. Done, or figures unknown (`today` absent): nothing shows.
 */
export function CallSpreadAlert({
  agentId,
  today,
  uncalled,
  name,
}: {
  agentId: string;
  today?: MerchantStats["today"];
  uncalled?: MerchantStats["uncalled"];
  name: string;
}) {
  const { t } = useI18n();
  const [open, setOpen] = React.useState(false);
  // The type whose never-called orders are listed, and those orders.
  const [shown, setShown] = React.useState<string | null>(null);
  const [orders, setOrders] = React.useState<Array<{ id: string; status: string }> | null>(null);
  const [failed, setFailed] = React.useState(false);
  const show = (type: string) => {
    setShown(type);
    setOrders(null);
    setFailed(false);
    fetchAgentUncalledOrders(agentId, type)
      .then(setOrders)
      .catch(() => setFailed(true));
  };
  const byType = new Map((today ?? []).map((r) => [r.type, r]));
  if (!today || TYPES.every(([type]) => byType.has(type))) return null;

  return (
    <>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setOpen(true);
        }}
        title={t("calls.alertTitle")}
        aria-label={t("calls.alertTitle")}
        className="inline-flex shrink-0 cursor-pointer text-danger"
      >
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden>
          <circle cx="12" cy="12" r="10" />
          <path d="M12 7v6M12 16.5v.01" />
        </svg>
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title={name} description={t("calls.alertBasis")}>
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-[var(--border)] text-xs text-[var(--text-muted)]">
              <th className="py-2 text-start font-semibold">{t("calls.type")}</th>
              <th className="py-2 text-end font-semibold">{t("cell.orders")}</th>
              <th className="py-2 text-end font-semibold">{t("cell.calls")}</th>
            </tr>
          </thead>
          <tbody>
            {TYPES.map(([type, label]) => {
              const r = byType.get(type);
              const idle = uncalled?.find((u) => u.type === type)?.orders ?? 0;
              return (
                <tr key={type} className={`border-b border-[var(--border)] last:border-0${r ? "" : " text-danger"}`}>
                  <td className="py-2">{t(label)}</td>
                  <td className="py-2 text-end tabular-nums">
                    <span className="inline-flex items-center justify-end gap-2">
                      {r?.orders ?? 0}
                      {idle > 0 && (
                        <button
                          type="button"
                          onClick={() => show(type)}
                          aria-expanded={shown === type}
                          title={t("calls.uncalledHint")}
                          className="min-w-8 cursor-pointer rounded-full bg-warning/10 px-2 py-0.5 text-xs font-semibold text-warning hover:bg-warning/20"
                        >
                          {idle}
                        </button>
                      )}
                    </span>
                  </td>
                  <td className="py-2 text-end tabular-nums">{r?.calls ?? 0}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {shown && (
          <div className="mt-3">
            <p className="mb-2 text-xs font-semibold text-warning">
              {t("calls.uncalledHint")} · {t(TYPES.find(([type]) => type === shown)![1])}
            </p>
            {failed && <p className="text-sm text-danger">{t("table.loadFailed")}</p>}
            {!failed && !orders && <p className="text-sm text-[var(--text-muted)]">…</p>}
            <ul className="flex max-h-56 flex-col gap-1 overflow-y-auto">
              {orders?.map((o) => (
                <li key={o.id} className="flex items-center justify-between gap-3">
                  <Link href={`/orders/${o.id}`} target="_blank" className="font-mono text-sm hover:underline">
                    #{o.id}
                  </Link>
                  <StatusPill status={o.status} />
                </li>
              ))}
            </ul>
          </div>
        )}
      </Modal>
    </>
  );
}
