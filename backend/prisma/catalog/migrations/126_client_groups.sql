-- 126_client_groups.sql — Groups of clients, and which agents work them.
--
-- WHAT
--   A staff member files clients into named GROUPS (a client may be in several) and
--   can hand a group to agents. An agent who opens Clients sees ONLY the clients of
--   the groups assigned to him (clients.viewGroups).
--
-- THREE TABLES, ALL OWNED BY THIS FEATURE (no existing table is touched)
--   client_groups          the group itself (unique name, case-insensitive collation)
--   client_group_members   (group, client) — a client in N groups = N rows
--   client_group_agents    (group, agent)  — the agents a group is assigned to
--
-- INDEXES
--   members:  PK (group_id, client_id) serves "clients of a group" and the Groups
--             page's per-group aggregate; idx (client_id, group_id) serves "groups of
--             these 25 clients" (every Clients page read) and the agent scope.
--   agents:   PK (group_id, agent_id); idx (agent_id, group_id) serves the agent's
--             "which groups are mine" on every read.
--
-- No FKs to clients / users: `clients` and `users` are soft-deleted, and a FK would
-- put a lock on them into the Clients hot path. Deleting a group removes its member
-- and agent rows in the SAME transaction (ClientGroupsService), which is the
-- "delete = unset it from every client" the owner asked for.
--
-- ▲ RE-RUNNABLE. Apply with `npm run catalog:migrate` — NEVER with --baseline.

CREATE TABLE IF NOT EXISTS `client_groups` (
  `id`         int unsigned NOT NULL AUTO_INCREMENT,
  `name`       varchar(80) NOT NULL,
  `created_by` bigint unsigned NULL,
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_client_groups_name` (`name`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `client_group_members` (
  `group_id`   int unsigned NOT NULL,
  `client_id`  bigint unsigned NOT NULL,
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`group_id`, `client_id`),
  KEY `idx_cgm_client` (`client_id`, `group_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `client_group_agents` (
  `group_id`   int unsigned NOT NULL,
  `agent_id`   bigint unsigned NOT NULL,
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`group_id`, `agent_id`),
  KEY `idx_cga_agent` (`agent_id`, `group_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
