-- Tahap 5.3: Catatan hadiah pribadi klien (gift_notes)
-- Additive new table; safe to apply before code rollout.

CREATE TABLE `gift_notes` (
  `id` VARCHAR(191) NOT NULL,
  `event_id` VARCHAR(191) NOT NULL,
  `sender_name` VARCHAR(120) NOT NULL,
  `kind` VARCHAR(20) NOT NULL DEFAULT 'TRANSFER',
  `amount` INT NULL,
  `item_name` VARCHAR(160) NULL,
  `notes` VARCHAR(500) NULL,
  `thanked_at` DATETIME(3) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL,
  PRIMARY KEY (`id`),
  INDEX `gift_notes_event_id_created_at_idx` (`event_id`, `created_at`),
  CONSTRAINT `gift_notes_event_id_fkey`
    FOREIGN KEY (`event_id`) REFERENCES `events`(`id`)
    ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
