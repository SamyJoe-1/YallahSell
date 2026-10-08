"use client";

import * as React from "react";
import { useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { useI18n } from "@/lib/i18n";
import { notify } from "@/lib/notify";
import { friendlyMessage } from "@/lib/useResource";
import {
  fetchShipmentTracking,
  refreshShipmentTracking,
  type ShipmentTracking,
} from "@/lib/api/tracking";

const input =
  "h-10 w-full rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] px-3 text-sm";
const card =
  "rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)] p-4";

/**
 * Shipment Tracking. Type an AWB (or arrive from an order's Tracking button) and
 * read the carrier's status flow exactly as it is stored. Refresh pulls the
 * latest from the carrier; the server allows one per AWB per minute, and the
 * button simply stays disabled until then — no countdown, no explanation.
 */
function TrackingInner() {
  const { t } = useI18n();
  const params = useSearchParams();
  const initial = params.get("awb") ?? "";
  const fromOrder = params.get("order") ?? "";
  const [awb, setAwb] = React.useState(initial);
  const [data, setData] = React.useState<ShipmentTracking | null>(null);
  const [err, setErr] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [refreshing, setRefreshing] = React.useState(false);
  // The server's "next refresh" instant → the button is disabled until it
  // passes. `now` ticks only while a cooldown is pending.
  const [now, setNow] = React.useState(() => Date.now());

  const load = React.useCallback(async (by: { awb: string } | { orderId: string }) => {
    if ("awb" in by && !by.awb.trim()) return;
    setLoading(true);
    setErr(null);
    try {
      const r = await fetchShipmentTracking("awb" in by ? { awb: by.awb.trim() } : by);
      setData(r);
      setAwb(r.awb);
    } catch (e) {
      setData(null);
      setErr(friendlyMessage(e).message);
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    if (initial) void load({ awb: initial });
    else if (fromOrder) void load({ orderId: fromOrder });
  }, [initial, fromOrder, load]);

  const nextAt = data?.nextRefreshAt ? new Date(data.nextRefreshAt).getTime() : 0;
  React.useEffect(() => {
    if (nextAt <= Date.now()) return;
    const id = setInterval(() => {
      setNow(Date.now());
      if (Date.now() >= nextAt) clearInterval(id);
    }, 1000);
    return () => clearInterval(id);
  }, [nextAt]);
  const cooling = nextAt > now;

  const refresh = async () => {
    if (!data) return;
    setRefreshing(true);
    try {
      setData(await refreshShipmentTracking(data.awb));
      setNow(Date.now());
    } catch (e) {
      notify.error(friendlyMessage(e).message);
    } finally {
      setRefreshing(false);
    }
  };

  const latest = data?.events[0] ?? null;

  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="mb-4 text-xl font-semibold">{t("nav.shipmentTracking")}</h1>

      <form
        className="mb-4 flex flex-wrap gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void load({ awb });
        }}
      >
        <input
          className={`${input} max-w-sm font-mono`}
          placeholder={t("tracking.awb")}
          value={awb}
          onChange={(e) => setAwb(e.target.value)}
        />
        <Button size="sm" type="submit" loading={loading} disabled={!awb.trim()}>
          {t("tracking.track")}
        </Button>
      </form>

      {err && <p className="mb-3 text-sm text-danger">{err}</p>}

      {data && (
        <div className="grid gap-4">
          <section className={`${card} border-s-4 border-s-primary-600`}>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-xs text-[var(--text-body)]">{t("tracking.latest")}</p>
                <p className="text-lg font-semibold">{data.currentStatus ?? latest?.status ?? "—"}</p>
                <p className="mt-1 font-mono text-sm">{data.awb}</p>
                {data.updatedAt && (
                  <p className="text-xs text-[var(--text-body)]">{data.updatedAt}</p>
                )}
              </div>
              <Button
                size="sm"
                variant="outline"
                onClick={refresh}
                loading={refreshing}
                disabled={cooling}
              >
                {t("tracking.refresh")}
              </Button>
            </div>
          </section>

          <section className={card}>
            {data.events.length === 0 ? (
              <p className="text-sm text-[var(--text-body)]">{t("tracking.empty")}</p>
            ) : (
              <ol className="py-1">
                {data.events.map((ev, i) => {
                  // QS's own "YYYY-MM-DD HH:MM:SS", split as given — no timezone guess.
                  const [day, time] = ev.at.split(" ");
                  const top = i === 0;
                  const last = i === data.events.length - 1;
                  return (
                    <li
                      key={`${ev.at}-${ev.status}-${i}`}
                      className="grid grid-cols-[auto_24px_1fr] gap-x-3"
                    >
                      <span
                        className={`pt-0.5 text-sm tabular-nums ${top ? "font-semibold" : "font-medium"}`}
                      >
                        {day}
                      </span>
                      {/* The vertical line runs through this column; the dot sits on it. */}
                      <span className="relative flex justify-center">
                        <span
                          className={`absolute w-px bg-[var(--border)] ${i === 0 ? "top-2" : "top-0"} ${last ? "h-2" : "bottom-0"}`}
                        />
                        <span
                          className={`relative mt-1.5 h-2.5 w-2.5 rounded-full ${top ? "bg-primary-600 ring-4 ring-primary-600/15" : "bg-[var(--text-muted)]"}`}
                        />
                      </span>
                      <div className={last ? "pb-1" : "pb-8"}>
                        <p className="text-sm">
                          <span className="me-2 tabular-nums text-[var(--text-body)]">{time ?? ""}</span>
                          <span className={top ? "font-semibold text-primary-600" : "font-semibold"}>
                            {ev.status}
                          </span>
                        </p>
                        {ev.reason && (
                          <p className="mt-0.5 text-xs text-[var(--text-body)]">{ev.reason}</p>
                        )}
                        {ev.proofUrl && (
                          <a
                            className="text-xs text-primary-600 underline"
                            href={ev.proofUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            {t("tracking.proof")}
                          </a>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ol>
            )}
          </section>
        </div>
      )}
    </div>
  );
}

export default function ShipmentTrackingPage() {
  return (
    <React.Suspense fallback={null}>
      <TrackingInner />
    </React.Suspense>
  );
}
