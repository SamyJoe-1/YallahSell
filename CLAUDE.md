# CLAUDE.md — Clickshare

> This file is the source of truth for how we work on this project. Every agent,
> skill, and session must obey it. It encodes the owner's engineering doctrine.
> When a rule here conflicts with a "default" behavior, **this file wins.**

---

## 1. What this project is

`clickshare_new` is a large COD (cash-on-delivery) e-commerce / dropshipping /
call-center / fulfillment & logistics platform. Decoupled architecture, two
folders:
- `frontend/` → **Next.js (App Router) + TypeScript + Tailwind + shadcn/ui**
- `backend/`  → **NestJS + TypeScript + Prisma + MySQL**
- **Database:** MySQL is **fixed and cannot be changed.** We reuse the existing
  MySQL schema/data. Introspect it with Prisma (`prisma db pull`) — do not
  invent a new schema without explicit instruction. Two separate Prisma schemas
  exist: the main app DB and a cloned **catalog** DB (`backend/prisma/catalog/`,
  deliberately drifting from the shared e-global copy — see
  [[catalog-db-separation]] in memory).
- **API shape:** the actual contract mechanism is **GraphQL** (`backend/src/schema.gql`,
  NestJS resolvers), not REST/OpenAPI. §6's "contract-first" principle still
  applies — the schema is written/reviewed before resolvers — just via GraphQL
  SDL instead of Swagger.
- **Production runs on Docker** (`docker-compose.yml`, root `.env`). Compose
  forwards only variables listed in each service's `environment:` block, so any
  NEW env var must be (1) read by the code, (2) added to that service in
  `docker-compose.yml` as `NAME: ${NAME:-}`, and (3) set in the server's root
  `.env`, then `docker compose up -d --force-recreate <service>`. Missing (2)
  is the classic "works on localhost, broken in production". Server-side config
  is read by the backend — not `NEXT_PUBLIC_*`, which is inlined at build time.
- **Cache:** Redis-backed, see §5.1. **Queue/events:** Kafka is used for select
  fan-out paths (activity log, integration intake) — not everywhere; check the
  relevant section before assuming a write needs a topic.

### Domain
Core entities: **Orders** (status logs, tracking, processing, price changes,
discounts), **Leads / Call Center** (calls, logs, comments, missed leads),
**Cold Sales** (calls, invoices), **Products / SKUs** (cross-sell, up-sell,
dimensions, media, drafts, history, performance), **Marketers / affiliates**,
**Delivery Companies & Logistics**, **Warehouses / Warehousing**,
**Wallet / Payouts / Transactions**, **Companies / Operators**,
**Integrations** (Shopify, Google Sheets), **Roles & Permissions**,
**Notifications** (realtime via SSE today, not Reverb/Pusher — see below).

---

## 1.1 Current build status (update this when a section ships)

The app is **actively being built** — this is not a greenfield/planning-only
repo anymore. Sections already implemented (read the linked memory file before
touching one — it has the real design decisions, gotchas, and file locations,
which is far cheaper than re-discovering them by grepping):

