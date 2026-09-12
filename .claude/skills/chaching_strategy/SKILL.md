---
description: Verify that cache invalidation is fully wired up for a given section, page, or feature. Use whenever the user mentions a section name, page name, or link and asks to check, verify, or test caching, cache invalidation, or "make sure it's linked to the caching system." Also trigger for requests like "test add/edit/delete for X" or "check if updates reflect without clearing cache."
---

## Purpose

Given a section, page, or link, verify that every create/update/delete action in that section correctly invalidates or updates the relevant cache — so that navigating back to any view immediately reflects the change, with no manual cache clear required.

## Scope of "a section"

When the user names a section (e.g. "users page"), treat this as **everything reachable under it**, not just the main list view. This includes:

- The main listing/index page
- Any create form
- Any edit form
- Any detail/profile view
- Any modal, drawer, or inline-edit UI tied to the same entity
- Any other page that displays this entity's data (e.g. a dashboard widget, a dropdown, a search result) — these are easy to miss and are exactly where stale-cache bugs hide

Do not assume the scope is just the obvious page. Search the codebase for all references to the entity/model before starting.

## What to actually test, per entity

For the given section, test each of these independently and confirm the result is visible immediately without a manual refresh/hard-reload/cache-clear:

1. **Create** — add a new record. Go to the list/index view. Confirm the new record appears without a manual cache clear.
2. **Edit** — change a field (e.g. rename a user). Navigate away and back to the view(s) that display that field. Confirm the updated value shows immediately — not the stale cached value.
3. **Delete** — remove a record. Confirm it disappears from every view that previously listed it.
4. **Cross-view consistency** — if the entity appears in more than one place (list, detail page, dropdown, dashboard count, etc.), confirm the change is reflected in *all* of them, not just the one you edited from.

## How to investigate the code (do this before testing)

1. Find the caching layer used for this section (e.g. server-side cache keys, React Query/SWR cache, Redis, in-memory cache, HTTP cache headers).
2. For each mutation (add/edit/delete) handler, check whether it:
    - Invalidates the specific cache key(s) affected, or
    - Invalidates too broadly (fine, but note perf implications), or
    - Doesn't invalidate at all (this is the bug to find)
3. Cross-reference every read path found in "Scope of a section" against the cache keys being invalidated. A common bug: the edit action invalidates the "user detail" cache key but not the "user list" cache key (or vice versa), so one view updates and the other stays stale.

## Reporting

For each entity in the section, report:

- **Action** (add/edit/delete)
- **Views checked** (list them explicitly)
- **Result**: reflects immediately ✅ / still stale ❌
- If ❌: the specific cache key or mechanism responsible, and the fix needed

Don't just say "caching looks fine" — show the actual paths/views you checked and the actual mutation-to-invalidation mapping you traced. If you didn't do the walkthrough for every view in scope, say so explicitly rather than implying full coverage.

## Example invocation

User: "check the users section, make sure it's fully linked to caching"

You should:
1. Find every page/component under the Users feature (list, create form, edit form, profile page, any place usernames/avatars appear elsewhere)
2. Trace add/edit/delete handlers and their cache invalidation calls
3. Actually exercise each action (via test, dev server, or by reading + simulating) and confirm stale-vs-fresh state per view
4. Report per the format above