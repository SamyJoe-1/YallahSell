import type { Bucket, DayMetrics, ResolvedRange, Totals } from "./types";
import { parseIso } from "./range";

/**
 * PROTOTYPE DATA SOURCE.
 *
 * Every number on /reports, /insights and /analytics comes from here. It is a
 * deterministic simulator, not `Math.random()` — the same (country, day) pair
 * always yields the same row, on the server and on the client, on every render.
 *
 * That property is not cosmetic:
 *   - React would otherwise hydrate a different chart than it server-rendered;
 *   - a KPI card and the table under it would quote different totals for the
 *     same window, which is exactly the bug this whole file exists to make
 *     impossible;
 *   - and a stakeholder who refreshes the page during a demo would watch the
 *     business change shape underneath them.
 *
 * WIRING THIS TO THE API: replace `seriesFor()` with a fetch of
 * `GET /admin/reports/series?from&to&countries` returning `DayMetrics[]`, and
 * delete the rest. The pages import only `seriesFor`, `totalsOf` and the
 * breakdown helpers — all pure functions of that array plus a seed — so the
 * components above them do not change.
 */

/* -- deterministic randomness --------------------------------------------- */

/** FNV-1a: a cheap, well-spread string hash for seeding. */
function hash(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** mulberry32: 32-bit PRNG, uniform in [0,1), fast, fully reproducible. */
export function rng(seed: string): () => number {
  let a = hash(seed);
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Draw from [min, max) using an already-seeded generator. */
export function between(r: () => number, min: number, max: number): number {
  return min + r() * (max - min);
}

/** Deterministic shuffle that does not mutate the source. */
function shuffled<T>(items: readonly T[], seed: string): T[] {
  const r = rng(seed);
  const out = items.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/* -- the markets we operate in -------------------------------------------- */

export interface Market {
  code: string;
  name: string;
  /** Relative order volume. Morocco is the reference at 1.0. */
  weight: number;
  /** Average delivered order value, USD. */
  aov: number;
  /** Share of shipped orders that arrive (the rest come back). */
  deliveryRate: number;
  /** Share of leads the call centre turns into confirmed orders. */
  confirmRate: number;
}

/**
 * The active COD markets, not the full ISO list. A country picker offering 190
 * options of which 12 have data is a picker that mostly returns empty reports.
 */
export const MARKETS: Market[] = [
  { code: "MA", name: "Morocco", weight: 1.0, aov: 31, deliveryRate: 0.71, confirmRate: 0.63 },
  { code: "SA", name: "Saudi Arabia", weight: 0.86, aov: 58, deliveryRate: 0.82, confirmRate: 0.71 },
  { code: "AE", name: "United Arab Emirates", weight: 0.62, aov: 67, deliveryRate: 0.87, confirmRate: 0.74 },
  { code: "EG", name: "Egypt", weight: 0.74, aov: 22, deliveryRate: 0.68, confirmRate: 0.58 },
  { code: "DZ", name: "Algeria", weight: 0.58, aov: 27, deliveryRate: 0.64, confirmRate: 0.55 },
  { code: "KW", name: "Kuwait", weight: 0.34, aov: 61, deliveryRate: 0.85, confirmRate: 0.73 },
  { code: "QA", name: "Qatar", weight: 0.27, aov: 64, deliveryRate: 0.86, confirmRate: 0.75 },
  { code: "TN", name: "Tunisia", weight: 0.31, aov: 26, deliveryRate: 0.69, confirmRate: 0.6 },
  { code: "JO", name: "Jordan", weight: 0.24, aov: 38, deliveryRate: 0.78, confirmRate: 0.66 },
  { code: "OM", name: "Oman", weight: 0.19, aov: 55, deliveryRate: 0.84, confirmRate: 0.7 },
  { code: "BH", name: "Bahrain", weight: 0.13, aov: 59, deliveryRate: 0.85, confirmRate: 0.72 },
  { code: "IQ", name: "Iraq", weight: 0.29, aov: 33, deliveryRate: 0.61, confirmRate: 0.52 },
];

export const MARKET_BY_CODE = new Map(MARKETS.map((m) => [m.code, m]));

export function marketName(code: string): string {
  return MARKET_BY_CODE.get(code)?.name ?? code;
}

/** Resolve the filter country list. Empty means every market. */
export function selectedMarkets(codes: string[]): Market[] {
  if (codes.length === 0) return MARKETS;
  const set = new Set(codes);
  const picked = MARKETS.filter((m) => set.has(m.code));
  return picked.length > 0 ? picked : MARKETS;
}

/* -- shape of a day -------------------------------------------------------- */

/** The MENA weekend is Fri/Sat, so demand peaks there, not on Sunday. */
export const DOW_FACTOR = [1.01, 0.96, 0.94, 0.95, 1.0, 1.14, 1.09];
/** Rough seasonality: Ramadan/Eid spring lift, summer dip, Q4 peak. */
const MONTH_FACTOR = [0.92, 0.95, 1.08, 1.14, 1.02, 0.9, 0.86, 0.9, 1.0, 1.09, 1.24, 1.18];

/** Growth anchor: the simulated business starts here and trends up. */
const EPOCH = parseIso("2024-01-01").getTime();
const DAY_MS = 86_400_000;

/**
 * "Now", floored to local midnight and pinned at module load.
 *
 * `Date.now()` here would make the settlement curve below drift by
 * milliseconds between one render and the next, so a reload would quietly
 * restate last month's revenue by a few hundred dollars. A report whose past
 * changes when you refresh it is a report nobody can reconcile.
 */
const TODAY_MS = (() => {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d.getTime();
})();

const cache = new Map<string, DayMetrics>();

/**
 * One market-day. Memoised because a 90-day window across 12 markets is 1,080
 * rows that every chart on the page would otherwise recompute for itself.
 */
export function dayMetrics(country: string, date: string): DayMetrics {
  const key = country + "|" + date;
  const hit = cache.get(key);
  if (hit) return hit;

  const m = MARKET_BY_CODE.get(country) ?? MARKETS[0];
  const r = rng(key);
  const d = parseIso(date);
  const age = Math.max(0, (d.getTime() - EPOCH) / DAY_MS);

  const growth = 1 + age * 0.00055;
  const season = DOW_FACTOR[d.getDay()] * MONTH_FACTOR[d.getMonth()];
  const noise = between(r, 0.84, 1.18);

  const visits = Math.round(3800 * m.weight * growth * season * noise);
  const addToCart = Math.round(visits * between(r, 0.105, 0.162));
  const checkout = Math.round(addToCart * between(r, 0.44, 0.57));
  /**
   * Checkout STARTED is not checkout submitted. A COD order form asks for a
   * name, a full address and a phone number on a phone keyboard, and roughly a
   * third of the people who open it never finish — that gap is the single
   * biggest recoverable loss on the Analytics page, so the simulator has to
   * contain it. (An earlier version put leads at ~99% of checkouts, which made
   * the abandonment card read 1% and the whole panel pointless.)
   */
  const leads = Math.round(checkout * between(r, 0.58, 0.76));

  /**
   * Slow operational drift. Confirmation and delivery quality move over WEEKS —
   * a new intake of agents, a carrier swapped on a lane, a bad batch — not day
   * to day. Without it both rates are constants plus noise, so every rate KPI
   * prints "+0.0% vs prev." forever and the compare toggle has nothing to say.
   *
   * Two different phases so the two rates do not move in lockstep, which would
   * read as one underlying cause that does not exist.
   */
  const drift = (phase: number, amplitude: number): number =>
    1 + amplitude * Math.sin((age + phase) / 21.7);
  // Each market carries its own phase offset, so a good month in the Gulf does
  // not coincide with a good month in the Maghreb. Without it every row of the
  // market table rises and falls together, which reads as one platform-wide
  // cause and hides the per-market comparison the table exists for.
  const phase = hash(m.code) % 137;
  const confirmRate = m.confirmRate * drift(phase, 0.1);
  const deliveryRate = Math.min(0.94, m.deliveryRate * drift(phase + 37, 0.08));

  const orders = leads;
  const confirmed = Math.round(orders * confirmRate * between(r, 0.94, 1.06));
  const cancelled = orders - confirmed;
  const shipped = Math.round(confirmed * between(r, 0.93, 0.995));

  /**
   * Recent days are NOT settled. A COD parcel shipped yesterday has not been
   * delivered or returned yet, and a report that pretends otherwise makes the
   * last week of every chart look like a collapse in delivery rate. The
   * maturity curve models that settlement lag instead of hiding it.
   */
  const daysAgo = Math.max(0, (TODAY_MS - d.getTime()) / DAY_MS);
  const maturity = Math.min(1, 0.34 + daysAgo * 0.095);

  const settled = Math.round(shipped * maturity);
  const delivered = Math.round(settled * deliveryRate * between(r, 0.96, 1.04));
  const returned = Math.max(0, settled - delivered);

  const aov = m.aov * between(r, 0.9, 1.12);
  const revenue = Math.round(delivered * aov);
  const cod = Math.round(revenue * between(r, 0.955, 0.995));
  const cogs = Math.round(revenue * between(r, 0.38, 0.47));
  const shippingCost = Math.round(shipped * between(r, 2.6, 4.4));
  const adSpend = Math.round(revenue * between(r, 0.17, 0.29));

  const calls = Math.round(leads * between(r, 1.6, 2.5));
  const answered = Math.round(calls * between(r, 0.71, 0.89));
  const talkMinutes = Math.round(answered * between(r, 2.1, 4.6));

  const row: DayMetrics = {
    date,
    country,
    visits,
    addToCart,
    checkout,
    leads,
    calls,
    answered,
    talkMinutes,
    orders,
    confirmed,
    shipped,
    delivered,
    returned,
    cancelled,
    revenue,
    cod,
    cogs,
    shippingCost,
    adSpend,
  };
  cache.set(key, row);
  return row;
}

const ZERO: Totals = {
  visits: 0,
  addToCart: 0,
  checkout: 0,
  leads: 0,
  calls: 0,
  answered: 0,
  talkMinutes: 0,
  orders: 0,
  confirmed: 0,
  shipped: 0,
  delivered: 0,
  returned: 0,
  cancelled: 0,
  revenue: 0,
  cod: 0,
  cogs: 0,
  shippingCost: 0,
  adSpend: 0,
};

const NUMERIC_KEYS = Object.keys(ZERO) as Array<keyof Totals>;

export function emptyTotals(): Totals {
  return { ...ZERO };
}

export function totalsOf(rows: Array<Totals | DayMetrics>): Totals {
  const out = emptyTotals();
  for (const row of rows) for (const k of NUMERIC_KEYS) out[k] += row[k];
  return out;
}

/** One aggregated row per day across the selected markets. */
export function seriesFor(countries: string[], days: string[]): DayMetrics[] {
  const markets = selectedMarkets(countries);
  return days.map((date) => ({
    ...totalsOf(markets.map((m) => dayMetrics(m.code, date))),
    date,
    country: markets.length === 1 ? markets[0].code : "*",
  }));
}

/** Roll a daily series up into the chart x-axis buckets. */
export function bucketTotals(buckets: Bucket[], rows: DayMetrics[]): Totals[] {
  const byDay = new Map(rows.map((r) => [r.date, r]));
  return buckets.map((b) => totalsOf(b.days.map((d) => byDay.get(d) ?? ZERO)));
}

/** Per-market totals for the whole window: the country breakdown tables. */
export function marketTotals(
  countries: string[],
  days: string[],
): Array<Market & { totals: Totals }> {
  return selectedMarkets(countries)
    .map((m) => ({ ...m, totals: totalsOf(days.map((d) => dayMetrics(m.code, d))) }))
    .sort((a, b) => b.totals.revenue - a.totals.revenue);
}

/* -- breakdowns derived from the window totals ----------------------------- */

/**
 * Every breakdown below splits an ALREADY COMPUTED total. That is what keeps a
 * page internally consistent: the top-products table sums to the same revenue
 * as the KPI card because it is literally a partition of it, not a second
 * simulation that happens to look similar.
 */
export function partition(total: number, weights: number[]): number[] {
  const sum = weights.reduce((a, b) => a + b, 0) || 1;
  const out = weights.map((w) => Math.round((total * w) / sum));
  // Push the rounding residue into the largest slice so the parts add up.
  const drift = Math.round(total) - out.reduce((a, b) => a + b, 0);
  if (out.length > 0) {
    let big = 0;
    for (let i = 1; i < out.length; i++) if (out[i] > out[big]) big = i;
    out[big] += drift;
  }
  return out;
}

const CATEGORIES = ["Electronics", "Beauty & Care", "Home & Kitchen", "Fitness", "Accessories", "Pets"];

/**
 * The catalogue, with each product's category stated rather than hashed out of
 * its name. A hash is deterministic, which was the requirement, but it filed
 * "PetPal Grooming Glove" under Electronics — and a demo where the categories
 * are visibly wrong teaches the room to distrust every other number on screen.
 */
const PRODUCTS: Array<{ name: string; category: string }> = [
  { name: "Aurora LED Strip 5m", category: "Electronics" },
  { name: "PulseFit Smart Watch", category: "Electronics" },
  { name: "NovaGrip Phone Holder", category: "Accessories" },
  { name: "SilkTouch Hair Dryer", category: "Beauty & Care" },
  { name: "ZenBrew Coffee Frother", category: "Home & Kitchen" },
  { name: "TrailMax Hiking Backpack", category: "Accessories" },
  { name: "LumenPro Ring Light", category: "Electronics" },
  { name: "AquaSeal Bottle 750ml", category: "Fitness" },
  { name: "CloudRest Memory Pillow", category: "Home & Kitchen" },
  { name: "SnapCharge 20k Power Bank", category: "Electronics" },
  { name: "PetPal Grooming Glove", category: "Pets" },
  { name: "ChefEdge Knife Set", category: "Home & Kitchen" },
  { name: "GlowUp Facial Roller", category: "Beauty & Care" },
  { name: "DriftSound Earbuds Pro", category: "Electronics" },
  { name: "FlexCore Resistance Kit", category: "Fitness" },
];

export interface ProductRow {
  sku: string;
  name: string;
  category: string;
  country: string;
  orders: number;
  delivered: number;
  returned: number;
  revenue: number;
  margin: number;
}

/** Top sellers for the window: a partition of the window real totals. */
export function topProducts(countries: string[], range: ResolvedRange, limit = 10): ProductRow[] {
  const seed = "products|" + countries.join(",") + "|" + range.from + "|" + range.to;
  const t = totalsOf(seriesFor(countries, range.days));
  const picked = shuffled(PRODUCTS, seed).slice(0, limit);
  const r = rng(seed);

  // Pareto-ish: the head takes most of it, which is what a real catalogue does.
  const weights = picked.map((_, i) => Math.pow(0.72, i) * between(r, 0.85, 1.15));
  const revenues = partition(t.revenue * 0.82, weights);
  const orders = partition(t.orders * 0.82, weights);
  const markets = selectedMarkets(countries);

  return picked.map(({ name, category }, i) => {
    const rr = rng(seed + "|" + name);
    return {
      sku: "SKU-" + ((hash(name) % 90000) + 10000),
      name,
      category,
      country: markets[hash(name + "|c") % markets.length].code,
      orders: orders[i],
      delivered: Math.round(orders[i] * between(rr, 0.6, 0.88)),
      returned: Math.max(0, Math.round(orders[i] * between(rr, 0.08, 0.24))),
      revenue: revenues[i],
      margin: between(rr, 0.22, 0.48),
    };
  });
}

export interface AgentRow {
  name: string;
  team: string;
  calls: number;
  answered: number;
  confirmed: number;
  revenue: number;
  avgTalk: number;
  sla: number;
}

const AGENT_NAMES = [
  "Yasmine Berrada",
  "Omar Al-Fahad",
  "Salma Toumi",
  "Karim Haddad",
  "Nour El-Sayed",
  "Rania Kettani",
  "Bilal Cherkaoui",
  "Hiba Mansour",
  "Ayoub Zerouali",
  "Lina Darwish",
  "Tarek Ben Ali",
  "Amina Zahra",
];
const TEAMS = ["Maghreb", "Gulf", "Levant"];

/** Call-centre leaderboard: partitions the window calls and confirmations. */
export function agentPerformance(countries: string[], range: ResolvedRange): AgentRow[] {
  const seed = "agents|" + countries.join(",") + "|" + range.from + "|" + range.to;
  const t = totalsOf(seriesFor(countries, range.days));
  const names = shuffled(AGENT_NAMES, seed);
  const r = rng(seed);
  const weights = names.map(() => between(r, 0.55, 1.45));
  const calls = partition(t.calls, weights);
  const confirmed = partition(t.confirmed, weights);
  const revenue = partition(t.revenue, weights);

  return names
    .map((name, i) => {
      const rr = rng(seed + "|" + name);
      return {
        name,
        team: TEAMS[hash(name) % TEAMS.length],
        calls: calls[i],
        answered: Math.round(calls[i] * between(rr, 0.7, 0.93)),
        confirmed: confirmed[i],
        revenue: revenue[i],
        avgTalk: between(rr, 1.8, 5.4),
        sla: between(rr, 0.72, 0.98),
      };
    })
    .sort((a, b) => b.confirmed - a.confirmed);
}

export interface CarrierRow {
  name: string;
  delivered: number;
  inTransit: number;
  returned: number;
  onTime: number;
  avgDays: number;
  costPerParcel: number;
}

/**
 * `share` is volume; `quality` is how much better or worse than the platform
 * average that carrier actually delivers.
 *
 * Two dials, not one. Splitting delivered AND returned by the same weight
 * vector gives every carrier the identical delivery rate — the scorecard then
 * ranks six carriers that are all exactly 76.6%, which is a table that exists
 * to answer a question it has been rigged to never answer.
 */
const CARRIERS = [
  { name: "Aramex", share: 0.9, quality: 1.08 },
  { name: "SMSA Express", share: 1.5, quality: 1.11 },
  { name: "Yalidine", share: 1.2, quality: 0.94 },
  { name: "Bosta", share: 0.8, quality: 0.86 },
  { name: "Naqel", share: 1.1, quality: 1.02 },
  { name: "Sendit", share: 0.7, quality: 0.79 },
];

export function carrierPerformance(countries: string[], range: ResolvedRange): CarrierRow[] {
  const seed = "carriers|" + countries.join(",") + "|" + range.from + "|" + range.to;
  const t = totalsOf(seriesFor(countries, range.days));
  const r = rng(seed);

  const weights = CARRIERS.map((c) => c.share * between(r, 0.85, 1.15));
  // Settled parcels first, then split each carrier's own pile into delivered
  // and returned by ITS rate — so the rates differ while the column totals
  // still reconcile with the fulfilment figures on the Reports page.
  const settled = Math.max(0, t.delivered + t.returned);
  const parcels = partition(settled, weights);
  const inTransit = partition(Math.max(0, t.shipped - settled), weights);

  const platformRate = settled > 0 ? t.delivered / settled : 0;
  const raw = parcels.map((p, i) => p * Math.min(0.98, platformRate * CARRIERS[i].quality));
  const rawSum = raw.reduce((a, b) => a + b, 0) || 1;
  // Rescale so the parts still add up to the window's real delivered count.
  const scale = t.delivered / rawSum;

  return CARRIERS.map((c, i) => {
    const rr = rng(seed + "|" + c.name);
    const delivered = Math.min(parcels[i], Math.round(raw[i] * scale));
    return {
      name: c.name,
      delivered,
      inTransit: inTransit[i],
      returned: Math.max(0, parcels[i] - delivered),
      // On-time and cost track quality: a carrier that loses parcels is rarely
      // the one hitting its promised window, and cheap lanes are cheap for a
      // reason. Independent random draws here would produce the cheapest,
      // fastest, most reliable carrier by accident.
      onTime: Math.min(0.98, between(rr, 0.72, 0.88) * c.quality),
      avgDays: between(rr, 1.6, 4.2) / c.quality,
      costPerParcel: between(rr, 2.1, 3.6) * c.quality,
    };
  }).sort((a, b) => b.delivered - a.delivered);
}

export interface ChannelRow {
  name: string;
  visits: number;
  orders: number;
  revenue: number;
  spend: number;
}

/**
 * `w` is share of TRAFFIC; `cr` and `aov` are that traffic's quality relative
 * to the site average.
 *
 * Three separate dials, not one, because splitting visits, orders and revenue
 * by the same weight vector gives every channel the identical conversion rate
 * and the identical ROAS — which is exactly what the earlier version did, and
 * a channel table where every row converts at 6.50% answers no question at all.
 * Intent-led channels (search, direct) convert and spend better than
 * interruption-led ones (paid social); that difference IS the analysis.
 */
const CHANNELS = [
  { name: "Meta Ads", w: 3.4, cr: 0.82, aov: 0.94, paid: true },
  { name: "TikTok Ads", w: 2.6, cr: 0.68, aov: 0.86, paid: true },
  { name: "Google Search", w: 1.5, cr: 1.42, aov: 1.08, paid: true },
  { name: "Organic Search", w: 1.2, cr: 1.55, aov: 1.12, paid: false },
  { name: "Direct", w: 0.8, cr: 1.78, aov: 1.24, paid: false },
  { name: "Referral / Affiliate", w: 0.6, cr: 1.24, aov: 1.02, paid: false },
];

export function channelBreakdown(countries: string[], range: ResolvedRange): ChannelRow[] {
  const seed = "channels|" + countries.join(",") + "|" + range.from + "|" + range.to;
  const t = totalsOf(seriesFor(countries, range.days));
  const r = rng(seed);

  const trafficWeights = CHANNELS.map((c) => c.w * between(r, 0.85, 1.15));
  const visits = partition(t.visits, trafficWeights);

  // Orders follow traffic MULTIPLIED by that traffic's conversion quality, and
  // revenue follows orders multiplied by its basket size. Each stage is derived
  // from the one before it, so the table still sums to the window's real totals.
  const orders = partition(
    t.orders,
    visits.map((v, i) => v * CHANNELS[i].cr),
  );
  const revenue = partition(
    t.revenue,
    orders.map((o, i) => o * CHANNELS[i].aov),
  );
  // Spend is only allocated to channels that HAVE spend. Organic and direct get
  // zero, so their ROAS is undefined rather than infinite — see the table.
  const spend = partition(
    t.adSpend,
    CHANNELS.map((c, i) => (c.paid ? visits[i] * between(r, 0.85, 1.2) : 0)),
  );

  return CHANNELS.map((c, i) => ({
    name: c.name,
    visits: visits[i],
    orders: orders[i],
    revenue: revenue[i],
    spend: spend[i],
  }));
}

export function deviceSplit(
  countries: string[],
  range: ResolvedRange,
): Array<{ name: string; value: number }> {
  const t = totalsOf(seriesFor(countries, range.days));
  const parts = partition(t.visits, [7.4, 2.1, 0.5]);
  return [
    { name: "Mobile", value: parts[0] },
    { name: "Desktop", value: parts[1] },
    { name: "Tablet", value: parts[2] },
  ];
}

export function categorySplit(
  countries: string[],
  range: ResolvedRange,
): Array<{ name: string; value: number }> {
  const seed = "cats|" + countries.join(",") + "|" + range.from;
  const t = totalsOf(seriesFor(countries, range.days));
  const r = rng(seed);
  const weights = CATEGORIES.map(() => between(r, 0.5, 2.2));
  const parts = partition(t.revenue, weights);
  return CATEGORIES.map((name, i) => ({ name, value: parts[i] })).sort((a, b) => b.value - a.value);
}

/**
 * Calls per hour x weekday: the staffing heatmap. Scaled so the grid sums to
 * the window real call volume rather than to an invented constant.
 */
export function callHeatmap(countries: string[], range: ResolvedRange): number[][] {
  const seed = "heat|" + countries.join(",") + "|" + range.from + "|" + range.to;
  const t = totalsOf(seriesFor(countries, range.days));
  const r = rng(seed);
  // Dead overnight, a late-morning peak, an evening second wave.
  const hourShape = [
    0.02, 0.01, 0.01, 0.01, 0.02, 0.05, 0.12, 0.3, 0.62, 0.88, 1.0, 0.96, 0.74, 0.62, 0.78, 0.9,
    0.95, 0.88, 0.8, 0.68, 0.5, 0.32, 0.16, 0.06,
  ];
  const raw = DOW_FACTOR.map((dw) =>
    hourShape.map((hw, h) => dw * hw * between(r, 0.82, 1.2) * (h >= 8 && h <= 20 ? 1 : 0.6)),
  );
  const sum = raw.flat().reduce((a, b) => a + b, 0) || 1;
  return raw.map((row) => row.map((v) => Math.round((v / sum) * t.calls)));
}

const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export interface CohortRow {
  cohort: string;
  size: number;
  /** Repeat rate per month since acquisition. `null` = that month has not happened. */
  cells: Array<number | null>;
}

/**
 * Monthly acquisition cohorts and their repeat rate over following months.
 * `null` marks a cell in the future: a cohort cannot have month-4 retention
 * before month 4 has happened, and painting it as 0% invents a cliff.
 */
export function cohortRetention(countries: string[], range: ResolvedRange): CohortRow[] {
  const seed = "cohort|" + countries.join(",");
  const t = totalsOf(seriesFor(countries, range.days));
  const span = 6;
  const now = parseIso(range.to);
  const rows: CohortRow[] = [];

  for (let i = span - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const label = MONTH_NAMES[d.getMonth()] + " " + d.getFullYear();
    const r = rng(seed + "|" + label);
    const size = Math.round((t.delivered / span) * between(r, 0.7, 1.3));
    const cells: Array<number | null> = [];
    let value = 1;
    for (let m = 0; m < span; m++) {
      if (m > i) {
        cells.push(null);
        continue;
      }
      if (m > 0) value *= between(r, 0.42, 0.78) + m * 0.03;
      cells.push(Math.min(1, value));
    }
    rows.push({ cohort: label, size, cells });
  }
  return rows;
}
