-- ============================================================================
--  FIX: "Field 'id' doesn't have a default value"  (MySQL errno 1364)
-- ============================================================================
--  Symptom, on registering a user:
--      Invalid `prisma.user.create()` invocation:
--      Null constraint violation on the fields: (`id`)
--      originalCode: '1364'  "Field 'id' doesn't have a default value"
--
--  Cause: `users`.`id` on production is missing AUTO_INCREMENT. Prisma's schema
--  declares `@default(autoincrement())`, so Prisma sends the INSERT WITHOUT an
--  id and expects the server to generate one. No AUTO_INCREMENT, no value,
--  1364.
--
--  This is NOT caused by the referral change — that code runs AFTER the insert
--  and never touches `id`. It is a pre-existing schema defect that only
--  surfaced now because this is the first registration attempted on this box.
--
--  Most likely origin: the table was created by `CREATE TABLE ... AS SELECT`
--  or restored from a dump taken without table definitions. Both silently drop
--  AUTO_INCREMENT, PRIMARY KEYs and indexes while keeping the data — which is
--  why everything READ fine and only writing broke.
--
--  Fully qualified, no `USE`. Replace clickshare_new if your DB is named
--  differently.
-- ============================================================================


-- ┌──────────────────────────────────────────────────────────────────────────┐
-- │ STEP 1 — CONFIRM. The `Extra` column must say `auto_increment`.          │
-- └──────────────────────────────────────────────────────────────────────────┘
--  Expected (from a healthy install):
--      Field=id  Type=bigint(20)  Null=NO  Key=PRI  Extra=auto_increment
--  If `Extra` is EMPTY, that is the bug.
--  If `Key` is not PRI, STOP — see STEP 3, the damage is wider.

SHOW COLUMNS FROM `clickshare_new`.`users` LIKE 'id';


-- ┌──────────────────────────────────────────────────────────────────────────┐
-- │ STEP 2 — FIX. Only run if STEP 1 showed an empty `Extra`.               │
-- └──────────────────────────────────────────────────────────────────────────┘
--  Type copied from a healthy install: bigint(20), signed, NOT NULL.
--  Do NOT write `bigint(20) unsigned` here — the Prisma model maps this to a
--  signed BigInt and several tables carry signed FKs pointing at it
--  (deleted_by, owner_seller_id). Changing the signedness would break them.
--
--  AUTO_INCREMENT requires the column to be a key. It already is the PRIMARY
--  KEY, so this ALTER is metadata-only and does not rewrite rows.

ALTER TABLE `clickshare_new`.`users`
    MODIFY COLUMN `id` BIGINT(20) NOT NULL AUTO_INCREMENT;

--  Start the counter above the highest id already present, so the next insert
--  cannot collide with an existing row. Safe to run even on an empty table.
--  (MySQL silently ignores a value lower than the current max.)
ALTER TABLE `clickshare_new`.`users` AUTO_INCREMENT = 1;


-- ┌──────────────────────────────────────────────────────────────────────────┐
-- │ STEP 3 — CHECK THE REST. If `users` lost it, others probably did too.   │
-- └──────────────────────────────────────────────────────────────────────────┘
--  Every one of these MUST show Extra=auto_increment. Any blank is the same
--  bug waiting to fire the first time that table is written to.

SHOW COLUMNS FROM `clickshare_new`.`users`                  LIKE 'id';
SHOW COLUMNS FROM `clickshare_new`.`user_profiles`          LIKE 'id';
SHOW COLUMNS FROM `clickshare_new`.`user_sessions`          LIKE 'id';
SHOW COLUMNS FROM `clickshare_new`.`user_identities`        LIKE 'id';
SHOW COLUMNS FROM `clickshare_new`.`user_socials`           LIKE 'id';
SHOW COLUMNS FROM `clickshare_new`.`user_oauth`             LIKE 'id';
SHOW COLUMNS FROM `clickshare_new`.`user_roles`             LIKE 'id';
SHOW COLUMNS FROM `clickshare_new`.`user_permissions`       LIKE 'id';
SHOW COLUMNS FROM `clickshare_new`.`roles`                  LIKE 'id';
SHOW COLUMNS FROM `clickshare_new`.`permissions`            LIKE 'id';
SHOW COLUMNS FROM `clickshare_new`.`role_permissions`       LIKE 'id';
SHOW COLUMNS FROM `clickshare_new`.`otp_codes`              LIKE 'id';
SHOW COLUMNS FROM `clickshare_new`.`auth_logs`              LIKE 'id';
SHOW COLUMNS FROM `clickshare_new`.`notifications`          LIKE 'id';
SHOW COLUMNS FROM `clickshare_new`.`app_settings`           LIKE 'id';
SHOW COLUMNS FROM `clickshare_new`.`products`               LIKE 'id';
SHOW COLUMNS FROM `clickshare_new`.`product_skus`           LIKE 'id';
SHOW COLUMNS FROM `clickshare_new`.`product_country_offers` LIKE 'id';
SHOW COLUMNS FROM `clickshare_new`.`categories`             LIKE 'id';
SHOW COLUMNS FROM `clickshare_new`.`countries`              LIKE 'id';

--  If your user CAN read information_schema, this finds them all at once
--  instead of eyeballing 20 results (it returned #1044 for you earlier, so it
--  may not work — the SHOW list above is the fallback):
--
--      SELECT table_name, column_name
--      FROM   information_schema.columns
--      WHERE  table_schema = 'clickshare_new'
--        AND  column_name  = 'id'
--        AND  extra <> 'auto_increment';
--
--  Generate the repair statements for anything it lists:
--      ALTER TABLE `clickshare_new`.`<table>`
--          MODIFY COLUMN `id` <its exact type> NOT NULL AUTO_INCREMENT;
--  Copy `<its exact type>` from SHOW COLUMNS — the id types are NOT uniform
--  (users.id is bigint(20) signed, products.id is int(10) unsigned).


-- ============================================================================
--  AFTER THIS: verify a real registration works, then check whether the
--  PRIMARY KEYs and UNIQUE indexes also survived. A restore that dropped
--  AUTO_INCREMENT usually dropped indexes too, and a missing UNIQUE on
--  users.email means duplicate accounts rather than a clean error:
--
--      SHOW INDEX FROM `clickshare_new`.`users`;
--
--  Expect PRIMARY on id, plus UNIQUE on email and on username.
-- ============================================================================
