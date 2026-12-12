"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.LOG_SECTION_IDS = exports.LOG_SECTIONS = exports.GENERAL_SECTION = void 0;
exports.isKnownSection = isKnownSection;
exports.getSection = getSection;
exports.resolveSection = resolveSection;
exports.normalizeRoute = normalizeRoute;
exports.GENERAL_SECTION = 'general';
exports.LOG_SECTIONS = [
    {
        id: 'auth',
        label: 'Authentication',
        description: 'Login, register, tokens & sessions, OTP, password reset, permissions.',
        ops: [
            'login',
            'register',
            'refresh',
            'logout',
            'verifyemail',
            'resendverification',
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
        description: 'Product listing, detail, search, sections/rails, media, drafts.',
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
        description: 'Shopify, Google Sheets, delivery-company APIs, webhooks, outbound syncs.',
        ops: ['integration', 'shopify', 'googlesheet', 'webhook', 'sync'],
        routes: ['/dashboard/integrations'],
    },
    {
        id: 'jobs',
        label: 'Jobs & cron',
        description: 'Scheduled tasks, background workers, queue consumers, retention sweeps.',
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
        description: 'Dashboard audit trail producer. Healthy operation writes NOTHING here — ' +
            'activity rows go to the activity_log table. Lines in this section mean ' +
            'the buffer saturated or every sink refused, and each one carries the ' +
            'spilled event so it can be recovered.',
        ops: ['activity', 'activityfeed'],
        routes: ['/dashboard/activity'],
    },
    {
        id: 'infra',
        label: 'Infrastructure',
        description: 'Database connectivity, process-level faults, boot/shutdown, external deps.',
    },
    {
        id: 'frontend',
        label: 'Frontend',
        description: 'Browser-side faults reported by the client: render crashes, unhandled rejections, chunk load failures.',
    },
    {
        id: exports.GENERAL_SECTION,
        label: 'General',
        description: 'Unclassified — anything the router could not attribute to a domain. Always inspect this bucket first when something is missing elsewhere.',
    },
];
exports.LOG_SECTION_IDS = exports.LOG_SECTIONS.map((s) => s.id);
const SECTION_BY_ID = new Map(exports.LOG_SECTIONS.map((s) => [s.id, s]));
function isKnownSection(id) {
    return SECTION_BY_ID.has(id);
}
function getSection(id) {
    return SECTION_BY_ID.get(id);
}
const OP_INDEX = new Map();
const ROUTE_RULES = [];
for (const section of exports.LOG_SECTIONS) {
    for (const op of section.ops ?? []) {
        const bucket = op.slice(0, 3);
        const list = OP_INDEX.get(bucket);
        const rule = { prefix: op, section: section.id };
        if (list)
            list.push(rule);
        else
            OP_INDEX.set(bucket, [rule]);
    }
    for (const route of section.routes ?? []) {
        ROUTE_RULES.push({ prefix: route, section: section.id });
    }
}
ROUTE_RULES.sort((a, b) => b.prefix.length - a.prefix.length);
function sectionForOp(op) {
    const name = op.toLowerCase();
    const candidates = OP_INDEX.get(name.slice(0, 3));
    if (!candidates)
        return undefined;
    for (const rule of candidates) {
        if (name.startsWith(rule.prefix))
            return rule.section;
    }
    return undefined;
}
function sectionForRoute(route) {
    const path = route.toLowerCase();
    for (const rule of ROUTE_RULES) {
        if (path.startsWith(rule.prefix))
            return rule.section;
    }
    return undefined;
}
function resolveSection(input) {
    if (input.section && SECTION_BY_ID.has(input.section))
        return input.section;
    if (input.op) {
        const bySection = sectionForOp(input.op);
        if (bySection)
            return bySection;
    }
    if (input.route) {
        const bySection = sectionForRoute(input.route);
        if (bySection)
            return bySection;
    }
    return exports.GENERAL_SECTION;
}
const ID_SEGMENT = /^(?:\d+|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|[0-9a-f]{16,})$/i;
function normalizeRoute(route) {
    const clean = route.split('?')[0].split('#')[0].slice(0, 200);
    const parts = clean.split('/');
    for (let i = 0; i < parts.length; i++) {
        if (ID_SEGMENT.test(parts[i]))
            parts[i] = ':id';
    }
    return parts.join('/') || '/';
}
//# sourceMappingURL=log-sections.js.map