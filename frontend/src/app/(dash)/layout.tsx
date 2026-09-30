import type { Metadata } from "next";
import { DashboardShell } from "@/components/shell/DashboardShell";
import { QueryParkScript } from "@/components/shell/QueryParkScript";

export const metadata: Metadata = {
  // Composes with the root layout's `%s · YallahSell` template.
  title: "Dashboard",
  // Admin lists are private data behind auth. Even indexed as a 401 they have
  // no business in a search result, and the URLs themselves leak structure.
  robots: { index: false, follow: false },
};

/**
 * Flat admin routes — /users, /products, /countries — inside a route GROUP, so
 * the URL carries no `/dashboard` prefix while every page still renders in the
 * shell.
 *
 * ONE tree for admin and merchant, deliberately. Both roles open the same
 * `/products`; what differs is which rows, columns and actions the API returns
 * and which sidebar entries `visibleSections()` renders. A second tree would
 * mean two of every page, and the copy that gets forgotten is the one with the
 * security fix in it.
 */
export default function DashLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <QueryParkScript />
      <DashboardShell>{children}</DashboardShell>
    </>
  );
}
