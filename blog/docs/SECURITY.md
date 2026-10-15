# Blog — attack surface & protection layers

The blog is public and the site has been attacked before. Protection is
**layered**; no single layer is trusted alone.

## What an attacker can reach

| Surface | Auth | Protected by |
|---|---|---|
| `/blog/*` pages | none | Cloudflare edge cache + WAF; pages are static (ISR) — a request costs **no** DB query and normally no API call. |
| `/blog/search?q=` | none | Only dynamic page. API limit **20/min per real visitor IP** (forwarded `CF-Connecting-IP`, NOT exempt), query normalized + capped at 80 chars, FULLTEXT (no `LIKE` scans), results cached 6h in Redis. |
| `/blog-api/e` (beacon) | none | 4 KB body cap at the parser, strict schema (unknown fields/slots dropped), bot-UA filter, **120/min per IP**, always `204` (an attacker learns nothing). Counts are deduped in Redis, so stuffing cannot inflate uniques. |
| Public GraphQL `blog*` queries | none | 120/min per IP (30/min sitemap, 20/min search) unless the caller presents `x-blog-internal` (constant-time compare). Payloads are Public* models — no ids of users, drafts or versions. |
| `/blog/api/revalidate` | bearer | Constant-time compare, tag allow-list regex, max 100 tags. |
| Admin GraphQL `blogAdmin*`, `saveBlog*`… | JWT + `blog.*` permission | Same guards as the rest of the dashboard; DTO validation mirrors DB column lengths; optimistic locking; idempotent creates. |

## Content safety (stored XSS)

Article HTML is produced at **save time** by an allow-list renderer
(`backend/src/blog/blog.content.ts`): unknown nodes/marks are dropped, links
must be `http(s)`/`mailto`/relative, images must be `https` or our
`/uploads`, then `sanitize-html` runs over the result as a second layer. The
public page never renders user markup it hasn't sanitized. JSON-LD is
serialized with `<` escaped. CSP restricts scripts to self + the ad network.

## Required Cloudflare configuration (the DDoS/WAF layer)

Application code cannot stop a volumetric DDoS — the bandwidth is spent before
Node sees a byte. These rules are **part of the deliverable**; apply them:

1. **Proxy ON** (orange cloud) for `yallahsell.com`; origin firewall accepts
   only Cloudflare IP ranges (otherwise every edge rule can be bypassed).
2. **WAF Managed Rules**: Cloudflare Managed Ruleset + OWASP Core Ruleset, on.
3. **Bot Fight Mode** (or Super Bot Fight Mode: block "definitely automated" on
   `/blog/search*` and `/blog-api/*`; allow verified bots everywhere else so
   Googlebot/Bingbot/GPTBot keep crawling).
4. **Rate limiting rules**
   - `/blog-api/*` — 300 req / 1 min / IP → block 10 min.
   - `/blog/search*` — 30 req / 1 min / IP → managed challenge.
   - `/graphql` with body containing `blog` — 300 req / 1 min / IP → block.
5. **Cache rules**: cache `/blog/_next/static/*` and `/uploads/*` 1 year;
   bypass cache for `/blog-api/*` and `/blog/api/*`.
6. **DDoS L7 override**: sensitivity High for the zone.
7. **Under attack**: flip "I'm Under Attack" for `/blog/search*` only — pages
   keep serving from cache.

## Things deliberately NOT done

- **No CAPTCHA on reads.** It would block crawlers and AI agents — the whole
  point of the blog.
- **The ad-block popup never blocks content or crawlers** (detection runs after
  idle; bots don't run blockers). It is a nudge, not a paywall.
- **Rate limits fail OPEN when Redis is down** (reads stay up; Cloudflare's
  limits still apply). Nothing money-related depends on them.
