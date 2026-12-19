-- Tahap P0: template_versions table + events.template_version_id + backfill
CREATE TABLE `template_versions` (
  `id` VARCHAR(191) NOT NULL,
  `template_id` VARCHAR(191) NOT NULL,
  `version_no` INT NOT NULL,
  `status` ENUM('DRAFT', 'IN_REVIEW', 'PUBLISHED', 'ARCHIVED') NOT NULL DEFAULT 'DRAFT',
  `config` JSON NOT NULL,
  `created_by` VARCHAR(191) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `published_at` DATETIME(3) NULL,
  `changelog` TEXT NULL,

  UNIQUE INDEX `template_versions_template_id_version_no_key`(`template_id`, `version_no`),
  INDEX `template_versions_template_id_status_idx`(`template_id`, `status`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `events` ADD COLUMN `template_version_id` VARCHAR(191) NULL;
CREATE INDEX `events_template_version_id_idx` ON `events`(`template_version_id`);

ALTER TABLE `template_versions`
  ADD CONSTRAINT `template_versions_template_id_fkey`
  FOREIGN KEY (`template_id`) REFERENCES `templates`(`id`)
  ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE `events`
  ADD CONSTRAINT `events_template_version_id_fkey`
  FOREIGN KEY (`template_version_id`) REFERENCES `template_versions`(`id`)
  ON DELETE RESTRICT ON UPDATE CASCADE;

-- Backfill: each existing template receives version 1 PUBLISHED from its current config
INSERT INTO `template_versions` (
  `id`,
  `template_id`,
  `version_no`,
  `status`,
  `config`,
  `created_by`,
  `created_at`,
  `updated_at`,
  `published_at`,
  `changelog`
)
SELECT
  UUID(),
  t.`id`,
  1,
  'PUBLISHED',
  COALESCE(t.`config`, JSON_OBJECT('version', 1)),
  NULL,
  t.`created_at`,
  CURRENT_TIMESTAMP(3),
  COALESCE(t.`updated_at`, CURRENT_TIMESTAMP(3)),
  'Initial backfill from templates.config'
FROM `templates` t
LEFT JOIN `template_versions` tv
  ON tv.`template_id` = t.`id` AND tv.`version_no` = 1
WHERE tv.`id` IS NULL;

-- Backfill: map existing events to version 1 PUBLISHED of their assigned template
UPDATE `events` e
INNER JOIN `template_versions` tv
  ON tv.`template_id` = e.`template_id` AND tv.`version_no` = 1
SET e.`template_version_id` = tv.`id`
WHERE e.`template_id` IS NOT NULL
  AND e.`template_version_id` IS NULL;
