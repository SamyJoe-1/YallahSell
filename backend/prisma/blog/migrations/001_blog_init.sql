-- ─────────────────────────────────────────────────────────────────────────────
-- 001 — yallahsell_blog: initial schema.
--
-- A SEPARATE DATABASE, on purpose and unlike the catalog (which was folded back
-- into the main DB after its copy drifted). The blog shares no rows with the
-- commerce tables: no FK crosses the boundary, nothing joins across it, and its
-- write pattern (analytics upserts every few seconds) must never contend with
-- order/stock locks. The only references out are SOFT: `author_user_id` /
-- `*_by` hold a main-DB `users.id`, and the author's display name is SNAPSHOT
-- onto the post so a public read never needs the other database.
--
-- Hand-applied, reviewed, additive — same track as prisma/catalog/migrations.
--   mysql -u … yallahsell_blog < prisma/blog/migrations/001_blog_init.sql
-- then `npm run blog:pull` is NOT needed: schema.prisma is written to match.
-- ─────────────────────────────────────────────────────────────────────────────

CREATE DATABASE IF NOT EXISTS yallahsell_blog
  CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE yallahsell_blog;

-- Categories: tens of rows, read on every page → permanent cache resident.
CREATE TABLE IF NOT EXISTS blog_categories (
  id             INT UNSIGNED  NOT NULL AUTO_INCREMENT,
  slug           VARCHAR(80)   NOT NULL,
  name_en        VARCHAR(120)  NOT NULL,
  name_ar        VARCHAR(120)  NOT NULL,
  description_en VARCHAR(300)  NULL,
  description_ar VARCHAR(300)  NULL,
  sort_order     INT           NOT NULL DEFAULT 0,
  -- Denormalized published-post count, maintained in the post write transaction.
  posts_count    INT UNSIGNED  NOT NULL DEFAULT 0,
  created_at     TIMESTAMP(0)  NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at     TIMESTAMP(0)  NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  deleted_at     TIMESTAMP(0)  NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_blog_categories_slug (slug)
) ENGINE=InnoDB;

-- A post is language-neutral (cover, category, status, author); its words live
-- in blog_post_translations, one row per locale.
CREATE TABLE IF NOT EXISTS blog_posts (
  id              BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  category_id     INT UNSIGNED    NULL,
  status          ENUM('draft','scheduled','published','archived') NOT NULL DEFAULT 'draft',
  featured        TINYINT(1)      NOT NULL DEFAULT 0,
  cover_url       VARCHAR(500)    NULL,
  cover_width     SMALLINT UNSIGNED NULL,
  cover_height    SMALLINT UNSIGNED NULL,
  author_user_id  BIGINT UNSIGNED NOT NULL,
  author_name     VARCHAR(150)    NOT NULL,
  published_at    TIMESTAMP(0)    NULL,
  -- Optimistic-concurrency token: two editors saving the same post can never
  -- silently overwrite each other (update … WHERE version = ?).
  version         INT UNSIGNED    NOT NULL DEFAULT 1,
  -- Lifetime views, folded in by the analytics flusher. Display only.
  views_total     BIGINT UNSIGNED NOT NULL DEFAULT 0,
  created_by      BIGINT UNSIGNED NOT NULL,
  updated_by      BIGINT UNSIGNED NOT NULL,
  created_at      TIMESTAMP(0)    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at      TIMESTAMP(0)    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  deleted_at      TIMESTAMP(0)    NULL,
  PRIMARY KEY (id),
  KEY ix_blog_posts_admin (deleted_at, status, updated_at),
  -- The scheduler's one query: due scheduled posts.
  KEY ix_blog_posts_schedule (status, published_at),
  CONSTRAINT fk_blog_posts_category FOREIGN KEY (category_id)
    REFERENCES blog_categories (id) ON DELETE SET NULL
) ENGINE=InnoDB;

