# Backend

NestJS + GraphQL + Prisma/MySQL API for Clickshare. See [`STACK.md`](./STACK.md)
for the full tech stack and architecture; see the root [`CLAUDE.md`](../CLAUDE.md)
for project doctrine.

## Setup

```bash
npm install
npx prisma generate               # main schema
npm run catalog:generate          # catalog schema (introspect-only)
```

## Run

```bash
npm run start:dev     # watch mode, dev
npm run start         # no watch
npm run start:prod    # runs dist/src/main (build first)
npm run build
```

## Test

```bash
npm run test          # unit
npm run test:e2e       # e2e
npm run test:cov       # coverage
```

## Useful CLIs

```bash
npm run cache:ls                  # inspect Redis cache groups
npm run cache:flush -- <target>   # flush a cache group/item (see docs/CACHE_MANAGEMENT.md)
npm run catalog:pull               # prisma db pull against the catalog DB
npm run mail:test                  # send a test email through the configured SMTP transport
```

Full list of CLI scripts is in `package.json`.
