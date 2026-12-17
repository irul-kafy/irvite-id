-- Studio Blob upload: one staged storage key can belong to only one template asset.
-- A concurrent second registration of the same key now fails on this index (P2002).
-- CreateIndex
CREATE UNIQUE INDEX `template_assets_storage_key_key` ON `template_assets`(`storage_key`);
