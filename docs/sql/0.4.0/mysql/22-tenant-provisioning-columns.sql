-- Recoverable tenant provisioning needs the creation input snapshot and the attempt counter,
-- and template upgrades need the immutable published snapshot. Safe to re-run on MySQL 8.
SET @ddl = (
    SELECT IF(COUNT(*) = 0,
        'ALTER TABLE auth_tenant ADD COLUMN provision_attempt INT NOT NULL DEFAULT 0 COMMENT ''开通尝试次数''',
        'SELECT 1')
    FROM information_schema.columns
    WHERE table_schema = DATABASE()
      AND UPPER(table_name) = 'AUTH_TENANT'
      AND UPPER(column_name) = 'PROVISION_ATTEMPT'
);
PREPARE stmt FROM @ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @ddl = (
    SELECT IF(COUNT(*) = 0,
        'ALTER TABLE auth_tenant ADD COLUMN provision_input_json LONGTEXT COMMENT ''开通输入快照 JSON''',
        'SELECT 1')
    FROM information_schema.columns
    WHERE table_schema = DATABASE()
      AND UPPER(table_name) = 'AUTH_TENANT'
      AND UPPER(column_name) = 'PROVISION_INPUT_JSON'
);
PREPARE stmt FROM @ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @ddl = (
    SELECT IF(COUNT(*) = 0,
        'ALTER TABLE auth_tenant_template ADD COLUMN snapshot_json LONGTEXT COMMENT ''发布时冻结的资源快照 JSON''',
        'SELECT 1')
    FROM information_schema.columns
    WHERE table_schema = DATABASE()
      AND UPPER(table_name) = 'AUTH_TENANT_TEMPLATE'
      AND UPPER(column_name) = 'SNAPSHOT_JSON'
);
PREPARE stmt FROM @ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;
