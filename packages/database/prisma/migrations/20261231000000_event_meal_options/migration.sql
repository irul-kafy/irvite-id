-- Tahap 5.2: Menu makanan per acara dan pilihan menu per tamu
-- Additive & nullable; safe to apply before code rollout.

ALTER TABLE `events` ADD COLUMN `meal_options` JSON NULL;
ALTER TABLE `invitations` ADD COLUMN `meal_choice` VARCHAR(80) NULL;
