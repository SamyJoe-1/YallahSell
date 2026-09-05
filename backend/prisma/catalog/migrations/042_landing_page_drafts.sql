-- 042_landing_page_drafts.sql — a pending edit no longer takes a live page down.
--
-- Before this, `LandingService.save` sent an edit to an already-approved page
-- straight back to `pending`, and that status flip took the URL off the
-- public web the instant the transaction committed — a seller (or an admin
-- building on a merchant's behalf) fixing a typo on a live, ad-funded page
-- watched it 404 for every visitor until someone reviewed it again.
--
-- These four columns give an edit to a LIVE page somewhere else to land: the
-- draft sits here, `landing_pages.status` and every other column keep
-- describing exactly what is public right now, and only an explicit approval
-- (`LandingService.reviewDraft`) copies the draft into the live columns,
-- atomically, in one transaction with its priced SKU rows.
--
-- NULL on `draft_json` = no pending edit. A page that has never been approved
-- once (still `pending`/`rejected`) has no "live" content to protect, so its
-- saves keep writing the columns from 041 directly — this table never gets a
-- row for those.

ALTER TABLE `landing_pages`
  ADD COLUMN `draft_json`             JSON          NULL AFTER `published_at`,
  ADD COLUMN `draft_skus_json`        JSON          NULL AFTER `draft_json`,
  ADD COLUMN `draft_submitted_at`     TIMESTAMP     NULL DEFAULT NULL AFTER `draft_skus_json`,
  -- Independent of `rejection_reason` (041): that column is the LIVE page's
  -- own review history, and a reviewer rejecting a small pending edit must not
  -- overwrite the reason the page itself was once rejected for.
  ADD COLUMN `draft_rejection_reason` VARCHAR(500)  NULL AFTER `draft_submitted_at`;
