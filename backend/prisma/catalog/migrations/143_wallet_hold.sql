-- 143_wallet_hold.sql — part of a merchant's balance he may not withdraw yet.
--
-- One row per held wallet; no row = no hold. It is NOT money: `wallet_rollup`,
-- `wallet_txn` and `wallet_journal` never see it. Screens and the withdrawal
-- checks subtract it from the balance when they read (src/wallet/wallet-hold.ts).
--
--   amount_src / currency_code   what staff typed, in the wallet's own currency
--   amount_base                  its USD value that day, used only if the wallet
--                                later stops being in that one currency
--
-- Additive, re-runnable. Moves no money.
-- Rollback: DROP TABLE wallet_hold;

CREATE TABLE IF NOT EXISTS `wallet_hold` (
  `user_id`       bigint        NOT NULL,
  `amount_src`    decimal(16,2) NOT NULL,
  `currency_code` char(3)       NOT NULL,
  `amount_base`   decimal(16,2) NOT NULL,
  `set_by`        bigint        DEFAULT NULL,
  `updated_at`    timestamp     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`user_id`),
  CONSTRAINT `ck_whold_amount` CHECK (`amount_src` > 0 AND `amount_base` >= 0)
) ENGINE=InnoDB;
