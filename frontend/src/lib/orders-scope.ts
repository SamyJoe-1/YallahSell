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

export function isColdPath(pathname: string | null | undefined): boolean {
  return (
    pathname === COLD_ORDERS_BASE ||
    (pathname ?? "").startsWith(`${COLD_ORDERS_BASE}/`)
  );
}

/** Where the current page is mounted, and the prefix its links must keep. */
export function useOrdersScope(): { cold: boolean; base: string } {
  const cold = isColdPath(usePathname());
  return { cold, base: cold ? COLD_ORDERS_BASE : ORDERS_BASE };
}
