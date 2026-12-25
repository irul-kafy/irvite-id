-- Per-event invitation designs (Studio phase F1).
-- Additive only: two new tables, no existing table or row is changed.

-- CreateTable
CREATE TABLE `event_design_versions` (
    `id` VARCHAR(191) NOT NULL,
    `event_id` VARCHAR(191) NOT NULL,
    `version_no` INTEGER NOT NULL,
    `status` ENUM('DRAFT', 'IN_REVIEW', 'PUBLISHED', 'ARCHIVED') NOT NULL DEFAULT 'DRAFT',
    `config` JSON NOT NULL,
    `assets` JSON NOT NULL,
    `origin_version_id` VARCHAR(191) NULL,
    `source_template_id` VARCHAR(191) NULL,
    `source_template_version_id` VARCHAR(191) NULL,
    `created_by` VARCHAR(191) NULL,
    `changelog` TEXT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,
    `published_at` DATETIME(3) NULL,

    INDEX `event_design_versions_event_id_status_idx`(`event_id`, `status`),
    UNIQUE INDEX `event_design_versions_event_id_version_no_key`(`event_id`, `version_no`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `event_design_assets` (
    `id` VARCHAR(191) NOT NULL,
    `event_id` VARCHAR(191) NOT NULL,
    `slot` VARCHAR(50) NOT NULL,
    `storage_key` VARCHAR(191) NOT NULL,
    `mime_type` VARCHAR(100) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `event_design_assets_storage_key_idx`(`storage_key`),
    UNIQUE INDEX `event_design_assets_event_id_storage_key_key`(`event_id`, `storage_key`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `event_design_versions` ADD CONSTRAINT `event_design_versions_event_id_fkey` FOREIGN KEY (`event_id`) REFERENCES `events`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `event_design_assets` ADD CONSTRAINT `event_design_assets_event_id_fkey` FOREIGN KEY (`event_id`) REFERENCES `events`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

