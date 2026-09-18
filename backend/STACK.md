# Backend — Tech Stack

API server for the platform. Serves both frontends.

## Runtime & language

| Item | Choice |
|---|---|
| Runtime | Node.js (types: `@types/node` ^24) |
| Language | TypeScript ^5.7.3 |
| Framework | NestJS ^11 (`@nestjs/core`, `@nestjs/common`) |
| HTTP platform | Express 5 (`@nestjs/platform-express`, `@types/express` ^5) |
| Metadata | `reflect-metadata` ^0.2.2 |
| Reactive utils | RxJS ^7.8.1 |
| Entry | `src/main.ts` → `dist/src/main` |

## API layer

| Concern | Stack |
|---|---|
| Protocol | **GraphQL only** — no REST endpoints except `/health` |
| Server | Apollo Server ^5.5.1 (`@apollo/server`) |
| Nest binding | `@nestjs/graphql` ^13.4.2 + `@nestjs/apollo` ^13.4.2 (`ApolloDriver`) |
| Express 5 integration | `@as-integrations/express5` ^1.1.2 |
| Spec lib | `graphql` ^16.14.2 |
| Schema style | **Code-first**, `autoSchemaFile` → `src/schema.gql` in dev, in-memory in production; `sortSchema: true` |
| Playground | Disabled; introspection enabled |
| Apollo plugins | `loggingPlugin` → `diagnosticsPlugin` → `perfPlugin` (order significant) |
| Error formatter | `common/graphql/format-error.ts` |

## Database

| Concern | Stack |
|---|---|
| Engine | MySQL (fixed) |
| ORM | Prisma ^7.8.0 (`prisma`, `@prisma/client`) |
| Driver adapter | `@prisma/adapter-mariadb` ^7.8.0 |
| Datasource count | **Two** — Prisma allows one `datasource` per schema |
| DB 1 | `clickshare_v2` — auth/RBAC/sessions/OTP/KYC/notifications. Config: `prisma.config.ts`, schema `prisma/schema.prisma`, migrations `prisma/migrations`, seed `prisma/seed.mjs` |
| DB 2 | `e_global_trading` — product catalog. Config: `prisma.catalog.config.ts`, schema `prisma/catalog/schema.prisma`, generated client `src/prisma/catalog/generated`. **Introspect-only** (`db pull`), no `migrate`/`db push`; changes via hand-applied `.sql` in `prisma/catalog/migrations` |
| Clients | `PrismaService`, `CatalogPrismaService` — two pools, joined in the resolver layer |
| Connection URL | `prisma.config.ts` / `prisma.catalog.config.ts` via `env("DATABASE_URL")`, **not** the schema `datasource` block |
| Full-text search | MySQL `MATCH … AGAINST` in BOOLEAN MODE (`catalog.search.service.ts`) |

## Authentication

| Concern | Stack |
|---|---|
| Scheme | JWT bearer |
| Signing | `@nestjs/jwt` ^11.0.2 |
| Strategy | `passport` ^0.7.0 + `passport-jwt` ^4.0.1 (`@nestjs/passport` ^11.0.5) |
| Guard | `auth/guards/gql-auth.guard.ts` |
| Password hashing | **argon2** ^0.44.0 |
| Access token | short-lived (15m), payload `{ sub, roleId, type: 'access' }` |
| Refresh token | 30d, **rotating**, stateful row in `user_sessions`, stored hashed (`node:crypto` sha-256) |
| Purpose tokens | short-lived signed tokens for password-reset step gating |
| Session metadata | IP + user-agent captured per session |
| Google OAuth | `auth/google.service.ts` — wired: ID token verified server-side via `google-auth-library` when `GOOGLE_CLIENT_ID` is set; unverified decode fallback for local dev only |
| Token service | `auth/token.service.ts` |

## OTP / verification

| Concern | Stack |
|---|---|
| Store | MySQL (`otp_codes`), via Prisma |
| Code generation | `node:crypto` `randomInt` |
| Storage form | `sha256(code + target)` — never plaintext |
| Purposes | Prisma `OtpPurpose` enum (email verify, 2FA, password reset) |
| Rate limits | 30s resend cooldown, max 5 attempts |
| Delivery | `MailService` |

## Authorization

| Concern | Stack |
|---|---|
| Model | **RBAC + ABAC**, hand-rolled (`authz/authz.service.ts`) |
| Resolution | `role permissions ∪ user ALLOW overrides − user DENY overrides`; deny always wins |
| Enforcement | `authz/permissions.guard.ts` + `@Permissions()` decorator |
| Caching | Redis key `authz:v{N}:perms:u{id}`, TTL 300s; invalidation via `invalidateUserPerms` / `invalidateAllPerms` (version bump, no wildcard scans) |
| `@casl/ability` ^7.0.1 | **Declared in `package.json` but not imported anywhere in `src/`** |

## Caching

