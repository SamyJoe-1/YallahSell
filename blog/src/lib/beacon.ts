/**
 * Client-side analytics transport. One endpoint (/blog-api/e — a path no
 * filter list targets), sendBeacon first (survives page unload), keepalive
 * fetch as fallback. Fire-and-forget: analytics must never throw into the UI.
 */
export type BeaconEvent =
  | { t: "pv"; p: string | null; l: string; r?: string; u?: string; n: number }
  | { t: "eng"; p: string; l: string; s: number; d: number }
  | { t: "adi" | "adc"; k: string; c: number }
  | { t: "ab" };

const ENDPOINT = "/blog-api/e";

export function send(events: BeaconEvent | BeaconEvent[]): void {
  try {
    const body = JSON.stringify(events);
    if (navigator.sendBeacon?.(ENDPOINT, new Blob([body], { type: "text/plain" }))) return;
    void fetch(ENDPOINT, { method: "POST", body, keepalive: true, headers: { "content-type": "text/plain" } }).catch(
      () => undefined,
    );
  } catch {
    /* never surface */
  }
}