| Section | State |
|---|---|
| Auth (login/register, sessions, refresh) | Built. Redirect-loop-on-broken-backend fixed 2026-09-18. |
| Dashboard shell (nav, i18n ar/en+RTL, roles) | Built. |
| Products (list, create/edit, variants+SKUs, pricing, cross/up-sell) | Built. Variant auto-SKU generation fixed 2026-09-18. Product-list column truncation added 2026-09-18. |
| Orders (create, bulk import, finance card, ledger) | Built. `Delayed` status (after Processing, requires `delayed_to`) shipped 2026-09-22 — sidebar, filters, reports/insights breakdown, dedup gate, queue nav all updated. |
| Stock management (`/stock-management`) | Built; merchant-visibility rework + `my_products_skus` table shipped 2026-09-18. |
| Wallet / Invoices (`/wallets`) | Built. |
| Reports (`/reports`) + Insights (`/insights`) | Built; now on merchant dashboards too, unified rate denominator, new red/warning/green bands, revenue-tab upsell/cross-sell lines — all shipped 2026-09-18. |
| Agent performance (`/agents-performance`) | Built. |
| Operation Performance (`/operation-performance`, migration 095) | Built 2026-10-29: Orders / Call Center / Logistic duration cards + finished/open order tables (server-paged, sortable, ID opens quick view). 5 new stage clocks on `orders` (handled/wfd/ship_handled/dip/paid_at). **Applied locally only.** See `operation-performance-section` memory. |
| Stores/Integrations (Shopify, Google Sheets, intake pipeline) | Built. |
| Landing Pages (merchant-built public COD pages) | Built. Marketer kit + merchant store (migration 083) built 2026-10-20: quantity offers, abandoned checkouts (`/landing-pages/leads`), 30-day funnel, thank-you page, WhatsApp, duplicate, full content editor; store at `/s/<slug>` (`/my-store`). **Full storefront (migration 084) built 2026-10-21**: banafah-style home + layout builder, categories, store product page, cart, multi-item COD checkout. **My Store hub (migration 085) 2026-10-21**: one sidebar entry `/my-store` (onboarding + tabs Overview/Products/Categories/Abandoned/Design/Settings), store-wide pixels, category curation. **Store themes (migration 087) 2026-10-22**: 6 themes (classic, moonlight, heritage, blossom, coral, emerald) picked in My Store → Design → Theme. **Store editor (088) 2026-10-22**: full-screen Customize editor with a LIVE preview of the real storefront (`/s/preview`, postMessage) + landing/store media upload folder fixed. **Applied locally only.** See `landing-pages-section` memory. |
| Notifications (SSE delivery, bell, browser push) | Built; native Windows OS toast still under investigation as of 2026-09-18 (browser-side logic looks correct — likely an OS/Chromium-side or permission-scope issue, diagnostic logs are in `frontend/src/lib/notifications/browserPush.ts`). |
| Navbar quick-search | Built; role-based redirect (admin→edit page, merchant→marketplace view) shipped 2026-09-18. |
| Docs site (`document/`, merchant-facing) | Built. |
| Marketing site (public home/services) | Built. |
| Mail/SMTP | Built; SMTP auth was failing (535) as of last check — verify before relying on it. |
| Website Integration → QS Integration (`backend/src/qs-integration/`) | Built 2026-09-30, **wired 2026-10-03**: master switch on = WFD→DIP creates the parcel at QS first (refusal blocks the move), stock deducts on DIP instead of WFD. Switch is off by default. See `qs-integration-066` memory. |
| Custom Platform (`/website-integration/custom-platform`, migration 082) | Built 2026-10-20: outside platforms get ALL drop-shipping products in ONE request daily 06:00 Cairo; per-platform key mapping, test-gated enable, push log. Orders tab = coming soon. **Applied locally only.** See `custom-platform-082` memory. |
| Physical SKUs `sku_list` (migration 073) | Built 2026-10-12: `product_skus.code` dropped → `sku_list_id`; one physical SKU per (country, code) with total stock; unallocated = total − Σ owners (derived); Allocate pop-up; QS sync one-owner vs pooled. **Applied locally only.** See `sku-list-073` memory + `docs/sku-list-073/`. |
| Exchange-rate sync (`/exchange-rates`, migration 076) | Built 2026-10-15: free-API sync twice daily + "Sync rates" button, Last Update column, change-only rate history. **Applied locally only**, backend restart needed. See `exchange-rate-sync-076` memory. |
| COD "Set as paid" (`orders.paid`, migration 080) | Built 2026-10-19: Payment-ON delivered orders settle nothing until BULK Set as paid; bulk Reset; old delivered orders backfilled paid=1. **Applied locally only.** See `cod-set-as-paid-080` memory. |
| Cross-sell Opened/Selective + private margin profiles (migration 116) | Built 2026-11-11: per-SKU `product_skus.cross_sell_mode` (opened = every priced same-country SKU, priced at its up-sell number); `margin_profiles` public (drop-shipping) vs private (one Services merchant); permission `orders.sellPrice.edit` gates editing an up-/cross-sell price; confirming a 0-price order is refused. **Applied locally only.** |
| Profile fee "Deduct product cost" (migration 117) | Built 2026-11-11: `profile_fees.deduct_cost` (default 1, only editable while Payment is ON, logistic/full-operation) frozen onto `orders.deduct_cost` at creation. OFF ⇒ `rollUp(…, false)` stores primary/lift/gift cost as 0, so wallet, reports, badge, view page and pop-up all read profit = COD − fees. **Applied locally only.** |
| Agency dashboard (migrations 127-131; spec `docs/agency/`) | Built: third dashboard kind (role `agency`, staff-created from `/users/[id]/affiliate`). Sees only its own merchants everywhere (`MerchantScope`, `backend/src/scope/`), merchant-grade actions only, `/merchants` page (no set-password, no email change), branded `/register|login|forgot-password/<code>`, agency fee + margin profiles replacing the public ones at order creation, **Billing on agency** (`orders.fee_payer_id` frozen at creation; `agency_fee` wallet txns), Subscriptions (staff review payment claims; expiry is a warning only). Gates: `npm run agency:leak-verify`, `agency:profile-verify`, `agency:subscription-smoke`, `scripts/agency-billing-e2e.ts`, `src/agency/agency-surface.spec.ts`. **Applied locally only**; deploy checklist in `docs/agency/12-deploy.md`. |
| Perishable stock / expiry batches (migration 138; spec `docs/superpowers/specs/2026-12-10-perishable-stock-design.md`) | Built 2026-12-11: `products.perishable` (bulk toggle only), date+time prompt on every MANUAL increase of a perishable product, `stock_batches` + `perishable_trackers`, per-minute tick (`backend/src/perishable/perishable.tick.ts`) expires batches: stock −n, `expired_stock` +n (reference only). Existing stock writers untouched; returns come back undated. Reset/Split on Stock Management, hourglass icon. **Applied locally only, uncommitted.** See `perishable-stock-138` memory. |
| Soft delete, activity log, currency-glyph system, SEO entity graph, cache-flush CLI/dashboard | Built (infra-level, cross-cutting). |
| Blog (`blog/` app at yallahsell.com/blog + `/blog-admin`) | Built 2026-10-15: own DB `yallahsell_blog`, `blog.*` permission group, first-party analytics, ad slots + adblock wall. **Applied locally only** — needs BLOG_* env + nginx/Cloudflare per `blog/docs/DEPLOY.md`. See `blog-section` memory. |

