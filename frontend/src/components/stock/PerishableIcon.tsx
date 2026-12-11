"use client";

import * as React from "react";
import { Hourglass } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import {
  fetchPerishableBatches,
  fetchPerishableStatus,
  statusTone,
  type PerishableBatch,
  type PerishableStatus,
  type PerishableTone,
} from "@/lib/api/perishable";

const TONE_CLASS: Record<PerishableTone, string> = {
  fine: "text-[var(--text-muted)]",
  soon: "text-amber-600 dark:text-amber-400",
  expired: "text-red-600 dark:text-red-400",
};

function fmt(iso: string, locale: string): string {
  return new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(iso));
}

/**
 * Hourglass beside a perishable product's title. The colour comes from
 * `status` (one `perishableStatus` call per page, made by the caller); the
 * batch list is fetched lazily when the popover opens (after a 150ms hover
 * intent) — never per row on list load.
 */
export function PerishableIcon({
  productId,
  status,
}: {
  productId: number;
  status?: Pick<PerishableStatus, "nextExpiryAt" | "lastExpiredAt"> | null;
}) {
  const { t, locale } = useI18n();
  const [open, setOpen] = React.useState(false);
  const [batches, setBatches] = React.useState<PerishableBatch[] | null>(null);
  const [failed, setFailed] = React.useState(false);
  const loading = React.useRef(false);
  const wrap = React.useRef<HTMLSpanElement | null>(null);
  const panelId = React.useId();

  const load = React.useCallback(() => {
    if (loading.current || batches) return;
    loading.current = true;
    setFailed(false);
    fetchPerishableBatches(productId)
      .then(setBatches)
      .catch(() => setFailed(true))
      .finally(() => {
        loading.current = false;
      });
  }, [productId, batches]);

  const show = (): void => {
    setOpen(true);
    load();
  };

  // Hover intent: a pointer passing over a list row must not fire a request.
  const hoverTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const cancelHover = (): void => {
    if (hoverTimer.current) clearTimeout(hoverTimer.current);
    hoverTimer.current = null;
  };
  React.useEffect(() => cancelHover, []);

  React.useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === "Escape") setOpen(false);
    };
    const onDown = (e: PointerEvent): void => {
      if (wrap.current && !wrap.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onDown);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onDown);
    };
  }, [open]);

  const tone: PerishableTone = statusTone(status);
  const openBatches = batches?.filter((b) => !b.closedAt) ?? [];
  const expired = batches?.filter((b) => b.closedAt) ?? [];

  return (
    <span
      ref={wrap}
      className="relative inline-flex align-middle"
      onMouseEnter={() => {
        cancelHover();
        hoverTimer.current = setTimeout(show, 150);
      }}
      onMouseLeave={() => {
        cancelHover();
        setOpen(false);
      }}
    >
      <button
        type="button"
        className={`inline-flex rounded p-0.5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--brand)] ${TONE_CLASS[tone]}`}
        aria-label={t("per.icon")}
        aria-expanded={open}
        aria-controls={panelId}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          cancelHover();
          if (open) setOpen(false);
          else show();
        }}
      >
        <Hourglass className="size-4" aria-hidden />
      </button>
      {open && (
        <span
          id={panelId}
          role="dialog"
          aria-label={t("per.icon")}
          className="absolute start-0 top-full z-50 block w-72 pt-1"
        >
          <span className="block rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] p-3 text-start text-xs font-normal text-[var(--text-body)] shadow-lg">
            {failed ? (
              <span className="text-danger">{t("per.loadError")}</span>
            ) : !batches ? (
              <span className="text-[var(--text-muted)]">{t("per.loading")}</span>
            ) : batches.length === 0 ? (
              <span className="text-[var(--text-muted)]">{t("per.none")}</span>
            ) : (
              <>
                {openBatches.length > 0 && (
                  <>
                    <span className="mb-1 block font-semibold">{t("per.open")}</span>
                    <ul className="mb-2 space-y-1">
                      {openBatches.map((b) => (
                        <li key={b.id}>
                          <span className="font-mono">{b.skuCode}</span>{" "}
                          {t("per.batchLine", { remaining: b.remaining, date: fmt(b.expiresAt, locale) })}
                        </li>
                      ))}
                    </ul>
                  </>
                )}
                {expired.length > 0 && (
                  <>
                    <span className="mb-1 block font-semibold text-danger">{t("per.recent")}</span>
                    <ul className="space-y-1">
                      {expired.map((b) => (
                        <li key={b.id}>
                          <span className="font-mono">{b.skuCode}</span>{" "}
                          {t("per.expiredLine", { qty: b.expiredQty ?? 0, date: fmt(b.expiresAt, locale) })}
                        </li>
                      ))}
                    </ul>
                  </>
                )}
              </>
            )}
          </span>
        </span>
      )}
    </span>
  );
}

/**
 * Product pages: one `perishableStatus` call for this product (it also says
 * whether the product is perishable). Renders nothing when it is not.
 */
export function ProductPerishableIcon({ productId }: { productId: number }) {
  const [status, setStatus] = React.useState<PerishableStatus | null>(null);
  React.useEffect(() => {
    let alive = true;
    fetchPerishableStatus([productId])
      .then((list) => {
        if (alive) setStatus(list.find((s) => s.productId === productId) ?? null);
      })
      .catch(() => undefined); // no icon is the safe degradation
    return () => {
      alive = false;
    };
  }, [productId]);
  if (!status?.perishable) return null;
  return <PerishableIcon productId={productId} status={status} />;
}
