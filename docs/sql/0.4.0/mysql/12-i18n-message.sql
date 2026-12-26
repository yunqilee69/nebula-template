-- ============================================================================
-- Nebula 升级脚本（MySQL，未发版）：新增国际化消息覆写表 sys_i18n_message
--
-- 只存"差异"：基线词条随 jar 走（classpath i18n/{module}/messages_*.properties），
-- 本表仅保存租户对某条词条的覆写文案。scope 分流两条互不可见的通道：
--   BACKEND  → 后端错误消息覆写（I18nOverrideProvider / NebulaMessageSource 消费）
--   FRONTEND → 前端界面文案覆写（前端归并本地基线后渲染）
-- 幂等：CREATE TABLE IF NOT EXISTS + 唯一键内联在 CREATE 中，重复执行安全。
-- ============================================================================

CREATE TABLE IF NOT EXISTS sys_i18n_message (
    id CHAR(32) NOT NULL COMMENT '主键，UUID v7',
    tenant_id CHAR(32) NOT NULL CHECK (tenant_id <> '') COMMENT '租户ID',
    scope VARCHAR(20) NOT NULL COMMENT '作用域：FRONTEND-前端界面文案 / BACKEND-后端错误消息',
    message_key VARCHAR(150) NOT NULL COMMENT '消息Key：BACKEND 如 auth.10004；FRONTEND 如 layout.headerUser.logout',
    locale VARCHAR(20) NOT NULL COMMENT '语言标签，如 zh-CN',
    content TEXT NOT NULL COMMENT '覆写文案；BACKEND 支持 {0} 占位符',
    module_code VARCHAR(50) COMMENT '所属模块：BACKEND 为后端模块名；FRONTEND 为前端 namespace',
    is_builtin TINYINT(1) NOT NULL DEFAULT 0 COMMENT '是否内建：0-否，1-是',
    remark VARCHAR(500) COMMENT '备注/变更说明',
    create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    update_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
    PRIMARY KEY (id),
    UNIQUE KEY uk_i18n_message_scope_key_locale (tenant_id, scope, message_key, locale),
    KEY idx_i18n_message_scope_module (tenant_id, scope, module_code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='国际化消息覆写表';
