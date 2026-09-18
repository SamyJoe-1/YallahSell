# Docker deployment

How the containerized services run, and how that differs from the PM2
workflow it replaces.

**The edge is not in this repo.** TLS termination and routing are a system
nginx running directly on the host (`/etc/nginx/sites-enabled/*`) — it predates
this Docker setup and also fronts the legacy Laravel app on the same box.
There is no Caddy container; an earlier iteration of this stack used Caddy as
the edge, but it was removed (`docker-compose.yml`'s header comment is the
living source of truth for the current topology). `docker-compose.override.yml`
publishes each app on `127.0.0.1:<port>` and nginx proxies to those ports.

---

## 1. The shape of it

```
                    internet
                       │
                 ┌─────▼─────┐   host nginx — ports 80/443, TLS via certbot
                 │   nginx   │   (system service, not a container here)
                 └─────┬─────┘
   ┌───────────┬───────┼────────────┬──────────────┐
   │           │       │            │              │
{APP_DOMAIN} {PRODUCTS_DOMAIN}  {DOCS_DOMAIN}   /graphql, /uploads
   │           │       │            │        on APP_DOMAIN & PRODUCTS_DOMAIN
127.0.0.1:3016 127.0.0.1:3015  127.0.0.1:3017      127.0.0.1:4000
   │           │                    │                    │
┌──▼──────┐ ┌──▼──────────────┐ ┌──▼─────────┐    ┌──────▼──────┐
│frontend │ │products-frontend│ │  document  │    │   backend   │
│  :3000  │ │      :3001      │ │   :3002    │    │   :4000     │
└─────────┘ └─────────────────┘ └────────────┘    └──┬───────┬──┘
                                                       │       │
                                                 ┌─────▼──┐ ┌──▼────────────┐
                                                 │ redis  │ │ excel-exporter│
                                                 └────────┘ │ :4010 (internal│
                                                             │  only, no port│
                                                             │  published)   │
                                                             └───────────────┘
                                                       │
                                                       └──► MySQL (OUTSIDE
                                                            Docker — the
                                                            server's own
                                                            instance)
```

Only nginx (on the host) is reachable from the internet. Every container binds
to `127.0.0.1` only via `docker-compose.override.yml` — there is **no public
attack surface at all** from the containers themselves, and `excel-exporter`
has no published port at any layer (reached only over the compose network as
`http://excel-exporter:4010`).

MySQL stays outside the stack deliberately. It holds live data that predates
this rebuild; a container and a volume are not the right custodians for it, and
a mistyped `docker volume rm` should never be able to reach it.

---

## 2. First deploy

```bash
cp .env.example .env
```