For the full design rationale on any of these, check
`C:\Users\pc\.claude\projects\C--Users-pc-clickshare-new\memory\MEMORY.md` first —
it's a curated index and almost always cheaper than reading source.

---

## 1.2 Codebase structure lookups (graphify) — check before wide reads

This project's knowledge graph lives at `graphify-out/graph.json` (repo root).

Before reading multiple files to understand code structure, relationships,
or "what connects to what," query the graph first via
`graphify query "<question>"`, `graphify path "<A>" "<B>"`, or
`graphify explain "<Name>"`. Only fall back to reading raw files directly
if the graph doesn't have the answer or `graph.json` is missing/stale.

This is in addition to, not instead of, `MEMORY.md` above — check `MEMORY.md`
for a section that's already built and documented; use the graph for
structural questions (imports, call paths, "who touches this table/service")
that aren't already written up there.

> Owner note: keep the graph current with `graphify . --update` (cheap,
> only re-extracts changed files) after meaningful changes — Claude has no
> way to know the graph has gone stale.

---

## 2. The Doctrine (non-negotiable working rules)

These come directly from the owner. Treat them as hard requirements.

### 2.1 Think like a x10 Senior Engineer, always
- Apply **Design Patterns properly (100%)** — not cargo-cult, the right pattern
  for the problem.
- Design for **production scale, never for the test case.** Assume **10k–100k+
  requests/day.** Before calling a solution "good," mentally **×100 the load**
  and ask if it still holds. If yes → good. If no → optimize until it does.
- Always account for **concurrency, race conditions, atomicity.**
- Build with a **1–3 year vision**, not just today's requirement.
- The output must be **SEO-friendly (100%)**, **performant (100%)**,
  **AI-agent friendly (100%)**, and expose a **sitemap of all public URLs.**
- Never ship junior mistakes.

### 2.2 Never be a Yes-Man
When the owner proposes an idea, solution, or request:
**DO NOT agree by default.** Read it carefully, research it, check the actual
code and feasibility. If it is wrong, suboptimal, or doesn't fit — **say so
directly and explain why.** A wrong "yes" is a failure.

### 2.3 Planning gate
When asked to build something and the prompt lacks the details needed to do it
right, **refuse to take action until every clarifying question is answered.**
Do not guess your way into the wrong build.

### 2.4 Never change module/dependency versions on your own
Do **not** upgrade, downgrade, or swap dependency versions without explicit
confirmation. If a version change looks necessary, first read the project to
find every part that depends on it, assess stability impact, then **report with
full details and wait for approval.**

---

## 3. Debugging protocol (escalation ladder)

Follow this order. Do not skip steps, do not patch symptoms.

