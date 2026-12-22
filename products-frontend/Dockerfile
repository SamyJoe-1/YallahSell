# syntax=docker/dockerfile:1.7
# ─────────────────────────────────────────────────────────────────────────────
# Clickshare storefront — Next.js 16 (App Router), standalone output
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

# BUILD-TIME ONLY — inlined into the bundle, not settable at run.
#
# These two are genuinely build-time: SITE.url is the canonical origin stamped
# into <link rel="canonical">, metadataBase, robots.txt and sitemap.xml, and
# MAIN_URL is the apex domain this storefront links back to. Both are stable
# per environment. The GraphQL endpoint is NOT here — it was moved to a runtime
# resolution (src/lib/site.ts) precisely because getting it wrong takes the app
# down, whereas a wrong canonical is a (recoverable) SEO defect.
ARG NEXT_PUBLIC_SITE_URL=http://localhost:3001
ARG NEXT_PUBLIC_MAIN_URL=http://localhost:3000
ENV NEXT_PUBLIC_SITE_URL=${NEXT_PUBLIC_SITE_URL} \
    NEXT_PUBLIC_MAIN_URL=${NEXT_PUBLIC_MAIN_URL}

# Cross-property preference cookie (theme + UI locale), shared with the
# dashboard — see src/lib/client-prefs.ts. Build-time only, inlined by
# `next build`. EMPTY = host-only cookie (correct for localhost dev). In
# production set it to the parent domain both apps share (".yallahsell.com").
ARG NEXT_PUBLIC_PREFS_COOKIE_DOMAIN=
ENV NEXT_PUBLIC_PREFS_COOKIE_DOMAIN=${NEXT_PUBLIC_PREFS_COOKIE_DOMAIN}
# Platform Meta pixel id (empty = disabled); static pages bake it in at build.
ARG META_PIXEL_ID=
ENV META_PIXEL_ID=${META_PIXEL_ID}
# Holiday mode (snow, lights): "on" = shown, empty = off. Inlined at build.
ARG NEXT_PUBLIC_FESTIVE_THEME=
ENV NEXT_PUBLIC_FESTIVE_THEME=${NEXT_PUBLIC_FESTIVE_THEME}
# 103 — Cloudflare Turnstile site key (public, inlined at build). Empty = the
# order forms render no challenge; the backend secret must then be empty too.
ARG NEXT_PUBLIC_TURNSTILE_SITE_KEY=
ENV NEXT_PUBLIC_TURNSTILE_SITE_KEY=${NEXT_PUBLIC_TURNSTILE_SITE_KEY}

ENV NEXT_TELEMETRY_DISABLED=1 \
    NODE_ENV=production

# sitemap.ts carries `revalidate = 3600`, so Next prerenders it during the
# build. It cannot reach the API from inside the build container — that is
# handled: fetchFacetsSafe swallows the failure and emits the static routes
# only, and the first revalidation at run time fills in the rest. No build-time
# dependency on a running backend.
RUN npm run build

# ── Stage 3: runtime ─────────────────────────────────────────────────────────
FROM node:${NODE_VERSION} AS runner
WORKDIR /app

ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3001 \
    HOSTNAME=0.0.0.0

COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static
COPY --from=build --chown=node:node /app/public ./public

USER node

EXPOSE 3001

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3001)+'/').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "server.js"]
