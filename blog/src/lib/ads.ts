/**
 * Ad placement registry — WHERE ads can be and HOW BIG each box is.
 *
 * Every slot reserves its exact box before any ad code runs (min-height +
 * aspect), so an ad filling in can never shift the page: CLS stays 0 whether
 * the slot fills, stays empty, or is blocked. Sizes are the IAB standard units
 * AdSense and direct buyers actually sell.
 *
 * Keys must match backend BLOG_AD_SLOT_KEYS and the 001 seed.
 */
export interface SlotSize {
  w: number;
  h: number;
}
export interface SlotSpec {
  /** ≥ 768px */
  desktop: SlotSize | null;
  /** < 768px */
  mobile: SlotSize | null;
  label: string;
}

export const AD_SLOTS = {
  home_top: { desktop: { w: 728, h: 90 }, mobile: { w: 320, h: 100 }, label: "Leaderboard" },
  home_infeed: { desktop: { w: 300, h: 250 }, mobile: { w: 300, h: 250 }, label: "In-feed card" },
  home_sidebar: { desktop: { w: 300, h: 600 }, mobile: null, label: "Half page" },
  post_top: { desktop: { w: 728, h: 90 }, mobile: { w: 320, h: 100 }, label: "Leaderboard" },
  post_incontent_1: { desktop: { w: 336, h: 280 }, mobile: { w: 300, h: 250 }, label: "In-article" },
  post_incontent_2: { desktop: { w: 336, h: 280 }, mobile: { w: 300, h: 250 }, label: "In-article" },
  post_sidebar: { desktop: { w: 300, h: 600 }, mobile: null, label: "Half page (sticky)" },
  post_bottom: { desktop: { w: 728, h: 90 }, mobile: { w: 300, h: 250 }, label: "End of article" },
  category_top: { desktop: { w: 728, h: 90 }, mobile: { w: 320, h: 100 }, label: "Leaderboard" },
  mobile_anchor: { desktop: null, mobile: { w: 320, h: 50 }, label: "Mobile anchor" },
} as const satisfies Record<string, SlotSpec>;

export type SlotKey = keyof typeof AD_SLOTS;

export function isSlotKey(k: string): k is SlotKey {
  return Object.prototype.hasOwnProperty.call(AD_SLOTS, k);
}

/**
 * Weighted pick among creatives. `rand` is injectable for tests; production
 * calls it once per page view on the client so a static (ISR) page still
 * rotates creatives.
 */
export function pickWeighted<T extends { weight: number }>(items: T[], rand = Math.random()): T | null {
  const total = items.reduce((s, i) => s + Math.max(0, i.weight), 0);
  if (!items.length || total <= 0) return null;
  let r = rand * total;
  for (const it of items) {
    r -= Math.max(0, it.weight);
    if (r < 0) return it;
  }
  return items[items.length - 1];
}

/**
 * Split stored article HTML at the in-content anchors the backend placed
 * (`<div data-ys-slot="post_incontent_1"></div>`), so the page can render the
 * real ad component between the parts.
 */
export function splitAtSlots(html: string): Array<{ html: string } | { slot: SlotKey }> {
  const out: Array<{ html: string } | { slot: SlotKey }> = [];
  const re = /<div data-ys-slot="([a-z0-9_]+)"><\/div>/g;
  let last = 0;
  for (let m = re.exec(html); m; m = re.exec(html)) {
    if (m.index > last) out.push({ html: html.slice(last, m.index) });
    if (isSlotKey(m[1])) out.push({ slot: m[1] });
    last = m.index + m[0].length;
  }
  if (last < html.length) out.push({ html: html.slice(last) });
  return out;
}
