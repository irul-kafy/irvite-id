-- Additive migration for Client Accounts & Client Drafts (Fase 3)
CREATE TABLE `client_accounts` (
  `id` VARCHAR(191) NOT NULL,
  `name` VARCHAR(191) NOT NULL,
  `phone` VARCHAR(32) NULL,
  `email` VARCHAR(191) NULL,
  `google_sub` VARCHAR(191) NULL,
  `password_hash` VARCHAR(191) NULL,
  `avatar_url` VARCHAR(500) NULL,
  `is_active` BOOLEAN NOT NULL DEFAULT true,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL,

  UNIQUE INDEX `client_accounts_phone_key`(`phone`),
  UNIQUE INDEX `client_accounts_email_key`(`email`),
  UNIQUE INDEX `client_accounts_google_sub_key`(`google_sub`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `client_drafts` (
  `id` VARCHAR(191) NOT NULL,
  `client_account_id` VARCHAR(191) NOT NULL,
  `base_template_id` VARCHAR(191) NULL,
  `template_slug` VARCHAR(120) NOT NULL,
  `title` VARCHAR(191) NOT NULL,
  `theme_code` VARCHAR(60) NOT NULL,
  `custom_config` JSON NULL,
  `custom_data` JSON NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL,

  INDEX `client_drafts_client_account_id_idx`(`client_account_id`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `orders` ADD COLUMN `client_account_id` VARCHAR(191) NULL;
CREATE INDEX `orders_client_account_id_idx` ON `orders`(`client_account_id`);

ALTER TABLE `client_drafts`
  ADD CONSTRAINT `client_drafts_client_account_id_fkey`
  FOREIGN KEY (`client_account_id`) REFERENCES `client_accounts`(`id`)
  ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE `orders`
  ADD CONSTRAINT `orders_client_account_id_fkey`
  FOREIGN KEY (`client_account_id`) REFERENCES `client_accounts`(`id`)
  ON DELETE SET NULL ON UPDATE CASCADE;
