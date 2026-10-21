"use client";

import * as React from "react";
import type { Money } from "./catalog";
import type { LandingOffer } from "./landing";

/**
 * The store cart (084) — in the visitor's browser, per store.
 *
 * WHY THE BROWSER AND NOT THE SERVER: a COD visitor has no account, and a
 * server-side cart would be a row per anonymous visitor (plus a cookie to find
 * it again) for something the checkout re-prices from scratch anyway. Nothing
 * here is trusted: the checkout sends page id + SKU code + quantity, and the
 * server prices every line from its own page and ladder.
 *
 * An external store read through `useSyncExternalStore` — one source of truth
 * for the header badge, the drawer, the cart page and the checkout, updating
 * across tabs through the `storage` event.
 */

export interface CartLine {
  pageId: string;
  slug: string;
  skuCode: string;
  title: string;
  /** "Black · M" — empty for a single-variety product. */
  variety: string;
  image?: string | null;
  unit: Money;
  offers: LandingOffer[];
  qty: number;
  countryCode: string;
}

const key = (store: string) => `ys-cart:${store}`;
const listeners = new Set<() => void>();
const cache = new Map<string, { raw: string | null; lines: CartLine[] }>();
const EMPTY: CartLine[] = [];

function read(store: string): CartLine[] {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(key(store));
  } catch {
    return EMPTY;
  }
  const hit = cache.get(store);
  if (hit && hit.raw === raw) return hit.lines;
  let lines: CartLine[] = EMPTY;
  try {
    const parsed = raw ? (JSON.parse(raw) as CartLine[]) : [];
    lines = Array.isArray(parsed) ? parsed.filter((l) => l && l.pageId && l.skuCode && l.qty > 0) : EMPTY;
  } catch {
    lines = EMPTY;
  }
  cache.set(store, { raw, lines });
  return lines;
}

function write(store: string, lines: CartLine[]): void {
  try {
    localStorage.setItem(key(store), JSON.stringify(lines));
  } catch {
    /* private mode — the cart lives for this render only */
  }
  listeners.forEach((l) => l());
}

function subscribe(cb: () => void): () => void {
  listeners.add(cb);
  const onStorage = (e: StorageEvent) => {
    if (e.key?.startsWith("ys-cart:")) cb();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(cb);
    window.removeEventListener("storage", onStorage);
  };
}

/* ── Minor-unit money, never float (433.50 × 3 is 1300.4999… in IEEE-754) ── */
const toMinor = (a: string) => {
  const [i, f = ""] = a.replace("-", "").split(".");
  return Number(i) * 100 + Number((f + "00").slice(0, 2));
};
const fromMinor = (n: number) => (n / 100).toFixed(2);

/** Same rule as the server's `totalFor`: an exact ladder rung, else unit × qty. */
export function lineTotal(l: Pick<CartLine, "unit" | "qty" | "offers">): Money {
  const rung = l.offers.find((o) => o.qty === l.qty);
  return { ...l.unit, amount: rung ? rung.total : fromMinor(toMinor(l.unit.amount) * l.qty) };
}

export function useCart(store: string) {
  const lines = React.useSyncExternalStore(
    subscribe,
    () => read(store),
    () => EMPTY,
  );

  const count = lines.reduce((n, l) => n + l.qty, 0);
  const subtotal: Money | null = lines.length
    ? {
        ...lines[0].unit,
        amount: fromMinor(lines.reduce((s, l) => s + toMinor(lineTotal(l).amount), 0)),
      }
    : null;

  const add = React.useCallback(
    (line: CartLine, opts?: { replace?: boolean }): "added" | "country" => {
      const cur = opts?.replace ? [] : read(store);
      if (cur.length && cur[0].countryCode !== line.countryCode) return "country";
      const i = cur.findIndex((l) => l.pageId === line.pageId && l.skuCode === line.skuCode);
      const next =
        i >= 0
          ? cur.map((l, j) => (j === i ? { ...l, qty: Math.min(20, l.qty + line.qty) } : l))
          : [...cur, { ...line, qty: Math.min(20, line.qty) }];
      write(store, next);
      return "added";
    },
    [store],
  );

  const setQty = React.useCallback(
    (pageId: string, skuCode: string, qty: number) => {
      write(
        store,
        read(store)
          .map((l) => (l.pageId === pageId && l.skuCode === skuCode ? { ...l, qty: Math.min(20, qty) } : l))
          .filter((l) => l.qty > 0),
      );
    },
    [store],
  );

  const remove = React.useCallback(
    (pageId: string, skuCode: string) =>
      write(store, read(store).filter((l) => !(l.pageId === pageId && l.skuCode === skuCode))),
    [store],
  );

  const clear = React.useCallback(() => write(store, []), [store]);

  return { lines, count, subtotal, add, setQty, remove, clear };
}

/* ── The drawer is opened from anywhere (cards, PDP, header) ─────────────── */

const drawerListeners = new Set<() => void>();
let drawerOpen = false;
export function openCartDrawer(): void {
  drawerOpen = true;
  drawerListeners.forEach((l) => l());
}
export function closeCartDrawer(): void {
  drawerOpen = false;
  drawerListeners.forEach((l) => l());
}
export function useCartDrawer(): boolean {
  return React.useSyncExternalStore(
    (cb) => {
      drawerListeners.add(cb);
      return () => drawerListeners.delete(cb);
    },
    () => drawerOpen,
    () => false,
  );
}
