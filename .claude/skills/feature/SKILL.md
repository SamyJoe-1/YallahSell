---
name: feature
description: Build a full-stack feature for Clickshare end to end — DB/Prisma + NestJS API + Next.js UI — following the project doctrine. Use when the user says "build/add a feature", "/feature", or describes a new capability spanning backend and frontend.
---

# /feature — full-stack feature builder

Build a feature across the whole stack the senior way. Obey `CLAUDE.md`.

## Step 0 — Planning gate (do not skip)
If the request lacks any detail needed to build it right, **STOP and ask
questions until everything is answered** (CLAUDE.md §2.3). Do not guess.

## Step 1 — Impact analysis (CLAUDE.md §4)
- Determine the **database impact**. New isolated table+logic → proceed.
  Touches existing tables → study the related tables, relations, and every
  affected section first.
- List every part the feature affects across the stack:
  Prisma model → NestJS service → controller/API → Next.js data layer → UI.
- If anything could conflict with existing parts, **report to the owner and
  wait** before building. Deliver the feature, never "feature + new bugs".
- For behavior parity, read the old Laravel/Livewire implementation in
  `C:\Users\pc\Clickshare`.

## Step 2 — Contract first (CLAUDE.md §6)
Design the API contract before code: DTOs + Swagger, versioning, idempotency on
mutations, uniform error envelope, cursor pagination, auth scopes. (Use the
`api-architect` agent for non-trivial surfaces.)

## Step 3 — Data layer (CLAUDE.md §5)
Apply the 10M-row test, the indexing heuristic, and transactions/locks for any
multi-step mutation (stock/wallet/payout/order). Introspect MySQL via Prisma.
(Use the `db-query-optimizer` agent for schema/index/query decisions.)

## Step 4 — Backend
NestJS module-per-domain: service + controller + DTOs + validation matching the
DB schema. Strict TypeScript. Structured errors to logs, friendly errors to
clients. (Use the `backend-engineer` agent.)

## Step 5 — Frontend
Next.js App Router + Tailwind + shadcn/ui. Server Components first, SEO-correct,
form validation mirroring the backend exactly, clear user-facing errors.
(Use the `frontend-engineer` agent.)

## Step 6 — Verify & review
Typecheck/build/tests. Then run the review (file by file: performance under
load, optimization, concurrency, security, deps). Use the `code-reviewer`
agent. Report what you built and everything it affects.

Throughout: never be a yes-man, never change dependency versions without
approval, build for 10k–100k+/day with a 1–3 year vision.
