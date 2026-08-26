/**
 * Cross-property wiring — this app lives on products.<domain>, project 1 lives
 * on the apex domain. Every link between the two goes through these constants
 * so a domain change is one env edit, never a grep-and-pray.
 */
export const SITE = {
  name: "YallahSell Products",
  /** This app's own canonical origin (the subdomain). */
  url: process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3001",
  /** Project 1 — the main marketing/dashboard property. */
  mainUrl: process.env.NEXT_PUBLIC_MAIN_URL ?? "http://localhost:3000",
} as const;

/** Links INTO project 1 (absolute — it is a different deployment). */
export const MAIN_LINKS = {
  home: SITE.mainUrl,
  dropshipping: `${SITE.mainUrl}/services/dropshipping`,
  about: `${SITE.mainUrl}/about`,
  services: `${SITE.mainUrl}/services`,
  faq: `${SITE.mainUrl}/faq`,
  contact: `${SITE.mainUrl}/contact`,
  terms: `${SITE.mainUrl}/terms`,
  privacy: `${SITE.mainUrl}/privacy`,
  register: `${SITE.mainUrl}/register`,
} as const;

/** Same number project 1 publishes — one contact point across both properties. */
export const CONTACT = {
  whatsapp: "https://wa.me/966570473343",
  whatsappDisplay: "+(966) 57 047 3343",
  /** `tel:` link for the same number — E.164, no formatting. */
  phoneTel: "tel:+966570473343",
} as const;

/**
 * Where GraphQL requests go — resolved per execution context, never baked.
 *
 * `NEXT_PUBLIC_*` variables are INLINED INTO THE BUNDLE at `next build`; they
 * are not read at runtime. Under Docker that means `-e NEXT_PUBLIC_GRAPHQL_URL`
 * changes nothing and a production build happily calls `http://localhost:4000`.
 *
 *  - Browser → same-origin `/graphql`. Nothing to configure, so nothing to
 *    bake: one image is correct in every environment. Caddy forwards it in
 *    production, the `rewrites()` in next.config.ts forwards it in dev. Also
 *    removes the CORS preflight from every catalog request.
 *
 *  - Server (Server Components, ISR revalidation, sitemap/robots) → absolute,
 *    because there is no origin to be relative to. `INTERNAL_GRAPHQL_URL` has
 *    no `NEXT_PUBLIC_` prefix precisely so it is read at RUNTIME, and it points
 *    at the API container directly, skipping the proxy hop.
 *
 * A function, not a const: a const is evaluated at import time — on the server
 * that is process start, before the environment is guaranteed populated.
 */
export function graphqlUrl(): string {
  if (typeof window !== "undefined") return "/graphql";
  // `127.0.0.1`, not `localhost`: on Windows, Node resolves `localhost` to
  // `::1` first and does not fall back to IPv4 on refusal, so if the API
  // (bound to `0.0.0.0`, IPv4-only — see PrismaService) isn't also listening
  // on `::1`, every request fails outright with a generic "fetch failed"
  // that carries no indication it was a loopback resolution problem.
  return process.env.INTERNAL_GRAPHQL_URL ?? "http://127.0.0.1:4000/graphql";
}
