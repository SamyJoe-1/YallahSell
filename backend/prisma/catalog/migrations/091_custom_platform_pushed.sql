-- 091_custom_platform_pushed.sql — Custom Platform delta push.
--
-- The daily push sends only products whose payload changed since the last
-- successful push (info, price, stock, SKUs, images — anything we send). One row
-- per (feed, product) holds the sha256 of the mapped payload that the other side
-- last accepted. No rows for a feed = first push = every product.
-- New table only; nothing existing is altered.

CREATE TABLE IF NOT EXISTS `custom_platform_pushed` (
  `feed_id`      INT UNSIGNED NOT NULL,
  `product_id`   INT UNSIGNED NOT NULL,
  `payload_hash` CHAR(64)     NOT NULL,
  `pushed_at`    TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`feed_id`, `product_id`),
  CONSTRAINT `fk_cpp_feed` FOREIGN KEY (`feed_id`)
    REFERENCES `custom_platform_feeds` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
