-- ============================================================================
-- Nebula 升级脚本（PostgreSQL，未发版）：新增国际化消息覆写表 sys_i18n_message
--
-- 只存"差异"：基线词条随 jar 走（classpath i18n/{module}/messages_*.properties），
-- 本表仅保存租户对某条词条的覆写文案。scope 分流两条互不可见的通道：
--   BACKEND  → 后端错误消息覆写（I18nOverrideProvider / NebulaMessageSource 消费）
--   FRONTEND → 前端界面文案覆写（前端归并本地基线后渲染）
-- 幂等：CREATE TABLE IF NOT EXISTS / CREATE INDEX IF NOT EXISTS，重复执行安全。
-- ============================================================================

SET search_path TO public;

CREATE TABLE IF NOT EXISTS sys_i18n_message (
    id CHAR(32) PRIMARY KEY,
    tenant_id CHAR(32) NOT NULL CHECK (tenant_id <> ''),
    scope VARCHAR(20) NOT NULL,
    message_key VARCHAR(150) NOT NULL,
    locale VARCHAR(20) NOT NULL,
    content TEXT NOT NULL,
    module_code VARCHAR(50),
    is_builtin BOOLEAN NOT NULL DEFAULT FALSE,
    remark VARCHAR(500),
    create_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX IF NOT EXISTS uk_i18n_message_scope_key_locale
    ON sys_i18n_message (tenant_id, scope, message_key, locale);
CREATE INDEX IF NOT EXISTS idx_i18n_message_scope_module
    ON sys_i18n_message (tenant_id, scope, module_code);

COMMENT ON TABLE sys_i18n_message IS '国际化消息覆写表';
COMMENT ON COLUMN sys_i18n_message.id IS '主键，UUID';
COMMENT ON COLUMN sys_i18n_message.tenant_id IS '租户ID';
COMMENT ON COLUMN sys_i18n_message.scope IS '作用域：FRONTEND-前端界面文案 / BACKEND-后端错误消息';
COMMENT ON COLUMN sys_i18n_message.message_key IS '消息Key：BACKEND 如 auth.10004；FRONTEND 如 layout.headerUser.logout';
COMMENT ON COLUMN sys_i18n_message.locale IS '语言标签，如 zh-CN';
COMMENT ON COLUMN sys_i18n_message.content IS '覆写文案；BACKEND 支持 {0} 占位符';
COMMENT ON COLUMN sys_i18n_message.module_code IS '所属模块：BACKEND 为后端模块名；FRONTEND 为前端 namespace';
COMMENT ON COLUMN sys_i18n_message.is_builtin IS '是否内建';
COMMENT ON COLUMN sys_i18n_message.remark IS '备注/变更说明';
COMMENT ON COLUMN sys_i18n_message.create_time IS '创建时间';
COMMENT ON COLUMN sys_i18n_message.update_time IS '更新时间';
