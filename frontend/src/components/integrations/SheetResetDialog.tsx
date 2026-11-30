"use client";

import * as React from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Checkbox } from "@/components/ui/Checkbox";
import { notify } from "@/lib/notify";
import { friendlyMessage } from "@/lib/useResource";
import {
  fetchSheetResetInfo,
  resetIntegrationSheet,
  type SheetResetInfo,
} from "@/lib/api/integrations";

/**
 * Admin "Reset" for a Google Sheet connection (`integrations.reset`).
 *
 * Shows where the sync cursor is (the last row it read), where the sheet
 * actually ends and a few cells of the latest row read, and lets the admin set
 * the cursor by hand — the next sync then reads from the row AFTER it. Saving
 * the number it already has changes nothing.
 *
 * "Clean up" wipes every data row of the tab (header stays) so it is a fresh,
 * empty sheet. That makes any other starting row meaningless, so ticking it
 * locks the number to 1 (the header row → the next sync starts at row 2).
 */
export function SheetResetDialog({
  integrationId,
  name,
  open,
  onClose,
  onDone,
}: {
  integrationId: string | null;
  name: string;
  open: boolean;
  onClose: () => void;
  onDone: () => void;
}) {
  const [info, setInfo] = React.useState<SheetResetInfo | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [rowText, setRowText] = React.useState("");
  const [cleanup, setCleanup] = React.useState(false);

  React.useEffect(() => {
    if (!open || !integrationId) return;
    setInfo(null);
    setCleanup(false);
    setLoading(true);
    fetchSheetResetInfo(integrationId)
      .then((i) => {
        setInfo(i);
        setRowText(String(i.cursor));
      })
      .catch((e) => notify.error(friendlyMessage(e).message))
      .finally(() => setLoading(false));
  }, [open, integrationId]);

  const effectiveText = cleanup ? "1" : rowText;
  const parsed = /^\d+$/.test(effectiveText) ? Number(effectiveText) : NaN;
  const valid = Number.isInteger(parsed) && parsed >= 0 && parsed <= 10_000_000;

  const submit = async (): Promise<void> => {
    if (!integrationId || !valid) return;
    setSaving(true);
    try {
      const r = await resetIntegrationSheet(integrationId, parsed, cleanup);
      if (r.ok) {
        notify.success(r.message);
        onDone();
        onClose();
      } else {
        notify.error(r.message);
      }
    } catch (e) {
      notify.error(friendlyMessage(e).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="md"
      title="Reset sync position"
      description={name || undefined}
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button
            variant={cleanup ? "danger" : "primary"}
            onClick={() => void submit()}
            loading={saving}
            disabled={!info || !valid}
          >
            {cleanup ? "Clean up & reset" : "Reset"}
          </Button>
        </div>
      }
    >
      {loading || !info ? (
        <p className="py-6 text-center text-sm text-[var(--text-body)]">
          Loading…
        </p>
      ) : (
        <div className="flex flex-col gap-4">
          <dl className="grid grid-cols-2 gap-3 text-sm">
            <div className="rounded-lg border border-[var(--border)] px-3 py-2">
              <dt className="text-xs text-[var(--text-muted)]">
                Latest row read
              </dt>
              <dd className="text-lg font-semibold">
                {info.cursor > 0 ? info.cursor : "none yet"}
              </dd>
            </div>
            <div className="rounded-lg border border-[var(--border)] px-3 py-2">
              <dt className="text-xs text-[var(--text-muted)]">
                Sheet ends on row
              </dt>
              <dd className="text-lg font-semibold">
                {info.sheetLastRow === null
                  ? "—"
                  : `${info.sheetLastRow}${info.lastRowCapped ? "+" : ""}`}
              </dd>
            </div>
          </dl>

          {info.note ? (
            <p className="text-xs text-[var(--text-body)]">{info.note}</p>
          ) : null}

          {info.sample.length > 0 ? (
            <div className="rounded-lg border border-[var(--border)] px-3 py-2">
              <p className="mb-1 text-xs text-[var(--text-muted)]">
                Row {info.cursor}
              </p>
              <ul className="flex flex-col gap-0.5 text-xs">
                {info.sample.map((c) => (
                  <li key={c.header} className="flex gap-2">
                    <span className="shrink-0 text-[var(--text-muted)]">
                      {c.header}
                    </span>
                    <span className="min-w-0 break-words">{c.value}</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          <Input
            label="Set row number"
            inputMode="numeric"
            value={effectiveText}
            disabled={cleanup || saving}
            onChange={(e) => setRowText(e.target.value.replace(/\D/g, ""))}
            error={
              !cleanup && rowText !== "" && !valid
                ? "Enter a whole number from 0 to 10,000,000."
                : undefined
            }
            hint={
              valid
                ? `The next sync reads from row ${parsed + 1}.`
                : undefined
            }
          />

          <div>
            <Checkbox
              checked={cleanup}
              disabled={saving}
              onChange={(e) => setCleanup(e.target.checked)}
              label="Clean up — delete every row and keep only the header"
            />
            {cleanup ? (
              <p className="mt-1.5 text-xs text-danger">
                This erases all data rows in the sheet and cannot be undone. The
                sheet becomes empty and syncing restarts from the first row.
              </p>
            ) : null}
          </div>
        </div>
      )}
    </Modal>
  );
}
