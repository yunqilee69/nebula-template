-- Idempotently add accepted-bootstrap-invitation provenance to person-user links.
ALTER TABLE auth_person_user
    ADD COLUMN IF NOT EXISTS bootstrap_invitation_id CHAR(32);
COMMENT ON COLUMN auth_person_user.bootstrap_invitation_id IS '受控租户首管邀请 ID';
