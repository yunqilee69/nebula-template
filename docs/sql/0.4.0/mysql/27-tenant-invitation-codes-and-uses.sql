-- Add short-code hashes and successful-use limits while retaining token_hash for old clients.
SET @ddl = (
    SELECT IF(COUNT(*) = 0,
        'ALTER TABLE auth_tenant_invitation ADD COLUMN code_hash VARCHAR(128) NULL COMMENT ''8位邀请码SHA-256'' AFTER token_hash',
        'SELECT 1')
    FROM information_schema.columns
    WHERE table_schema = DATABASE()
      AND UPPER(table_name) = 'AUTH_TENANT_INVITATION'
      AND UPPER(column_name) = 'CODE_HASH'
);
PREPARE stmt FROM @ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @ddl = (
    SELECT IF(COUNT(*) = 0,
        'ALTER TABLE auth_tenant_invitation ADD COLUMN bootstrap_invitation TINYINT(1) NOT NULL DEFAULT 0 COMMENT ''是否受控租户首管引导邀请'' AFTER code_hash',
        'SELECT 1')
    FROM information_schema.columns
    WHERE table_schema = DATABASE()
      AND UPPER(table_name) = 'AUTH_TENANT_INVITATION'
      AND UPPER(column_name) = 'BOOTSTRAP_INVITATION'
);
PREPARE stmt FROM @ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @ddl = (
    SELECT IF(COUNT(*) = 0,
        'ALTER TABLE auth_tenant_invitation ADD COLUMN max_uses INT NOT NULL DEFAULT 1 COMMENT ''成功加入次数上限'' AFTER expires_at',
        'SELECT 1')
    FROM information_schema.columns
    WHERE table_schema = DATABASE()
      AND UPPER(table_name) = 'AUTH_TENANT_INVITATION'
      AND UPPER(column_name) = 'MAX_USES'
);
PREPARE stmt FROM @ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @ddl = (
    SELECT IF(COUNT(*) = 0,
        'ALTER TABLE auth_tenant_invitation ADD COLUMN used_count INT NOT NULL DEFAULT 0 COMMENT ''成功加入次数'' AFTER max_uses',
        'SELECT 1')
    FROM information_schema.columns
    WHERE table_schema = DATABASE()
      AND UPPER(table_name) = 'AUTH_TENANT_INVITATION'
      AND UPPER(column_name) = 'USED_COUNT'
);
PREPARE stmt FROM @ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @ddl = (
    SELECT IF(COUNT(*) = 0,
        'CREATE UNIQUE INDEX uk_tenant_invitation_code_hash ON auth_tenant_invitation (code_hash)',
        'SELECT 1')
    FROM information_schema.statistics
    WHERE table_schema = DATABASE()
      AND UPPER(table_name) = 'AUTH_TENANT_INVITATION'
      AND UPPER(index_name) = 'UK_TENANT_INVITATION_CODE_HASH'
);
PREPARE stmt FROM @ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- Mark only invitations explicitly referenced by bootstrap person-user links.
UPDATE auth_tenant_invitation
SET bootstrap_invitation = 1
WHERE bootstrap_invitation = 0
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
