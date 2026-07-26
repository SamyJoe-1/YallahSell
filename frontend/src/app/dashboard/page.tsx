import { redirect } from "next/navigation";

/**
 * `/dashboard` is no longer a page — Get Started is the home of the dashboard.
 *
 * This stays as a redirect rather than being deleted, because `/dashboard` is
 * the URL that already exists in the wild: old bookmarks, the address bar habit
 * of everyone who has used the app so far, and any link written before this
 * change. Deleting the route turns all of those into a 404 to buy nothing.
 *
 * It is a server redirect, so it costs one 307 and never paints — no shell
 * flash, no client round-trip. Callers that navigate internally should link to
 * `/dashboard/get-started` directly and skip the hop.
 */
export default function DashboardIndex() {
  redirect("/dashboard/get-started");
}