1. **Obvious & easy?** If the bug is clear, go straight to the path and fix it.
2. **Still failing?** Add **console/log checkpoints** across the suspect path to
   pinpoint the exact failure point, then fix that.
3. **Still failing?** Suspect a **module/version conflict** — investigate (but
   per §2.4, never change versions yourself).
4. **Only restructuring left?** First **read the whole project file by file**,
   determine exactly which parts the change will affect, then **report to the
   owner with full details and wait for approval** before restructuring.

Always **reproduce → find true root cause → fix → verify.**

---

## 4. Adding a new feature

1. Determine the **database impact** first.
   - Entirely new, isolated table + logic → proceed.
   - Touches/relates to existing tables → **stop and study** the related
     tables, relations, and every section that could be affected.
2. Re-design the solution so it does **not** break or conflict with existing
   parts.
3. If you find any potential conflict or side-effect, **consult the owner
   before doing it.**
4. The deliverable is "the feature" — **never "the feature + new bugs
   elsewhere."**

---

## 5. Database & query rules

Ask of **every** query: **"What if this table has 10 million rows?"**

- **Hot paths must be fast always.** A query on a page used constantly (e.g. the
  Orders list) must be fast at scale — optimize it hard.
- **Cold paths can tolerate slow.** A query hit 1–5×/month, or in a midnight
  cron during low traffic, can be "slow but fine" — don't over-engineer it.
- **Indexing heuristic:** index a column when it is **filtered/queried/updated
  far more than inserted.** Rule of thumb: if `inserts < selects/updates` on
  that column → index it. Otherwise don't (indexes tax writes).
- **Concurrency & atomicity are mandatory.** Any multi-step mutation
  (e.g. stock inc/dec across several queries) must be **all-or-nothing** and
  must hold its invariant for the **whole** operation — not just at the first
  check. Use `DB transactions`, row locks (`SELECT ... FOR UPDATE`), atomic
  conditional updates, or equivalent.
  - Canonical example: two users buy the last unit in the same millisecond.
    Naive 3-query flow lets stock go to `-1`. The full process must succeed or
    fail as a unit, with stock guaranteed available across all steps. (Stock is
    just the example — apply the principle everywhere money or inventory moves.)

### 5.1 Caching doctrine (Redis) — reads NEVER hit MySQL twice for the same thing

**Default for every read is cache-first.** The DB is hit only on cache miss or
when caching is truly impossible. A user refreshing every second must cost one
Redis GET, not a query chain. This applies to *everything* — orders, products,
roles & permissions, user profile — not just "static" data.

- **Read path:** `CacheService.getOrLoad(key, ttl, loader)`
  (`backend/src/cache/cache.service.ts`) — cache-aside + in-process
  single-flight (a hot-key miss under 10k concurrent requests = ONE loader
  call, never a stampede on MySQL).
- **Write path:** mutate DB (transactionally, per §5), then update or
  invalidate the cache key(s) in the same flow. Rare/broad invalidation
  (e.g. a role edit affects all users) uses versioned namespaces
  (`bumpVersion`) — never wildcard key scans.
- **Every new resolver/service MUST state its cache policy** (key, TTL,
  invalidation trigger) — "no cache" requires a reason.

#### TTL is NOT the freshness mechanism

**Freshness comes from invalidation on write. TTL exists only to reclaim keys
nobody comes back for, and to bound the damage of a missed invalidation. A TTL
shorter than the data's real change interval is a bug** — it throws away a
correct document and pays MySQL to rebuild an identical one.

Sizing is by how often the data ACTUALLY changes, never by how often it is
read. Current tiers (10k products, ~200 countries/categories, 3-5 new users
a week):

| Tier | Examples | TTL |
|---|---|---|
| Reference | countries, categories, collections, section config, fee profiles, form pickers | **30d** |
| Products / composed docs | product detail, homepage documents, facets, product header | **7d** (24h for the header) |
| Identity | `me()`, permissions, profile, admin lists & counts | **24h** |
| Combinatorial | product lists, list counts, search results | **6h** |
| Never | token rotate, `isNewDevice`, OTP, any mutation decision | — |

Only the combinatorial tier's TTL does real work (its keyspace is unbounded —
one key per filter combination). Permissions are capped at 24h as a SECURITY
decision, not a performance one: every other tier degrades to a stale label,
that one degrades to "a revoked admin still has admin".

