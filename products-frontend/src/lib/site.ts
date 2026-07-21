/**
 * Cross-property wiring — this app lives on products.<domain>, project 1 lives
 * on the apex domain. Every link between the two goes through these constants
 * so a domain change is one env edit, never a grep-and-pray.
 */
export const SITE = {
  name: "ClickShare Products",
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
} as const;

export const GRAPHQL_URL =
  process.env.NEXT_PUBLIC_GRAPHQL_URL ?? "http://localhost:4000/graphql";
