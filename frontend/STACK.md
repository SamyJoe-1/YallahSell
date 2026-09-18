# Frontend — Tech Stack

Marketing site + authenticated seller/admin dashboard. Port 3000.

## Core

| Item | Choice |
|---|---|
| Framework | **Next.js 16.2.10**, App Router (pinned exact) |
| UI runtime | React 19.2.4 / React DOM 19.2.4 (pinned exact) |
| Language | TypeScript ^5 (strict) |
| Rendering | Server Components by default; client islands marked `"use client"` |
| Output | `standalone` (`next.config.ts`) |
| Route groups | `(auth)`, `(marketing)`, `dashboard` |

## Styling & design system

| Concern | Stack |
|---|---|
| CSS framework | **Tailwind CSS v4** via `@tailwindcss/postcss` |
| Tokens | CSS custom properties in `src/app/globals.css` (`@theme inline`) — colors, gradients, radii, shadows, easings |
| Component library | **In-house** `src/components/ui` — Alert, Button, Card, Checkbox, FileDropzone, Input, Logo, OtpInput, Select, Stepper, Switch, Textarea, ThemeToggle. **No shadcn/ui, no MUI, no Radix** |
| Class merging | `clsx` ^2.1.1 + `tailwind-merge` ^3.6.0 (wrapped in `lib/cn.ts`) |
| Fonts | `next/font/google` — **Poppins**, **JetBrains Mono**, **Tajawal** (Arabic) |
| Theming | Light/dark via `.dark` class on `<html>` + localStorage, pre-paint inline script (no flash, no hydration mismatch) |
| Animation | **framer-motion** ^12.42.2 (register wizard swipe transitions) |
| Effects | CSS-only: sidebar cursor spotlight (`--mx`/`--my`), grid-rows collapse animation, `.cs-spotlight` background |

## Third-party UI components

| Need | Package |
|---|---|
| Select / dropdown | `react-select` ^5.10.2 |
| File upload / dropzone | `react-dropzone` ^17.0.0 (KYC upload) |
| Step indicator + swipe | in-house `Stepper` + framer-motion |

## API & data

| Concern | Stack |
|---|---|
| Protocol | **GraphQL over `fetch`** — no Apollo Client, no urql, no React Query |
| Client | Hand-rolled `lib/graphql.ts` — typed `GraphQLError` (`code`, `traceId`, `details`, `debug`) |
| Endpoint | Relative `/graphql` — no API host compiled into the bundle |
| Dev routing | `next.config.ts` rewrite → `INTERNAL_GRAPHQL_URL` (default `http://localhost:4000/graphql`) |
| Prod routing | Caddy proxies `/graphql` to the API container; the rewrite is unused |
| URL resolution | `lib/api-url.ts` |
| Typed API modules | `lib/api/` — `auth.ts`, `cache.ts`, `logs.ts`, `perf.ts`, `report.ts`, `settings.ts` |
| Fetch hook | `lib/useResource.ts` — loading/error/retry/cancellation; renders inline errors, never throws to a boundary |

## Authentication (client side)

| Concern | Stack |
|---|---|
| Scheme | JWT bearer, issued by the backend |
| Store | `lib/auth-store.ts` — **localStorage** keys `cs-access`, `cs-refresh`, `cs-refresh-exp` |
| Access token | 15m |
| Refresh token | 30d, rotated on every use |
| Refresh flow | Transparent retry inside `lib/graphql.ts` |
| Guard | `DashboardShell` — single `me()` call per dashboard mount, redirect to `/login` on failure |
| Session context | `useDashboardUser()` React context |
| Screens | `(auth)/login`, `(auth)/register` (4-step wizard), `(auth)/forgot-password` (4 screens: email → OTP → new password → success) |
| Google sign-in | Wired — `components/auth/LoginForm.tsx` + `lib/api/auth.ts`, ID token verified server-side; `google-linked` route handles the linked-account state |
| Known gap | Tokens in localStorage; httpOnly cookies tracked as a follow-up |

## Authorization (client side)

| Concern | Stack |
|---|---|
| Source | Permission string array from `me()` |
| Nav filtering | `lib/nav.ts` — `visibleSections(permissions)`, groups + leaves |
| Gated pages | `/dashboard/logs`, `/dashboard/perf-logs`, `/dashboard/cache`, `/dashboard/settings` |

## Notifications & feedback

