# syntax=docker/dockerfile:1.7
# ─────────────────────────────────────────────────────────────────────────────
# Clickshare dashboard — Next.js 16 (App Router), standalone output
#
# The final image carries no source, no devDependencies and no full
# node_modules — `output: "standalone"` traces the exact files the server needs
# and Next emits a minimal server.js.
# ─────────────────────────────────────────────────────────────────────────────

ARG NODE_VERSION=22.23.4-bookworm-slim

# ── Stage 1: dependencies ────────────────────────────────────────────────────
FROM node:${NODE_VERSION} AS deps
WORKDIR /app
# Lockfile before source, so this (slow) layer only rebuilds when deps change.
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm \
    npm ci

# ── Stage 2: build ───────────────────────────────────────────────────────────
FROM node:${NODE_VERSION} AS build
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .

# BUILD-TIME ONLY, and the one place this image is NOT environment-portable.
#
# `NEXT_PUBLIC_*` is inlined into the bundle by `next build`; it cannot be
# changed later with `docker run -e`. The GraphQL endpoint was moved off this
# mechanism entirely (src/lib/api-url.ts — the browser uses a relative URL), so
# what remains is a cross-property link to the storefront: a stable domain
# constant, not a per-deploy setting. Staging and production therefore build
# separate images differing only in this string. That is a deliberate, bounded
# trade — if it ever grows past a couple of link constants, move it to a
# server-injected runtime config instead.
ARG NEXT_PUBLIC_PRODUCTS_URL=http://localhost:3001
ENV NEXT_PUBLIC_PRODUCTS_URL=${NEXT_PUBLIC_PRODUCTS_URL}
# The public blog (yallahsell.com/blog) — the admin's "View" links point here.
ARG NEXT_PUBLIC_BLOG_URL=http://localhost:3004/blog
ENV NEXT_PUBLIC_BLOG_URL=${NEXT_PUBLIC_BLOG_URL}

# Same reasoning, for uploaded media (src/lib/api/media.ts). This one is NOT
# eligible for the relative-URL trick /graphql got: the URL this produces is
# stored in the database and re-rendered later from a DIFFERENT origin (the
# storefront), so it must be a real public URL baked in now, not a path that
# only resolves against whichever app happens to render it. Left unset, this
# silently defaults to `http://localhost:4000` and every uploaded image is
# broken in production — see the Caddyfile's `/uploads*` handle for the other
# half of this fix.
ARG NEXT_PUBLIC_API_ORIGIN=http://localhost:4000
ENV NEXT_PUBLIC_API_ORIGIN=${NEXT_PUBLIC_API_ORIGIN}

# Server-to-server API origin, baked into the rewrite manifest at build time
# (next.config.ts `rewrites()` resolves at build, not run). The ONLY consumer
# is the `/api/:path*` passthrough — today just the admin export download.
# Left unset it defaults to `http://localhost:4000`, which is nothing inside
# the frontend container in production, so every export download fails with
# "The file could not be downloaded." Must be the in-cluster API URL.
# Runtime code (graphqlUrl/downloadUrl in Server Components) still reads this
# from the real environment — compose sets it on the service — so this ARG
# only governs what the build freezes into routes-manifest.json.
ARG INTERNAL_GRAPHQL_URL=http://localhost:4000/graphql
ENV INTERNAL_GRAPHQL_URL=${INTERNAL_GRAPHQL_URL}

# Cross-property preference cookie (theme + UI locale), shared with the
# storefront — see src/lib/client-prefs.ts. Same build-time-only nature as the
# links above: the value is inlined by `next build` and cannot be changed with
# `docker run -e`. EMPTY = host-only cookie, which is correct for localhost dev
# (already shared across ports). In production set it to the parent domain both
# apps sit under (".yallahsell.com") so the two subdomains read one cookie.
ARG NEXT_PUBLIC_PREFS_COOKIE_DOMAIN=
ENV NEXT_PUBLIC_PREFS_COOKIE_DOMAIN=${NEXT_PUBLIC_PREFS_COOKIE_DOMAIN}
# Platform Meta pixel id (empty = disabled); static pages bake it in at build.
ARG META_PIXEL_ID=
ENV META_PIXEL_ID=${META_PIXEL_ID}
# Holiday mode (snow, lights): "on" = shown, empty = off. Inlined at build.
ARG NEXT_PUBLIC_FESTIVE_THEME=
ENV NEXT_PUBLIC_FESTIVE_THEME=${NEXT_PUBLIC_FESTIVE_THEME}

# Build in production mode so Next tree-shakes and minifies as it will at run.
ENV NEXT_TELEMETRY_DISABLED=1 \
    NODE_ENV=production

RUN npm run build

# ── Stage 3: runtime ─────────────────────────────────────────────────────────
FROM node:${NODE_VERSION} AS runner
WORKDIR /app

ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    # server.js binds to this. Default is localhost, which inside a container is
    # reachable only from that same container: the port publishes, the proxy
    # connects, every request is refused.
    HOSTNAME=0.0.0.0

# The standalone server does NOT include `public/` or `.next/static` — Next
# expects a CDN to serve them. There is no CDN here, so they are copied in and
# server.js serves them itself.
COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static
COPY --from=build --chown=node:node /app/public ./public

# Pre-create the content-editor's data dir owned by `node`, BEFORE the volume
# mount. A fresh named volume is seeded from whatever already exists at its
# mount path in the image, ownership included — Docker otherwise creates the
# mount point itself as root, and the unprivileged process below can never
# write to it (EACCES on every save).
RUN mkdir -p /data/content && chown node:node /data/content

# Never run as root: a container escape from a root process is a host
# compromise; from an unprivileged one it usually is not.
USER node

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "server.js"]
