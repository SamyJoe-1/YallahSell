"use client";

import * as React from "react";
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
export function CallSpreadAlert({ today, name }: { today?: MerchantStats["today"]; name: string }) {
  const { t } = useI18n();
  const [open, setOpen] = React.useState(false);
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
              return (
                <tr key={type} className={`border-b border-[var(--border)] last:border-0${r ? "" : " text-danger"}`}>
                  <td className="py-2">{t(label)}</td>
                  <td className="py-2 text-end tabular-nums">{r?.orders ?? 0}</td>
                  <td className="py-2 text-end tabular-nums">{r?.calls ?? 0}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Modal>
    </>
  );
}
