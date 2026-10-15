# Blog — deploy & operate

`yallahsell.com/blog` is its own Next.js app (`blog/`, port **3004**), served
**under the apex domain** so it inherits the main site's authority. The admin
is part of the dashboard (`/blog-admin`, opened from the sidebar's **Blog**
entry in a new tab). Data lives in its own database, **`yallahsell_blog`**.

```
browser ─▶ Cloudflare (WAF · DDoS · rate rules · cache) ─▶ nginx
   /blog, /blog/*      ─▶ 127.0.0.1:3018 ─▶ blog:3004        (ISR pages, sitemap, feeds, OG images)
   /blog-api/          ─▶ 127.0.0.1:4000 ─▶ backend:4000     (analytics beacon only)
   /uploads/           ─▶ backend (already routed)            (covers, inline images, ad creatives)
   everything else     ─▶ frontend (unchanged)
blog server ─▶ http://backend:4000/graphql   (server-side only, x-blog-internal)
backend     ─▶ http://blog:3004/blog/api/revalidate  (after every blog write)
```

## 1. One-time setup

```bash
# 1. database (creates yallahsell_blog if missing, applies 001…, records checksums)
cd backend && npm run blog:migrate && npm run blog:migrate:status
# 2. Prisma client for the blog schema (also done in the Dockerfile)
npm run blog:generate
# 3. permission rows for the new "blog" group (+ super-admin grants)
npm run perms:sync
```

Then grant the `blog` group (Roles → Permissions) to whoever should see it.
**Heads-up:** roles defined as "everything minus X" (`admin`, `moderation`)
picked up all 7 blog keys automatically on `perms:sync`. Remove them from
`moderation` if moderators should not manage ads/analytics.

## 2. Environment

Root `.env` (compose) / `backend/.env`:

| Var | Required | Meaning |
|---|---|---|
| `BLOG_DATABASE_URL` | no | Defaults to `DATABASE_URL`'s server + `/yallahsell_blog`. |
| `BLOG_INTERNAL_TOKEN` | **yes** | Shared secret; the blog's server sends it so its renders are exempt from per-IP limits. ≥ 32 random chars. |
| `BLOG_REVALIDATE_SECRET` | **yes** | Bearer for `POST /blog/api/revalidate`. ≥ 32 random chars. |
| `BLOG_REVALIDATE_URL` | no | Default `http://127.0.0.1:3004/blog/api/revalidate` (compose sets `http://blog:3004/…`). |
| `BLOG_PUBLIC_HOST` | no | `yallahsell.com` — decides internal vs external links and "internal" traffic. |
| `BLOG_ADSENSE_CLIENT` | no | `ca-pub-…`. Empty ⇒ AdSense slots stay empty. |
| `BLOG_ANALYTICS_SALT` | recommended | Salt for the daily visitor hash (falls back to the JWT secret). |
| `BLOG_INDEXABLE` | prod only | `1` on the production build ONLY. Everything else is `noindex`. |
| `BLOG_GSC_VERIFICATION` | no | Search Console meta token (prefer DNS TXT). |

`blog/.env.example` lists the app's own build/runtime variables.

## 3. nginx (inside the existing `yallahsell.com` server block)

```nginx
# The blog app owns /blog and everything under it.
location = /blog  { proxy_pass http://127.0.0.1:3018; include proxy_params; }
location /blog/   { proxy_pass http://127.0.0.1:3018; include proxy_params; }

# Analytics beacon → API. Tight body cap: a beacon is < 4 KB.
location /blog-api/ {
    client_max_body_size 8k;
    limit_req zone=blogbeacon burst=40 nodelay;
    proxy_pass http://127.0.0.1:4000;
    include proxy_params;
}
# http {} level:
# limit_req_zone $http_cf_connecting_ip zone=blogbeacon:10m rate=2r/s;
```

`proxy_params` must forward `Host`, `X-Forwarded-For`, `X-Forwarded-Proto`
and keep Cloudflare's `CF-Connecting-IP` / `CF-IPCountry` (the API reads both).

## 4. Cloudflare

See `SECURITY.md` for the WAF / rate-limit / bot rules. Caching: leave
`/blog/*` HTML as "respect origin headers" (Next sends
`s-maxage=3600, stale-while-revalidate`), and **never** cache `/blog-api/*`.

## 5. After deploy — manual SEO actions

1. Search Console → add/confirm the `yallahsell.com` domain property (DNS TXT).
2. Submit `https://yallahsell.com/blog/sitemap.xml` (also declared in `/robots.txt`).
3. Rich Results Test on one post (BlogPosting + Breadcrumb + FAQPage).
4. Request indexing for `/blog` and `/blog/ar`.

## 6. Operations

| Task | Command |
|---|---|
| Migration status | `npm run blog:migrate:status` |
| Unit tests | `cd backend && npx jest src/blog` · `cd blog && npm test` |
| End-to-end (needs a running API) | `cd backend && BLOG_E2E_API=http://127.0.0.1:4000 npm run test:blog:e2e` |
| Demo content (dev only) | `node backend/scripts/blog-seed-demo.mjs` / `--remove` |
| Force-refresh every blog page | `curl -XPOST https://yallahsell.com/blog/api/revalidate -H "authorization: Bearer $BLOG_REVALIDATE_SECRET" -d '{"tags":["blog"]}'` |

Ad placeholders for layout review: build with `NEXT_PUBLIC_BLOG_AD_PLACEHOLDERS=1`.
