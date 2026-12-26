-- ==========================================================================
-- Nebula 升级脚本（MySQL，未发版）：平台账号规范化邮箱/手机号与验证时间
-- File: 16-auth-person-contact-identifiers.sql
--
-- 新增 auth_person 可空列/唯一索引及 auth_person_user 关联唯一索引；不从 auth_user 回填。
-- 空值必须写 NULL，规范化邮箱为 trim + lowercase，手机号使用 E.164。
-- 执行前请检查 auth_person_user 是否存在重复 (person_id, tenant_id)：
-- 若有重复，先备份并按业务历史人工核对，处理至查询结果为空后再执行；本脚本不自动删除或合并关联。
-- SELECT person_id, tenant_id, COUNT(*) AS row_count,
--        GROUP_CONCAT(CONCAT(link_status, ':', user_id) ORDER BY id) AS links
-- FROM auth_person_user GROUP BY person_id, tenant_id HAVING COUNT(*) > 1;
--
-- 幂等：MySQL 不支持 ADD COLUMN / ADD INDEX IF NOT EXISTS，逐项查询
-- information_schema 后动态执行；重复执行时已存在的列和索引跳过。
-- ==========================================================================

SET @ddl = (
    SELECT IF(
        COUNT(*) = 0,
        'ALTER TABLE auth_person ADD COLUMN email VARCHAR(254) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL COMMENT ''全局邮箱规范化值（trim + lowercase）'' AFTER display_name',
        'SELECT 1'
    )
    FROM information_schema.columns
    WHERE table_schema = DATABASE()
      AND UPPER(table_name) = 'AUTH_PERSON'
      AND UPPER(column_name) = 'EMAIL'
);
PREPARE stmt FROM @ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @ddl = (
    SELECT IF(
        COUNT(*) = 0,
        'ALTER TABLE auth_person ADD COLUMN phone VARCHAR(16) NULL COMMENT ''全局手机号规范化值（E.164）'' AFTER email',
        'SELECT 1'
    )
    FROM information_schema.columns
    WHERE table_schema = DATABASE()
      AND UPPER(table_name) = 'AUTH_PERSON'
      AND UPPER(column_name) = 'PHONE'
);
PREPARE stmt FROM @ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- 关联表允许一个 person 在不同租户关联，但同一租户至多关联一个 auth_user。
-- 先人工确认历史重复关联已清理；唯一键覆盖 PENDING/ACTIVE/REVOKED 全部状态。
SET @ddl = (
    SELECT IF(
        COUNT(*) = 0,
        'ALTER TABLE auth_person_user ADD UNIQUE KEY uk_person_tenant (person_id, tenant_id)',
        'SELECT 1'
    )
    FROM information_schema.statistics
    WHERE table_schema = DATABASE()
      AND UPPER(table_name) = 'AUTH_PERSON_USER'
      AND UPPER(index_name) = 'UK_PERSON_TENANT'
);
PREPARE stmt FROM @ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @ddl = (
    SELECT IF(
        COUNT(*) = 0,
        'ALTER TABLE auth_person ADD COLUMN email_verified_at DATETIME NULL COMMENT ''邮箱验证时间'' AFTER phone',
        'SELECT 1'
    )
    FROM information_schema.columns
    WHERE table_schema = DATABASE()
      AND UPPER(table_name) = 'AUTH_PERSON'
      AND UPPER(column_name) = 'EMAIL_VERIFIED_AT'
);
PREPARE stmt FROM @ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @ddl = (
    SELECT IF(
        COUNT(*) = 0,
        'ALTER TABLE auth_person ADD COLUMN phone_verified_at DATETIME NULL COMMENT ''手机号验证时间'' AFTER email_verified_at',
        'SELECT 1'
    )
    FROM information_schema.columns
    WHERE table_schema = DATABASE()
      AND UPPER(table_name) = 'AUTH_PERSON'
      AND UPPER(column_name) = 'PHONE_VERIFIED_AT'
);
PREPARE stmt FROM @ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @ddl = (
    SELECT IF(
        COUNT(*) = 0,
        'ALTER TABLE auth_person ADD UNIQUE KEY uk_person_email (email)',
        'SELECT 1'
    )
    FROM information_schema.statistics
    WHERE table_schema = DATABASE()
      AND UPPER(table_name) = 'AUTH_PERSON'
      AND UPPER(index_name) = 'UK_PERSON_EMAIL'
);
PREPARE stmt FROM @ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @ddl = (
    SELECT IF(
        COUNT(*) = 0,
        'ALTER TABLE auth_person ADD UNIQUE KEY uk_person_phone (phone)',
        'SELECT 1'
    )
    FROM information_schema.statistics
    WHERE table_schema = DATABASE()
      AND UPPER(table_name) = 'AUTH_PERSON'
      AND UPPER(index_name) = 'UK_PERSON_PHONE'
);
PREPARE stmt FROM @ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;
