-- Non-destructive additive enum value for delegated template designers/editors (MySQL)
ALTER TABLE `users` MODIFY COLUMN `role` ENUM('SUPER_ADMIN', 'ADMIN', 'STAFF', 'TEMPLATE_EDITOR') NOT NULL;
ALTER TABLE `activity_logs` MODIFY COLUMN `actor_role` ENUM('SUPER_ADMIN', 'ADMIN', 'STAFF', 'TEMPLATE_EDITOR') NULL;
