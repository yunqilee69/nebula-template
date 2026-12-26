-- ============================================================================
-- Nebula 升级脚本（MySQL，未发版）：加宽 sys_notify_record.channel_type
-- File: 04-notify-record-channel-type-width.sql
--
-- 背景:
--   sys_notify_record.channel_type 原为 VARCHAR(20)，而钉钉渠道类型
--   DINGTALK_GROUP_WEBHOOK 有 22 个字符。发送流程是「先落记录再发请求」，所以
--   20 位宽会让钉钉发送在落库阶段就失败（严格模式下 1406 Data too long），
--   钉钉请求根本发不出去。本脚本把该列加宽到 VARCHAR(32)，与同库
--   sys_notify_template_variant.channel_type、sys_notify_channel_target.channel_type
--   的既有宽度对齐。
--
-- 幂等:
--   ALTER TABLE ... MODIFY COLUMN 可重复执行，第二次执行得到同一列定义、不报错；
--   若该列曾被误改窄，重跑本脚本会重新拉回 VARCHAR(32)。
--   MODIFY COLUMN 会整体重写列定义，因此这里显式保留 NOT NULL 与列注释。
--
-- 回滚:
--   回滚前先确认存量值均 <= 20 字符，否则把列改回 VARCHAR(20) 会失败或截断数据：
--     SELECT id, channel_type FROM sys_notify_record WHERE CHAR_LENGTH(channel_type) > 20;
--   MySQL 侧回滚语句（把该列改回原来的 20 位宽，注意列定义要连同 NOT NULL 与注释一起写全）：
--     ALTER TABLE sys_notify_record MODIFY COLUMN channel_type
--         VARCHAR(20) NOT NULL COMMENT '渠道类型';
-- ============================================================================

ALTER TABLE sys_notify_record
    MODIFY COLUMN channel_type VARCHAR(32) NOT NULL COMMENT '渠道类型';
