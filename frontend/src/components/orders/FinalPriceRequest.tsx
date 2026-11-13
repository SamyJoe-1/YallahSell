"use client";

import * as React from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { Pill, type Tone } from "@/components/table/cells";
import { useI18n } from "@/lib/i18n";
import { notify } from "@/lib/notify";
import {
  decideFinalPriceRequest,
  fetchFinalPriceRequest,
  formatMoney,
  type FinalPriceRequest,
} from "@/lib/api/orders";

const TONE: Record<FinalPriceRequest["status"], Tone> = {
  pending: "warning",
  approved: "success",
  rejected: "danger",
};

function StatusPill({ status }: { status: FinalPriceRequest["status"] }) {
  const { t } = useI18n();
  return <Pill tone={TONE[status]}>{t(`orders.finalRequest.status.${status}`)}</Pill>;
}

/** Approve / Reject (+ optional reason). Shared by the page bar and the queue dialog. */
function DecisionButtons({
  request,
  onDone,
}: {
  request: FinalPriceRequest;
  onDone: () => Promise<void> | void;
}) {
  const { t } = useI18n();
  const [busy, setBusy] = React.useState<"approve" | "reject" | null>(null);
  const [rejecting, setRejecting] = React.useState(false);
  const [reason, setReason] = React.useState("");

  const run = async (approve: boolean): Promise<void> => {
    setBusy(approve ? "approve" : "reject");
    try {
      await decideFinalPriceRequest(request.id, approve, approve ? undefined : reason);
      notify.success(
        approve ? t("orders.finalRequest.approved") : t("orders.finalRequest.rejected"),
      );
      setRejecting(false);
      await onDone();
    } catch (e) {
      notify.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  // Inline, NOT a nested <Modal>: a second modal portals outside the first, so
  // opening it counted as an outside click and closed the parent dialog.
  if (rejecting) {
    return (
      <div className="flex w-full flex-col gap-2">
        <textarea
          data-autofocus
          value={reason}
          maxLength={500}
          rows={2}
          onChange={(e) => setReason(e.target.value)}
          placeholder={t("orders.finalRequest.reasonPlaceholder")}
          className="w-full rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--text)]"
        />
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setRejecting(false)} disabled={busy !== null}>
            {t("common.cancel")}
          </Button>
          <Button onClick={() => void run(false)} loading={busy === "reject"}>
            {t("orders.finalRequest.reject")}
          </Button>
        </div>
      </div>
    );
  }

  const small =
    "inline-flex h-6 items-center rounded-full px-2.5 text-[11px] font-semibold text-white transition hover:brightness-110 disabled:opacity-50";
  return (
    <span className="inline-flex items-center gap-1.5">
      <button
        type="button"
        onClick={() => void run(true)}
        disabled={busy !== null}
        className={`${small} bg-success`}
      >
        {t("orders.finalRequest.approve")}
      </button>
      <button
        type="button"
        onClick={() => setRejecting(true)}
        disabled={busy !== null}
        className={`${small} bg-danger`}
      >
        {t("orders.finalRequest.reject")}
      </button>
    </span>
  );
}

function PriceChange({ r, cur, bare = false }: { r: FinalPriceRequest; cur: string; bare?: boolean }) {
  const { t } = useI18n();
  return (
    <span className="whitespace-nowrap text-sm">
      {!bare && <span className="text-[var(--text-muted)]">{t("orders.tile.final")} </span>}
      <span className="text-[var(--text-muted)]">{t("orders.finalRequest.from")} </span>
      <b className="tabular-nums">{formatMoney(r.oldTotal, cur)}</b>
      <span className="text-[var(--text-muted)]"> {t("orders.finalRequest.to")} </span>
      <b className="tabular-nums text-amber-700 dark:text-amber-300">
        {formatMoney(r.newTotal, cur)}
      </b>
    </span>
  );
}

/**
 * The review bar at the top of the order PAGE's Totals card (not the pop-up).
 *
 * LAYOUT CONTRACT — one flex-wrap row of three NON-BREAKING groups:
 *   [ #id name  / date ]  [ Final price from A to B / status ]  [ buttons ]
 * The groups wrap as whole units when space runs out, so a sentence is never
 * split mid-way. `name` truncates (never wraps) and the date sits under it.
 *
 * Renders nothing when the order has no request. `version` bumps after every
 * save so the bar refetches.
 */
export function FinalPriceRequestBar({
  orderId,
  currency,
  canDecide,
  version,
  onChanged,
}: {
  orderId: string;
  currency: string;
  canDecide: boolean;
  version: number;
  onChanged: () => Promise<void> | void;
}) {
  const { t, locale } = useI18n();
  const [req, setReq] = React.useState<FinalPriceRequest | null>(null);

  React.useEffect(() => {
    let cancelled = false;
    fetchFinalPriceRequest({ orderId })
      .then((r) => !cancelled && setReq(r))
      .catch(() => !cancelled && setReq(null));
    return () => {
      cancelled = true;
    };
  }, [orderId, version]);

  if (!req) return null;
  const when = new Date(req.createdAt).toLocaleString(locale === "ar" ? "ar-EG" : "en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
  });

  return (
    <div className="mb-3 flex flex-wrap items-center gap-x-5 gap-y-2 rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-2">
      <div className="flex min-w-0 max-w-full flex-col">
        <span className="max-w-[28ch] truncate text-sm font-semibold" title={`#${req.requestedById} ${req.requestedByName ?? ""}`}>
          #{req.requestedById} {req.requestedByName ?? "—"}
        </span>
        <span className="text-[11px] text-[var(--text-muted)]">{when}</span>
      </div>
      <div className="ms-auto flex flex-wrap items-center justify-end gap-x-5 gap-y-2">
      <div className="flex flex-col items-start gap-1">
        <PriceChange r={req} cur={currency} />
        <span className="flex flex-wrap items-center gap-2">
          <StatusPill status={req.status} />
          {req.status === "rejected" && req.rejectReason && (
            <span className="text-xs text-[var(--text-body)]">{req.rejectReason}</span>
          )}
          {req.status === "pending" && canDecide && (
            <DecisionButtons request={req} onDone={onChanged} />
          )}
        </span>
      </div>
      </div>
    </div>
  );
}

