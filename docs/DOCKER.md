# Docker deployment

How the three services run in containers, and how that differs from the
PM2 workflow it replaces.

---

## 1. The shape of it

```
                    internet
                       │
                 ┌─────▼─────┐   ports 80/443 — the ONLY published ports
                 │   caddy   │   TLS (auto Let's Encrypt) + routing
                 └─────┬─────┘
        ┌──────────────┼──────────────┐
        │              │              │
  {APP_DOMAIN}   /graphql on     {PRODUCTS_DOMAIN}
        │        both domains          │
  ┌─────▼─────┐  ┌─────▼─────┐  ┌──────▼──────────┐
  │ frontend  │  │  backend  │  │products-frontend│
  │   :3000   │  │   :4000   │  │      :3001      │
  └───────────┘  └──┬─────┬──┘  └─────────────────┘
                    │     │
              ┌─────▼──┐  └────────► MySQL  (OUTSIDE Docker —
              │ redis  │              the server's own instance)
              └────────┘
```

Only Caddy publishes ports. The three app containers and Redis sit on a private
bridge network and have **no public attack surface at all** — you cannot reach
`:4000` from the internet even if you wanted to.

MySQL stays outside the stack deliberately. It holds live data that predates
this rebuild; a container and a volume are not the right custodians for it, and
a mistyped `docker volume rm` should never be able to reach it.

---

## 2. First deploy

```bash
cp .env.example .env
```

Fill in `.env` — at minimum `APP_DOMAIN`, `PRODUCTS_DOMAIN`, `ACME_EMAIL`, both
`DATABASE_URL`s, the two JWT secrets, and `NEXT_REVALIDATE_SECRET`. Generate
each secret with:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```

Point both domains' DNS A records at the server **before** the first `up` —
Caddy requests certificates on boot and Let's Encrypt rate-limits failures.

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
  nothing to bake, so one image is correct everywhere. Caddy forwards it in
  production; a `rewrites()` entry in each `next.config.ts` forwards it in dev.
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

Three paths are written to local disk:

| Path | What | Volume |
|---|---|---|
| `/data/logs/app` | classified JSONL feeding the admin log dashboard | `backend_logs` |
| `/data/logs/perf` | perf telemetry | `backend_logs` |
| `/app/uploads/kyc` | KYC documents from registration | `backend_uploads` |

Without the volumes, `docker compose down` **permanently deletes every KYC
document and the entire log history**. The container filesystem does not
survive recreation, and recreation is routine — every deploy does it.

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

Both return 404 through Caddy — they are for the daemon, not the internet.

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

**Caddy will not issue certificates.** DNS must resolve to this server and ports
80/443 must be reachable from outside before Caddy asks. Check
`docker compose logs caddy`. Repeated failures hit Let's Encrypt's rate limit —
test against their staging endpoint first if you are iterating.

**Frontend calls `localhost:4000` in production.** §5.1. The image was built
before the same-origin change, or Caddy is not routing `/graphql`. Confirm with
`curl -I https://$APP_DOMAIN/graphql`.

**Disk filling up.**
```bash
docker system df
docker system prune -a --volumes   # ⚠️ read what it lists before confirming
```
`--volumes` will delete `backend_uploads` if nothing references it. Take a
backup first (§7).

---

## 7. Backups

Docker does **not** back anything up for you. Two things in this stack hold data
that cannot be rebuilt from git:

```bash
# KYC uploads
docker run --rm -v clickshare_backend_uploads:/data -v "$PWD:/backup" \
  alpine tar czf /backup/uploads-$(date +%F).tar.gz -C /data .

# Application logs
docker run --rm -v clickshare_backend_logs:/data -v "$PWD:/backup" \
  alpine tar czf /backup/logs-$(date +%F).tar.gz -C /data .
```

MySQL is outside the stack and keeps whatever backup process it already has —
verify that process still runs after this migration.
