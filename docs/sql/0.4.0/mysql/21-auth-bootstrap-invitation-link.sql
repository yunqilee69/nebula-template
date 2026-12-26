-- Idempotently add accepted-bootstrap-invitation provenance to person-user links.
SET @ddl = (
    SELECT IF(COUNT(*) = 0,
        'ALTER TABLE auth_person_user ADD COLUMN bootstrap_invitation_id CHAR(32) NULL COMMENT ''受控租户首管邀请 ID'' AFTER link_source',
        'SELECT 1')
    FROM information_schema.columns
    WHERE table_schema = DATABASE()
      AND UPPER(table_name) = 'AUTH_PERSON_USER'
      AND UPPER(column_name) = 'BOOTSTRAP_INVITATION_ID'
);
PREPARE stmt FROM @ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;
