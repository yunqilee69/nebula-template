-- Persist the internal Channel integration/endpoint for each legacy Notify webhook target.
ALTER TABLE sys_notify_channel_target ADD COLUMN IF NOT EXISTS channel_integration_id CHAR(32);
ALTER TABLE sys_notify_channel_target ADD COLUMN IF NOT EXISTS channel_endpoint_id CHAR(32);
COMMENT ON COLUMN sys_notify_channel_target.channel_integration_id IS '内部 Channel 集成映射ID';
COMMENT ON COLUMN sys_notify_channel_target.channel_endpoint_id IS '内部 Channel 端点映射ID';
