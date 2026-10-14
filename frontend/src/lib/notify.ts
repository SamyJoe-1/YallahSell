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

/**
 * One button on a multi-choice popup.
 *
 * WHY THIS EXISTS ALONGSIDE confirm/cancel
 * ----------------------------------------
 * `popup.confirm` answers a yes/no question, and its two buttons are the two
 * answers. But the most useful dialog in the app is not a question — it is a
 * RESULT with somewhere to go next: "Order created. View it? Create another?
 * Back to the list?" Squeezing that into confirm/cancel means the third option
 * has to become a link somewhere else on the screen, and the moment after a
 * successful save is exactly when the user is looking at the dialog and nowhere
 * else.
 *
 * So: up to three buttons, each with a key, and the promise resolves with the
 * key that was pressed (or `null` for Escape / backdrop). The caller switches on
 * it. No callbacks stored in the store, because a callback captured from an
 * unmounting component is the classic stale-closure crash — and this bus is
 * deliberately callable from code that is already dying.
 */
export interface PopupAction {
  /** What `popup.choose` resolves with when this button is pressed. */
  key: string;
  label: string;
  /**
   * `primary` takes the popup's own type colour and the initial focus.
   * `outline` and `ghost` recede — use them for "not now".
   */
  variant?: "primary" | "outline" | "ghost";
  /**
   * Solid colour regardless of the popup's own type — `danger` (red) for the
   * destructive choice, `warning` (amber) for the cautious one. Wins over `variant`.
   */
  tone?: "danger" | "warning" | "primary";
  /**
   * Leave the dialog open after this button is pressed.
   *
   * For actions that do not navigate anywhere — "Download the report" is the
   * case this was added for. Pressing it must not dismiss the summary the
   * report is about. The promise still resolves, so the caller runs its work
   * and may call `popup.close()` itself afterwards.
   */
  keepOpen?: boolean;
}

export interface PopupOptions extends ToastOptions {
  confirmText?: string;
  cancelText?: string;
  /** Show a cancel button and resolve false when it is used. */
  showCancel?: boolean;
  /** Only read by `popup.confirm`, where the type isn't in the method name. */
  type?: NotifyType;
  /**
   * Two or three buttons instead of confirm/cancel. When present, `confirmText`
   * / `cancelText` / `showCancel` are ignored — see `PopupAction`.
   */
  actions?: PopupAction[];
}

export interface PopupItem extends PopupOptions {
  id: number;
  type: NotifyType;
  message: string;
  /**
   * Settled with the pressed action's `key`, or `null` for a dismissal
   * (Escape, backdrop, Cancel). `popup.confirm` maps that onto a boolean; the
   * store itself has no opinion about how many answers a dialog has.
   */
  resolve: (key: string | null) => void;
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

/**
 * The one primitive. Resolves with the pressed action's key, or `null`.
 * `openPopup` below is the yes/no shorthand built on top of it.
 */
function openChoice(
  message: string,
  type: NotifyType,
  options: PopupOptions = {},
): Promise<string | null> {
  return new Promise<string | null>((resolve) => {
    // Only one modal at a time — a stack of dialogs is a trap, not a UI. A
    // second request resolves the first as dismissed and replaces it outright:
    // there is no room to animate one dialog out while another arrives in the
    // same spot, so the swap is instant by design.
    if (state.popup) {
      state.popup.resolve(null);
      if (popupExitTimer) clearTimeout(popupExitTimer);
      popupExitTimer = null;
    }
    set({
      popup: { ...options, id: nextId++, type, message, resolve },
    });
  });
}

function openPopup(
  message: string,
  type: NotifyType,
  options: PopupOptions = {},
): Promise<boolean> {
  // `CONFIRM_KEY` and nothing else counts as yes. Escape, the backdrop and
  // Cancel all arrive here as `null`, which is the only safe default for a
  // dialog that might be destructive.
  return openChoice(message, type, options).then((key) => key === CONFIRM_KEY);
}

/** The key the single confirm button resolves with. */
export const CONFIRM_KEY = "confirm";

let popupExitTimer: ReturnType<typeof setTimeout> | null = null;

/**
 * Resolve the dialog NOW, unmount it once it has animated out.
 *
 * The promise settles on the same tick as the click — a caller awaiting
 * `popup.confirm` must not be made to wait on a CSS animation before it can
 * start the delete it just got permission for.
 */
export function closePopup(result: string | null): void {
  const current = state.popup;
  if (!current || current.leaving) return;
  set({ popup: { ...current, leaving: true } });
  current.resolve(result);
  popupExitTimer = setTimeout(() => {
    popupExitTimer = null;
    // Guard against a NEW popup having opened during the exit window; clearing
    // unconditionally would erase a dialog the user is already looking at.
    if (state.popup?.id === current.id) set({ popup: null });
  }, EXIT_MS);
}

/**
 * Settle the promise WITHOUT dismissing the dialog — `PopupAction.keepOpen`.
 *
 * The button has done its job (started a download, copied a value) and the
 * summary behind it is still the thing the user wants to look at. The store
 * drops its `resolve` afterwards so a later Escape cannot settle the same
 * promise twice; the dialog then closes as an ordinary dismissal.
 */
export function answerPopup(result: string): void {
  const current = state.popup;
  if (!current || current.leaving) return;
  current.resolve(result);
  set({ popup: { ...current, resolve: () => undefined } });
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
  /**
   * Two or three buttons. Resolves with the pressed action's `key`, or `null`
   * when the dialog was dismissed. See `PopupAction`.
   *
   *   const next = await popup.choose({
   *     type: "success",
   *     title: "Order created",
   *     message: "Order 48213 is in the queue.",
   *     actions: [
   *       { key: "view",  label: "View order" },
   *       { key: "stay",  label: "Create another", variant: "outline" },
   *     ],
   *   });
   */
  choose(
    options: PopupOptions & { message: string; actions: PopupAction[] },
  ): Promise<string | null>;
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
  choose: ({
    message,
    ...o
  }: PopupOptions & { message: string; actions: PopupAction[] }) =>
    openChoice(message, o.type ?? "info", o),
  close: () => closePopup(null),
});
