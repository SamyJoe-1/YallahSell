"use client";

import * as React from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { Pill } from "@/components/table/cells";
import { notify } from "@/lib/notify";
import { friendlyMessage } from "@/lib/useResource";
import { useAppRouter } from "@/components/navigation/NavigationLoader";
import { INTAKE_STATUS_TONE } from "@/lib/api/intake";
import {
  fetchIntegrationIntakeLog,
  type IntakeLogRow,
} from "@/lib/api/integrations";

/**
 * The per-connection intake log (053) — the merchant-facing slice of the
 * "secret" admin queue (047).
 *
 * A merchant could never see WHY his orders were not arriving; that lived on a
 * staff-only page. This is the same rows, scoped hard to ONE connection he
 * owns, read-only: every inbound delivery this connection produced, its status,
 * and the exact error when one failed. Opened from a row action on the
 * Integrations table.
 */
function shortIso(iso: string): string {
  if (!iso) return "—";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString();
}

export function IntakeLogDialog({
  integrationId,
  name,
  open,
  onClose,
}: {
  integrationId: string | null;
  name: string;
  open: boolean;
  onClose: () => void;
}) {
  const router = useAppRouter();
  const [rows, setRows] = React.useState<IntakeLogRow[] | null>(null);
  const [loading, setLoading] = React.useState(false);

  const load = React.useCallback((id: string, reset = false) => {
    if (reset) setRows(null);
    setLoading(true);
    fetchIntegrationIntakeLog(id, 50)
      .then(setRows)
      .catch((e) => notify.error(friendlyMessage(e).message))
      .finally(() => setLoading(false));
  }, []);

  React.useEffect(() => {
    if (!open || !integrationId) return;
    load(integrationId, true);
  }, [open, integrationId, load]);

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      title="Intake log"
      description={name ? `${name} — recent inbound orders` : undefined}
      footer={
        <div className="flex justify-between gap-2">
          <Button
            variant="outline"
            onClick={() => integrationId && load(integrationId)}
            loading={loading}
          >
            Refresh
          </Button>
          <Button variant="outline" onClick={onClose}>
            Close
          </Button>
        </div>
      }
    >
      {rows === null ? (
        <p className="py-6 text-center text-sm text-[var(--text-body)]">
          Loading…
        </p>
      ) : rows.length === 0 ? (
        <div className="py-6 text-center text-sm text-[var(--text-body)]">
          Nothing received through this connection yet. If you just added it, a
          Google Sheet syncs within 10 minutes — or hit <b>Fetch</b> on the row
          to pull now.
        </div>
      ) : (
        <ul className="flex flex-col gap-2">
          {rows.map((r) => (
            <li
              key={r.id}
              className="rounded-lg border border-[var(--border)] px-3 py-2"
            >
              <div className="flex flex-wrap items-center gap-2">
                <Pill tone={INTAKE_STATUS_TONE[r.status]}>{r.status}</Pill>
                <span className="text-xs text-[var(--text-body)]">
                  {shortIso(r.createdAt)}
                </span>
                <span className="text-xs text-[var(--text-body)]">
                  · try {r.attempts}/{r.maxAttempts}
                </span>
                {r.orderId ? (
                  <button
                    type="button"
                    className="ml-auto text-xs text-primary-600 underline dark:text-primary-300"
                    onClick={() => {
                      onClose();
                      router.push(
                        `/orders?search=${encodeURIComponent(String(r.orderId))}&open=1`,
                      );
                    }}
                  >
                    Order #{r.orderId}
                  </button>
                ) : null}
              </div>
              <div className="mt-1 font-mono text-[11px] text-[var(--text-body)] break-all">
                {r.eventId}
              </div>
              {r.lastError ? (
                <div className="mt-1 text-xs text-danger">{r.lastError}</div>
              ) : r.status === "done" ? (
                <div className="mt-1 text-xs text-[var(--text-body)]">
                  Imported as an order.
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </Modal>
  );
}
