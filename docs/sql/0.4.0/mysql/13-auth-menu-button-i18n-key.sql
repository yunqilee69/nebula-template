-- ============================================================================
-- Nebula 升级脚本（MySQL，未发版）：菜单与按钮增加前端词条 key 列
-- File: 13-auth-menu-button-i18n-key.sql
--
-- 背景:
--   菜单名与按钮名目前只有库里的单语 name，切换语言时不会变化。多语言方案的做法是
--   给这两类资源加一列 i18n_key，指向前端词条表（web/src/i18n/locales/*）里的 key：
--     - i18n_key 有值 → 前端渲染 t(i18nKey)
--     - i18n_key 为空 → 前端仍渲染 name（存量行为完全不变）
--   因此本脚本只加可空列，**不需要任何数据回填**，存量行 i18n_key 保持 NULL。
--
--   归属与校验：key 指向前端词表，后端手上没有前端词表，因此**后端只做长度（≤150）
--   与格式约束，不做存在性校验**，也不联表查询；存在性由前端编辑页的 key 选择器
--   （候选集就是本地基线）保证。列宽 150 与后端 @Size(max = 150) 一一对应。
--
-- 幂等:
--   MySQL 的 ADD COLUMN 不支持 IF NOT EXISTS，先查 information_schema 再动态执行；
--   列已存在时执行 SELECT 1 空操作，重跑不报错。
--
-- 编号说明:
--   `12-` 已被并行的 i18n 覆写表脚本（sys_i18n_message）占用，故本脚本取 `13-`。
--
-- 回滚:
--   回滚代码后本列可以保留（留着不生效）；确认不再需要菜单多语言后再删除：
--     ALTER TABLE auth_menu DROP COLUMN i18n_key;
--     ALTER TABLE auth_button DROP COLUMN i18n_key;
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. auth_menu.i18n_key
-- ----------------------------------------------------------------------------
SET @ddl = (
    SELECT IF(
        COUNT(*) = 0,
        'ALTER TABLE auth_menu ADD COLUMN i18n_key VARCHAR(150) NULL COMMENT ''前端词条 key，如 layout.menu.userManagement；为空时前端用 name 渲染'' AFTER name',
        'SELECT 1'
    )
    FROM information_schema.columns
    WHERE table_schema = DATABASE()
      AND UPPER(table_name) = 'AUTH_MENU'
      AND UPPER(column_name) = 'I18N_KEY'
);
PREPARE stmt FROM @ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- ----------------------------------------------------------------------------
-- 2. auth_button.i18n_key
-- ----------------------------------------------------------------------------
SET @ddl = (
    SELECT IF(
        COUNT(*) = 0,
        'ALTER TABLE auth_button ADD COLUMN i18n_key VARCHAR(150) NULL COMMENT ''前端词条 key，如 layout.menu.userAdd；为空时前端用 name 渲染'' AFTER name',
        'SELECT 1'
    )
    FROM information_schema.columns
    WHERE table_schema = DATABASE()
      AND UPPER(table_name) = 'AUTH_BUTTON'
      AND UPPER(column_name) = 'I18N_KEY'
);
PREPARE stmt FROM @ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;
