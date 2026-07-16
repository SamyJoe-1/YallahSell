---
name: review
description: Review code the owner's way — file by file for performance under high traffic, optimization, security vulnerabilities, concurrency safety, and outdated/compromised dependencies. Use for "/review", "review this", or after a feature/fix is written.
---

# /review — senior code review

Review per `CLAUDE.md §8` (and §2, §5, §6, §7). Delegate to the
`code-reviewer` agent for anything non-trivial, then summarize.

Go **file by file, function by function**:
1. **Performance & scale** — fast now, and fast under high traffic (×100 the
   load). Flag N+1s, missing indexes, unbounded lists (require cursor
   pagination), in-process state that breaks horizontal scaling, calls without
   timeouts.
2. **Optimization** — is there a clearly better, correct approach?
3. **Concurrency/atomicity** — multi-step mutations must be transactional and
   race-safe (stock/wallet/payout/order). Flag check-then-act.
4. **Security** — validation matching the DB schema, authz/least-privilege,
   injection safety, rate limiting, no client trust, no secrets in code, no
   internal errors leaked (logs only).
5. **Dependencies** — flag outdated/known-vulnerable modules; do NOT bump
   versions — report for the owner to decide.
6. **API contract** — versioning, idempotency, uniform error envelope,
   contract-first.
7. **TypeScript** — no `any`, explicit types, boundary validation.

Output findings by severity (Blocker / Should-fix / Nit), each with file:line,
the problem, why it matters, and a concrete fix. Don't rubber-stamp; if it's
solid, say so.
