"use client";

import * as React from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { Num } from "@/components/table/cells";
import { trimRate } from "./rateFormat";
import {
  fetchExchangeRateHistory,
  type ExchangeRateHistoryRow,
} from "@/lib/api/admin";

/**
 * Every CHANGE to an exchange rate, newest first — for one country (row
 * History button) or all of them (page History button).
 *
 * Only changes are listed: a sync that finds the same rate writes no row, so
 * "nothing touched today" shows as nothing, which is the point.
 *
 * Opens first, loads inside (Modal contract): `open` alone decides visibility.
 */

const SOURCE_LABEL: Record<string, string> = {
  manual: "Edited by hand",
  auto: "Auto sync",
  sync: "Sync button",
};

function when(iso: string): { day: string; time: string } {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return { day: "—", time: "" };
  return {
    day: d.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" }),
    time: d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" }),
  };
}

/** Signed percent move, 2dp. Zero old rate has no meaningful percentage. */
function pct(oldRate: string, newRate: string): string | null {
  const o = Number(oldRate);
  const n = Number(newRate);
  if (!Number.isFinite(o) || !Number.isFinite(n) || o === 0) return null;
  const p = ((n - o) / o) * 100;
  return `${p > 0 ? "+" : ""}${p.toFixed(2)}%`;
}

export function ExchangeRateHistoryDialog({
  open,
  countryId,
  title,
  onClose,
}: {
  open: boolean;
  /** Omit for every country. */
  countryId?: number;
  title: string;
  onClose: () => void;
}) {
  const [rows, setRows] = React.useState<ExchangeRateHistoryRow[] | null>(null);
  const [failed, setFailed] = React.useState(false);

  React.useEffect(() => {
    if (!open) return;
    let live = true;
    setRows(null);
    setFailed(false);
    fetchExchangeRateHistory(countryId)
      .then((r) => live && setRows(r))
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [open, countryId]);

  // Group by calendar day so "yesterday it was X, now it is Y" reads at a glance.
  const groups = React.useMemo(() => {
    const map = new Map<string, ExchangeRateHistoryRow[]>();
    for (const r of rows ?? []) {
      const day = when(r.changedAt).day;
      const list = map.get(day);
      if (list) list.push(r);
      else map.set(day, [r]);
    }
    return [...map.entries()];
  }, [rows]);

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      title={title}
      description="Exchange rate history"
      loading={rows === null && !failed}
      footer={
        <Button size="sm" variant="outline" onClick={onClose}>
          Close
        </Button>
      }
    >
      {failed ? (
        <p className="text-sm text-[var(--danger)]">Could not load the history. Try again.</p>
      ) : rows && rows.length === 0 ? (
        <p className="py-6 text-center text-sm text-[var(--text-muted)]">
          No rate has changed yet.
        </p>
      ) : (
        <div className="space-y-5">
          {groups.map(([day, items]) => (
            <section key={day}>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                {day}
              </h3>
              <ul className="divide-y divide-[var(--border)] rounded-lg border border-[var(--border)]">
                {items.map((r) => {
                  const move = pct(r.oldRate, r.newRate);
                  const up = Number(r.newRate) > Number(r.oldRate);
                  return (
                    <li
                      key={r.id}
                      className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-3 py-2"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-medium">
                          {countryId === undefined ? `${r.countryName} · ` : ""}
                          {r.currencyCode}
                        </div>
                        <div className="text-xs text-[var(--text-muted)]">
                          {when(r.changedAt).time} ·{" "}
                          {SOURCE_LABEL[r.source] ?? r.source}
                          {r.changedByName ? ` · ${r.changedByName}` : ""}
                          {r.provider ? ` · ${r.provider}` : ""}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <Num>{trimRate(r.oldRate)}</Num>
                        <span aria-hidden="true">→</span>
                        <Num>
                          <strong>{trimRate(r.newRate)}</strong>
                        </Num>
                        {move && (
                          <span
                            className={
                              "text-xs font-semibold " +
                              (up ? "text-[var(--success)]" : "text-[var(--danger)]")
                            }
                          >
                            {move}
                          </span>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      )}
    </Modal>
  );
}