| Concern | Stack |
|---|---|
| Store | Redis via **ioredis** ^5.11.1 (`redis:7-alpine` in compose) |
| Service | `cache/cache.service.ts` — `getOrLoad(key, ttl, loader)` cache-aside |
| Stampede control | In-process single-flight map (one loader call per hot-key miss) |
| Degradation | `enableOfflineQueue: false` + short timeouts → fail fast to DB on Redis outage |
| Invalidation | Explicit `del`, or versioned namespaces via `bumpVersion` |
| Namespace memo | In-process version memo, 5s |
| Value format | JSON, BigInt-free DTOs |
| Admin surface | `cache-admin/` module — registry (`cache-registry.ts`), GraphQL resolver, `next-revalidate.service.ts` (calls the storefront's revalidate hook) |
| CLI | `npm run cache:ls` / `cache:flush` → `src/cli/cache-flush.ts` (ts-node + tsconfig-paths) |

## Notifications

| Concern | Stack |
|---|---|
| Service | `notifications/notifications.service.ts` |
| Transport | **Direct MySQL write** to the `notification` table via Prisma |
| Realtime push | **Server-Sent Events** — `GET /notifications/stream` (`notifications/notifications.controller.ts`) + `NotificationsBus`; per-user stream cap, bounded lifetime, heartbeat; frontend reads it via `fetch`/`ReadableStream` (not `EventSource`, which cannot send a Bearer header) |
| Queue | Kafka is **wired but optional** — `KAFKA_BROKERS` unset degrades activity logging and the integration intake queue to an in-process/direct sink (`activity/activity.consumer.ts`, `activity/activity.sinks.ts`, `integrations/intake-queue.service.ts`) |
| Typed emitters | `emit()` generic + `newDeviceLogin()` (`security.new_device`) |

## Mail

| Concern | Stack |
|---|---|
| Service | `mail/mail.service.ts` |
| Transport (dev) | Console logging via Nest `Logger` — including OTP codes, when `smtp.host` is unset |
| Transport (prod) | **Wired** — `nodemailer` (`mail/mail.transport.ts`), gated on `smtp.host`; branded HTML templates; `npm run mail:test` / `mail:render` / `mail:diagnose` CLIs |

## Validation & errors

| Concern | Stack |
|---|---|
| Validation | `class-validator` ^0.15.1 + `class-transformer` ^0.5.1, global `ValidationPipe` |
| DTOs | `**/dto/*.inputs.ts` per module |
| Exceptions | `common/errors/app.exception.ts`, `error-codes.ts`, `app-exception.filter.ts` |
| Client envelope | `{ code, message, traceId }` — internals never leaked |
| Debug detail | Attached under `extensions.debug` only when the `debug_mode` flag is on |

## Logging

| Concern | Stack |
|---|---|
| Pipeline | `logging/app-log.ts` — module-level singleton, not DI |
| Format | JSONL, one object per line |
| Layout | `logs/app/<section>/<YYYY-MM-DD>/<HH>.jsonl` (local time, hourly rotation) |
| Sections | `logging/log-sections.ts` + mandatory `general` bucket |
| Write path | In-memory buffer + timer flush; never awaits disk, never throws into a caller |
| Redaction | Passwords, tokens, OTP codes, card data stripped before serialize |
| Process guards | `unhandledRejection` / `uncaughtException` → `infra` section, sync flush, then exit |
| Read surface | GraphQL resolver (`log.resolver.ts`), admin-only, whole-file line scan |
| Stats | `logging/log-stats.ts`; correlation via `logging/log-context.ts` |
| Config | `@nestjs/config` ^4.0.4 + `dotenv` ^17.4.2 (`config/configuration.ts`) |

## Performance telemetry

| Concern | Stack |
|---|---|
| Pipeline | `perf/perf-log.ts` — module-level singleton |
| Layout | `logs/perf/<YYYY-MM-DD>/<HH>.jsonl` |
| Correlation | `node:async_hooks` **AsyncLocalStorage**; `x-cs-nav` / `x-cs-page` request headers |
| SQL capture | Prisma `$on('query')` hook — SQL stored with `?` placeholders only, bound values never written |
| Operation capture | `common/graphql/perf.plugin.ts` |
| Gate | `perf_log_mode` flag; cost when off = one boolean check |
| Retention | `PERF_LOG_RETENTION_DAYS` (default 14) |

## Runtime settings

| Concern | Stack |
|---|---|
| Store | `app_settings` key/value table (JSON values) |
| Module | `settings/` — resolver guarded by `settings.manage`, public `clientConfig` query |
| Propagation | Mutable singleton `common/runtime-flags.ts`, 30s DB poll |
| Flags | `debug_mode`, `diagnostics_mode`, `perf_log_mode` |

## Domain modules

`auth/`, `authz/`, `otp/`, `mail/`, `notifications/`, `settings/`, `catalog/` (product, sections, search, counts, service-request, cursor pagination, mappers), `cache/`, `cache-admin/`, `logging/`, `perf/`, `health/`, `prisma/`, `common/`, `config/`, `cli/`

## Testing & tooling

| Concern | Stack |
|---|---|
| Test runner | Jest ^30 + `ts-jest` ^29.2.5 (`testRegex: .*\.spec\.ts$`, rootDir `src`) |
| E2E | Jest + `supertest` ^7 (`test/jest-e2e.json`) |
| Lint | ESLint ^9.18 + `typescript-eslint` ^8.20 + `eslint-plugin-prettier` / `eslint-config-prettier` |
| Format | Prettier ^3.4.2 |
| Build | Nest CLI ^11 (`@nestjs/schematics`, `ts-loader`) |
| Path aliases | `tsconfig-paths` ^4.2.0 |
| Dev exec | `ts-node` ^10.9.2 |
| Stack traces | `source-map-support` ^0.5.21 |

## Deployment

| Concern | Stack |
|---|---|
| Container | `backend/Dockerfile`, image `clickshare/backend` |
| Orchestration | `docker-compose.yml` / `docker-compose.dev.yml` |
| Services | caddy (`caddy:2-alpine`), backend, frontend, products-frontend, redis (`redis:7-alpine`), edge |
| Edge | Caddy 2 — TLS/ACME, zstd+gzip, HSTS, `X-Content-Type-Options`, `Referrer-Policy`, `X-Frame-Options`, `-Server`; proxies `/graphql*` → `backend:4000` (dial 5s / response header 30s) |
| Port | 4000 |
| Health | `health/health.controller.ts` (`/health`, `/ready` — blocked at the edge) |
| Log driver | `json-file` |