/** Queue pop-up opened from the pen icon on a row with a pending request. */
export function FinalPriceDecisionDialog({
  requestId,
  currency,
  canDecide,
  onClose,
  onDone,
}: {
  requestId: string;
  currency: string;
  canDecide: boolean;
  onClose: () => void;
  onDone: () => Promise<void> | void;
}) {
  const { t, locale } = useI18n();
  const [req, setReq] = React.useState<FinalPriceRequest | null>(null);
  const [loading, setLoading] = React.useState(true);

  React.useEffect(() => {
    let cancelled = false;
    fetchFinalPriceRequest({ requestId })
      .then((r) => !cancelled && setReq(r))
      .catch((e: Error) => !cancelled && notify.error(e.message))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [requestId]);

  const done = async (): Promise<void> => {
    await onDone();
    onClose();
  };

  return (
    <Modal
      open
      onClose={onClose}
      loading={loading}
      size="sm"
      title={t("orders.finalRequest.title")}
      footer={
        req && req.status === "pending" && canDecide ? (
          <div className="flex justify-end">
            <DecisionButtons request={req} onDone={done} />
          </div>
        ) : undefined
      }
    >
      {req ? (
        <dl className="space-y-2 text-sm">
          <Row k={t("orders.finalRequest.price")}>
            <PriceChange r={req} cur={currency} bare />
          </Row>
          <Row k={t("orders.finalRequest.by")}>
            #{req.requestedById} {req.requestedByName ?? "—"}
          </Row>
          <Row k={t("orders.finalRequest.date")}>
            {new Date(req.createdAt).toLocaleString(locale === "ar" ? "ar-EG" : "en-GB")}
          </Row>
          <Row k={t("orders.finalRequest.statusLabel")}>
            <StatusPill status={req.status} />
          </Row>
          {req.rejectReason && <Row k={t("orders.finalRequest.reason")}>{req.rejectReason}</Row>}
        </dl>
      ) : (
        !loading && <p className="text-sm">{t("orders.finalRequest.gone")}</p>
      )}
    </Modal>
  );
}

function Row({ k, children }: { k: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <dt className="text-[var(--text-muted)]">{k}</dt>
      <dd className="text-end">{children}</dd>
    </div>
  );
}
