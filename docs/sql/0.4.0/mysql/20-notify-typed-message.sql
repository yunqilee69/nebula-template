-- Typed, platform-neutral notify messages. Safe to rerun on MySQL 8.
SET @ddl = (SELECT IF(COUNT(*) = 0,
    'ALTER TABLE sys_notify_template_variant MODIFY COLUMN content_template TEXT NULL COMMENT ''内容模板；旧 TEXT v1 模板使用此列''',
    'SELECT 1') FROM information_schema.columns WHERE table_schema = DATABASE()
      AND UPPER(table_name) = 'SYS_NOTIFY_TEMPLATE_VARIANT' AND UPPER(column_name) = 'CONTENT_TEMPLATE'
      AND IS_NULLABLE = 'NO');
PREPARE stmt FROM @ddl; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @ddl = (SELECT IF(COUNT(*) = 0,
    'ALTER TABLE sys_notify_template_variant ADD COLUMN message_type VARCHAR(32) NULL COMMENT ''标准消息类型''',
    'SELECT 1') FROM information_schema.columns WHERE table_schema = DATABASE()
      AND UPPER(table_name) = 'SYS_NOTIFY_TEMPLATE_VARIANT' AND UPPER(column_name) = 'MESSAGE_TYPE');
PREPARE stmt FROM @ddl; EXECUTE stmt; DEALLOCATE PREPARE stmt;
SET @ddl = (SELECT IF(COUNT(*) = 0,
    'ALTER TABLE sys_notify_template_variant ADD COLUMN schema_version INT NOT NULL DEFAULT 1 COMMENT ''标准消息 schema 版本''',
    'SELECT 1') FROM information_schema.columns WHERE table_schema = DATABASE()
      AND UPPER(table_name) = 'SYS_NOTIFY_TEMPLATE_VARIANT' AND UPPER(column_name) = 'SCHEMA_VERSION');
PREPARE stmt FROM @ddl; EXECUTE stmt; DEALLOCATE PREPARE stmt;
SET @ddl = (SELECT IF(COUNT(*) = 0,
    'ALTER TABLE sys_notify_template_variant ADD COLUMN payload_template TEXT NULL COMMENT ''平台中立结构化 payload 模板''',
    'SELECT 1') FROM information_schema.columns WHERE table_schema = DATABASE()
      AND UPPER(table_name) = 'SYS_NOTIFY_TEMPLATE_VARIANT' AND UPPER(column_name) = 'PAYLOAD_TEMPLATE');
PREPARE stmt FROM @ddl; EXECUTE stmt; DEALLOCATE PREPARE stmt;
SET @ddl = (SELECT IF(COUNT(*) = 0,
    'ALTER TABLE sys_notify_record ADD COLUMN message_type VARCHAR(32) NULL COMMENT ''标准消息类型''',
    'SELECT 1') FROM information_schema.columns WHERE table_schema = DATABASE()
      AND UPPER(table_name) = 'SYS_NOTIFY_RECORD' AND UPPER(column_name) = 'MESSAGE_TYPE');
PREPARE stmt FROM @ddl; EXECUTE stmt; DEALLOCATE PREPARE stmt;
SET @ddl = (SELECT IF(COUNT(*) = 0,
    'ALTER TABLE sys_notify_record ADD COLUMN schema_version INT NULL COMMENT ''标准消息 schema 版本''',
    'SELECT 1') FROM information_schema.columns WHERE table_schema = DATABASE()
      AND UPPER(table_name) = 'SYS_NOTIFY_RECORD' AND UPPER(column_name) = 'SCHEMA_VERSION');
PREPARE stmt FROM @ddl; EXECUTE stmt; DEALLOCATE PREPARE stmt;
SET @ddl = (SELECT IF(COUNT(*) = 0,
    'ALTER TABLE sys_notify_record ADD COLUMN payload_snapshot_json TEXT NULL COMMENT ''平台中立结构化 payload 快照''',
    'SELECT 1') FROM information_schema.columns WHERE table_schema = DATABASE()
      AND UPPER(table_name) = 'SYS_NOTIFY_RECORD' AND UPPER(column_name) = 'PAYLOAD_SNAPSHOT_JSON');
PREPARE stmt FROM @ddl; EXECUTE stmt; DEALLOCATE PREPARE stmt;
