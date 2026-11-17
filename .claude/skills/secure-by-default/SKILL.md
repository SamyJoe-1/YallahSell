---
name: secure-by-default
description: >
  Auto-apply while building or changing any code that touches auth, sessions,
  permissions, resolvers/mutations, database queries, forms/DTOs, file uploads,
  webhooks, integrations, env vars/secrets, CORS, logging, or user-generated
  content (HTML/markdown). Use on every new feature, endpoint, page or fix in
  this repo, even if the user never says "security". For a full-repo sweep use
  the security-audit skill instead.
---

# Secure by default

While implementing, silently hold the change to `checklist.md` (same folder). This is part of "done", not an extra feature (CLAUDE.md §9.1 lists validation/authz/rate-limit as mandatory).

## Procedure
1. Before writing code, pick which checklist sections the change touches (A authz/data, B auth/secrets, C input/output, D transport/abuse, E deps). Read only those sections of `checklist.md`.
2. Build with them satisfied. Typical triggers:
   - new resolver/mutation → guard + permission + owner scoping + DTO validation (+ rate limit if public/expensive)
   - new raw SQL → tagged `$queryRaw`, allow-list dynamic identifiers
   - new env var → server-only unless it must be public; add to `docker-compose.yml` (CLAUDE.md §1)
   - new upload → size, magic bytes, allow-list, random name
   - new webhook/callback → signature on raw body + replay/idempotency
   - rendering user content → sanitize, no raw HTML
   - new log line → no secrets/PII
3. After writing, grep only your changed files for the relevant patterns from the checklist. Fix before finishing.
4. In the final reply add ONE line: `Security:` what you enforced, plus anything you could not (e.g. "no throttler installed, adding needs your OK").

## Rules
- Never add/upgrade a dependency to satisfy this without asking (CLAUDE.md §2.4).
- If a requested design is insecure, say so and propose the safe one (CLAUDE.md §2.2).
- Don't audit unrelated code here; mention findings in passing and suggest `/security-audit`.
