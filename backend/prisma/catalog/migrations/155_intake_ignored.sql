-- 155 - integration_intake_job.status gains 'ignored'.
--
-- An integration with picked products stores an order whose products are ALL outside that list
-- as 'ignored': visible on the Intake page, never processed, never retried, never a failure.
--
-- Built from the column as it IS on this server (its values, charset and collation), plus
-- 'ignored' at the END, which MySQL does instantly. INSTANT is not forced: a server that
-- cannot do it copies the table instead of failing. No row changes.
-- A short lock wait: if a long query holds the table it gives up. Just run it again. Re-runnable.
-- Goes BEFORE the backend. (152-154 belong to mixed orders and are independent of this one.)
-- Rollback: UPDATE integration_intake_job SET status='dead', attempts=1 WHERE status='ignored';
--           then MODIFY back to ENUM('pending','retrying','dead','done').

SET SESSION lock_wait_timeout = 5;

SET @c := (SELECT COUNT(*) FROM information_schema.COLUMNS
           WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'integration_intake_job'
             AND COLUMN_NAME = 'status' AND COLUMN_TYPE LIKE '%''ignored''%');
SET @s := IF(@c = 0,
  (SELECT CONCAT('ALTER TABLE `integration_intake_job` MODIFY `status` ',
                 LEFT(COLUMN_TYPE, CHAR_LENGTH(COLUMN_TYPE) - 1), ',''ignored'')',
                 ' CHARACTER SET ', CHARACTER_SET_NAME, ' COLLATE ', COLLATION_NAME,
                 ' NOT NULL DEFAULT ''pending''')
     FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'integration_intake_job'
      AND COLUMN_NAME = 'status'),
  'DO 0');
PREPARE stmt FROM @s; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET SESSION lock_wait_timeout = DEFAULT;
