# syntax=docker/dockerfile:1.7
# ─────────────────────────────────────────────────────────────────────────────
# YallahSell blog — Next.js 16 (App Router), standalone output, basePath /blog
# See frontend/Dockerfile for the shared rationale; only the build args and the
# port differ.
# ─────────────────────────────────────────────────────────────────────────────

ARG NODE_VERSION=22.23.4-bookworm-slim

# ── Stage 1: dependencies ────────────────────────────────────────────────────
FROM node:${NODE_VERSION} AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm \
    npm ci

# ── Stage 2: build ───────────────────────────────────────────────────────────
FROM node:${NODE_VERSION} AS build
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .

# BUILD-TIME ONLY — inlined into the bundle (canonical URLs, hreflang, sitemap,
# the indexable switch). The API endpoint is NOT here: it is runtime
# (INTERNAL_GRAPHQL_URL), so one image is correct in every environment.
ARG NEXT_PUBLIC_BLOG_URL=http://localhost:3004/blog
ARG NEXT_PUBLIC_MAIN_URL=http://localhost:3000
ARG NEXT_PUBLIC_ASSET_ORIGIN=http://localhost:4000
ARG NEXT_PUBLIC_BLOG_INDEXABLE=0
ARG NEXT_PUBLIC_GSC_VERIFICATION=
ARG NEXT_PUBLIC_PREFS_COOKIE_DOMAIN=
ENV NEXT_PUBLIC_BLOG_URL=${NEXT_PUBLIC_BLOG_URL}     NEXT_PUBLIC_MAIN_URL=${NEXT_PUBLIC_MAIN_URL}     NEXT_PUBLIC_ASSET_ORIGIN=${NEXT_PUBLIC_ASSET_ORIGIN}     NEXT_PUBLIC_BLOG_INDEXABLE=${NEXT_PUBLIC_BLOG_INDEXABLE}     NEXT_PUBLIC_GSC_VERIFICATION=${NEXT_PUBLIC_GSC_VERIFICATION}     NEXT_PUBLIC_PREFS_COOKIE_DOMAIN=${NEXT_PUBLIC_PREFS_COOKIE_DOMAIN}

ENV NEXT_TELEMETRY_DISABLED=1 \
    NODE_ENV=production

# The home page prerenders at build with no API reachable — see
# lib/api.ts `buildSafe`. No build-time dependency on a running backend.
RUN npm run build

# ── Stage 3: runtime ─────────────────────────────────────────────────────────
FROM node:${NODE_VERSION} AS runner
WORKDIR /app

ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3004 \
    HOSTNAME=0.0.0.0

COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static
COPY --from=build --chown=node:node /app/public ./public

USER node

EXPOSE 3004

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3004)+'/blog').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "server.js"]
