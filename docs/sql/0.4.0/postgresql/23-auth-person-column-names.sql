-- ==========================================================================
-- Nebula 升级脚本（PostgreSQL，未发版）：对齐 auth_person 凭证列名
-- File: 23-auth-person-column-names.sql
--
-- 将 auth_person 凭证列名与 PersonEntity 字段对齐：
--   password_hash     -> password（仍存 BCrypt 单向哈希）
--   email_normalized  -> email（仍存 trim + lowercase 规范化值）
--   phone_normalized  -> phone（仍存 E.164 规范化值）
-- 并同步重命名对应的唯一索引。
--
-- 幂等：仅在旧列/旧索引存在且新名称不存在时执行，可重复运行。
-- ==========================================================================

SET search_path TO public;

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM information_schema.columns
               WHERE table_schema = current_schema() AND table_name = 'auth_person'
                 AND column_name = 'password_hash')
       AND NOT EXISTS (SELECT 1 FROM information_schema.columns
                       WHERE table_schema = current_schema() AND table_name = 'auth_person'
                         AND column_name = 'password') THEN
        ALTER TABLE auth_person RENAME COLUMN password_hash TO password;
    END IF;
    IF EXISTS (SELECT 1 FROM information_schema.columns
               WHERE table_schema = current_schema() AND table_name = 'auth_person'
                 AND column_name = 'email_normalized')
       AND NOT EXISTS (SELECT 1 FROM information_schema.columns
                       WHERE table_schema = current_schema() AND table_name = 'auth_person'
                         AND column_name = 'email') THEN
        ALTER TABLE auth_person RENAME COLUMN email_normalized TO email;
    END IF;
    IF EXISTS (SELECT 1 FROM information_schema.columns
               WHERE table_schema = current_schema() AND table_name = 'auth_person'
                 AND column_name = 'phone_normalized')
       AND NOT EXISTS (SELECT 1 FROM information_schema.columns
                       WHERE table_schema = current_schema() AND table_name = 'auth_person'
                         AND column_name = 'phone') THEN
        ALTER TABLE auth_person RENAME COLUMN phone_normalized TO phone;
    END IF;
    IF to_regclass('uk_person_email_normalized') IS NOT NULL
       AND to_regclass('uk_person_email') IS NULL THEN
        ALTER INDEX uk_person_email_normalized RENAME TO uk_person_email;
    END IF;
    IF to_regclass('uk_person_phone_normalized') IS NOT NULL
       AND to_regclass('uk_person_phone') IS NULL THEN
        ALTER INDEX uk_person_phone_normalized RENAME TO uk_person_phone;
    END IF;
END $$;

COMMENT ON COLUMN auth_person.password IS '密码（BCrypt 单向哈希）';
COMMENT ON COLUMN auth_person.email IS '全局邮箱规范化值（trim + lowercase）';
COMMENT ON COLUMN auth_person.phone IS '全局手机号规范化值（E.164）';
