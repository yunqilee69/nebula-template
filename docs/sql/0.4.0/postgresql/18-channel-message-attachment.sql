-- Tenant-scoped channel message-to-Storage file relationship; Storage source binding is not a substitute.
CREATE TABLE IF NOT EXISTS sys_channel_message_attachment (
    id CHAR(32) PRIMARY KEY,
    tenant_id CHAR(32) NOT NULL CHECK (tenant_id <> ''),
    message_id CHAR(32) NOT NULL,
    file_id CHAR(32) NOT NULL,
    direction VARCHAR(16) NOT NULL,
    kind VARCHAR(32) NOT NULL,
    role VARCHAR(64),
    ordinal INT NOT NULL CHECK (ordinal >= 0),
    file_name_snapshot VARCHAR(512),
    mime_type_snapshot VARCHAR(255),
    file_size_snapshot BIGINT NOT NULL,
    file_extension_snapshot VARCHAR(64),
    provider_media_reference VARCHAR(255),
    transfer_status VARCHAR(32) NOT NULL,
    metadata_json TEXT,
    create_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uk_channel_attachment_tenant_id UNIQUE (tenant_id, id),
    CONSTRAINT uk_channel_attachment_message_ordinal UNIQUE (tenant_id, message_id, ordinal),
    CONSTRAINT uk_channel_attachment_message_file UNIQUE (tenant_id, message_id, file_id)
);
CREATE INDEX IF NOT EXISTS idx_channel_attachment_tenant_file
    ON sys_channel_message_attachment (tenant_id, file_id);
CREATE INDEX IF NOT EXISTS idx_channel_attachment_message
    ON sys_channel_message_attachment (tenant_id, message_id, ordinal);
COMMENT ON TABLE sys_channel_message_attachment IS '渠道消息附件关系';
COMMENT ON COLUMN sys_channel_message_attachment.provider_media_reference IS '平台媒体引用，不是 Storage fileId 或临时 URL';
