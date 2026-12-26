-- Persist the internal Channel integration/endpoint for each legacy Notify webhook target.
SET @ddl = (SELECT IF(COUNT(*) = 0,
    'ALTER TABLE sys_notify_channel_target ADD COLUMN channel_integration_id CHAR(32) NULL COMMENT ''内部 Channel 集成映射ID''',
    'SELECT 1') FROM information_schema.columns WHERE table_schema = DATABASE()
      AND UPPER(table_name) = 'SYS_NOTIFY_CHANNEL_TARGET' AND UPPER(column_name) = 'CHANNEL_INTEGRATION_ID');
PREPARE stmt FROM @ddl; EXECUTE stmt; DEALLOCATE PREPARE stmt;
SET @ddl = (SELECT IF(COUNT(*) = 0,
    'ALTER TABLE sys_notify_channel_target ADD COLUMN channel_endpoint_id CHAR(32) NULL COMMENT ''内部 Channel 端点映射ID''',
    'SELECT 1') FROM information_schema.columns WHERE table_schema = DATABASE()
      AND UPPER(table_name) = 'SYS_NOTIFY_CHANNEL_TARGET' AND UPPER(column_name) = 'CHANNEL_ENDPOINT_ID');
PREPARE stmt FROM @ddl; EXECUTE stmt; DEALLOCATE PREPARE stmt;
