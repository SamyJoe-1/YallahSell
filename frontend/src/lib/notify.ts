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

export interface ToastOptions {
  /** Bold line above the message. Falls back to a per-type default. */
  title?: string;
  /** ms before auto-dismiss. 0 = sticky (errors default to sticky-ish 8s). */
  duration?: number;
  /** Small monospace reference shown under the message (our traceId). */
  reference?: string;
  /** Optional inline action, e.g. { label: "Retry", onClick: refetch }. */
  action?: { label: string; onClick: () => void };
}

export interface ToastItem extends ToastOptions {
  id: number;
  type: NotifyType;
  message: string;
  /** How many identical notices collapsed into this one (1 = just the one). */
  count: number;
  createdAt: number;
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

const DEFAULT_DURATION: Record<NotifyType, number> = {
  // Errors linger: the user needs time to read a reference id and decide.
  error: 8_000,
  warning: 6_000,
  info: 4_500,
  success: 3_500,
};

let state: NotifyState = { toasts: [], popup: null };
const listeners = new Set<Listener>();
const timers = new Map<number, ReturnType<typeof setTimeout>>();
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

export function dismissToast(id: number): void {
  const timer = timers.get(id);
  if (timer) clearTimeout(timer);
  timers.delete(id);
  set({ toasts: state.toasts.filter((t) => t.id !== id) });
}

export function dismissAllToasts(): void {
  for (const timer of timers.values()) clearTimeout(timer);
  timers.clear();
  set({ toasts: [] });
}

function pushToast(
  message: string,
  type: NotifyType,
  options: ToastOptions = {},
): number {
  const now = Date.now();
  const duplicate = state.toasts.find(
    (t) =>
      t.type === type &&
      t.message === message &&
      now - t.createdAt < COALESCE_MS,
  );
  if (duplicate) {
    const merged = { ...duplicate, count: duplicate.count + 1, createdAt: now };
    set({
      toasts: state.toasts.map((t) => (t.id === duplicate.id ? merged : t)),
    });
    armDismiss(duplicate.id, options.duration ?? DEFAULT_DURATION[type]);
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
  };
  const next = [...state.toasts, item].slice(-MAX_TOASTS);
  // Anything squeezed out by the cap must lose its timer too, or it fires
  // later against an id that no longer exists.
  for (const dropped of state.toasts.filter((t) => !next.includes(t))) {
    const timer = timers.get(dropped.id);
    if (timer) clearTimeout(timer);
    timers.delete(dropped.id);
  }
  set({ toasts: next });
  armDismiss(id, options.duration ?? DEFAULT_DURATION[type]);
  return id;
}

function openPopup(
  message: string,
  type: NotifyType,
  options: PopupOptions = {},
): Promise<boolean> {
  return new Promise<boolean>((resolve) => {
    // Only one modal at a time — a stack of dialogs is a trap, not a UI. A
    // second request resolves the first as dismissed.
    state.popup?.resolve(false);
    set({
      popup: { ...options, id: nextId++, type, message, resolve },
    });
  });
}

export function closePopup(ok: boolean): void {
  const current = state.popup;
  if (!current) return;
  set({ popup: null });
  current.resolve(ok);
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
