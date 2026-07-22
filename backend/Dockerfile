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

ARG NODE_VERSION=22-bookworm-slim

# ── Stage 1: full dependency tree (needs devDeps: nest CLI, tsc) ─────────────
FROM node:${NODE_VERSION} AS deps
WORKDIR /app
# package*.json only, before the source: this layer then rebuilds when the
# lockfile changes, not on every code edit. npm ci is the slow step.
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm \
    npm ci --ignore-scripts

# ── Stage 2: production dependency tree ──────────────────────────────────────
FROM node:${NODE_VERSION} AS prod-deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm \
    npm ci --omit=dev --ignore-scripts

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
# env() eagerly enough that an absent variable is noise. These are placeholders,
# they are not baked into anything, and this stage is discarded.
ENV DATABASE_URL="mysql://build:build@127.0.0.1:3306/build" \
    CATALOG_DATABASE_URL="mysql://build:build@127.0.0.1:3306/build"

# Two schemas, two clients (§ prisma/catalog/schema.prisma explains why).
#   - auth client   → node_modules/.prisma/client   (default output)
#   - catalog client → src/prisma/catalog/generated  (custom output)
RUN npx prisma generate \
 && npx prisma generate --config prisma.catalog.config.ts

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

# KYC uploads are written relative to process.cwd() (auth.service.ts). Create
# the directory up front and own it, so the mounted volume is writable by the
# unprivileged user rather than root-owned and read-only in practice.
RUN mkdir -p /data/logs/app /data/logs/perf /app/uploads \
 && chown -R node:node /data /app/uploads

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
