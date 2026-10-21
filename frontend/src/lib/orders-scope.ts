"use client";

import { usePathname } from "next/navigation";

/**
 * Cold Orders = the Orders section, re-mounted under `/orders/cold`.
 *
 * There is ONE implementation of the queue, the order view, create and import.
 * The cold routes re-export those pages, and the pages ask this module where
 * they are mounted: the route alone decides whether the in-house ("YallahSell
 * Merchants") accounts' orders are the only thing shown or are left out. Nothing
 * is cloned, so a fix to the orders queue is a fix to both.
 */
export const ORDERS_BASE = "/orders";
export const COLD_ORDERS_BASE = "/orders/cold";

/**
 * Merchants Orders = the same normal queue (in-house accounts left out, every
 * country, every order type) mounted at its own route, so the sidebar can give
 * it a row of its own and highlight it. It is NOT a different partition: the
 * API gets no `cold` flag, exactly as on `/orders`.
 */
export const MERCHANTS_ORDERS_BASE = "/orders/merchants";

export function isColdPath(pathname: string | null | undefined): boolean {
  return (
    pathname === COLD_ORDERS_BASE ||
    (pathname ?? "").startsWith(`${COLD_ORDERS_BASE}/`)
  );
}

export function isMerchantsPath(pathname: string | null | undefined): boolean {
  return (
    pathname === MERCHANTS_ORDERS_BASE ||
    (pathname ?? "").startsWith(`${MERCHANTS_ORDERS_BASE}/`)
  );
}

/** Where the current page is mounted, and the prefix its links must keep. */
export function useOrdersScope(): { cold: boolean; merchants: boolean; base: string } {
  const pathname = usePathname();
  const cold = isColdPath(pathname);
  const merchants = isMerchantsPath(pathname);
  return {
    cold,
    merchants,
    base: cold ? COLD_ORDERS_BASE : merchants ? MERCHANTS_ORDERS_BASE : ORDERS_BASE,
  };
}
