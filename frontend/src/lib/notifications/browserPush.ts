import type { LiveNotification } from "@/lib/api/notifications";

/**
 * OS-level notification + sound for a live SSE arrival.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * WHY THIS IS NOT WEB PUSH
 * ─────────────────────────────────────────────────────────────────────────────
 * True Web Push (service worker + VAPID + a push_subscriptions table) fires
 * even with the tab/browser closed. This does not — it rides the SSE
 * connection `useNotifications` already owns, so it only fires while a
 * dashboard tab is open. That is the deliberate tradeoff: zero new backend
 * surface, zero new DB table, one connection, no service worker lifecycle to
 * maintain. If "reaches a closed browser" ever becomes a real requirement,
 * that is a separate, bigger feature — not a variant of this one.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * WHY ONE SHARED <audio>, NOT `new Audio()` PER EVENT
 * ─────────────────────────────────────────────────────────────────────────────
 * A live-stream burst (e.g. a bulk order import firing dozens of events in a
 * second) must not spawn dozens of decoders. One element, `load()` once,
 * `play()` reused — the browser handles overlapping `play()` calls on the
 * same element by cutting to the new one, which is the correct behavior here
 * (the newest arrival is the one worth hearing).
 */

const SOUND_SRC = "/notification.mp3";

let audioEl: HTMLAudioElement | null = null;

function getAudio(): HTMLAudioElement | null {
  if (typeof window === "undefined") return null;
  if (!audioEl) {
    audioEl = new Audio(SOUND_SRC);
    audioEl.preload = "auto";
    audioEl.volume = 0.5;
  }
  return audioEl;
}

/** Ask once. A user who denies or ignores it is not asked again this session. */
export function requestNotificationPermission(): void {
  if (typeof window === "undefined" || !("Notification" in window)) return;
  if (Notification.permission === "default") {
    void Notification.requestPermission();
  }
}

/**
 * Play the chime and, if the tab isn't the one in front, raise an OS
 * notification. Both are best-effort: a blocked autoplay or a denied
 * permission must never throw into the caller's event handler.
 */
export function fireBrowserNotification(n: LiveNotification): void {
  if (typeof window === "undefined") return;

  getAudio()
    ?.play()
    .catch(() => {
      // Autoplay policy blocked it (no user gesture yet this session) — the
      // in-app bell already reflects the arrival, so this is not fatal.
    });

  if (typeof document !== "undefined" && document.visibilityState === "visible" && document.hasFocus()) {
    // User is already looking at the tab that just updated its own bell —
    // an OS popup on top of that is noise, not signal.
    return;
  }

  if (!("Notification" in window) || Notification.permission !== "granted") return;

  try {
    const os = new Notification(n.title, {
      body: n.body ?? undefined,
      icon: "/brand/logo-icon.png",
      tag: n.id, // a stream reconnect re-delivering the same id replaces, not stacks
    });
    os.onclick = () => {
      window.focus();
      os.close();
    };
  } catch {
    // Some platforms (e.g. iOS Safari) expose the constructor but throw on
    // use — never let that surface as an app error.
  }
}
