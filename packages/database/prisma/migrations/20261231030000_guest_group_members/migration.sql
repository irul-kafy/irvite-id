-- Tahap 5.5: Link grup WA dengan jawaban (RSVP) per orang
-- Additive column + new table; safe to apply before code rollout.

ALTER TABLE `guests` ADD COLUMN `kind` VARCHAR(20) NOT NULL DEFAULT 'PERSONAL';
CREATE INDEX `guests_event_id_kind_idx` ON `guests`(`event_id`, `kind`);

CREATE TABLE `guest_group_members` (
  `id` VARCHAR(191) NOT NULL,
  `guest_id` VARCHAR(191) NOT NULL,
  `event_id` VARCHAR(191) NOT NULL,
  `member_name` VARCHAR(120) NOT NULL,
  `response` VARCHAR(10) NOT NULL,
  `pax` INT NULL,
  `meal_choice` VARCHAR(80) NULL,
  `notes` VARCHAR(300) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL,
  PRIMARY KEY (`id`),
  INDEX `guest_group_members_guest_id_created_at_idx` (`guest_id`, `created_at`),
  INDEX `guest_group_members_event_id_created_at_idx` (`event_id`, `created_at`),
  CONSTRAINT `guest_group_members_guest_id_fkey`
    FOREIGN KEY (`guest_id`) REFERENCES `guests`(`id`)
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `guest_group_members_event_id_fkey`
    FOREIGN KEY (`event_id`) REFERENCES `events`(`id`)
    ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
