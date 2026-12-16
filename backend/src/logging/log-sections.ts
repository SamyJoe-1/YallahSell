/**
 * The log section map: every classified log bucket, declared in one place.
 *
 * WHY A REGISTRY (same reasoning as cache-admin/cache-registry.ts)
 * ----------------------------------------------------------------
 * "One log file per page" is unusable at scale and "one log file for
 * everything" is unreadable. So logs are classified by DOMAIN — products,
 * integrations, authentication — and the classification is declared once,
 * here. The writer, the retention sweeper, the admin dashboard tabs, the stat
 * cards and the CLI all render themselves from this list. Adding a domain =
 * adding a row below; nothing else changes.
 *
 * `general` is the mandatory catch-all: an error whose origin we cannot
 * attribute is NEVER dropped and never silently merged into an unrelated
 * section — it lands in `general` and shows up in the dashboard as such.
 * A log system that loses the errors it doesn't understand is worse than no
 * log system, because it teaches you to trust an incomplete picture.
 *
 * ROUTING PRECEDENCE (see resolveSection)
 *   1. an explicit section passed by the caller (AppLogger / @LogSection)
 *   2. the GraphQL operation name, matched against `ops` prefixes below
 *   3. the frontend route, matched against `routes` prefixes below
 *   4. `general`
 */

export const GENERAL_SECTION = 'general';

export interface LogSection {
  /** Stable id — also the folder name under logs/app/. */
  id: string;
  label: string;
  description: string;
  /**
   * GraphQL operation-name prefixes owned by this section (case-insensitive).
   * Prefix rather than exact match so `Login`, `LoginWith2fa`, `LoginVerify`
   * all route without touching this file again.
   */
  ops?: string[];
  /** Frontend route prefixes owned by this section. */
  routes?: string[];
}

export const LOG_SECTIONS: readonly LogSection[] = [
  {
    id: 'auth',
    label: 'Authentication',
    description:
      'Login, register, tokens & sessions, OTP, password reset, permissions.',
    ops: [
      'login',
      'register',
      'refresh',
      'logout',
      'verifyemail',
      'resendverification',
      'sendmyemailverification',
      'confirmmyemail',
      'otp',
      'requestpasswordreset',
      'verifypasswordresetcode',
      'resetpassword',
      'me',
      'sessions',
      'revokesession',
      'google',
      'kyc',
      'twofactor',
      'enable2fa',
      'disable2fa',
    ],
    routes: ['/login', '/register', '/forgot-password'],
  },
  {
    id: 'catalog',
    label: 'Products & catalog',
    description:
      'Product listing, detail, search, sections/rails, media, drafts.',
    ops: [
      'products',
      'product',
      'catalog',
      'homesections',
      'searchproducts',
      'productdetail',
      'sku',
    ],
    routes: ['/products', '/dashboard/products', '/dashboard/catalog'],
  },
  {
    id: 'orders',
    label: 'Orders',
    description: 'Order lifecycle, status logs, tracking, processing, pricing.',
    ops: ['orders', 'order', 'checkout', 'cart', 'tracking'],
    routes: ['/dashboard/orders'],
  },
  {
    id: 'integrations',
    label: 'Integrations',
    description:
      'Shopify, Google Sheets, delivery-company APIs, webhooks, outbound syncs.',
    ops: ['integration', 'shopify', 'googlesheet', 'webhook', 'sync'],
    routes: ['/dashboard/integrations'],
  },
  {
    id: 'jobs',
    label: 'Jobs & cron',
    description:
      'Scheduled tasks, background workers, queue consumers, retention sweeps.',
    ops: ['job', 'cron'],
  },
  {
    id: 'notifications',
    label: 'Notifications',
    description: 'Notification feed, realtime channels, email & SMS delivery.',
    ops: ['notification', 'notifications', 'markread', 'mail', 'sendmail'],
  },
  {
    id: 'settings',
    label: 'Platform settings',
    description: 'Super-admin platform flags, app settings, client config.',
    ops: ['appsettings', 'updateappsetting', 'clientconfig'],
    routes: ['/dashboard/settings'],
  },
  {
    id: 'cache',
    label: 'Cache & Redis',
    description: 'Cache flushes, Redis availability, revalidation.',
    ops: ['cache', 'flushcache', 'cachegroups', 'cachestats'],
    routes: ['/dashboard/cache'],
  },
  {
    id: 'activity',
    label: 'Activity trail',
    description:
      'Dashboard audit trail producer. Healthy operation writes NOTHING here — ' +
      'activity rows go to the activity_log table. Lines in this section mean ' +
      'the buffer saturated or every sink refused, and each one carries the ' +
      'spilled event so it can be recovered.',
    ops: ['activity', 'activityfeed'],
    routes: ['/dashboard/activity'],
  },
  {
    id: 'infra',
    label: 'Infrastructure',
    description:
      'Database connectivity, process-level faults, boot/shutdown, external deps.',
  },
  {
    id: 'frontend',
    label: 'Frontend',
    description:
      'Browser-side faults reported by the client: render crashes, unhandled rejections, chunk load failures.',
  },
  {
    id: GENERAL_SECTION,
    label: 'General',
    description:
      'Unclassified — anything the router could not attribute to a domain. Always inspect this bucket first when something is missing elsewhere.',
  },
] as const;

