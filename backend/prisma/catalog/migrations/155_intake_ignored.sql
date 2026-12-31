-- 155 - integration_intake_job.status gains 'ignored'.
--
-- An integration with picked products stores an order whose products are ALL outside that list
-- as 'ignored': visible on the Intake page, never processed, never retried, never a failure.
--
-- Added at the END of the enum, so it is INSTANT: no table copy, no row changes. A short lock
-- wait: if a long query holds the table it gives up. Just run it again. Re-runnable.
-- Goes BEFORE the backend. (152-154 belong to mixed orders and are independent of this one.)
-- Rollback: UPDATE integration_intake_job SET status='dead', attempts=1 WHERE status='ignored';
--           then MODIFY back to ENUM('pending','retrying','dead','done').

SET SESSION lock_wait_timeout = 5;

SET @c := (SELECT COUNT(*) FROM information_schema.COLUMNS
           WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'integration_intake_job'
             AND COLUMN_NAME = 'status' AND COLUMN_TYPE LIKE '%''ignored''%');
SET @s := IF(@c = 0,
  'ALTER TABLE `integration_intake_job` MODIFY `status` ENUM(''pending'',''retrying'',''dead'',''done'',''ignored'') NOT NULL DEFAULT ''pending'', ALGORITHM=INSTANT',
  'DO 0');
PREPARE stmt FROM @s; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET SESSION lock_wait_timeout = DEFAULT;
