# Cache management — making manual DB edits show up in production

You edit MySQL directly. Nothing in the app knows you did. This document is the
procedure for making that edit visible, and the reasoning behind the tooling.

---

## 1. There are two caches, not one

| Tier | Where | Lifetime | Cleared by |
|---|---|---|---|
| **Redis** | backend, `CacheService` | 120s–600s per slice | this tooling |
| **Next.js data cache** | `products-frontend` | `revalidate = 60` on home, per-query elsewhere | this tooling, via `/api/revalidate` |

**This is the thing that trips people up.** Flush Redis alone and the public
storefront keeps serving its own render until its window elapses — you see
"flushed ✓" and stale data on the site, and conclude the flush is broken. Every
flush here clears both tiers.

### Order of operations (and why)

    1. clear Redis  →  2. re-warm Redis (awaited)  →  3. revalidate Next.js

Step 2 cannot move. Next begins regenerating pages when its tags are
invalidated; if Redis were still cold, those regenerations would fall straight
through to MySQL — a flush button that DDoSes your own database. Warming first
means every downstream rebuild reads a hot key.

Step 3 uses `revalidateTag(tag, "max")`. The `"max"` profile marks entries
**stale** rather than expiring them, so Next serves the existing render while
refreshing in the background and dedupes concurrent regeneration per route. No
visitor waits; there is no stampede. Dropping that second argument (the
deprecated single-arg form) expires immediately and makes the next request a
blocking miss — never do that.

---

## 2. The cache map

Declared once in `backend/src/cache-admin/cache-registry.ts`. The CLI and the
dashboard both render themselves from it, so they cannot drift from reality.
**Adding a new cached slice means adding a group there — nothing else.**

Run `npm run cache:ls` for the current, complete list — the registry has grown
well beyond the catalog groups below as more sections shipped (orders, wallet,
reports, insights, agent performance, integrations, landing pages, and more
each have their own group). The table here is illustrative of the two
strategies, not an exhaustive list:

| Target | What it holds | Strategy |
|---|---|---|
| `all` | everything in the registry | cascade |
| `catalog` | whole catalog namespace | version bump (O(1)) |
| `catalog.home` | homepage document per locale | pattern |
| `catalog.lists` | product-list pages + counts | pattern |
| `catalog.facets` | filter sidebar values | pattern |
| `catalog.search` | suggestions + FULLTEXT id sets | pattern |
| `catalog.sections` | homepage rail config | pattern → cascades to home |
| `catalog.products` | *(embedded)* | cascade |
| `catalog.categories` | *(embedded)* | cascade |
| `authz` | all permission sets + all me() snapshots | version bump |
| `auth.me` | me() snapshots only | pattern |
| `user <id>` | one user's permissions + profile | exact keys |

**Version bump vs. pattern.** A bump is one `INCR` — atomic and instant no
matter how many keys exist, but it can only orphan a whole namespace. Patterns
use `SCAN` + `UNLINK` (never `KEYS`, which blocks the server), so they can
target a sub-slice — "just the homepage, leave the lists warm".

### About `product 595`

There is **no per-product cache key.** Product 595 lives embedded inside
homepage documents, list pages and search results — potentially dozens of keys,
with no product→key index. Building one would cost a Redis write per product
per cached document, permanently, to save a rebuild that is ~18 indexed
queries.

So `catalog.products 595` deletes whatever keys carry that id (today: none) and
then **cascades** to the groups that contain it. The CLI and dashboard both
print the full blast radius before firing. This is deliberate: a button
claiming to surgically flush one product while actually clearing the whole
catalog would be a lie.

`user 42` **is** genuinely surgical — both its keys carry the id. Two keys, ~1ms,
nobody else affected.

When a product-detail cache key eventually exists, return it from that group's
`itemKeys()` and the flush narrows automatically. No other code changes.

---

## 3. Usage

### Terminal

    npm run cache:ls                      # what's cached right now
    npm run cache:flush -- catalog        # flush a group
    npm run cache:flush -- user 42        # flush one item
    npm run cache:flush -- catalog --dry  # preview blast radius, change nothing
    npm run cache:flush -- all --yes      # everything, no prompt

The CLI is a thin client over the **same guarded GraphQL mutation** the
dashboard uses — not a direct Redis connection. A direct connection could only
do step 1 of 3: it cannot re-warm the running backend or revalidate the
storefront, so a "successful" direct flush would leave the site stale and the
next visitor paying a cold rebuild.

### Dashboard

**Settings → Cache management** (`/dashboard/cache`). Shows live Redis status,
key counts per group, then a two-step review-and-confirm flow.

---

## 4. Required configuration

In `backend/.env`:

    NEXT_REVALIDATE_URL=http://localhost:3001/api/revalidate
    NEXT_REVALIDATE_SECRET=<shared secret>
    CACHE_ADMIN_TOKEN=<access token for a user holding cache.flush>   # CLI only
    CACHE_ADMIN_API=http://localhost:4000/graphql                     # CLI only

In `products-frontend/.env.local`:

    NEXT_REVALIDATE_SECRET=<the same shared secret>

**Without the revalidate pair, the Redis tier still works and every flush says
so explicitly in its result** — it does not fail silently. But the storefront
will lag by its own revalidate window, which is exactly the confusing symptom
this tooling exists to remove. Set them.

The `/api/revalidate` route fails **closed** (503) when the secret is unset —
an unauthenticated cache-buster would be a free way to force endless
regeneration against the API.

---

## 5. Guarantees and limits

- **Permission:** `cache.flush`, separate from `settings.manage` — flushing a
  namespace on a busy marketplace is a capacity event, so it is grantable to
  whoever runs data fixes without also handing over the debug/telemetry
  switches.
- **Single-flight:** one flush at a time per process. Clicking the button five
  times would otherwise strand five key generations and start five concurrent
  re-warms against MySQL.
- **Orphan sweep:** a version bump strands its predecessor generation. After
  each bump a background sweep reclaims **every** generation except the live
  one — not just the previous one, because bumps also happen outside this
  surface (the counts refresher bumps `catalog` on each recount) and dead
  generations accumulate. Observed in testing: a flush at v64 had live v61 keys
  still resident.
- **Redis down:** nothing can be flushed; the API is already serving reads from
  MySQL. Both surfaces say so rather than reporting a fake success.
- **Input safety:** ids are validated `^[A-Za-z0-9_-]+$` before they reach a
  key name — an id can never widen a delete into a glob.

---

## 6. Standard procedure after a manual SQL edit

1. Make the edit.
2. Pick the **narrowest** target that covers it — `catalog.search` after
   editing titles, `user 42` after changing one person's role, `authz` after
   editing the roles/permissions tables.
3. `npm run cache:flush -- <target> --dry` if you are unsure what it touches.
4. Run it. Confirm the result line says the storefront was revalidated.

Prefer the narrow target. `all` is correct but clears slices that were fine,
and every cleared slice is a read that goes to MySQL until it refills.
