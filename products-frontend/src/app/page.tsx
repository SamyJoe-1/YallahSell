import type { Metadata } from "next";
import { HomePageBody, homeMetadata } from "@/components/home/HomePageBody";

export const metadata: Metadata = homeMetadata("en");

// ISR ceiling, not the refresh mechanism. Admin writes push to
// /api/revalidate (see StorefrontPublisherService), which marks the `catalog`
// tag stale and regenerates this page in the background within seconds of a
// Save. This number is what happens if that push never arrives — it used to be
// 60s, which meant re-rendering the homepage 1,440 times a day for a catalog
// that changes a few dozen times a week.
export const revalidate = 3600;

// ▲ NOT PRERENDERED AT BUILD TIME — ON PURPOSE.
//
// This route fetches the catalog, and `docker build` runs with NO backend
// reachable: INTERNAL_GRAPHQL_URL is a RUNTIME variable (see the Dockerfile —
// only NEXT_PUBLIC_* are build args), so `graphqlUrl()` falls back to
// http://localhost:4000 and the connection is refused inside the builder.
//
// The fetch failure does not fail the build, because the view degrades to
// CatalogError by design. So the BUILD BAKED THE ERROR SCREEN INTO STATIC HTML
// and served it to every visitor until the ISR window elapsed — the homepage
// was down for an hour after every single deploy while /all-products (dynamic)
// was fine, and nothing was logged anywhere because no render ever ran at
// runtime. That is exactly the 2026-08-24 outage.
//
// `force-dynamic` moves the first render to the first REQUEST, where the
// backend is reachable. `fetchCache` is pinned back to "default-cache" because
// force-dynamic otherwise flips fetches to no-store, which would send every
// visitor to MySQL — the `revalidate` above stays the real caching mechanism.
export const dynamic = "force-dynamic";
export const fetchCache = "default-cache";


export default async function HomePage() {
  return <HomePageBody locale="en" />;
}
