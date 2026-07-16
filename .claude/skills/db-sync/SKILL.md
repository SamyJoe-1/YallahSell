---
name: db-sync
description: Introspect the existing (fixed) MySQL database into the Prisma schema and keep them in sync, safely. Use for "/db-sync", "pull the schema", "sync Prisma with the DB", or after the database structure changes.
---

# /db-sync — keep Prisma in sync with the fixed MySQL schema

MySQL is the source of truth and **cannot be changed** lightly. This skill
syncs Prisma to it. Obey `CLAUDE.md §5`.

## Steps
1. Confirm the connection target is correct and **non-production** before any
   write-capable command. Never run `prisma migrate reset` or `db push` against
   shared/production data without explicit approval.
2. Run `npx prisma db pull` to introspect the live MySQL schema into
   `schema.prisma`.
3. Run `npx prisma format` and `npx prisma validate`.
4. Review the diff: for each new/changed table or column, note the access
   pattern and apply the **indexing heuristic** (index when
   `inserts < selects/updates`). Flag any index Prisma generated that taxes a
   write-heavy table.
5. Run `npx prisma generate` to update the client.
6. Report the schema delta and any index/relation concerns for the owner to
   confirm. Do **not** alter the database structure as a side effect of syncing.

If a schema change is actually required, design it with the
`db-query-optimizer` agent and get explicit approval first.
