-- ============================================================================
-- Nebula 升级脚本（MySQL，未发版）：通知渠道目标增加加签密钥密文列
-- File: 05-notify-channel-target-sign-secret.sql
--
-- 背景:
--   钉钉群机器人支持「加签」防篡改：发送方用密钥对 timestamp 做 HmacSHA256 后拼到
--   请求地址上。密钥必须可读回才能加签，因此需要一个存储位置。存进既有
--   sys_notify_channel_target.config_json 会让接口原样返回、无加密、无校验，等于明文
--   泄露（地址本身就是凭据，密钥泄露后任何人都能往群里发消息），所以新增专用密文列，
--   值由 nebula-base-crypto 以「表 + 列 + 行 id + 租户」为作用域加密，落库形态为
--   enc:<算法>:<keyId>:<base64>。
--
--   列的读写契约：接口只写入 signSecret（明文入参）、只读出 hasSignSecret（布尔），
--   任何响应都不回显本列内容。
--
-- 幂等:
--   MySQL 的 ADD COLUMN 不支持 IF NOT EXISTS，先查 information_schema 再动态执行；
--   已存在时执行 SELECT 1 空操作，重跑不报错。
--
-- 回滚:
--   回滚代码后本列可以保留（留着不生效）；确认不再需要加签能力后再删除：
--     ALTER TABLE sys_notify_channel_target DROP COLUMN sign_secret_cipher;
--   删列会永久丢失已配置的加签密钥，回滚前先让运维把各机器人的密钥另行存档。
-- ============================================================================

SET @ddl = (
    SELECT IF(
        COUNT(*) = 0,
        'ALTER TABLE sys_notify_channel_target ADD COLUMN sign_secret_cipher VARCHAR(1024) NULL COMMENT ''加签密钥密文（enc: 前缀）'' AFTER remark',
        'SELECT 1'
    )
    FROM information_schema.columns
    WHERE table_schema = DATABASE()
      AND UPPER(table_name) = 'SYS_NOTIFY_CHANNEL_TARGET'
      AND UPPER(column_name) = 'SIGN_SECRET_CIPHER'
);
PREPARE stmt FROM @ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;
