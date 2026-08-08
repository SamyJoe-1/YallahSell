/**
 * The app's feedback bus — toasts (corner widget) and popups (centered modal).
 *
 * WHY THIS IS A PLAIN MODULE AND NOT A REACT CONTEXT
 * --------------------------------------------------
 * The things most worth announcing happen OUTSIDE React: a GraphQL call in
 * `lib/graphql.ts`, a token refresh that failed, a fetch that never resolved,
 * an error boundary that has already unmounted the tree that would have held
 * the provider. A context-based toaster can only be called from inside a
 * component that is still alive — which is precisely not the situation you are
 * in when something breaks. So the store is framework-free, importable from
 * anywhere, and React only *subscribes* to it.
 *
 * CALL SHAPE (deliberately one line, SweetAlert-style)
 *   notify.error("Something went wrong");
 *   notify.success("Saved");
 *   notify("Sync started", "info");
 *   popup.error("We couldn't reach the server");
 *   const ok = await popup.confirm({ title: "Delete order?", message: "…" });
 *
 * COALESCING — the reason this isn't 40 lines
 * -------------------------------------------
 * When the backend goes down, a dashboard page does not fail once: every
 * parallel query fails, and the naive implementation stacks twelve identical
 * toasts on top of each other, which reads as "the app exploded" rather than
 * "the server is briefly unavailable". Identical (type + message) notices
 * inside a short window collapse into ONE toast with a repeat count, and its
 * dismiss timer restarts. One event, one message.
 */

export type NotifyType = "error" | "success" | "info" | "warning";

/**
 * Which corner a toast docks to. Chosen per call, or once for the whole app
 * via `configureNotify`.
 *
 * The stack is direction-aware in CSS (`start`/`end` rather than left/right is
 * NOT used here on purpose): an operator who has learned that errors appear
 * top-right must find them top-right in Arabic too, because the position is a
 * spatial habit, not a reading-order concern. Only the slide-in vector flips.
 */
export type ToastPosition =
  | "top-left"
  | "top-right"
  | "bottom-left"
  | "bottom-right";

export interface ToastOptions {
  /** Bold line above the message. Falls back to a per-type default. */
  title?: string;
  /** ms before auto-dismiss. 0 = sticky (errors default to sticky-ish 8s). */
  duration?: number;
  /** Small monospace reference shown under the message (our traceId). */
  reference?: string;
  /** Optional inline action, e.g. { label: "Retry", onClick: refetch }. */
  action?: { label: string; onClick: () => void };
  /** Corner to dock to. Defaults to the app-wide setting. */
  position?: ToastPosition;
}

export interface ToastItem extends ToastOptions {
  id: number;
  type: NotifyType;
  message: string;
  /** How many identical notices collapsed into this one (1 = just the one). */
  count: number;
  createdAt: number;
  /** Resolved corner — never undefined once the toast is in the store. */
  position: ToastPosition;
  /** Resolved auto-dismiss in ms; 0 = sticky. Drives the countdown bar. */
  duration: number;
  /**
   * Dismissal has started but the exit animation has not finished.
   *
   * The store keeps the item for EXIT_MS after `dismissToast` so React can
   * animate it out. Without this the element is unmounted on the same frame as
   * the click and there is nothing left to transition — which is exactly why
   * toasts used to vanish rather than leave.
   */
  leaving?: boolean;
}

export interface PopupOptions extends ToastOptions {
  confirmText?: string;
  cancelText?: string;
  /** Show a cancel button and resolve false when it is used. */
  showCancel?: boolean;
  /** Only read by `popup.confirm`, where the type isn't in the method name. */
  type?: NotifyType;
}

export interface PopupItem extends PopupOptions {
  id: number;
  type: NotifyType;
  message: string;
  resolve: (ok: boolean) => void;
  /** Closing, but still animating out. See ToastItem.leaving. */
  leaving?: boolean;
}

interface NotifyState {
  toasts: ToastItem[];
  popup: PopupItem | null;
}

type Listener = (state: NotifyState) => void;

/** Stacking more than this reads as chaos; oldest is dropped. */
const MAX_TOASTS = 4;
/** Identical notices within this window collapse into one. */
const COALESCE_MS = 4_000;
/**
 * How long the exit animation runs. MUST stay in sync with the LONGER of
 * `cs-toast--leaving` (320ms) and `cs-popup--leaving` (260ms) in globals.css:
 * too short and the element is unmounted mid-flight, too long and a dismissed
 * toast occupies its slot after it is invisible.
 */
export const EXIT_MS = 320;

