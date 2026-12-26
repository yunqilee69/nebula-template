-- ==========================================================================
-- Nebula 升级脚本（PostgreSQL，未发版）：平台账号规范化邮箱/手机号与验证时间
-- File: 16-auth-person-contact-identifiers.sql
--
-- 新增 auth_person 可空列/唯一索引及 auth_person_user 关联唯一索引；不从 auth_user 回填。
-- 空值必须写 NULL，规范化邮箱为 trim + lowercase，手机号使用 E.164。
-- 所有 DDL 可重复执行；新列保持 NULL，不修改既有账号数据。
-- 执行前检查 auth_person_user 是否存在重复 (person_id, tenant_id)。
-- 若有重复，先备份并按业务历史人工核对，处理至查询结果为空后再执行；本脚本不自动删除或合并关联。
-- SELECT person_id, tenant_id, COUNT(*) AS row_count,
--        STRING_AGG(link_status || ':' || user_id, ',' ORDER BY id) AS links
-- FROM auth_person_user GROUP BY person_id, tenant_id HAVING COUNT(*) > 1;
-- ==========================================================================

SET search_path TO public;

ALTER TABLE auth_person
    ADD COLUMN IF NOT EXISTS email VARCHAR(254),
    ADD COLUMN IF NOT EXISTS phone VARCHAR(16),
    ADD COLUMN IF NOT EXISTS email_verified_at TIMESTAMP,
    ADD COLUMN IF NOT EXISTS phone_verified_at TIMESTAMP;

COMMENT ON COLUMN auth_person.email IS '全局邮箱规范化值（trim + lowercase）';
COMMENT ON COLUMN auth_person.phone IS '全局手机号规范化值（E.164）';
COMMENT ON COLUMN auth_person.email_verified_at IS '邮箱验证时间';
COMMENT ON COLUMN auth_person.phone_verified_at IS '手机号验证时间';

CREATE UNIQUE INDEX IF NOT EXISTS uk_person_email
    ON auth_person (email);
CREATE UNIQUE INDEX IF NOT EXISTS uk_person_phone
    ON auth_person (phone);

-- 关联表允许一个 person 在不同租户关联，但同一租户至多关联一个 auth_user。
-- 唯一键覆盖 PENDING/ACTIVE/REVOKED 全部状态；不保留重复关联历史行。
CREATE UNIQUE INDEX IF NOT EXISTS uk_person_tenant
    ON auth_person_user (person_id, tenant_id);
