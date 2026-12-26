-- Typed, platform-neutral notify messages; idempotent for existing deployments.
ALTER TABLE sys_notify_template_variant ALTER COLUMN content_template DROP NOT NULL;
ALTER TABLE sys_notify_template_variant ADD COLUMN IF NOT EXISTS message_type VARCHAR(32) NULL;
ALTER TABLE sys_notify_template_variant ADD COLUMN IF NOT EXISTS schema_version INTEGER NOT NULL DEFAULT 1;
ALTER TABLE sys_notify_template_variant ADD COLUMN IF NOT EXISTS payload_template TEXT NULL;
ALTER TABLE sys_notify_record ADD COLUMN IF NOT EXISTS message_type VARCHAR(32) NULL;
ALTER TABLE sys_notify_record ADD COLUMN IF NOT EXISTS schema_version INTEGER NULL;
ALTER TABLE sys_notify_record ADD COLUMN IF NOT EXISTS payload_snapshot_json TEXT NULL;