Fill in `.env` — at minimum `APP_DOMAIN`, `PRODUCTS_DOMAIN`, `DOCS_DOMAIN`,
`DATABASE_URL`, the two JWT secrets, `SECRETS_KEY`, and
`NEXT_REVALIDATE_SECRET`. Generate each secret with:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```

Point each domain's DNS A record at the server, and issue certificates with
`certbot` against the host nginx **before** relying on HTTPS — this repo's
compose stack does not manage TLS or certificates.

```bash
docker compose up -d --build
```

Then verify:

```bash
docker compose ps
```

Every service should read `healthy`. If one is `unhealthy`, go to §6.

---

## 3. Everyday commands

Deploy the current code:

```bash
docker compose up -d --build
```

Follow logs (one service, live):

```bash
docker compose logs -f backend
```

Restart one service without touching the others:

```bash
docker compose restart backend
```

Open a shell inside a running container:

```bash
docker compose exec backend sh
```

Stop everything (volumes and data survive):

```bash
docker compose down
```

Local development against XAMPP:

```bash
docker compose -f docker-compose.yml -f docker-compose.dev.yml up --build
```

---

## 4. Docker vs PM2 — what actually changes in production

### 4.1 What you deploy

**PM2:** you deploy *source*. `git pull`, `npm ci`, `npm run build`,
`pm2 restart`. The build runs on the production server, so the server's Node
version, its OpenSSL, its `.env`, its free RAM and its npm registry mood are all
inputs to the artifact. Two deploys of the same commit can produce different
running code.

**Docker:** you deploy an *image* — a frozen filesystem with Node, the resolved
dependency tree and the compiled output already inside it. The build happens
once. You test image `sha-abc123`, and the bytes that run in production are the
same bytes. Everything below follows from this one property.

### 4.2 Rollback

**PM2:** check out the previous commit, `npm ci` again, rebuild, restart, and
hope the transitive dependency ranges resolve the way they did last week. They
often do not.

**Docker:** tag images with the git sha in CI, then

```bash
TAG=<previous-sha> docker compose up -d
```

Seconds, and byte-identical to what was running before. This is the single
biggest operational gain, and it is worth more at 3am than everything else here
combined.

### 4.3 Process supervision

PM2's job — restart on crash, memory ceilings, cluster mode — is now Docker's:

| PM2 | Docker equivalent |
|---|---|
| `pm2 start` / `pm2 restart` | `docker compose up -d` |
| auto-restart on crash | `restart: unless-stopped` |
| `pm2 logs` | `docker compose logs -f <service>` |
| `pm2 monit` | `docker stats` |
| `pm2 list` | `docker compose ps` |
| `max_memory_restart` | `mem_limit` + healthcheck |
| cluster mode (N forks) | `docker compose up -d --scale backend=N` |
| `pm2 startup` (boot persistence) | `restart: unless-stopped` + Docker's own service |

**Do not run PM2 inside a container.** One process per container; let Docker
supervise it. Nesting a supervisor inside a supervisor means the outer one can
no longer tell a healthy container from one whose app died and got quietly
restarted by PM2 — you lose exactly the signal you containerised for.

### 4.4 Configuration

**PM2:** `backend/.env` sits on the server next to the code. Simple, and it
works.

**Docker:** the image must be environment-agnostic — the *same* image runs dev,
staging and production, with config injected at run time. `.dockerignore`
excludes `.env` for this reason, and it is not optional: images get pushed to
registries and every layer is readable by anyone who can pull. **Never bake an
`.env` into an image.**

The one place this is genuinely awkward is Next.js, and it needed a code change
— see §5.

### 4.5 Logs

**PM2:** log files accumulate in `~/.pm2/logs`, and `pm2 flush` empties them.

**Docker:** stdout/stderr are captured by the daemon. Note the `logging:` block
in `docker-compose.yml` capping each service at 5×20MB. Without a cap, Docker's
JSON log files grow without bound until the disk fills — which takes down MySQL
too, not just Docker. This is the most common way a Docker host dies, and it is
one config block to prevent.

Your application's own JSONL logs (`logs/app`, `logs/perf`) are separate and
covered in §5.

### 4.6 Scaling

**PM2 cluster mode** forks N workers on one machine sharing one filesystem, one
`logs/` directory, one `uploads/` directory.

**Docker** replicas share *nothing* by default. That is stronger isolation and
it is honest — but it means anything the app writes to local disk needs a
deliberate answer before you run more than one backend replica. See §5.

### 4.7 What Docker costs you

Stated plainly, because pretending otherwise is how people end up resenting it:

- One more abstraction layer between you and a stack trace.
- Image builds make the deploy loop slower than `pm2 restart`.
- Disk fills with old layers and dangling volumes (`docker system prune`
  becomes a habit you have to acquire).
- `docker compose exec` is strictly worse than just being on the box.

On a single VPS, one app, one person deploying, PM2 is genuinely defensible.
Docker earns its keep here because there are **three** services that must
version together, and because rollback stops being a gamble.

---

## 5. Things that were changed to make this work

These were not optional, and each one would have been a production incident.

### 5.1 `NEXT_PUBLIC_*` is baked at build time

Next.js **inlines** `NEXT_PUBLIC_*` variables into the JavaScript bundle during
`next build`. They are not read at run time. Under PM2 this is invisible,
because the build happens on the production server with the production `.env`.
Under Docker, `docker run -e NEXT_PUBLIC_GRAPHQL_URL=https://api.prod/...`
**does nothing** — the value compiled into the bundle wins, and a production
frontend calls `http://localhost:4000`.

Fixed by resolving the endpoint per execution context
(`frontend/src/lib/api-url.ts`, `products-frontend/src/lib/site.ts`):

- **Browser** → relative `/graphql`. There is no host to configure, so there is
  nothing to bake, so one image is correct everywhere. The host nginx forwards
  it in production; a `rewrites()` entry in each `next.config.ts` forwards it
  in dev.
- **Server** (Server Components, ISR, sitemap) → `INTERNAL_GRAPHQL_URL`, which
  has no `NEXT_PUBLIC_` prefix and is therefore read at run time. It points
  straight at `http://backend:4000/graphql`, skipping the proxy hop.

Same-origin also removes the CORS preflight from every GraphQL request and makes
auth cookies first-party.

