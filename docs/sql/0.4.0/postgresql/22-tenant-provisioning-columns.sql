-- Recoverable tenant provisioning needs the creation input snapshot and the attempt counter,
-- and template upgrades need the immutable published snapshot. Safe to re-run.
ALTER TABLE auth_tenant ADD COLUMN IF NOT EXISTS provision_attempt INT NOT NULL DEFAULT 0;
ALTER TABLE auth_tenant ADD COLUMN IF NOT EXISTS provision_input_json TEXT;
COMMENT ON COLUMN auth_tenant.provision_attempt IS '开通尝试次数';
COMMENT ON COLUMN auth_tenant.provision_input_json IS '开通输入快照 JSON';

ALTER TABLE auth_tenant_template ADD COLUMN IF NOT EXISTS snapshot_json TEXT;
COMMENT ON COLUMN auth_tenant_template.snapshot_json IS '发布时冻结的资源快照 JSON';