-- THE HOT TABLE. Every public list is ONE range scan here: status,
-- published_at and category_id are denormalized from blog_posts (kept in step
-- inside the same transaction) so the homepage at 10M rows never joins to sort.
CREATE TABLE IF NOT EXISTS blog_post_translations (
  id               BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  post_id          BIGINT UNSIGNED NOT NULL,
  locale           CHAR(2)         NOT NULL,
  slug             VARCHAR(160)    NOT NULL,
  title            VARCHAR(200)    NOT NULL,
  excerpt          VARCHAR(400)    NOT NULL,
  meta_title       VARCHAR(70)     NULL,
  meta_description VARCHAR(170)    NULL,
  cover_alt        VARCHAR(200)    NULL,
  -- Editor document (Tiptap JSON) — the source of truth for editing.
  content_json     MEDIUMTEXT      NOT NULL,
  -- Sanitized HTML rendered ONCE on save. Public reads never render or sanitize.
  content_html     MEDIUMTEXT      NOT NULL,
  -- [{q,a}] extracted from FAQ blocks → FAQPage JSON-LD.
  faq_json         TEXT            NULL,
  -- [{id,text,level}] for the table of contents.
  toc_json         TEXT            NULL,
  word_count       INT UNSIGNED    NOT NULL DEFAULT 0,
  reading_minutes  SMALLINT UNSIGNED NOT NULL DEFAULT 1,
  -- denormalized from blog_posts:
  status           ENUM('draft','scheduled','published','archived') NOT NULL DEFAULT 'draft',
  published_at     TIMESTAMP(0)    NULL,
  category_id      INT UNSIGNED    NULL,
  updated_at       TIMESTAMP(0)    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_blog_tr_locale_slug (locale, slug),
  UNIQUE KEY uq_blog_tr_post_locale (post_id, locale),
  KEY ix_blog_tr_feed (locale, status, published_at, post_id),
  KEY ix_blog_tr_cat_feed (locale, category_id, status, published_at, post_id),
  FULLTEXT KEY ft_blog_tr_search (title, excerpt),
  CONSTRAINT fk_blog_tr_post FOREIGN KEY (post_id)
    REFERENCES blog_posts (id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- Slug history: an edited slug leaves a 301 behind, forever (SEO check #10).
CREATE TABLE IF NOT EXISTS blog_slug_redirects (
  locale     CHAR(2)         NOT NULL,
  old_slug   VARCHAR(160)    NOT NULL,
  post_id    BIGINT UNSIGNED NOT NULL,
  created_at TIMESTAMP(0)    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (locale, old_slug),
  CONSTRAINT fk_blog_redirect_post FOREIGN KEY (post_id)
    REFERENCES blog_posts (id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- ── Ads ──────────────────────────────────────────────────────────────────────
-- One row per PLACEMENT in the layout (fixed set, seeded below; the code owns
-- which placements exist and their reserved sizes, the admin owns what fills
-- them). provider: off | adsense | direct.
CREATE TABLE IF NOT EXISTS blog_ad_slots (
  id               INT UNSIGNED NOT NULL AUTO_INCREMENT,
  slot_key         VARCHAR(40)  NOT NULL,
  provider         ENUM('off','adsense','direct') NOT NULL DEFAULT 'off',
  adsense_slot_id  VARCHAR(40)  NULL,
  updated_by       BIGINT UNSIGNED NULL,
  updated_at       TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_blog_ad_slots_key (slot_key)
) ENGINE=InnoDB;

-- Direct-sold creatives. Several per slot → weighted rotation inside a window.
CREATE TABLE IF NOT EXISTS blog_ad_creatives (
  id           INT UNSIGNED NOT NULL AUTO_INCREMENT,
  slot_id      INT UNSIGNED NOT NULL,
  name         VARCHAR(120) NOT NULL,
  image_url    VARCHAR(500) NOT NULL,
  -- optional narrow-screen creative (e.g. 320x100 under a 728x90 slot)
  mobile_image_url VARCHAR(500) NULL,
  link_url     VARCHAR(500) NOT NULL,
  alt          VARCHAR(200) NOT NULL,
  weight       SMALLINT UNSIGNED NOT NULL DEFAULT 1,
  starts_at    TIMESTAMP(0) NULL,
  ends_at      TIMESTAMP(0) NULL,
  active       TINYINT(1)   NOT NULL DEFAULT 1,
  created_at   TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at   TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  deleted_at   TIMESTAMP(0) NULL,
  PRIMARY KEY (id),
  KEY ix_blog_creatives_slot (slot_id, deleted_at, active),
  CONSTRAINT fk_blog_creatives_slot FOREIGN KEY (slot_id)
    REFERENCES blog_ad_slots (id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- ── Analytics (pre-aggregated, daily grain) ─────────────────────────────────
-- Raw events are NEVER stored: they are aggregated in-process and folded in
-- with additive upserts (commutative ⇒ N API instances need no lock). A year of
-- 10k posts × 2 locales is ≤ 7.3M rows here — and the dashboard reads ranges by
-- PK prefix.
CREATE TABLE IF NOT EXISTS blog_post_daily (
  day           DATE            NOT NULL,
  post_id       BIGINT UNSIGNED NOT NULL,
  locale        CHAR(2)         NOT NULL,
  views         INT UNSIGNED    NOT NULL DEFAULT 0,
  uniques       INT UNSIGNED    NOT NULL DEFAULT 0,
  -- engaged reads: reached 75% of the article body
  -- (`reads` is a MySQL reserved word — hence read_count)
  read_count    INT UNSIGNED    NOT NULL DEFAULT 0,
  read_seconds  BIGINT UNSIGNED NOT NULL DEFAULT 0,
  read_samples  INT UNSIGNED    NOT NULL DEFAULT 0,
  depth_25      INT UNSIGNED    NOT NULL DEFAULT 0,
  depth_50      INT UNSIGNED    NOT NULL DEFAULT 0,
  depth_75      INT UNSIGNED    NOT NULL DEFAULT 0,
  depth_100     INT UNSIGNED    NOT NULL DEFAULT 0,
  PRIMARY KEY (day, post_id, locale),
  KEY ix_blog_post_daily_post (post_id, day)
) ENGINE=InnoDB;

-- Site-level totals per day (uniques are SITE uniques, not Σ post uniques).
CREATE TABLE IF NOT EXISTS blog_site_daily (
  day      DATE         NOT NULL,
  views    INT UNSIGNED NOT NULL DEFAULT 0,
  uniques  INT UNSIGNED NOT NULL DEFAULT 0,
  sessions INT UNSIGNED NOT NULL DEFAULT 0,
  -- sessions that reached a 2nd pageview. Bounce rate = 1 − engaged/sessions.
  -- Counted UP, never decremented: a ±1 bounce counter goes negative when the
  -- "+1 session" and "−1 bounce" land in different instances' flushes.
  engaged_sessions INT UNSIGNED NOT NULL DEFAULT 0,
  adblock  INT UNSIGNED NOT NULL DEFAULT 0,
  -- Site-level read metrics (same as Σ blog_post_daily, kept here so the
  -- dashboard's totals read ONE row per day instead of every post's).
  read_count   INT UNSIGNED    NOT NULL DEFAULT 0,
  read_seconds BIGINT UNSIGNED NOT NULL DEFAULT 0,
  read_samples INT UNSIGNED    NOT NULL DEFAULT 0,
  depth_25     INT UNSIGNED    NOT NULL DEFAULT 0,
  depth_50     INT UNSIGNED    NOT NULL DEFAULT 0,
  depth_75     INT UNSIGNED    NOT NULL DEFAULT 0,
  depth_100    INT UNSIGNED    NOT NULL DEFAULT 0,
  PRIMARY KEY (day)
) ENGINE=InnoDB;

-- Breakdowns: dim ∈ source | referrer | country | device | browser | locale | search
CREATE TABLE IF NOT EXISTS blog_dim_daily (
  day     DATE         NOT NULL,
  dim     VARCHAR(12)  NOT NULL,
  value   VARCHAR(120) NOT NULL,
  views   INT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (day, dim, value)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS blog_ad_daily (
  day          DATE         NOT NULL,
  slot_id      INT UNSIGNED NOT NULL,
  -- 0 = AdSense fill (Google reports its own revenue)
  creative_id  INT UNSIGNED NOT NULL DEFAULT 0,
  impressions  INT UNSIGNED NOT NULL DEFAULT 0,
  clicks       INT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (day, slot_id, creative_id)
) ENGINE=InnoDB;

-- Seed the fixed placement set. Sizes are owned by the frontend registry
-- (blog/src/lib/ads.ts) — the DB only says what fills each one.
INSERT IGNORE INTO blog_ad_slots (slot_key, provider) VALUES
  ('home_top', 'off'),          -- 728x90  / 320x100 mobile
  ('home_infeed', 'off'),       -- native card in the post grid
  ('home_sidebar', 'off'),      -- 300x600 desktop rail
  ('post_top', 'off'),          -- 728x90  / 320x100 under the title
  ('post_incontent_1', 'off'),  -- 336x280 / 300x250 after paragraph 3
  ('post_incontent_2', 'off'),  -- 336x280 / 300x250 mid-article
  ('post_sidebar', 'off'),      -- 300x600 sticky rail
  ('post_bottom', 'off'),       -- 728x90  / 300x250 after article
  ('category_top', 'off'),      -- 728x90  / 320x100
  ('mobile_anchor', 'off');     -- 320x50 sticky bottom, mobile only