const DEFAULT_DURATION: Record<NotifyType, number> = {
  // Errors linger: the user needs time to read a reference id and decide.
  error: 8_000,
  warning: 6_000,
  info: 4_500,
  success: 3_500,
};

/**
 * App-wide toast corner. Set once at boot; individual calls may still override
 * it (a form's validation toast has no reason to differ, but a full-screen
 * editor might want the opposite corner from its own toolbar).
 */
let defaultPosition: ToastPosition = "top-right";

export function configureNotify(options: { position?: ToastPosition }): void {
  if (options.position) defaultPosition = options.position;
}

export function getDefaultPosition(): ToastPosition {
  return defaultPosition;
}

let state: NotifyState = { toasts: [], popup: null };
const listeners = new Set<Listener>();
const timers = new Map<number, ReturnType<typeof setTimeout>>();
/** Exit-animation timers, kept apart so a dismiss cannot cancel a removal. */
const exitTimers = new Map<number, ReturnType<typeof setTimeout>>();
let nextId = 1;

function emit(): void {
  for (const listener of listeners) listener(state);
}

function set(patch: Partial<NotifyState>): void {
  state = { ...state, ...patch };
  emit();
}

export function subscribeNotify(listener: Listener): () => void {
  listeners.add(listener);
  listener(state);
  return () => listeners.delete(listener);
}

export function getNotifyState(): NotifyState {
  return state;
}

function armDismiss(id: number, duration: number): void {
  const existing = timers.get(id);
  if (existing) clearTimeout(existing);
  if (duration <= 0) return;
  timers.set(
    id,
    setTimeout(() => dismissToast(id), duration),
  );
}

/** Drop a toast from the store outright, with no exit animation. */
function removeToast(id: number): void {
  const exit = exitTimers.get(id);
  if (exit) clearTimeout(exit);
  exitTimers.delete(id);
  const timer = timers.get(id);
  if (timer) clearTimeout(timer);
  timers.delete(id);
  set({ toasts: state.toasts.filter((t) => t.id !== id) });
}

/**
 * Begin dismissing a toast: it is flagged `leaving` now and removed once the
 * exit animation has played. Calling it twice is a no-op rather than a second
 * removal timer, so a user clicking × on an already-expiring toast cannot cut
 * the animation short or double-fire.
 */
export function dismissToast(id: number): void {
  const item = state.toasts.find((t) => t.id === id);
  if (!item || item.leaving) return;

  // The auto-dismiss timer has done its job (or been pre-empted by a click);
  // either way it must not fire again against an id that is on its way out.
  const timer = timers.get(id);
  if (timer) clearTimeout(timer);
  timers.delete(id);

  set({
    toasts: state.toasts.map((t) => (t.id === id ? { ...t, leaving: true } : t)),
  });
  exitTimers.set(
    id,
    setTimeout(() => removeToast(id), EXIT_MS),
  );
}

export function dismissAllToasts(): void {
  for (const t of state.toasts) dismissToast(t.id);
}

/**
 * Hold the countdown while the pointer is over a toast.
 *
 * A notice that expires while it is being read is a notice that was never
 * delivered. The CSS bar pauses on `:hover` in the same breath (see
 * `.cs-toast:hover .cs-toast-bar`), so the visible countdown and the real timer
 * stay in agreement instead of the bar draining against a frozen clock.
 */
export function pauseToast(id: number): void {
  const timer = timers.get(id);
  if (!timer) return;
  clearTimeout(timer);
  timers.delete(id);
}

/** Restart a paused countdown from the full duration. */
export function resumeToast(id: number): void {
  const item = state.toasts.find((t) => t.id === id);
  if (!item || item.leaving || item.duration <= 0) return;
  armDismiss(id, item.duration);
}

function pushToast(
  message: string,
  type: NotifyType,
  options: ToastOptions = {},
): number {
  const now = Date.now();
  const position = options.position ?? defaultPosition;
  const duration = options.duration ?? DEFAULT_DURATION[type];

  const duplicate = state.toasts.find(
    (t) =>
      t.type === type &&
      t.message === message &&
      t.position === position &&
      // A toast already animating out is not a live slot to merge into — doing
      // so would resurrect an element mid-exit and strand its removal timer.
      !t.leaving &&
      now - t.createdAt < COALESCE_MS,
  );
  if (duplicate) {
    const merged = { ...duplicate, count: duplicate.count + 1, createdAt: now };
    set({
      toasts: state.toasts.map((t) => (t.id === duplicate.id ? merged : t)),
    });
    armDismiss(duplicate.id, duration);
    return duplicate.id;
  }

  const id = nextId++;
  const item: ToastItem = {
    ...options,
    id,
    type,
    message,
    count: 1,
    createdAt: now,
    position,
    duration,
  };

  // The cap is PER CORNER: four toasts bottom-right and four top-left is eight
  // on screen, but each column is still readable. Counting globally would let a
  // burst in one corner silently evict a lone notice in another.
  const live = state.toasts.filter((t) => t.position === position && !t.leaving);
  const overflow = live.slice(0, Math.max(0, live.length + 1 - MAX_TOASTS));
  // Evicted toasts leave through the same animated path as a click, so a burst
  // does not make the oldest one blink out of existence.
  for (const dropped of overflow) dismissToast(dropped.id);

  set({ toasts: [...state.toasts, item] });
  armDismiss(id, duration);
  return id;
}

