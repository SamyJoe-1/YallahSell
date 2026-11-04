# syntax=docker/dockerfile:1.7
# ─────────────────────────────────────────────────────────────────────────────
# Clickshare merchant documentation — Next.js 16 (App Router), standalone
#
# The simplest service in the stack, on purpose. No database, no Redis, no API:
# every page is generated at build time from the typed content registry, so the
# running container is a static file server with a router in front of it.
#
# That is a deliberate operational property, not laziness. Documentation is the
# surface people reach for WHEN THE PLATFORM IS MISBEHAVING; a docs site that
# depends on the API is unavailable at exactly the moment it is most wanted.
# ─────────────────────────────────────────────────────────────────────────────

ARG NODE_VERSION=22.23.4-bookworm-slim

# ── Stage 1: dependencies ────────────────────────────────────────────────────
FROM node:${NODE_VERSION} AS deps
WORKDIR /app
COPY package.json package-lock.json ./
# Full install, devDependencies included — `next build` itself needs Tailwind,
# @tailwindcss/postcss and TypeScript, all of which are devDependencies here.
# Building with `--omit=dev` (an earlier version of this file did) fails with
# "Cannot find module '@tailwindcss/postcss'" the moment webpack/Turbopack
# tries to process globals.css.
#
# This does NOT leak Playwright (or any other devDependency) into the final
# image: the runtime stage below copies only `.next/standalone`, which Next's
# `output: "standalone"` trace already narrows down to the exact runtime
# dependencies actually imported by a route — never the full node_modules
# from this stage. Playwright is imported by nothing under `src/`, so it is
# never traced in, regardless of how it was installed.
RUN --mount=type=cache,target=/root/.npm \
    npm ci

# ── Stage 2: build ───────────────────────────────────────────────────────────
FROM node:${NODE_VERSION} AS build
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .

# Build-time only — `NEXT_PUBLIC_*` is inlined into the bundle by `next build`
# and cannot be changed later with `docker run -e`. Same bounded trade the
# dashboard image makes: these are stable domain constants, not per-deploy
# settings.

# This site's own public origin. Feeds `metadataBase`, every canonical and
# hreflang link, the sitemap and robots.txt. Left unset, the sitemap advertises
# localhost URLs to search engines.
ARG NEXT_PUBLIC_DOCS_URL=http://localhost:3003
ENV NEXT_PUBLIC_DOCS_URL=${NEXT_PUBLIC_DOCS_URL}

# Where "Powered by YallahSell" and "Open the platform" point.
ARG NEXT_PUBLIC_APP_URL=http://localhost:3000
ENV NEXT_PUBLIC_APP_URL=${NEXT_PUBLIC_APP_URL}

# The marketplace, for links out of the Products pages.
ARG NEXT_PUBLIC_PRODUCTS_URL=http://localhost:3001
ENV NEXT_PUBLIC_PRODUCTS_URL=${NEXT_PUBLIC_PRODUCTS_URL}

# Shared theme/locale cookie domain — must be the parent of the docs, dashboard
# and catalog domains (e.g. ".yallahsell.com") or a reader's dark mode does not
# survive the click from the docs into the product. EMPTY = host-only, correct
# for localhost.
ARG NEXT_PUBLIC_PREFS_COOKIE_DOMAIN=
ENV NEXT_PUBLIC_PREFS_COOKIE_DOMAIN=${NEXT_PUBLIC_PREFS_COOKIE_DOMAIN}

ENV NEXT_TELEMETRY_DISABLED=1 \
    NODE_ENV=production

RUN npm run build

# ── Stage 3: runtime ─────────────────────────────────────────────────────────
FROM node:${NODE_VERSION} AS runner
WORKDIR /app

ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3002 \
    # Default is localhost, which inside a container is reachable only from
    # that same container: the port publishes, nginx connects, every request is
    # refused.
    HOSTNAME=0.0.0.0

# `public/` holds every screenshot and is NOT part of the standalone trace —
# Next expects a CDN to serve it. There is no CDN here, so server.js does.
COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static
COPY --from=build --chown=node:node /app/public ./public

USER node

EXPOSE 3002

# `/en` rather than `/` — the root is a redirect handled by the proxy, and a
# 307 is not a signal that the app can render a page.
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3002)+'/en').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "server.js"]
