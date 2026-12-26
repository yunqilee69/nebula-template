-- ==========================================================================
-- Nebula 升级脚本（MySQL，未发版）：对齐 auth_person 凭证列名
-- File: 23-auth-person-column-names.sql
--
-- 将 auth_person 凭证列名与 PersonEntity 字段对齐：
--   password_hash     -> password（仍存 BCrypt 单向哈希）
--   email_normalized  -> email（仍存 trim + lowercase 规范化值）
--   phone_normalized  -> phone（仍存 E.164 规范化值）
-- 并同步重命名对应的唯一索引。
--
-- 幂等：MySQL 不支持 RENAME COLUMN / RENAME INDEX IF EXISTS，逐项查询
-- information_schema 后动态执行；旧列/旧索引不存在时执行 SELECT 1 空操作。
-- ==========================================================================

SET @ddl = (
    SELECT IF(
        (SELECT COUNT(*) FROM information_schema.columns
         WHERE table_schema = DATABASE() AND UPPER(table_name) = 'AUTH_PERSON'
           AND UPPER(column_name) = 'PASSWORD_HASH') > 0
        AND (SELECT COUNT(*) FROM information_schema.columns
             WHERE table_schema = DATABASE() AND UPPER(table_name) = 'AUTH_PERSON'
               AND UPPER(column_name) = 'PASSWORD') = 0,
        'ALTER TABLE auth_person RENAME COLUMN password_hash TO password',
        'SELECT 1'
    )
);
PREPARE stmt FROM @ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @ddl = (
    SELECT IF(
        (SELECT COUNT(*) FROM information_schema.columns
         WHERE table_schema = DATABASE() AND UPPER(table_name) = 'AUTH_PERSON'
           AND UPPER(column_name) = 'EMAIL_NORMALIZED') > 0
        AND (SELECT COUNT(*) FROM information_schema.columns
             WHERE table_schema = DATABASE() AND UPPER(table_name) = 'AUTH_PERSON'
               AND UPPER(column_name) = 'EMAIL') = 0,
        'ALTER TABLE auth_person RENAME COLUMN email_normalized TO email',
        'SELECT 1'
    )
);
PREPARE stmt FROM @ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @ddl = (
    SELECT IF(
        (SELECT COUNT(*) FROM information_schema.columns
         WHERE table_schema = DATABASE() AND UPPER(table_name) = 'AUTH_PERSON'
           AND UPPER(column_name) = 'PHONE_NORMALIZED') > 0
        AND (SELECT COUNT(*) FROM information_schema.columns
             WHERE table_schema = DATABASE() AND UPPER(table_name) = 'AUTH_PERSON'
               AND UPPER(column_name) = 'PHONE') = 0,
        'ALTER TABLE auth_person RENAME COLUMN phone_normalized TO phone',
        'SELECT 1'
    )
);
PREPARE stmt FROM @ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @ddl = (
    SELECT IF(
        (SELECT COUNT(*) FROM information_schema.statistics
         WHERE table_schema = DATABASE() AND UPPER(table_name) = 'AUTH_PERSON'
           AND UPPER(index_name) = 'UK_PERSON_EMAIL_NORMALIZED') > 0
        AND (SELECT COUNT(*) FROM information_schema.statistics
             WHERE table_schema = DATABASE() AND UPPER(table_name) = 'AUTH_PERSON'
               AND UPPER(index_name) = 'UK_PERSON_EMAIL') = 0,
        'ALTER TABLE auth_person RENAME INDEX uk_person_email_normalized TO uk_person_email',
        'SELECT 1'
    )
);
PREPARE stmt FROM @ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @ddl = (
    SELECT IF(
        (SELECT COUNT(*) FROM information_schema.statistics
         WHERE table_schema = DATABASE() AND UPPER(table_name) = 'AUTH_PERSON'
           AND UPPER(index_name) = 'UK_PERSON_PHONE_NORMALIZED') > 0
        AND (SELECT COUNT(*) FROM information_schema.statistics
             WHERE table_schema = DATABASE() AND UPPER(table_name) = 'AUTH_PERSON'
               AND UPPER(index_name) = 'UK_PERSON_PHONE') = 0,
        'ALTER TABLE auth_person RENAME INDEX uk_person_phone_normalized TO uk_person_phone',
        'SELECT 1'
    )
);
PREPARE stmt FROM @ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

ALTER TABLE auth_person MODIFY COLUMN password VARCHAR(100) COMMENT '密码（BCrypt 单向哈希）';
