import { gql } from "../graphql";
import { authStore } from "../auth-store";
import { downloadUrl } from "../api-url";

/**
 * Notifications.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * WHY THE LIVE STREAM IS NOT `EventSource`
 * ─────────────────────────────────────────────────────────────────────────────
 * `EventSource` is the obvious API for SSE and it cannot be used here: it
 * accepts no headers, and this API authenticates with a Bearer token. The two
 * ways around that are both wrong —
 *
 *   token in the query string  URLs are logged by every proxy, browser history
 *                              and error reporter in the path. An access token
 *                              in a log file is a credential leak with a long
 *                              tail.
 *   a cookie just for SSE      a second auth mechanism, live only on one
 *                              endpoint, which then has to be kept in sync with
 *                              token rotation forever.
 *
 * So the stream is read with `fetch` + a `ReadableStream`, which takes headers
 * like any other request. The cost is that reconnect, backoff and the SSE frame
 * parse are ours rather than the browser's — about forty lines, below, and they
 * are lines we would want control over anyway (see the backoff comment).
 */

export type NotificationType =
  | "product.created"
  | "sku.stock_low"
  | "sku.stock_critical"
  | "sku.stock_out"
  | "user.registered"
  | "user.created"
  | "banner.created"
  | "collection.created"
  | "order.created"
  | "order.imported"
  | "order.confirmed"
  | "order.delivered"
  | "security.new_device"
  | "system.announcement";

export interface NotificationItem {
  id: string;
  type: NotificationType;
  title: string;
  body: string | null;
  /** JSON string — see the field's description in the API contract. */
  data: string | null;
  entityType: string;
  entityId: string | null;
  itemCount: number;
  actorLabel: string | null;
  createdAt: string;
  read: boolean;
}

export interface NotificationPage {
  items: NotificationItem[];
  nextCursor: string | null;
}

export interface NotificationSettings {
  /** What THIS viewer can receive — derived from their permissions, not the
   *  whole vocabulary. The gear renders exactly this and nothing else. */
  available: NotificationType[];
  muted: NotificationType[];
}

const ITEM_FIELDS = `
  id
  type
  title
  body
  data
  entityType
  entityId
  itemCount
  actorLabel
  createdAt
  read
`;

export async function fetchNotifications(vars: {
  limit?: number;
  cursor?: string | null;
  /**
   * Section prefixes for the active tab — `["order"]`, `["product","sku"]`, …
   * Filtered server-side so the tab's list matches its (server-counted) pill.
   */
  sections?: string[] | null;
}): Promise<NotificationPage> {
  const res = await gql<{ notifications: NotificationPage }>(
    `query Notifications($limit: Int, $cursor: String, $sections: [String!]) {
       notifications(limit: $limit, cursor: $cursor, sections: $sections) {
         items { ${ITEM_FIELDS} }
         nextCursor
       }
     }`,
    {
      limit: vars.limit,
      cursor: vars.cursor ?? undefined,
      sections: vars.sections && vars.sections.length ? vars.sections : undefined,
    },
    { auth: true },
  );
  return res.notifications;
}

export async function fetchUnreadCount(): Promise<number> {
  const res = await gql<{ notificationUnreadCount: number }>(
    `query NotificationUnreadCount { notificationUnreadCount }`,
    {},
    { auth: true },
  );
  return res.notificationUnreadCount;
}

/** Per-tab unread totals for the offcanvas pills. Whole-viewer, each capped at 100. */
export interface NotificationUnreadCounts {
  all: number;
  order: number;
  product: number;
  system: number;
}

export async function fetchUnreadCounts(): Promise<NotificationUnreadCounts> {
  const res = await gql<{ notificationUnreadCounts: NotificationUnreadCounts }>(
    `query NotificationUnreadCounts {
       notificationUnreadCounts { all order product system }
     }`,
    {},
    { auth: true },
  );
  return res.notificationUnreadCounts;
}

export async function fetchNotificationSettings(): Promise<NotificationSettings> {
  const res = await gql<{ notificationSettings: NotificationSettings }>(
    `query NotificationSettings { notificationSettings { available muted } }`,
    {},
    { auth: true },
  );
  return res.notificationSettings;
}

export async function saveNotificationPrefs(
  muted: string[],
): Promise<NotificationSettings> {
  const res = await gql<{ saveNotificationPrefs: NotificationSettings }>(
    `mutation SaveNotificationPrefs($input: NotificationPrefsInput!) {
       saveNotificationPrefs(input: $input) { available muted }
     }`,
    { input: { muted } },
    { auth: true },
  );
  return res.saveNotificationPrefs;
}

export async function markNotificationRead(id: string): Promise<void> {
  await gql(
    `mutation MarkNotificationRead($id: ID!) { markNotificationRead(id: $id) }`,
    { id },
    { auth: true },
  );
}

