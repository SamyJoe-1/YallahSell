# Products Frontend — Tech Stack

Public product catalog / storefront. Port 3001. No authentication.

## Core

| Item | Choice |
|---|---|
| Framework | **Next.js 16.2.10**, App Router (pinned exact) |
| UI runtime | React 19.2.4 / React DOM 19.2.4 (pinned exact) |
| Language | TypeScript ^5 |
| Rendering | Server Components + **ISR**; client islands only where interaction requires it |
| Output | `standalone` (`next.config.ts`) |
| Dev/start port | 3001 (`next dev -p 3001` / `next start -p 3001`) |

## Styling

| Concern | Stack |
|---|---|
| CSS framework | **Tailwind CSS v4** via `@tailwindcss/postcss` |
| Tokens | CSS custom properties in `src/app/globals.css` |
| Class merging | `clsx` ^2.1.1 + `tailwind-merge` ^3.6.0 (`lib/cn.ts`) |
| Component library | **In-house** — no shadcn/ui, no Radix, no MUI |
| Animation | **No framer-motion** — CSS transitions/keyframes only (marquee rail, hero slider, ticker) |
| Theme | `components/shell/ThemeSwitcherDock.tsx` |

## Third-party UI components

| Need | Package |
|---|---|
| Image upload (image search) | `react-dropzone` ^17.0.0 |

Nothing else — no select lib, no carousel lib, no animation lib.

## API & data

| Concern | Stack |
|---|---|
| Protocol | **GraphQL over `fetch`** — no Apollo Client, no React Query |
| Client | `lib/catalog.ts` — typed wrappers over the backend's public catalog queries |
| Callable from | Server Components (with `next.revalidate`) and the client (locale switch refetch, live search suggestions) |
| Endpoint | Relative `/graphql` — no API host in the bundle |
| Dev routing | `next.config.ts` rewrite → `INTERNAL_GRAPHQL_URL` (default `http://localhost:4000/graphql`) |
| Prod routing | Caddy proxies `/graphql` to the API container |
| URL resolution | `lib/site.ts` (`graphqlUrl`) |
| Money handling | Decimal **strings** (`{ amount, currencyCode, currencySymbol }`) — never `parseFloat` for math |

## Caching & invalidation

| Concern | Stack |
|---|---|
| Page tier | ISR — `export const revalidate` per route (homepage 60s) |
| Fetch tier | `next: { revalidate }` on catalog calls |
| Backend tier | Redis, already warmed server-side — the local windows save the network hop, not the DB |
| Invalidation hook | `app/api/revalidate/route.ts` — called by the backend's cache-admin flush, never by a browser |
| Mechanism | `revalidateTag` from `next/cache` (marks stale, serves existing render, dedupes regeneration) |
| Auth on hook | Bearer token compared with `timingSafeEqual` (`node:crypto`) |
| Loading UI | Per-route `loading.tsx` + `components/shell/Skeletons.tsx` |

## Internationalization

| Concern | Stack |
|---|---|
| Library | **In-house** `lib/i18n.tsx` — dependency-free |
| Locales | `en`, `ar`, `ru` (mirrors the catalog DB's column triples) |
| SSR baseline | English (SEO) |
| Persistence | localStorage key `cs-locale` — **shared with the dashboard app** so language carries across properties |
| Locale switch | Client re-render + refetch of locale-resolved data |
| Flags | `components/shell/LocaleFlag.tsx`, SVGs in `public/flags/` |

## Search

| Concern | Stack |
|---|---|
| UI | `components/shell/SearchOverlay.tsx` — live suggestions |
| Text search | Backend GraphQL → MySQL `MATCH … AGAINST` BOOLEAN MODE |
| Image search | `react-dropzone` upload UI present; **backend not implemented** ("coming soon" state) — see `docs/IMAGE_SEARCH.md` |
| Faceting | `lib/facets.ts`, `lib/variants.ts`, `lib/badges.tsx` |

## Logging

| Concern | Stack |
|---|---|
| Module | `lib/log.ts` — two tiers |
| Tier 1 | `console.error` on the Next server (process log: terminal / PM2 / journald / container log). Synchronous, cannot fail |
| Tier 2 | Fire-and-forget forward to the backend `recordClientError` ingest; failures swallowed silently |
| Dashboard bucket | Lands under **Frontend** section (`section: 'frontend'` is force-written server-side); isolate by `route` or `source: products-frontend:*` |

## Error handling

| Concern | Stack |
|---|---|
| Route boundaries | `app/error.tsx`, `app/product/[slug]/error.tsx` |
| Catalog failure UI | `components/shell/CatalogError.tsx` |
| Empty/pending state | `app/product/[slug]/ComingSoon.tsx` |

## SEO

| Concern | Stack |
|---|---|
| Sitemap | `app/sitemap.ts` |
| Robots | `app/robots.ts` |
| Metadata | Next Metadata API per route |
| Site config | `lib/site.ts` |
| Images | `components/ui/SmartImg.tsx` |

## App structure

| Area | Routes / components |
|---|---|
| Routes | `/`, `/all-products`, `/category/[slug]`, `/collection/[slug]`, `/country/[slug]`, `/product/[slug]`, `/lp/[slug]` (landing pages), `/ar/*` (Arabic-prefixed mirror of the above), `/api/revalidate` |
| Home | `HomeView`, `HeroSlider`, `MarqueeRail`, `Sections` |
| Listing | `ListingView`, `FacetLanding`, `ProductCard` |
| Product | `ProductView`, `ProductGallery`, `ImageLightbox`, `VarietyPicker`, `SpecPanel`, `CostPanel`, `RoiCalculator`, `ServicesPanel`, `TipsPanel`, `Assurance`, `Collapse`, `Tooltip`, `InfoTip` |
| Shell | `Navbar`, `Footer`, `NewsTicker`, `SearchOverlay`, `ThemeSwitcherDock`, `WhatsAppDock`, `LocaleFlag`, `Skeletons`, `CatalogError` |

## Auth

**None.** Public storefront — no token store, no session, no guard, no login route.

## Tooling & deployment

| Concern | Stack |
|---|---|
| Lint | ESLint ^9 + `eslint-config-next` 16.2.10 |
| Types | `@types/node` ^20, `@types/react` ^19, `@types/react-dom` ^19 |
| Dev server | `next dev -p 3001` (Turbopack) |
| Container | `products-frontend/Dockerfile`, image `clickshare/products-frontend` |
| Edge | Caddy 2 → `products-frontend:3001` |
