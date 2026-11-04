# syntax=docker/dockerfile:1.7
# ─────────────────────────────────────────────────────────────────────────────
# Clickshare API — NestJS 11 + Apollo + Prisma 7 (MariaDB driver adapter)
#
# Multi-stage on purpose. The final image contains no compiler, no dev
# dependencies, no source and no .env — only the compiled output and the
# production module tree. Smaller is not the point; a smaller attack surface
# and a faster pull/rollback are.
#
# Base image note: bookworm-slim (glibc), NOT alpine (musl). Prisma ships
# platform-specific engine binaries and the musl targets are a recurring source
# of "builds fine, crashes at boot". Not worth the ~40MB saving.
# ─────────────────────────────────────────────────────────────────────────────

ARG NODE_VERSION=22.23.4-bookworm-slim

# ── Stage 1: full dependency tree (needs devDeps: nest CLI, tsc) ─────────────
FROM node:${NODE_VERSION} AS deps
WORKDIR /app
# package*.json only, before the source: this layer then rebuilds when the
# lockfile changes, not on every code edit. npm ci is the slow step.
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm \
    npm ci --ignore-scripts --legacy-peer-deps

# ── Stage 2: production dependency tree ──────────────────────────────────────
FROM node:${NODE_VERSION} AS prod-deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm \
    npm ci --omit=dev --ignore-scripts --legacy-peer-deps

# ── Stage 3: build ───────────────────────────────────────────────────────────
FROM node:${NODE_VERSION} AS build
WORKDIR /app

# openssl: Prisma's engines link against it for TLS to MySQL.
RUN apt-get update \
 && apt-get install -y --no-install-recommends openssl ca-certificates \
 && rm -rf /var/lib/apt/lists/*

COPY --from=deps /app/node_modules ./node_modules
COPY . .

# `prisma generate` never connects to a database, but prisma.config.ts resolves
# env() eagerly enough that an absent variable is noise. This is a placeholder,
# it is not baked into anything, and this stage is discarded. Both configs read
# this one variable — there is no second datasource.
ENV DATABASE_URL="mysql://build:build@127.0.0.1:3306/build"

# Two schemas, two clients, ONE database (§ prisma/catalog/schema.prisma).
#   - auth client   → node_modules/.prisma/client   (default output)
#   - catalog client → src/prisma/catalog/generated  (custom output)
RUN npx prisma generate \
 && npx prisma generate --config prisma.catalog.config.ts \
 && npx prisma generate --config prisma.blog.config.ts

# nest-cli.json copies the catalog client into dist as an asset.
RUN npm run build

# ── Stage 4: runtime ─────────────────────────────────────────────────────────
FROM node:${NODE_VERSION} AS runner
WORKDIR /app

RUN apt-get update \
 && apt-get install -y --no-install-recommends openssl ca-certificates \
 && rm -rf /var/lib/apt/lists/*

ENV NODE_ENV=production \
    PORT=4000 \
    # Point the two file-backed pipelines at a single parent directory so one
    # volume mount covers both. Defaults in code use process.cwd()/logs, which
    # would land on the container's ephemeral layer and vanish on recreate.
    APP_LOG_DIR=/data/logs/app \
    PERF_LOG_DIR=/data/logs/perf

COPY --from=prod-deps /app/node_modules ./node_modules
# The generated auth client, built for THIS platform. Must land after the
# prod-deps copy — it overwrites the stock, ungenerated @prisma/client.
COPY --from=build /app/node_modules/.prisma ./node_modules/.prisma
COPY --from=build /app/node_modules/@prisma/client ./node_modules/@prisma/client
COPY --from=build /app/dist ./dist
COPY --from=build /app/package.json ./package.json

# The catalog migration runner (scripts/catalog-migrate.mjs) and the .sql
# files it applies. Plain `node`, no dev tooling needed — `mariadb` and
# `dotenv` are already in node_modules as real dependencies (mariadb via
# @prisma/adapter-mariadb, dotenv listed directly).
#
# WHY THIS MATTERS: without this, the only way to run a pending migration in
# production is on the bare host, which connects to MySQL from a completely
# different source IP than the container does — every grant that lets THIS
# container reach MySQL is useless there, and every migration becomes a
# fresh round of ER_HOST_NOT_PRIVILEGED debugging. With it, migrating is:
#     docker compose exec backend npm run catalog:migrate
# from INSIDE the container that already has working DB access, network
# identical to the app's own, one command, every time.
COPY --from=build /app/scripts ./scripts
# The whole prisma/ tree, not just catalog/migrations: the seed helpers
# (prisma/permissions.mjs, prisma/roles.mjs, prisma/seed.mjs) are plain `node`
# scripts imported by scripts/sync-permissions.mjs and scripts/sync-roles.mjs,
# so the role/permission sync can run from INSIDE the container — same argument
# as catalog-migrate above (the container reaches MySQL from an IP the bare
# host does not). schema.prisma + migrations/ come along too; harmless, and
# they make `prisma migrate deploy` possible in-container if prisma is ever
# promoted out of devDependencies.
COPY --from=build /app/prisma ./prisma

# Every directory the app writes to at runtime, relative to process.cwd():
#   /app/uploads/kyc/...        — auth.service.ts (KYC documents)
#   /app/storage/uploads/...    — media.resolver.ts (product/country media,
#                                 served publicly at /uploads — see main.ts)
#   /app/storage/exports/...    — admin.export.service.ts (generated export jobs)
# Create all of them up front and own them, so the mounted volumes are
# writable by the unprivileged user rather than root-owned and read-only in
# practice. Missing this for `storage/` is exactly how it 500s in production:
# `/app` itself is root-owned (built as root, dropped to `node` only at the
# end), so `node` can create files INSIDE an existing directory but cannot
# `mkdir` a brand-new one directly under `/app` — the first upload attempt
# fails with EACCES the moment the code tries to lazily create that folder.
RUN mkdir -p /data/logs/app /data/logs/perf /app/uploads \
      /app/storage/uploads /app/storage/exports \
 && chown -R node:node /data /app/uploads /app/storage

# Never run as root. A container escape from a root process is a host
# compromise; from an unprivileged one it is usually nothing.
USER node

EXPOSE 4000

# Liveness only — deliberately does NOT touch MySQL or Redis. A healthcheck
# that fails when the database hiccups will restart every container at once,
# which is the worst possible response to a struggling database. Readiness
# (/ready) is checked by the deploy, not by the restart policy.
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||4000)+'/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

# dist/src/main — nest emits under dist/src because the compilation root spans
# the project root, not src/.
CMD ["node", "dist/src/main"]
