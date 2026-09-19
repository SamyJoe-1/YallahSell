-- Add timezone column to users table
-- IANA timezone (e.g., 'Africa/Cairo', 'Europe/London')
-- Detected on signup, always falls back to 'UTC'
-- User can override in settings
-- Used for display only; all datetimes stored as UTC in the DB

ALTER TABLE `users` ADD COLUMN `timezone` VARCHAR(255) NOT NULL DEFAULT 'UTC' AFTER `country_code`;