**Still build-time**, and honestly so: `NEXT_PUBLIC_SITE_URL`,
`NEXT_PUBLIC_MAIN_URL`, `NEXT_PUBLIC_PRODUCTS_URL`. These are canonical-URL and
cross-property link constants — stable per environment, and a wrong value is an
SEO defect rather than an outage. They are passed as build args. If that list
ever grows beyond a few link constants, move it to a server-injected runtime
config instead.

### 5.2 `output: "standalone"`

Added to both `next.config.ts`. Next traces the exact files the server needs and
emits a minimal `server.js`. The result is ~20MB per frontend instead of
shipping the entire `node_modules` tree.

Caveat handled in the Dockerfiles: standalone does **not** include `public/` or
`.next/static` (Next assumes a CDN). There is no CDN here, so both are copied in
explicitly.

### 5.3 Logs and uploads must be volumes

Paths written to local disk by the backend:

| Path | What | Volume |
|---|---|---|
| `/data/logs/app` | classified JSONL feeding the admin log dashboard | `backend_logs` |
| `/data/logs/perf` | perf telemetry | `backend_logs` |
| `/app/uploads` | KYC documents from registration | `backend_uploads` |
| `/app/storage` | product/country media served under `/uploads/...`, and generated admin export files | `backend_storage` |

Without the volumes, `docker compose down` **permanently deletes every KYC
document, every uploaded media file, generated export, and the entire log
history**. The container filesystem does not survive recreation, and
recreation is routine — every deploy does it.

`APP_LOG_DIR` / `PERF_LOG_DIR` are set in the backend Dockerfile so both
pipelines land under one mount point.

> **Known ceiling.** This is correct for a single backend replica and wrong the
> moment you run two. Replicas share no filesystem, so the admin log viewer
> would show only whichever container the request happened to reach, and a KYC
> upload would land on whichever replica served the POST. Before scaling the
> backend horizontally: move uploads to S3-compatible object storage and ship
> logs to a central sink. Until then, keep `backend` at one replica.

### 5.4 Backend boot fixes

- **`autoSchemaFile`** wrote the generated SDL to `src/schema.gql` at boot.
  The image ships `dist/`, not `src/` — the write would fail on first boot. Now
  in-memory when `NODE_ENV=production`.
- **`app.listen(port, '0.0.0.0')`** — a listener bound to `127.0.0.1` inside a
  container is reachable only from that same container. The port publishes, the
  proxy connects, every request is refused.
- **`start:prod` was `node dist/main`** but Nest emits `dist/src/main.js`. That
  script was broken before this work; it is now correct.
- **`/health` and `/ready`** added (`backend/src/health/`).

### 5.5 Liveness vs readiness

Two endpoints, and conflating them causes outages:

- **`/health`** — liveness. Touches nothing external. This is what Docker's
  `HEALTHCHECK` and the restart policy use. A liveness probe that pings MySQL
  will restart *every container in the fleet* the moment the database has a
  two-second hiccup — N cold starts hammering an already-struggling database.
- **`/ready`** — readiness. Checks both databases, returns 503 if either is
  down, reports Redis without failing on it (Redis down is a capacity problem,
  not a correctness one — reads fall through to MySQL). Use it to gate a deploy.
  **Never** wire it to a restart policy.

Neither is routed through the host nginx — they are for the daemon and for
manual `curl` on the box, not the internet.

---

## 6. Troubleshooting

**A service sits at `unhealthy`.**
```bash
docker compose logs --tail=100 backend
docker inspect --format='{{json .State.Health}}' clickshare-backend-1
```

**Backend cannot reach MySQL.** From inside the container, MySQL is *not* on
`localhost` — that is the container itself. Use `host.docker.internal` (host's
MySQL) or the real address. Then check MySQL's `bind-address`: bound to
`127.0.0.1` it refuses the container's connection outright. It needs
`0.0.0.0`, plus a grant allowing the Docker subnet.

**nginx will not issue certificates.** DNS must resolve to this server and
ports 80/443 must be reachable from outside before `certbot` asks. Repeated
failures hit Let's Encrypt's rate limit — test against their staging endpoint
first if you are iterating. TLS/certbot are managed on the host, outside this
compose stack.

**Frontend calls `localhost:4000` in production.** §5.1. The image was built
before the same-origin change, or the host nginx is not routing `/graphql` to
`127.0.0.1:4000`. Confirm with `curl -I https://$APP_DOMAIN/graphql`.

**Disk filling up.**
```bash
docker system df
docker system prune -a --volumes   # ⚠️ read what it lists before confirming
```
`--volumes` will delete `backend_uploads` if nothing references it. Take a
backup first (§7).

