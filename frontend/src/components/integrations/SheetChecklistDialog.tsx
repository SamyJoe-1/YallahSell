"use client";

import * as React from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { Pill } from "@/components/table/cells";
import { notify } from "@/lib/notify";
import { friendlyMessage } from "@/lib/useResource";
import {
  retryIntegrationSheetRows,
  type TestResult,
} from "@/lib/api/integrations";

/**
 * The Google Sheet Test checklist (054).
 *
 * A sheet has many ways to be "not working" — expired credentials, the account
 * lost access, the tab was renamed, a mapped column vanished, one row has a bad
 * amount. A single red toast could never say WHICH. This dialog shows every
 * link in the chain the 30-minute sync depends on, each with its own verdict and,
 * on failure, the exact thing to fix. A connection is only polled while every
 * CRITICAL row is green — that is the "verified" badge.
 */
const STATUS_TONE: Record<string, "success" | "danger" | "warning"> = {
  pass: "success",
  fail: "danger",
  warn: "warning",
};
const STATUS_MARK: Record<string, string> = {
  pass: "✓",
  fail: "✕",
  warn: "!",
};

export function SheetChecklistDialog({
  result,
  name,
  connectionId,
  open,
  onClose,
  onRetest,
}: {
  result: TestResult | null;
  name: string;
  connectionId: string | null;
  open: boolean;
  onClose: () => void;
  onRetest: () => void;
}) {
  const [retrying, setRetrying] = React.useState(false);
  const checks = result?.checks ?? [];
  const verified = result?.verified ?? false;

  const runRetry = React.useCallback(async () => {
    if (!connectionId) return;
    setRetrying(true);
    try {
      const r = await retryIntegrationSheetRows(connectionId);
      if (r.cleared > 0) notify.success(r.message);
      else notify.info(r.message);
    } catch (e) {
      notify.error(friendlyMessage(e).message);
    } finally {
      setRetrying(false);
    }
  }, [connectionId]);

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      title="Sheet check"
      description={name ? `${name}` : undefined}
      footer={
        <div className="flex flex-wrap justify-between gap-2">
          <div className="flex gap-2">
            <Button variant="outline" onClick={onRetest}>
              Re-test
            </Button>
            <Button
              variant="outline"
              onClick={() => void runRetry()}
              loading={retrying}
            >
              Retry failed rows
            </Button>
          </div>
          <Button variant="outline" onClick={onClose}>
            Close
          </Button>
        </div>
      }
    >
      {!result ? (
        <p className="py-6 text-center text-sm text-[var(--text-body)]">
          Running the checks…
        </p>
      ) : (
        <div className="flex flex-col gap-3">
          <div
            className={`rounded-lg border px-3 py-2 text-sm ${
              verified
                ? "border-success/40 bg-success/10 text-success"
                : "border-danger/40 bg-danger/10 text-danger"
            }`}
          >
            {verified ? (
              <>
                <b>Verified.</b> The 30-minute sync is active
                {result.writerMode
                  ? `, writing back with the ${
                      result.writerMode === "service"
                        ? "platform service account"
                        : "linked Google account"
                    }`
                  : ""}
                .
              </>
            ) : (
              <>
                <b>Not verified — the 30-minute sync is paused.</b> Fix the red rows
                below and re-test.
              </>
            )}
          </div>

          <ul className="flex flex-col gap-2">
            {checks.map((c) => (
              <li
                key={c.id}
                className="rounded-lg border border-[var(--border)] px-3 py-2"
              >
                <div className="flex items-center gap-2">
                  <span
                    aria-hidden="true"
                    className={`grid h-5 w-5 place-items-center rounded-full text-[11px] font-bold text-white ${
                      c.status === "pass"
                        ? "bg-success"
                        : c.status === "fail"
                          ? "bg-danger"
                          : "bg-warning"
                    }`}
                  >
                    {STATUS_MARK[c.status] ?? "?"}
                  </span>
                  <span className="font-medium">{c.label}</span>
                  {!c.critical && (
                    <span className="ml-auto">
                      <Pill tone="neutral">optional</Pill>
                    </span>
                  )}
                  {c.critical && c.status !== "pass" && (
                    <span className="ml-auto">
                      <Pill tone={STATUS_TONE[c.status]}>
                        {c.status === "fail" ? "blocks sync" : c.status}
                      </Pill>
                    </span>
                  )}
                </div>
                <p className="mt-1 pl-7 text-xs text-[var(--text-body)]">
                  {c.detail}
                </p>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Modal>
  );
}
