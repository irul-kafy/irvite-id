-- CreateTable
CREATE TABLE IF NOT EXISTS `client_reviews` (
    `id` VARCHAR(191) NOT NULL,
    `event_id` VARCHAR(191) NULL,
    `couple_name` VARCHAR(191) NOT NULL,
    `event_date` DATETIME(3) NOT NULL,
    `location` VARCHAR(191) NULL,
    `rating` INTEGER NOT NULL,
    `comment` TEXT NOT NULL,
    `photo_url` VARCHAR(500) NULL,
    `is_visible` BOOLEAN NOT NULL DEFAULT true,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `client_reviews_event_id_key`(`event_id`),
    INDEX `client_reviews_is_visible_created_at_idx`(`is_visible`, `created_at`),
    INDEX `client_reviews_created_at_idx`(`created_at`),
    PRIMARY KEY (`id`),
    CONSTRAINT `client_reviews_event_id_fkey` FOREIGN KEY (`event_id`) REFERENCES `events`(`id`) ON DELETE SET NULL ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE IF NOT EXISTS `showcase_testimonial_configs` (
    `id` VARCHAR(191) NOT NULL,
    `version` INTEGER NOT NULL DEFAULT 1,
    `config` JSON NOT NULL,
    `created_by` VARCHAR(191) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `showcase_testimonial_configs_created_at_idx`(`created_at`),
    INDEX `showcase_testimonial_configs_version_created_at_idx`(`version`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
