# excel-exporter/Dockerfile
# JSON in, xlsx out. Internal-only service — no host port published, no
# public domain (see DEPLOYMENT.md §5). Reached over the Docker network only,
# e.g. http://excel-exporter:4010 from the backend container.

# ---- deps ----
FROM node:18-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json* ./
RUN npm ci --omit=dev

# ---- runtime ----
FROM node:18-alpine AS runtime
WORKDIR /app

ENV NODE_ENV=production
ENV PORT=4010
# Bind to 0.0.0.0 inside the container — the container itself is what stays
# unpublished/internal-only, not the process inside it. Compose gives this
# service no `ports:` mapping, so 0.0.0.0 here is still unreachable from
# outside the Docker network.
ENV EXPORT_HOST=0.0.0.0

COPY --from=deps /app/node_modules ./node_modules
COPY package.json ./
COPY index.js ./
COPY assets ./assets

# Already runs as non-root: the base image's built-in `node` user (uid 1000).
USER node

EXPOSE 4010

HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD node -e "require('http').get('http://127.0.0.1:4010/health',r=>process.exit(r.statusCode===200?0:1)).on('error',()=>process.exit(1))"

CMD ["node", "index.js"]
