---
name: security-audit
description: >
  Manual full security check of the current code. Invoke with /security-audit
  (optionally a path or section, e.g. "/security-audit backend/src/orders").
  Sweeps the repo against the 19-point checklist (RLS-equivalent scoping, authz,
  SQLi, XSS, secrets, tokens, uploads, webhooks, CORS, rate limits, debug,
  logs, passwords, email verification, dependencies) and returns a ranked report.
disable-model-invocation: true
argument-hint: "[path or section; default = whole repo]"
---

# Security audit

Read-only. Do NOT fix, upgrade deps, or touch git unless the user then asks.

## Procedure
1. Scope = `$ARGUMENTS` or whole repo (`backend/`, `frontend/`, `blog/`, `document/`, `docker-compose.yml`, `.gitignore`, `.env*`).
2. Read `.claude/skills/secure-by-default/checklist.md`. For each of the 19 items run its `grep` hints with Grep, then open the hit files and judge (a grep hit is a lead, not a finding).
3. Resolver coverage check (item 2/3): list every `@Resolver` file; for each `@Query`/`@Mutation` confirm guard + permission + owner scoping. Report unguarded ones by `file:line`.
4. Config check: `git ls-files` for tracked `.env*`; CORS setup; GraphQL playground/introspection; helmet/CSP; throttler presence; cookie flags; docker-compose literals.
5. Dependencies: `npm audit --omit=dev --json` per package dir; summarize by severity. Do not run `npm audit fix`.
6. Optionally run the built-in `/security-review` skill on the current branch diff and merge its findings.
7. Use subagents (`code-reviewer`, parallel per app folder) only if scope is the whole repo and large.

## Report format (concise)
Table sorted by severity (Critical → Low): `# | Severity | Checklist item | file:line | Issue | Fix`.
Then: **Passed** (one line listing clean items), **Not verifiable** (e.g. nginx/Cloudflare, server `.env`, needs the user), **Needs approval** (any dependency changes or new packages, e.g. throttler).
Never print secret values found; show file:line and the key name only. If a live secret is tracked in git, say "rotate it" first.
