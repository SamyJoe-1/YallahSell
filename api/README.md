# YallahSell Merchant API (`api/`)

Public, read-only REST API for merchants. Header `x-api-key`. Swagger UI at `/docs`.

| Endpoint | What |
|---|---|
| `GET /v1/orders` | Own orders, 20/page, latest update first; dashboard filters |
| `GET /v1/orders/find?orderId=` or `?reference=` | Exact lookup, full detail (client, items, calls, status history) |
| `GET /v1/products/lookup?sku=&source=marketplace\|own` | Product by SKU (marketplace shows **virtual** stock) |
| `POST /v1/orders/bulk/import` | Import up to 15 orders (same rules/feedback as the dashboard Import Orders page) + downloadable report. Needs the key's **bulk orders** toggle |
| `POST /v1/orders/bulk/find` | Find up to 50 orders by `reference` or `order_id`. Needs the key's **bulk orders** toggle |
| `GET /v1/products?source=marketplace\|own&country=SA&search=&page=` | Catalogue; `source` defaults to `marketplace` (needs catalogue access), `own` = your products |

This service has **no database**. It authenticates, rate-limits, validates, then calls the
backend's private bridge (`/internal/api-access/*`), which reuses the dashboard's own order/catalog
services and returns a whitelisted shape. Keys are managed in the dashboard:
**Website Integration → API Access** (generate / regenerate / disable / delete / call limit /
catalogue access / logs / unblock).

## Protection layers (cheapest first)
1. **Edge middleware** — GET/HEAD only (405 otherwise, no body ever parsed), URL ≤ 2 KB, banned IP → 429, per-IP flood ceiling → ban. Redis only.
2. **Key shape + HMAC checksum** — forged/malformed keys rejected with zero I/O; each failure strikes the IP (`IP_FAIL_LIMIT` in `IP_FAIL_WINDOW_SEC` ⇒ ban `IP_BAN_SEC`).
3. **Verify** — Redis cache (15 s positive / 120 s negative), single-flight, then backend. Unknown, deleted **and disabled** keys all strike the IP.
4. **Quota** — atomic per-key hourly counter; over-limit and auto-block (`KEY_OVER_BLOCK`) all answer the same generic 429 "try again later" — no limit value, no counter, no headers. Staff clear it with *Unblock*.
5. Only authenticated, within-quota calls are logged to MySQL — an attacker can never cause a DB write.
6. Redis down ⇒ **503** (fail closed). Backend down ⇒ circuit breaker ⇒ 503. Errors are `{code,message,traceId}`; internals only in server logs.
7. No CORS, `no-store`, strict CSP (except `/docs`), key accepted **only** in the header.

## Deploy
- Same `API_KEY_SECRET` and `API_INTERNAL_SECRET` (≥ 32 chars) in `backend/.env` and `api/.env`; same Redis.
- **nginx must NOT proxy `/internal/` from the internet** (`location /internal/ { deny all; }` on the public vhost). The bridge also demands the secret, but don't rely on one layer.
- Route `api.yallahsell.com` → this service. Set `TRUST_PROXY_HOPS` to your real hop count; `TRUST_CLOUDFLARE=true` only if the origin accepts Cloudflare traffic exclusively.
- Put a Cloudflare rate-limit/WAF rule on `api.yallahsell.com` too: the app makes junk cheap, the edge makes it free.
- Backend: `node scripts/catalog-migrate.mjs` (096), `npm run perms:sync`, `npm run roles:sync`, restart.
- `npm i && npm run build && npm run start:prod` (port `PORT`, default 4100).

## Known bounds
- Disable / delete / limit changes reach the gateway within **15 s** (verify cache).
- Marketplace page cache is **60 s**.
- `unitPrice`/`lineTotal` are null/0 on primary lines by design (revenue is order-level): use `totals`.
