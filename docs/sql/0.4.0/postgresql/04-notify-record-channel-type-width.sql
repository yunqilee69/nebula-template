-- ============================================================================
-- Nebula 升级脚本（PostgreSQL，未发版）：加宽 sys_notify_record.channel_type
-- File: 04-notify-record-channel-type-width.sql
--
-- 背景:
--   sys_notify_record.channel_type 原为 VARCHAR(20)，而钉钉渠道类型
--   DINGTALK_GROUP_WEBHOOK 有 22 个字符。发送流程是「先落记录再发请求」，所以
--   20 位宽会让钉钉发送在落库阶段就失败（22001 value too long for type
--   character varying(20)），钉钉请求根本发不出去。本脚本把该列加宽到
--   VARCHAR(32)，与同库 sys_notify_template_variant.channel_type、
--   sys_notify_channel_target.channel_type 的既有宽度对齐。
--
-- 幂等:
--   ALTER COLUMN ... TYPE 可重复执行，第二次执行得到同一列定义、不报错；
--   varchar 之间只放宽长度不需要 USING，也不重写数据。
--
-- 回滚:
--   回滚前先确认存量值均 <= 20 字符，否则把列改回 VARCHAR(20) 会直接报
--   「value too long for type character varying(20)」：
--     SELECT id, channel_type FROM sys_notify_record WHERE length(channel_type) > 20;
--   PostgreSQL 侧回滚语句：
--     ALTER TABLE sys_notify_record ALTER COLUMN channel_type TYPE VARCHAR(20);
-- ============================================================================

SET search_path TO public;

ALTER TABLE sys_notify_record
    ALTER COLUMN channel_type TYPE VARCHAR(32);
