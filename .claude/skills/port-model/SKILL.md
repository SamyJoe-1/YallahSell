---
name: port-model
description: Port one domain/model from the old Laravel+Livewire app (C:\Users\pc\Clickshare) to the new NestJS+Prisma+Next.js stack, preserving exact behavior. Use for "/port <Model>", "migrate the X feature/model", or porting a screen from the old app.
---

# /port-model — port a domain from the old app

Migrate one model/domain faithfully. Obey `CLAUDE.md`. Delegate the heavy
lifting to the `migration-engineer` agent, then verify.

## Steps
1. **Read the old implementation fully** in `C:\Users\pc\Clickshare`:
   the Eloquent model + relations, migrations, Livewire component(s), Blade
   views, routes, helpers, jobs, events, and permissions for that domain.
   Use `graphify-out/GRAPH_REPORT.md` to find related entities fast.
2. **List every related entity** and side effect (e.g. Orders touch Leads,
   Products, SKUs, Wallet). Note concurrency-sensitive flows (stock, wallet,
   payouts) — these MUST stay transactional/atomic.
3. **Introspect the existing MySQL schema** via `prisma db pull` (schema is
   fixed — don't reinvent).
4. **Design the new shape contract-first**: NestJS module (DTOs/Swagger,
   service, controller) + Prisma; Next.js screen with shadcn/ui.
5. **Flag conflicts** with already-ported parts and consult the owner before
   writing (CLAUDE.md §4).
6. **Implement** with validation matching the DB schema, structured errors,
   tests. Preserve behavior — propose improvements, don't silently change.
7. **Verify** and report what was ported, any behavior deltas (ideally none),
   and what it affects.
