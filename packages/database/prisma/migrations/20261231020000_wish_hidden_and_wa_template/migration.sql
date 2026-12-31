-- Tahap 5.4: Sembunyikan ucapan (wishes.hidden_at) dan ubah pesan WA (events.guest_message_template)
-- Additive & nullable; safe to apply before code rollout.

ALTER TABLE `wishes` ADD COLUMN `hidden_at` DATETIME(3) NULL;
CREATE INDEX `wishes_event_id_hidden_at_created_at_idx` ON `wishes`(`event_id`, `hidden_at`, `created_at`);
ALTER TABLE `events` ADD COLUMN `guest_message_template` TEXT NULL;
