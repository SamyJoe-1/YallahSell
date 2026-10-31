# Deploying the merchant API (`api/`) — end to end

What it is: a new container, `api`, in the same compose stack. It has **no
database**. It talks to the stack's `redis` and to the backend's private bridge
(`http://backend:4000/internal/api-access/*`). Public face: `https://api.yallahsell.com`.

```
merchant ── https ──▶ host nginx (api.yallahsell.com) ─▶ 127.0.0.1:4100 ─▶ api container
                                                                             ├─▶ redis:6379
                                                                             └─▶ backend:4000/internal/api-access/*
```

## 1. DNS
Add an `A` record `api.yallahsell.com` → the VPS IP (or proxied through Cloudflare, see step 6).

## 2. Two new secrets in the ROOT `.env` (next to `docker-compose.yml`)
Generate each once, on the server:

```bash
openssl rand -hex 32     # -> API_KEY_SECRET
openssl rand -hex 32     # -> API_INTERNAL_SECRET
```

Add to the root `.env`:

```
API_KEY_SECRET=<first value>
API_INTERNAL_SECRET=<second value>
# optional, defaults shown
# API_TRUST_PROXY_HOPS=1
# API_TRUST_CLOUDFLARE=false
```

- `API_KEY_SECRET` signs every key's checksum. **Changing it invalidates every issued key.**
- `API_INTERNAL_SECRET` is the password of the private bridge. Rotating it just needs a restart of `backend` + `api`.
- Compose passes the same two values to BOTH `backend` and `api`. You do not create a separate `api/.env` in production.
- `docker compose` now refuses to start without them (so does the dev compose: put them in your dev `.env` too).

## 3. Database migration + permission (once, before the first start)
The backend container runs the catalog migration runner the same way as migration 095:

```bash
docker compose run --rm backend node scripts/catalog-migrate.mjs     # applies 096_api_access.sql
docker compose run --rm backend npm run perms:sync                   # adds api-access.manage
docker compose run --rm backend npm run roles:sync                   # grants it to top-tier roles
```

(Use whatever you used for the previous migrations if it differs.)

## 4. Build and start
```bash
docker compose up -d --build backend frontend api
docker compose ps            # api must show "healthy"
docker compose logs -f api
```
`frontend` is rebuilt because the dashboard gained the API Access page.

## 5. nginx on the host
```bash
sudo cp deploy/nginx/api.yallahsell.com.conf /etc/nginx/sites-available/api.yallahsell.com
sudo ln -s /etc/nginx/sites-available/api.yallahsell.com /etc/nginx/sites-enabled/
sudo certbot --nginx -d api.yallahsell.com      # TLS certificate
sudo nginx -t && sudo systemctl reload nginx
```

### REQUIRED: block `/internal` on the MAIN site too
The dashboard vhost forwards `/api/*` to the backend with the prefix stripped, so
`https://<APP_DOMAIN>/api/internal/...` would reach the bridge. The bridge also
demands `API_INTERNAL_SECRET`, but do not rely on one layer. In the **existing**
`{APP_DOMAIN}` server block, ABOVE the `/api` location:

```nginx
location ^~ /api/internal/ { return 404; }
location ^~ /internal/     { return 404; }
```
Reload nginx afterwards.

## 6. Cloudflare (if the domain is proxied)
- Set `API_TRUST_CLOUDFLARE=true` in `.env` **only** if the origin accepts Cloudflare traffic only (firewall allow-list of Cloudflare IPs), then `docker compose up -d api`.
- Add a WAF rate-limiting rule on `api.yallahsell.com` (e.g. 100 req / 10 s per IP → block 10 min). The app makes junk cheap, Cloudflare makes it free.
- SSL mode: Full (strict).

## 7. Verify (from your laptop)
```bash
curl -i https://api.yallahsell.com/health                      # 200 {"ok":true}
curl -i https://api.yallahsell.com/v1/orders                   # 401 (no key)
curl -i https://api.yallahsell.com/internal/api-access/verify  # 404 (blocked)
```
Then: dashboard → Website Integration → **API Access** → Generate key for a merchant →
`curl -H "x-api-key: <key>" https://api.yallahsell.com/v1/orders`. Swagger: `https://api.yallahsell.com/docs`.

## 8. Rollback
`docker compose stop api` takes the public API offline without touching anything else.
The dashboard, backend and every other site are unaffected (the page just shows keys; the table is additive).

## Ops notes
- Disable/delete/limit changes reach the gateway within 15 s (verify cache); marketplace list is cached 60 s.
- The `api` container keeps no state; scale it by running more replicas behind nginx (Redis holds all counters).
- Redis down ⇒ the API answers 503 (fail closed) while the dashboard keeps working.
