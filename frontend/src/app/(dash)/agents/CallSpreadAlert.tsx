"use client";

import * as React from "react";
import Link from "next/link";
import { Modal } from "@/components/ui/Modal";
import { StatusPill } from "@/components/table/cells";
import { Icon } from "@/components/shell/icons";
import { fetchAgentDayOrders, hasDateWindow } from "@/lib/api/agents-team";
import { useI18n } from "@/lib/i18n";

/**
 * "!" beside an agent holding open orders they have not phoned today, or in the
 * page's date filter (`query`) when one is set. The pop-up shows what they did
 * work (green) against what is waiting (yellow);
 * either number lists its orders. `cold` is the same for Cold Orders, opened by
 * a phone icon instead of the "!".
 */
export function CallSpreadAlert({
  agentId,
  worked = 0,
  waiting = 0,
  name,
  query,
  cold = false,
}: {
  agentId: string;
  worked?: number;
  waiting?: number;
  name: string;
  query: URLSearchParams;
  cold?: boolean;
}) {
  const { t } = useI18n();
  const [open, setOpen] = React.useState(false);
  const [shown, setShown] = React.useState<boolean | null>(null);
  const [orders, setOrders] = React.useState<Array<{ id: string; status: string }> | null>(null);
  const [failed, setFailed] = React.useState(false);
  // A slow answer for the other number must not overwrite this one.
  const wanted = React.useRef<boolean | null>(null);
  if (waiting === 0) return null;
  const dated = hasDateWindow(query);
  const title = t(dated ? "calls.datedTitle" : cold ? "calls.coldAlertTitle" : "calls.alertTitle");
  const basis = t(dated ? "calls.datedBasis" : cold ? "calls.coldAlertBasis" : "calls.alertBasis");
  const label = (done: boolean) =>
    dated
      ? t(done ? "calls.datedWorked" : "calls.datedWaiting")
      : t(done ? "calls.worked" : "calls.waiting");

  const show = (done: boolean) => {
    wanted.current = done;
    setShown(done);
    setOrders(null);
    setFailed(false);
    fetchAgentDayOrders(agentId, done, cold, query)
      .then((rows) => {
        if (wanted.current === done) setOrders(rows);
      })
      .catch(() => {
        if (wanted.current === done) setFailed(true);
      });
  };

  const count = (done: boolean, n: number) => (
    <button
      type="button"
      disabled={n === 0}
      onClick={() => show(done)}
      aria-expanded={shown === done}
      className={`flex flex-1 flex-col items-center rounded-lg px-3 py-3 enabled:cursor-pointer ${
        done ? "bg-success/10 text-success" : "bg-warning/10 text-warning"
      }${shown === done ? " ring-2 ring-current" : ""}`}
    >
      <span className="text-2xl font-bold tabular-nums">{n}</span>
      <span className="text-xs font-semibold">{label(done)}</span>
    </button>
  );

  return (
    <>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setOpen(true);
        }}
        title={title}
        aria-label={title}
        className="inline-flex shrink-0 cursor-pointer text-danger"
      >
        {cold ? (
          // The Cold Orders sidebar icon.
          <Icon name="leads" size={17} />
        ) : (
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden>
            <circle cx="12" cy="12" r="10" />
            <path d="M12 7v6M12 16.5v.01" />
          </svg>
        )}
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title={name} description={basis}>
        <div className="flex gap-3">
          {count(true, worked)}
          {count(false, waiting)}
        </div>
        {shown !== null && (
          <div className="mt-3">
            {failed && <p className="text-sm text-danger">{t("table.loadFailed")}</p>}
            {!failed && !orders && <p className="text-sm text-[var(--text-muted)]">…</p>}
            <ul className="flex max-h-64 flex-col gap-1 overflow-y-auto">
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
