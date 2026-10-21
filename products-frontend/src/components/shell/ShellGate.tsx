"use client";

import { usePathname } from "next/navigation";

/**
 * Hides the storefront chrome on routes that must own the whole screen.
 *
 * Today that is `/lp/*` — the COD landing pages. A conversion page whose job
 * is to funnel one decision into one form cannot carry a navbar offering
 * search, categories and a link to the seller catalogue: every one of those is
 * an exit, and the page's entire layout budget assumes it has none.
 *
 * This is the minimal-risk version. The structurally right answer is a second
 * ROOT layout via route groups, which would keep `Navbar`/`Footer` and their
 * client dependencies out of this route's JavaScript altogether rather than
 * merely out of its DOM. That requires relocating every existing route into a
 * group, so it is a restructure to decide on, not a change to slip in.
 */
// 083 — `/s/*` too: a merchant STORE is his shop, under his brand. Our
// navbar there would advertise the seller catalogue he sources from.
const BARE_PREFIXES = ["/lp/", "/s/"];

export function ShellGate({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() ?? "";
  if (BARE_PREFIXES.some((p) => pathname.startsWith(p))) return null;
  return <>{children}</>;
}