**Background timers must not rebuild blindly.** A job on a clock that
re-derives an unchanged document is pure waste, and one that ends in an
unconditional `bumpVersion` is worse — it silently caps every TTL in the
namespace at its own interval. Timers either (a) check whether anything
changed and do nothing when it hasn't (`CatalogService.warmIfStale` watches
`ver:catalog`), or (b) reconcile drift on a daily cadence and bump only when a
row actually moved (`CatalogCountsService`).

**Both cache tiers, always.** Redis is not the only cache between MySQL and a
visitor — `products-frontend` caches the API's responses too. A write that
bumps the Redis namespace and stops there leaves the storefront serving the
pre-edit page until its own window elapses. Every catalog mutation must also
`StorefrontPublisherService.publish([...])` (fire-and-forget, debounced).

**Viewer-dependent payloads are keyed, not skipped.** If a response changes
shape with the caller's permissions (e.g. `users.viewPii` redacting email and
phone), the capability goes IN THE KEY — never the user id, which kills the
hit rate, and never "so we don't cache it", which is how twenty admin
resolvers ended up querying MySQL on every page view. See
`AdminReadCacheService`.

**Clock-derived fields are computed outside the cache.** A value that was true
when written and is false when read is the one thing a cache must never serve.
Cache the durable row; derive the time-dependent part per request (see
`AdminContentService.banners` and its `live` flag).
- **Hard limit:** the cache is never the source of truth for a mutation
  decision. Stock, wallet balance, idempotency: decide inside the DB
  transaction (atomic conditional update / row lock), display from cache.
- **Degradation:** Redis down ⇒ fail fast to DB reads (never hang, never
  crash), and log it loudly — a silently uncached backend is a capacity cliff.
- Existing cached slices: effective permissions (`AuthzService`, TTL 5m) and
  `me()` (TTL 2m) — role/permission mutation endpoints MUST call
  `invalidateUserPerms`/`invalidateAllPerms` when they are built.

---

## 6. API rules (build for Amazon-scale)

The framework matters less than these decisions. Apply all of them.

- **Contract-first.** The OpenAPI/Swagger spec is the source of truth — written
  and reviewed **before** implementation. NestJS: define DTOs + Swagger
  decorators up front.
- **Versioning decided upfront** (URI / header / content-negotiation) before the
  first endpoint ships. Every payload designed to **evolve without breaking**
  existing consumers. Backward compatibility is a contract.
- **Idempotency on every state-mutating call** (client-generated idempotency
  key) so retries never double-charge or double-create.
- **Uniform, structured errors** — one error envelope everywhere:
  `{ code, message, traceId }`. Deliberate, consistent HTTP status mapping.
  **Never leak stack traces or internals** to clients.
- **Pagination/filtering/sorting from day one** — prefer **cursor-based**
  pagination at scale. Never return unbounded lists.
- **Security baked in** — proper authn/authz (OAuth2/OIDC, scoped least-priv
  tokens), strict input validation/schema enforcement, per-client rate limiting,
  and **never trust client data** for business logic.
- **Stateless & horizontally scalable** — each request self-contained; shared
  state lives in cache/DB, never in process memory.
- **Resilience for downstream deps** — timeouts, retries with backoff, circuit
  breakers, graceful degradation. Assume any dependency can be slow/down.
- **Observability first-class** — structured logging, distributed tracing
  (follow one request across services), per-endpoint latency/error/throughput
  metrics.
- **Deprecation & lifecycle** — plan how fields/endpoints/versions sunset, with
  notice, migration guides, and usage monitoring.
- **Docs generated from the contract**, never hand-written (they drift).
- **Testing beyond happy path** — contract tests vs the published spec, load
  tests at expected throughput, chaos/dependency-failure tests.

---

## 7. Errors & validation

- **Validation is mandatory on every form**, and must **match the DB schema
  exactly** (e.g. unique on the form ⇒ unique in the DB — no mismatch, so no
  production surprises).
- Validation also defends against **attacks** (injection, malicious payloads).
- Errors must be **clear to the user** (friendly) and **detailed for the
  developer** — but developer/internal error detail goes to **log files only**,
  **never exposed publicly.**
- Logs are surfaced through an **admin-only dashboard page** that displays log
  contents so issues can be diagnosed and fixed.

---

## 8. Code review meaning

"Review the code" means, **file by file**:
- Read each function for **performance**, including under **high traffic** —
  does it still perform the same? Is it optimized?
- Check for **vulnerabilities** — is it attacker-proof?
- Check for **outdated/compromised modules** (known-vulnerable dependencies).

---

## 9. Stack conventions (recommended defaults — apply unless told otherwise)

