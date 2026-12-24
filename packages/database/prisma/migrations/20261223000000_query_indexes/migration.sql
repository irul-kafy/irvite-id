-- Indexes for the daily jobs (event expiry, log cleanup) and the admin lists.
-- Additive only: no table or row is changed, and the application works with or without them.

-- CreateIndex
CREATE INDEX `activity_logs_created_at_idx` ON `activity_logs`(`created_at`);

-- CreateIndex
CREATE INDEX `activity_logs_action_entity_type_entity_id_idx` ON `activity_logs`(`action`, `entity_type`, `entity_id`);

-- CreateIndex
CREATE INDEX `events_status_active_until_idx` ON `events`(`status`, `active_until`);

-- CreateIndex
CREATE INDEX `orders_created_at_idx` ON `orders`(`created_at`);

-- Redundant: `orders_reference_code_key` (unique) already covers this column.
-- DropIndex
DROP INDEX `orders_reference_code_idx` ON `orders`;
