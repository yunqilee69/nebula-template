-- Add short-code hashes and successful-use limits while retaining token_hash for old clients.
ALTER TABLE auth_tenant_invitation
    ADD COLUMN IF NOT EXISTS code_hash VARCHAR(128),
    ADD COLUMN IF NOT EXISTS bootstrap_invitation BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS max_uses INT NOT NULL DEFAULT 1,
    ADD COLUMN IF NOT EXISTS used_count INT NOT NULL DEFAULT 0;

COMMENT ON COLUMN auth_tenant_invitation.code_hash IS '8位邀请码SHA-256';
COMMENT ON COLUMN auth_tenant_invitation.bootstrap_invitation IS '是否受控租户首管引导邀请';
COMMENT ON COLUMN auth_tenant_invitation.max_uses IS '成功加入次数上限';
COMMENT ON COLUMN auth_tenant_invitation.used_count IS '成功加入次数';

CREATE UNIQUE INDEX IF NOT EXISTS uk_tenant_invitation_code_hash
    ON auth_tenant_invitation (code_hash);

-- Mark only invitations explicitly referenced by bootstrap person-user links.
UPDATE auth_tenant_invitation
SET bootstrap_invitation = TRUE
WHERE bootstrap_invitation = FALSE
  AND EXISTS (
      SELECT 1
      FROM auth_person_user
      WHERE auth_person_user.bootstrap_invitation_id = auth_tenant_invitation.id
        AND auth_person_user.tenant_id = auth_tenant_invitation.tenant_id
        AND auth_person_user.link_source = 'TENANT_BOOTSTRAP'
  );

-- Historical ACCEPTED rows consumed the single implicit use.
UPDATE auth_tenant_invitation
SET used_count = 1
WHERE code_hash IS NULL AND status = 'ACCEPTED' AND used_count = 0;