- **TypeScript strict everywhere.** No `any`; explicit return types; validate at
  every boundary (DTO/zod). Types are not optional.
- **Tests required** for new backend logic; critical flows get integration
  tests (see §6 testing).
- **Consistent structure & naming** on both frontend and backend; one obvious
  place for everything.
- **No secrets in code.** `.env` discipline; never log sensitive data; never
  commit credentials.
- **Frontend:** Next.js App Router, Server Components by default, Tailwind +
  shadcn/ui, accessible and SEO-correct (metadata, sitemap, structured data).
- **Backend:** NestJS modules per domain, Prisma for data access, DTO +
  validation pipes, Swagger from decorators.

---

## 9.1 Ponytail (token-saving skill) — how it coexists with this file

The `ponytail` skill (`.claude/skills/ponytail*`) is ACTIVE by default at `full`
level. It cuts waste: reuse existing code, no unrequested features/options/
abstractions, short replies, no re-explaining. It must NEVER reduce the work
this file requires. **This file wins on any conflict.** Ponytail's "smallest
change" applies to *extra* code only, never to the following, which are always
mandatory and are NOT "extras":
- §5 / §5.1: transactions, row locks, atomic conditional updates, cache policy
  (key/TTL/invalidation), `StorefrontPublisherService.publish`, indexes.
- §6: idempotency, uniform error envelope, pagination, authz.
- §7: validation matching the DB schema exactly, safe errors, logging.
- §4: DB-impact study before touching existing tables; consult before conflicts.
- §9: tests for new backend logic.
- Reading all affected callers/files before editing; finishing every part of
  the requested feature (UI + API + DB), not a reduced version.
Token savings must come from fewer words, less redundant reading and no
unrequested code — never from skipping the above.

---

## 10. Reference shortcuts

- Knowledge graph: `graphify-out/graph.json` (see §1.2 for when to query it
  vs. read source directly)

---

## 11. Karpathy guidelines (behavioral, from forrestchang/andrej-karpathy-skills)

> Precedence: like ponytail (§9.1), these never reduce what §4–§9 require. "Simplicity first" applies to *unrequested* code only — transactions, locks, cache policy, idempotency, validation, error envelope, pagination, authz and tests are never "speculative". On any conflict, the sections above win.

Behavioral guidelines to reduce common LLM coding mistakes. Merge with project-specific instructions as needed.

**Tradeoff:** These guidelines bias toward caution over speed. For trivial tasks, use judgment.

### 1. Think Before Coding

**Don't assume. Don't hide confusion. Surface tradeoffs.**

Before implementing:
- State your assumptions explicitly. If uncertain, ask.
- If multiple interpretations exist, present them - don't pick silently.
- If a simpler approach exists, say so. Push back when warranted.
- If something is unclear, stop. Name what's confusing. Ask.

### 2. Simplicity First

**Minimum code that solves the problem. Nothing speculative.**

- No features beyond what was asked.
- No abstractions for single-use code.
- No "flexibility" or "configurability" that wasn't requested.
- No error handling for impossible scenarios.
- If you write 200 lines and it could be 50, rewrite it.

Ask yourself: "Would a senior engineer say this is overcomplicated?" If yes, simplify.

### 3. Surgical Changes

**Touch only what you must. Clean up only your own mess.**

When editing existing code:
- Don't "improve" adjacent code, comments, or formatting.
- Don't refactor things that aren't broken.
- Match existing style, even if you'd do it differently.
- If you notice unrelated dead code, mention it - don't delete it.

When your changes create orphans:
- Remove imports/variables/functions that YOUR changes made unused.
- Don't remove pre-existing dead code unless asked.

The test: Every changed line should trace directly to the user's request.

### 4. Goal-Driven Execution

**Define success criteria. Loop until verified.**

Transform tasks into verifiable goals:
- "Add validation" → "Write tests for invalid inputs, then make them pass"
- "Fix the bug" → "Write a test that reproduces it, then make it pass"
- "Refactor X" → "Ensure tests pass before and after"

For multi-step tasks, state a brief plan:
```
1. [Step] → verify: [check]
2. [Step] → verify: [check]
3. [Step] → verify: [check]
```

Strong success criteria let you loop independently. Weak criteria ("make it work") require constant clarification.

---

**These guidelines are working if:** fewer unnecessary changes in diffs, fewer rewrites due to overcomplication, and clarifying questions come before implementation rather than after mistakes.