| Concern | Stack |
|---|---|
| In-app notifications | `components/shell/NotificationsPanel.tsx` + `useNotifications()`, unread badge counters |
| Realtime | **SSE**, hand-rolled — `lib/api/notifications.ts` reads the backend's `/notifications/stream` via `fetch` + `ReadableStream` (not `EventSource`, which cannot send the Bearer token) with its own reconnect/backoff |
| Toasts & modals | `lib/notify.ts` — **framework-free module store**, not a React context, callable from outside React (GraphQL client, failed refresh, dead boundary) |
| API | `notify.error/success/info`, `popup.error`, `await popup.confirm(...)` |
| Coalescing | Identical messages within a window collapse into one (prevents 12 toasts per outage) |
| Host | `components/feedback/NotifyHost.tsx` (subscribes to the store) |

## Error handling & resilience

| Concern | Stack |
|---|---|
| Route boundaries | `app/error.tsx`, `app/global-error.tsx`, `app/not-found.tsx` |
| Shared UI | `components/feedback/ErrorState.tsx` (400/403/404/500), `Fallbacks.tsx`, `StatusIcon.tsx` |
| Island boundary | `components/feedback/ResilientBoundary.tsx` |
| Connection state | `lib/connection.ts` — transport failure as app state, 2-consecutive-failure threshold; one banner via `components/feedback/ConnectionWatch.tsx` |
| Client fault ingest | `lib/api/report.ts` → backend `recordClientError` |

## Internationalization

| Concern | Stack |
|---|---|
| Library | **In-house** `lib/i18n.tsx` — dependency-free, no next-intl/i18next |
| Locales | `en`, `ar` |
| Persistence | localStorage key `cs-locale` (shared with the storefront app) |
| RTL | `<html lang dir>` set by a pre-paint script; Tailwind logical properties (`ms-`, `ps-`, `-start`, `rtl:` variants) |
| URL strategy | None — dashboard is auth-gated, so locale URLs buy no SEO |

## Telemetry & diagnostics

| Concern | Stack |
|---|---|
| Perf client | `lib/perf.ts` — per-navigation `navId`, sends `x-cs-nav` / `x-cs-page` headers on every GraphQL call |
| Metrics captured | Full loads: TTFB, FCP, LCP, DOM-ready, load. SPA navigations: begin→commit duration |
| Reporting | `RecordPageView` mutation over plain `fetch` (sits below the GraphQL client in the dep graph) |
| Nav loader | `components/navigation/NavigationLoader.tsx` — click capture + popstate + `useAppRouter()`; **use `useAppRouter` instead of `useRouter`** for programmatic redirects |
| Boot splash | `#cs-boot` in `app/layout.tsx`, hidden by adding `cs-booted` to `<html>` (React-managed node — never remove it) |
| Diagnostics console | `lib/diag.ts` — per-query client+server ms, token time remaining, JS failure listeners; silent when the flag is off |
| Runtime flags | `lib/runtime-config.ts` — polls the public `clientConfig` query every 60s (`debugMode`, `diagnosticsMode`, `perfLogMode`) |

## SEO

| Concern | Stack |
|---|---|
| Metadata | Next Metadata API, `metadataBase: https://yallahsell.com` |
| Sitemap | `app/sitemap.ts` |
| Robots | `app/robots.ts` |
| AI agents | `app/llms.txt/route.ts` |
| Icons | `app/favicon.ico`, `app/icon.png` |
| Content source | `lib/marketing/content.ts` — single copy source shared by marketing pages and the dashboard Get Started page |

## App structure

| Area | Routes |
|---|---|
| Marketing | `/`, `/about`, `/academy`, `/affiliate`, `/contact`, `/faq`, `/privacy`, `/products`, `/terms`, `/services/[slug]` |
| Auth | `/login`, `/register`, `/forgot-password` |
| Dashboard | `/dashboard`, `get-started`, `drop-shipping`, `sourcing`, `warehousing`, `logistics`, `call-center`, `b2b-sales`, `settings`, `logs`, `perf-logs`, `cache`, `[...slug]` catch-all |
| Shell | `components/shell/` — DashboardShell, Sidebar, Navbar, NotificationsPanel, SearchBox, GlassDropdown, ContactWidget, DashboardSkeleton, Skeleton, icons |

## Tooling & deployment

| Concern | Stack |
|---|---|
| Lint | ESLint ^9 + `eslint-config-next` 16.2.10 |
| Types | `@types/node` ^20, `@types/react` ^19, `@types/react-dom` ^19 |
| Dev server | `next dev --webpack` on port 3000 (Webpack, not Turbopack) |
| Container | `frontend/Dockerfile`, image `clickshare/frontend` |
| Edge | Caddy 2 (`{$APP_DOMAIN}` → `frontend:3000`) |
