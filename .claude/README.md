# `.claude/` — Clickshare (new version) tooling

This directory configures Claude Code for the Clickshare rebuild
(**Next.js + Tailwind + shadcn/ui** frontend, **NestJS + Prisma + MySQL**
backend). It encodes the owner's engineering doctrine so every session works
the senior, scale-first way.

> The full doctrine lives in **`../CLAUDE.md`** (project root, auto-loaded every
> session). Read it — it's the source of truth. Everything below enforces it.

## Layout

```
clickshare_new/
├── CLAUDE.md                 # ← the doctrine (auto-loaded). Start here.
└── .claude/
    ├── settings.json         # permissions for the future stack
    ├── README.md             # this file
    ├── agents/               # specialized subagents (invoked by Claude)
    │   ├── backend-engineer.md
    │   ├── frontend-engineer.md
    │   ├── debugger.md
    │   ├── migration-engineer.md
    │   ├── db-query-optimizer.md
    │   ├── code-reviewer.md
    │   └── api-architect.md
    └── skills/               # slash-command workflows
        ├── feature/          # /feature  — full-stack feature, end to end
        ├── review/           # /review   — file-by-file senior review
        ├── port-model/       # /port-model — migrate a domain from old app
        └── db-sync/          # /db-sync  — sync Prisma to the fixed MySQL DB
```

## Agents (what each is for)
- **backend-engineer** — NestJS/Prisma modules, services, controllers, DTOs.
- **frontend-engineer** — Next.js pages/components, SEO, forms, data fetching.
- **debugger** — bugs, using the strict escalation ladder (CLAUDE.md §3).
- **migration-engineer** — port behavior from old Laravel app, faithfully.
- **db-query-optimizer** — schema/index/query/transaction decisions at scale.
- **code-reviewer** — performance, security, deps, concurrency (CLAUDE.md §8).
- **api-architect** — contract-first API design (CLAUDE.md §6).

Claude picks the right agent automatically; you can also ask for one by name.

## Skills (type these)
- `/feature` — build a feature across DB + API + UI with planning gate and
  impact analysis.
- `/review` — review a change the owner's way.
- `/port-model <Model>` — migrate one model/domain from `C:\Users\pc\Clickshare`.
- `/db-sync` — introspect the live MySQL schema into Prisma safely.

## Key facts baked in
- Old app (reference/behavioral spec, **do not edit**): `C:\Users\pc\Clickshare`
  (Laravel 11 + Livewire 3), with a knowledge graph at
  `C:\Users\pc\Clickshare\graphify-out\GRAPH_REPORT.md`.
- **MySQL is fixed** — introspect, don't reinvent.
- **No app code is written yet.** This tooling is ready for when building starts.

## Tuning this setup
Edit `CLAUDE.md` to change the rules everywhere at once. Edit an agent's `.md`
to change that role. Add a skill by creating `.claude/skills/<name>/SKILL.md`.