function openPopup(
  message: string,
  type: NotifyType,
  options: PopupOptions = {},
): Promise<boolean> {
  return new Promise<boolean>((resolve) => {
    // Only one modal at a time — a stack of dialogs is a trap, not a UI. A
    // second request resolves the first as dismissed and replaces it outright:
    // there is no room to animate one dialog out while another arrives in the
    // same spot, so the swap is instant by design.
    if (state.popup) {
      state.popup.resolve(false);
      if (popupExitTimer) clearTimeout(popupExitTimer);
      popupExitTimer = null;
    }
    set({
      popup: { ...options, id: nextId++, type, message, resolve },
    });
  });
}

let popupExitTimer: ReturnType<typeof setTimeout> | null = null;

/**
 * Resolve the dialog NOW, unmount it once it has animated out.
 *
 * The promise settles on the same tick as the click — a caller awaiting
 * `popup.confirm` must not be made to wait on a CSS animation before it can
 * start the delete it just got permission for.
 */
export function closePopup(ok: boolean): void {
  const current = state.popup;
  if (!current || current.leaving) return;
  set({ popup: { ...current, leaving: true } });
  current.resolve(ok);
  popupExitTimer = setTimeout(() => {
    popupExitTimer = null;
    // Guard against a NEW popup having opened during the exit window; clearing
    // unconditionally would erase a dialog the user is already looking at.
    if (state.popup?.id === current.id) set({ popup: null });
  }, EXIT_MS);
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

interface NotifyFn {
  (message: string, type?: NotifyType, options?: ToastOptions): number;
  error(message: string, options?: ToastOptions): number;
  success(message: string, options?: ToastOptions): number;
  info(message: string, options?: ToastOptions): number;
  warning(message: string, options?: ToastOptions): number;
  dismiss(id: number): void;
  dismissAll(): void;
}

const notifyImpl = (
  message: string,
  type: NotifyType = "info",
  options?: ToastOptions,
): number => pushToast(message, type, options);

export const notify: NotifyFn = Object.assign(notifyImpl, {
  error: (m: string, o?: ToastOptions) => pushToast(m, "error", o),
  success: (m: string, o?: ToastOptions) => pushToast(m, "success", o),
  info: (m: string, o?: ToastOptions) => pushToast(m, "info", o),
  warning: (m: string, o?: ToastOptions) => pushToast(m, "warning", o),
  dismiss: dismissToast,
  dismissAll: dismissAllToasts,
});

interface PopupFn {
  (message: string, type?: NotifyType, options?: PopupOptions): Promise<boolean>;
  error(message: string, options?: PopupOptions): Promise<boolean>;
  success(message: string, options?: PopupOptions): Promise<boolean>;
  info(message: string, options?: PopupOptions): Promise<boolean>;
  warning(message: string, options?: PopupOptions): Promise<boolean>;
  /** Resolves true on confirm, false on cancel / backdrop / Escape. */
  confirm(options: PopupOptions & { message: string }): Promise<boolean>;
  close(): void;
}

const popupImpl = (
  message: string,
  type: NotifyType = "info",
  options?: PopupOptions,
): Promise<boolean> => openPopup(message, type, options);

export const popup: PopupFn = Object.assign(popupImpl, {
  error: (m: string, o?: PopupOptions) => openPopup(m, "error", o),
  success: (m: string, o?: PopupOptions) => openPopup(m, "success", o),
  info: (m: string, o?: PopupOptions) => openPopup(m, "info", o),
  warning: (m: string, o?: PopupOptions) => openPopup(m, "warning", o),
  confirm: ({ message, ...o }: PopupOptions & { message: string }) =>
    openPopup(message, o.type ?? "warning", { ...o, showCancel: true }),
  close: () => closePopup(false),
});
