-- 039_notification_dismiss_all.sql — "Clear all notifications", O(1).
--
-- The sibling of `read_cursor_at` (026). "Mark all read" already avoids writing
-- one `notification_reads` row per unread event by moving a single watermark;
-- "Clear all" needs the same trick or it is an INSERT ... SELECT over every
-- event a broad-permission staff account can see — thousands of rows for one
-- click, and again next week.
--
-- `dismissed_cursor_at` is a HARD filter, not a display flag: the feed's
-- candidate scan drops every event with `created_at <= dismissed_cursor_at`.
-- Anything that arrives afterwards (`created_at >` it) shows normally, so a new
-- notification is never swallowed by an old "clear all".

ALTER TABLE `notification_prefs`
  ADD COLUMN `dismissed_cursor_at` TIMESTAMP(0) NULL DEFAULT NULL
  AFTER `read_cursor_at`;
