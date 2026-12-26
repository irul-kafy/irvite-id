-- Invitations owned by a client account (Portal phase G1).
-- Additive only: new columns are empty or have a default, no existing value is changed.

-- AlterTable
ALTER TABLE `client_accounts` ADD COLUMN `session_version` INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE `events` ADD COLUMN `client_account_id` VARCHAR(191) NULL;

-- CreateTable
CREATE TABLE `client_password_resets` (
    `id` VARCHAR(191) NOT NULL,
    `client_account_id` VARCHAR(191) NOT NULL,
    `token_hash` CHAR(64) NOT NULL,
    `expires_at` DATETIME(3) NOT NULL,
    `used_at` DATETIME(3) NULL,
    `created_by_id` VARCHAR(191) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `client_password_resets_token_hash_key`(`token_hash`),
    INDEX `client_password_resets_client_account_id_idx`(`client_account_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE INDEX `events_client_account_id_idx` ON `events`(`client_account_id`);

-- AddForeignKey
ALTER TABLE `events` ADD CONSTRAINT `events_client_account_id_fkey` FOREIGN KEY (`client_account_id`) REFERENCES `client_accounts`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `client_password_resets` ADD CONSTRAINT `client_password_resets_client_account_id_fkey` FOREIGN KEY (`client_account_id`) REFERENCES `client_accounts`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- Owners of the orders that already belong to an account. Safe to run again.
UPDATE `events` e
JOIN `orders` o ON o.`event_id` = e.`id`
SET e.`client_account_id` = o.`client_account_id`
WHERE e.`client_account_id` IS NULL AND o.`client_account_id` IS NOT NULL;
