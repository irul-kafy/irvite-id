-- CreateTable
CREATE TABLE IF NOT EXISTS `hero_showcase_configs` (
    `id` VARCHAR(191) NOT NULL,
    `version` INT NOT NULL DEFAULT 1,
    `config` JSON NOT NULL,
    `created_by` VARCHAR(191) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `hero_showcase_configs_created_at_idx`(`created_at`),
    INDEX `hero_showcase_configs_version_created_at_idx`(`version`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE IF NOT EXISTS `hero_showcase_assets` (
    `id` VARCHAR(191) NOT NULL,
    `storage_key` VARCHAR(191) NOT NULL,
    `mime_type` VARCHAR(100) NOT NULL,
    `size_bytes` INT NOT NULL,
    `data` MEDIUMBLOB NULL,
    `created_by` VARCHAR(191) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `hero_showcase_assets_storage_key_key`(`storage_key`),
    INDEX `hero_showcase_assets_created_at_idx`(`created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
