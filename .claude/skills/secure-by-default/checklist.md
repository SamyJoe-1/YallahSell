# Security checklist (Clickshare: NestJS + GraphQL + Prisma/MySQL + Next.js, Docker)

Single source of truth. `secure-by-default` applies it while building; `security-audit` sweeps the whole repo with it.
Each item: **Rule** → **How it looks here** → **Grep to find violations**.

## A. Data access & authorization
1. **Row-level scoping (RLS equivalent).** MySQL has no RLS. Enforce tenant/owner scope in code: every query on merchant/marketer/company-owned data filters by the caller's id/company; never trust an id from the client without ownership check. Prefer scoping inside the service layer, not the resolver. DB user for the app = least privilege (no DROP/GRANT/FILE).
   `grep: findUnique\(\{ where: \{ id` on owned tables without owner filter`
2. **Server-side permissions.** Every resolver/mutation has an authz guard + permission check (`AuthzService`). UI hiding is cosmetic only. A new resolver with no guard = bug.
   `grep: @Resolver files, then @Query|@Mutation lacking @UseGuards/@Permission`
3. **Protect admin routes.** Backend: guard on every admin resolver. Frontend: middleware/layout check for `/dashboard`, `/blog-admin`, admin pages, but the backend is the real gate.
4. **Parameterized SQL.** Prisma query builder or tagged `$queryRaw\`...${x}\`` only. Never `$queryRawUnsafe`/`$executeRawUnsafe` or string-concatenated SQL. Dynamic ORDER BY/column names → allow-list.
   `grep: queryRawUnsafe|executeRawUnsafe|\$queryRaw\(|`SELECT.*\$\{`

## B. Auth & secrets
5. **Hash passwords securely.** argon2id or bcrypt (cost ≥12). Never md5/sha1/plain. Constant-time compare. Never return the hash from any query/GraphQL type.
   `grep: createHash\('(md5|sha1)'\)|password.*(===|==)`
6. **Verify email addresses.** Registration → verification token (random, hashed at rest, single-use, expiring). Unverified accounts can't perform sensitive actions. Reset flows don't reveal whether an email exists.
7. **Keep tokens out of local storage.** No JWT/refresh token in `localStorage`/`sessionStorage`/non-httpOnly cookies. Use httpOnly + Secure + SameSite cookies; refresh rotation (see Never-cache in CLAUDE.md §5.1).
   `grep: localStorage\.(set|get)Item.*(token|jwt|auth|session)`
8. **Server-side API secrets.** Third-party keys (Shopify, QS, SMTP, exchange-rate, AI) live only in backend env. Anything `NEXT_PUBLIC_*` is public. Secrets reach the frontend never.
   `grep: NEXT_PUBLIC_.*(KEY|SECRET|TOKEN|PASSWORD)`
9. **Hide .env from Git.** `.gitignore` covers `.env*` (keep `.env.example`). No secrets in code, docker-compose literals, or committed Postman collections. If one leaked: rotate it, don't just delete.
   `grep: git ls-files | grep -E "\.env"; secrets regex (AKIA|sk-|-----BEGIN|password\s*[:=]\s*['"][^'"]+)`
10. **Keep sensitive data out of logs.** Never log passwords, tokens, OTPs, full card/IBAN, auth headers, full request bodies of auth/payment calls. Redact PII (phone/email) where not needed. Error details go to log files only, never to clients (CLAUDE.md §7).
    `grep: (console|logger)\.\w+\(.*(password|token|secret|authorization|otp)`

## C. Input & output
11. **Validate form inputs.** Backend DTO + class-validator (whitelist + forbidNonWhitelisted) on every input, matching DB schema exactly (length, unique, enum). Frontend zod is UX only. Never trust client-computed prices/totals/roles.
12. **Validate file uploads.** Size cap, extension allow-list AND magic-byte check (not client MIME), random server-generated filename, stored outside executable paths, no SVG/HTML served inline from user content unsanitized, image re-encode where feasible.
13. **Block cross-site scripting.** No `dangerouslySetInnerHTML` with user data unless sanitized (DOMPurify). No `innerHTML`/`eval`. Set CSP + security headers (helmet on Nest, headers in `next.config`). Blog/landing-page user content = highest XSS risk.
    `grep: dangerouslySetInnerHTML|innerHTML\s*=|eval\(|new Function\(`
14. **Verify webhook signatures.** Shopify (HMAC-SHA256 on raw body, `timingSafeEqual`), QS, payment/delivery-company callbacks: verify signature + timestamp/replay window + idempotency key before acting. Use the raw body, not re-serialized JSON.

## D. Transport & abuse
15. **Tighten CORS.** Explicit origin allow-list from env; no `*` with credentials; no reflecting the Origin header.
    `grep: enableCors|origin:\s*(true|'\*')`
16. **Rate-limit requests.** Login, register, OTP, password reset, email send, upload, public landing/store checkout, webhooks, GraphQL overall. Per-IP + per-account. Behind the proxy, trust `X-Forwarded-For` correctly. (If no throttler exists yet, that is a dependency add → ask first per CLAUDE.md §2.4.)
17. **Disable production debugging.** `NODE_ENV=production`; GraphQL playground/introspection off (or auth-gated) in prod; no stack traces to clients; no `/debug`, `console.log` dumps, source maps public, Prisma query logging off.
    `grep: playground|introspection|debug:\s*true|sourceMap`
    GraphQL extras: depth + complexity limits, batching cap.

## E. Supply chain
18. **Update dependencies.** `npm audit --omit=dev` in `backend/`, `frontend/`, `blog/`, `document/`. Report vulnerable packages with severity. NEVER bump versions yourself (CLAUDE.md §2.4): list, assess impact, wait for approval.
19. **Automated review.** Run `/security-review` (built-in) on the diff; `anthropics/claude-code-security-review` GitHub Action is the CI form (optional, needs a repo secret, ask first).

## Severity
- **Critical**: auth bypass, missing authz on mutating resolver, SQLi, leaked live secret, unsigned webhook that moves money/stock.
- **High**: stored XSS, token in localStorage, no rate limit on auth, IDOR on owned data.
- **Medium**: CORS too wide, debug on in prod, weak upload validation, PII in logs.
- **Low**: missing header, outdated low-risk dep.