export const LOG_SECTION_IDS: readonly string[] = LOG_SECTIONS.map((s) => s.id);

const SECTION_BY_ID = new Map(LOG_SECTIONS.map((s) => [s.id, s]));

export function isKnownSection(id: string): boolean {
  return SECTION_BY_ID.has(id);
}

export function getSection(id: string): LogSection | undefined {
  return SECTION_BY_ID.get(id);
}

/**
 * Prefix lookup tables, built once at module load.
 *
 * Cost note: this runs on the error path of every request, so it must be O(1)
 * -ish, not a scan of every section × every prefix. Prefixes are bucketed by
 * their first 3 characters, which turns the match into one Map lookup plus a
 * handful of `startsWith` checks on a tiny candidate list.
 */
const OP_INDEX = new Map<string, Array<{ prefix: string; section: string }>>();
const ROUTE_RULES: Array<{ prefix: string; section: string }> = [];

for (const section of LOG_SECTIONS) {
  for (const op of section.ops ?? []) {
    const bucket = op.slice(0, 3);
    const list = OP_INDEX.get(bucket);
    const rule = { prefix: op, section: section.id };
    if (list) list.push(rule);
    else OP_INDEX.set(bucket, [rule]);
  }
  for (const route of section.routes ?? []) {
    ROUTE_RULES.push({ prefix: route, section: section.id });
  }
}
// Longest route prefix wins: '/dashboard/products' must beat '/products'.
ROUTE_RULES.sort((a, b) => b.prefix.length - a.prefix.length);

function sectionForOp(op: string): string | undefined {
  const name = op.toLowerCase();
  const candidates = OP_INDEX.get(name.slice(0, 3));
  if (!candidates) return undefined;
  for (const rule of candidates) {
    if (name.startsWith(rule.prefix)) return rule.section;
  }
  return undefined;
}

function sectionForRoute(route: string): string | undefined {
  const path = route.toLowerCase();
  for (const rule of ROUTE_RULES) {
    if (path.startsWith(rule.prefix)) return rule.section;
  }
  return undefined;
}

/**
 * Decide which bucket an entry belongs to. Never throws, never returns an
 * unknown id — an explicit section that isn't in the registry (typo, removed
 * domain) degrades to `general` rather than creating a stray folder nobody
 * ever looks at.
 */
export function resolveSection(input: {
  section?: string;
  op?: string;
  route?: string;
}): string {
  if (input.section && SECTION_BY_ID.has(input.section)) return input.section;
  if (input.op) {
    const bySection = sectionForOp(input.op);
    if (bySection) return bySection;
  }
  if (input.route) {
    const bySection = sectionForRoute(input.route);
    if (bySection) return bySection;
  }
  return GENERAL_SECTION;
}

/**
 * Collapse dynamic path segments so route cardinality stays bounded.
 * `/dashboard/orders/8213/edit` → `/dashboard/orders/:id/edit`.
 *
 * Without this the Redis stat hash grows one field per order id ever viewed —
 * an unbounded key that eventually eats the cache. Aggregation is only useful
 * on the ROUTE PATTERN anyway ("what % of order-detail loads fail"), never on
 * one specific id.
 */
const ID_SEGMENT = /^(?:\d+|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|[0-9a-f]{16,})$/i;

export function normalizeRoute(route: string): string {
  const clean = route.split('?')[0].split('#')[0].slice(0, 200);
  const parts = clean.split('/');
  for (let i = 0; i < parts.length; i++) {
    if (ID_SEGMENT.test(parts[i])) parts[i] = ':id';
  }
  return parts.join('/') || '/';
}