/** Bulk mark-read — the full-page table's row selection. */
export async function markManyNotificationsRead(ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  await gql(
    `mutation MarkNotificationsRead($ids: [ID!]!) { markNotificationsRead(ids: $ids) }`,
    { ids },
    { auth: true },
  );
}

/** Bulk clear — the full-page table's row selection. Never deletes events. */
export async function dismissManyNotifications(ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  await gql(
    `mutation DismissNotifications($ids: [ID!]!) { dismissNotifications(ids: $ids) }`,
    { ids },
    { auth: true },
  );
}

export async function markAllNotificationsRead(): Promise<void> {
  await gql(
    `mutation MarkAllNotificationsRead { markAllNotificationsRead }`,
    {},
    { auth: true },
  );
}

/** Clear the whole feed for the caller — one watermark, never deletes events. */
export async function clearAllNotifications(): Promise<void> {
  await gql(
    `mutation DismissAllNotifications { dismissAllNotifications }`,
    {},
    { auth: true },
  );
}

export async function dismissNotification(id: string): Promise<void> {
  await gql(
    `mutation DismissNotification($id: ID!) { dismissNotification(id: $id) }`,
    { id },
    { auth: true },
  );
}

// ── The live stream ──────────────────────────────────────────────────────────

/** One event off the wire. Mirrors the backend's `StagedNotification`. */
export interface LiveNotification {
  id: string;
  eventId: string;
  type: NotificationType;
  title: string;
  body: string | null;
  data: Record<string, unknown> | null;
  entityType: string;
  entityId: string | null;
  itemCount: number;
  actorLabel: string | null;
  createdAt: string;
}

/**
 * Subscribe to live notifications. Returns an unsubscribe.
 *
 * Reconnects on its own, with exponential backoff capped at 30s. The cap and
 * the jitter both matter more than they look: when the API restarts, EVERY
 * open dashboard reconnects, and a fixed 1s retry across a few thousand tabs is
 * a self-inflicted thundering herd against a process that is still booting.
 * Jitter spreads them; the cap keeps a long outage from becoming a hot loop.
 *
 * The backend also closes each stream every 30 minutes on purpose (to
 * re-resolve permissions), so a reconnect is the NORMAL case, not an error
 * path — which is why a clean close resets the backoff instead of escalating.
 */
export function subscribeToNotifications(
  onEvent: (n: LiveNotification) => void,
  onStateChange?: (connected: boolean) => void,
): () => void {
  let stopped = false;
  let attempt = 0;
  let controller: AbortController | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const url = downloadUrl("/notifications/stream");

  const connect = async (): Promise<void> => {
    if (stopped) return;
    const token = authStore.access;
    // No token = signed out. Stop entirely rather than hammering a 401 — a
    // retry loop against an endpoint that will never succeed is just load.
    if (!token) return;

    controller = new AbortController();
    try {
      const res = await fetch(url, {
        headers: { Authorization: `Bearer ${token}`, Accept: "text/event-stream" },
        signal: controller.signal,
        // Streaming and caching are mutually exclusive.
        cache: "no-store",
      });
      if (!res.ok || !res.body) throw new Error(`stream ${res.status}`);

      attempt = 0;
      onStateChange?.(true);

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        // SSE frames are separated by a blank line. Anything after the last
        // separator is a PARTIAL frame and must stay in the buffer — a chunk
        // boundary lands mid-JSON often enough that parsing eagerly here is the
        // classic intermittent "notification never arrived".
        const frames = buffer.split("\n\n");
        buffer = frames.pop() ?? "";

        for (const frame of frames) {
          let event = "message";
          const dataLines: string[] = [];
          for (const line of frame.split("\n")) {
            if (line.startsWith(":")) continue; // comment / keep-alive
            if (line.startsWith("event:")) event = line.slice(6).trim();
            else if (line.startsWith("data:")) dataLines.push(line.slice(5).trim());
          }
          if (event !== "notification" || dataLines.length === 0) continue;
          try {
            onEvent(JSON.parse(dataLines.join("\n")) as LiveNotification);
          } catch {
            // A malformed frame must not kill the stream for every frame after
            // it. Drop this one and keep reading.
          }
        }
      }
    } catch {
      // Aborts land here too; `stopped` tells the two apart below.
    } finally {
      onStateChange?.(false);
    }

    if (stopped) return;
    // Full jitter. `Math.random()` across the whole window, not a ±10% wobble:
    // partial jitter still leaves a visible spike at each retry boundary.
    const delay = Math.min(30_000, 2 ** attempt * 1_000) * (0.5 + Math.random() / 2);
    attempt = Math.min(attempt + 1, 5);
    timer = setTimeout(() => void connect(), delay);
  };

  void connect();

  return () => {
    stopped = true;
    if (timer) clearTimeout(timer);
    controller?.abort();
  };
}
