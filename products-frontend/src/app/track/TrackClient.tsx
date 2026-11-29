"use client";

import * as React from "react";

interface TrackEvent {
  status: string;
  at: string;
  reason: string | null;
  proofUrl: string | null;
}
interface Tracking {
  awb: string;
  events: TrackEvent[];
}

export function TrackClient() {
  const [awb, setAwb] = React.useState("");
  const [data, setData] = React.useState<Tracking | null>(null);
  const [err, setErr] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(false);

  const load = React.useCallback(async (raw: string) => {
    const tn = raw.trim();
    if (!tn) return;
    setLoading(true);
    setErr(null);
    try {
      const res = await fetch(`/api/track?tracking_number=${encodeURIComponent(tn)}`, {
        cache: "no-store",
      });
      const body = (await res.json()) as Tracking & { error?: string };
      if (!res.ok) throw new Error(body.error || "Something went wrong.");
      setData(body);
    } catch (e) {
      setData(null);
      setErr(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      setLoading(false);
    }
  }, []);

  // Optional deep link: /track?awb=QS003709618
  React.useEffect(() => {
    const q = new URLSearchParams(window.location.search).get("awb");
    if (q) {
      setAwb(q);
      void load(q);
    }
  }, [load]);

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--text)]">
      {/* Banner: flat primary with a V-shaped bottom edge */}
      <header
        className="flex h-[200px] items-start justify-center bg-primary-700 pt-12 sm:h-[240px] sm:pt-14"
        style={{ clipPath: "polygon(0 0, 100% 0, 100% 18%, 50% 100%, 0 18%)" }}
      >
        <h1 className="text-4xl font-medium uppercase tracking-wide text-white sm:text-5xl">Tracking</h1>
      </header>

      <main className="mx-auto max-w-[650px] px-4 pb-16 pt-10">
        <form
          className="flex overflow-hidden rounded-lg border border-primary-600"
          onSubmit={(e) => {
            e.preventDefault();
            void load(awb);
          }}
        >
          <input
            className="h-12 min-w-0 flex-1 bg-[var(--surface)] px-3 font-mono text-base uppercase text-[var(--text)] outline-none placeholder:text-primary-500"
            placeholder="Tracking number..."
            aria-label="Tracking number"
            value={awb}
            maxLength={40}
            onChange={(e) => setAwb(e.target.value)}
          />
          <button
            type="submit"
            disabled={loading || !awb.trim()}
            aria-label="Track"
            className="flex w-16 items-center justify-center bg-primary-600 text-white disabled:opacity-60"
          >
            {loading ? (
              <span className="h-5 w-5 animate-spin rounded-full border-2 border-white/40 border-t-white" />
            ) : (
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                <circle cx="11" cy="11" r="7" />
                <path d="m20 20-4-4" strokeLinecap="round" />
              </svg>
            )}
          </button>
        </form>

        {err && <p className="mt-6 text-center text-sm text-[var(--color-danger)]">{err}</p>}

        {data && (
          <>
            <h2 className="mb-5 mt-10 text-center text-3xl font-normal text-primary-600">Shipment Status</h2>
            <section className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-5 py-5">
              <ol>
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
                      <span className={`pt-0.5 text-sm tabular-nums ${top ? "font-semibold" : "font-medium"}`}>
                        {day}
                      </span>
                      <span className="relative flex justify-center">
                        <span
                          className={`absolute w-px bg-[var(--border)] ${top ? "top-2" : "top-0"} ${last ? "h-2" : "bottom-0"}`}
                        />
                        <span
                          className={`relative mt-1.5 h-2.5 w-2.5 rounded-full ${top ? "bg-primary-600 ring-4 ring-primary-600/15" : "bg-[var(--text-muted)]"}`}
                        />
                      </span>
                      <div className={last ? "pb-1" : "pb-8"}>
                        <p className="text-sm">
                          <span className="me-2 tabular-nums text-[var(--text-muted)]">{time ?? ""}</span>
                          <span className={top ? "font-semibold text-primary-600" : "font-semibold"}>
                            {ev.status}
                          </span>
                        </p>
                        {ev.reason && <p className="mt-0.5 text-xs text-[var(--text-muted)]">{ev.reason}</p>}
                        {ev.proofUrl && (
                          <a
                            className="text-xs text-primary-600 underline"
                            href={ev.proofUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            Proof
                          </a>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ol>
            </section>
          </>
        )}
      </main>
    </div>
  );
}