---

## 7. Backups

Docker does **not** back anything up for you. Three volumes in this stack hold
data that cannot be rebuilt from git:

```bash
# KYC uploads
docker run --rm -v clickshare_backend_uploads:/data -v "$PWD:/backup" \
  alpine tar czf /backup/uploads-$(date +%F).tar.gz -C /data .

# Product/country media + generated exports
docker run --rm -v clickshare_backend_storage:/data -v "$PWD:/backup" \
  alpine tar czf /backup/storage-$(date +%F).tar.gz -C /data .

# Application logs
docker run --rm -v clickshare_backend_logs:/data -v "$PWD:/backup" \
  alpine tar czf /backup/logs-$(date +%F).tar.gz -C /data .
```

MySQL is outside the stack and keeps whatever backup process it already has —
verify that process still runs after this migration.

---

## 8. The documentation site (`doc.yallahsell.com`)

A fourth Next.js service, `document`, added to the same stack. It is the
simplest container here and the only one with **no dependencies at all** — no
backend, no Redis, no MySQL. Every page is prerendered at build time from the
typed content registry in `document/src/content`, so the container is a static
file server with a router in front of it.

That is a deliberate operational property. Documentation is what people reach
for **when the platform is misbehaving**; a docs site that calls the API is
unavailable at exactly the moment it is most wanted.

### 8.1 Ports

| Where | Port |
|---|---|
| Inside the container | `3002` |
| Published on the host | `127.0.0.1:3017` |
| `npm run dev` on your machine | `3003` |

`3002` was taken on the development machine, which is why the local dev port
and the container port differ. Nothing depends on them matching: nginx talks to
the published host port, never to the container's.

### 8.2 Add one variable to the root `.env`

The compose file reads `DOCS_DOMAIN` the same way it already reads
`APP_DOMAIN` and `PRODUCTS_DOMAIN`:

```
DOCS_DOMAIN=doc.yallahsell.com
```

`NEXT_PUBLIC_PREFS_COOKIE_DOMAIN` must already be `.yallahsell.com` for the
shared theme and language cookie to reach all three subdomains. If it is unset
or host-only, a reader who picks dark mode in the docs arrives at the dashboard
in light mode.

### 8.3 nginx

The edge is the system nginx on the host, not a container in this stack, so
this block goes in `/etc/nginx/sites-enabled/` beside the two that already
exist:

```nginx
server {
    listen 443 ssl http2;
    server_name doc.yallahsell.com;

    # Same certbot flow as the other two hosts.
    ssl_certificate     /etc/letsencrypt/live/doc.yallahsell.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/doc.yallahsell.com/privkey.pem;

    location / {
        proxy_pass         http://127.0.0.1:3017;
        proxy_http_version 1.1;
        proxy_set_header   Host              $host;
        proxy_set_header   X-Real-IP         $remote_addr;
        proxy_set_header   X-Forwarded-For   $proxy_add_x_forwarded_for;
        proxy_set_header   X-Forwarded-Proto $scheme;
    }
}
```

There is **no `/graphql` or `/uploads` block** here, unlike the other two
hosts. This site talks to no backend, and adding those locations would open a
path to the API from a domain that has no reason to reach it.

Point the DNS `A` record for `doc` at the same server, then issue the
certificate:

```bash
sudo certbot --nginx -d doc.yallahsell.com
```

### 8.4 Deploy

The service is part of the default stack, so the commands in section 3 already
cover it. To build and start just this one:

```bash
docker compose up -d --build document
```

Local development, the whole stack including the docs:

```bash
docker compose -f docker-compose.yml -f docker-compose.dev.yml up --build
```

Or just the docs site, without Docker:

```bash
npm run dev --prefix document
```

### 8.5 Screenshots are generated, not pasted

Every screenshot on the site is produced by a script against a **running local
platform**, signed in as the seeded merchant:

```bash
node document/scripts/capture.mjs
node document/scripts/capture-flows.mjs
```

They need the dashboard on `:3000`, the storefront on `:3001` and the API on
`:4000`, and they drive the Chrome already installed on the machine — no
browser is downloaded. Playwright is a **devDependency of `document` only** and
`npm ci --omit=dev` keeps it out of the image.

The reason this is a script rather than a folder of images someone pasted in:
eighty screenshots of a product that ships every week are eighty things that go
stale, and by hand they are never all re-taken. When a screen changes, re-run
the script for that section:

```bash
node document/scripts/capture.mjs orders
```
