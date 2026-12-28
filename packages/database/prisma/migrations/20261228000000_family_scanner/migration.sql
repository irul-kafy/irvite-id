-- Tahap 5.1: Buku tamu dijaga keluarga (Scanner keluarga)
-- Additive + relaxes NOT NULL on scanned_by_id; safe to apply before code rollout.

ALTER TABLE `events` ADD COLUMN `family_scanner_enabled` BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE `events` ADD COLUMN `family_scanner_opened_at` DATETIME(3) NULL;
ALTER TABLE `events` ADD COLUMN `family_scanner_closed_at` DATETIME(3) NULL;
ALTER TABLE `events` ADD COLUMN `family_scanner_updated_by_id` VARCHAR(191) NULL;

CREATE INDEX `events_family_scanner_updated_by_id_idx` ON `events`(`family_scanner_updated_by_id`);
ALTER TABLE `events` ADD CONSTRAINT `events_family_scanner_updated_by_id_fkey`
  FOREIGN KEY (`family_scanner_updated_by_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE `attendances` MODIFY COLUMN `scanned_by_id` VARCHAR(191) NULL;
ALTER TABLE `attendances` ADD COLUMN `scanner_source` VARCHAR(20) NOT NULL DEFAULT 'STAFF';

ALTER TABLE `attendance_check_ins` MODIFY COLUMN `scanned_by_id` VARCHAR(191) NULL;
ALTER TABLE `attendance_check_ins` ADD COLUMN `scanner_source` VARCHAR(20) NOT NULL DEFAULT 'STAFF';
