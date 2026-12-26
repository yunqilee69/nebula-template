-- 认证/租户事务邮件统一迁到通知模板。
-- 平台内置模板由默认租户初始化数据提升为 tenant_id='0'，本脚本为已部署实例补齐。

INSERT INTO sys_notify_template (
    id, tenant_id, template_code, template_name, remark, category_code, create_time, update_time
) VALUES
    (
        'S19cf114a00090008000000000000007', '0',
        'TENANT_INVITATION', '成员邀请通知', '邀请成员加入企业时发送的邮件', 'DEFAULT',
        CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
    ),
    (
        'S19cf114a00090008000000000000008', '0',
        'TENANT_JOINED', '加入企业欢迎通知', '接受邀请成功加入企业后的欢迎邮件', 'DEFAULT',
        CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
    ),
    (
        'S19cf114a00090008000000000000009', '0',
        'EMAIL_VERIFICATION_CODE', '邮箱验证码', '平台账号邮箱验证码', 'SECURITY',
        CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
    )
ON CONFLICT (tenant_id, template_code) DO NOTHING;

INSERT INTO sys_notify_template_field (
    id, tenant_id, template_id, field_code, field_name, is_required, default_value, example_value, remark, create_time, update_time
) VALUES
    ('S19cf114a00090008000000000000020', '0', 'S19cf114a00090008000000000000007', 'tenantName', '企业名称', TRUE, NULL, 'Acme', '被邀请加入的企业名称', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    ('S19cf114a00090008000000000000021', '0', 'S19cf114a00090008000000000000007', 'expiresInDays', '有效期天数', TRUE, NULL, '7', '邀请有效期（天）', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    ('S19cf114a00090008000000000000022', '0', 'S19cf114a00090008000000000000007', 'entryUrl', '企业入口地址', FALSE, '', 'https://acme.example.com', '企业登录入口', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    ('S19cf114a00090008000000000000023', '0', 'S19cf114a00090008000000000000007', 'hasEntryUrl', '是否有企业入口', FALSE, 'false', 'true', '模板条件变量', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    ('S19cf114a00090008000000000000024', '0', 'S19cf114a00090008000000000000007', 'invitationToken', '邀请令牌', FALSE, '', 'raw-token', '邀请原始令牌', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    ('S19cf114a00090008000000000000025', '0', 'S19cf114a00090008000000000000007', 'hasInvitationToken', '是否有邀请令牌', FALSE, 'false', 'true', '模板条件变量', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    ('S19cf114a00090008000000000000026', '0', 'S19cf114a00090008000000000000007', 'invitationLink', '邀请接受链接', FALSE, '', 'https://acme.example.com/invitations/accept?token=raw-token', '邀请接受链接', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    ('S19cf114a00090008000000000000027', '0', 'S19cf114a00090008000000000000007', 'hasInvitationLink', '是否有邀请链接', FALSE, 'false', 'true', '模板条件变量', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    ('S19cf114a00090008000000000000030', '0', 'S19cf114a00090008000000000000008', 'tenantName', '企业名称', TRUE, NULL, 'Acme', '已加入的企业名称', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    ('S19cf114a00090008000000000000031', '0', 'S19cf114a00090008000000000000008', 'entryUrl', '企业入口地址', FALSE, '', 'https://acme.example.com', '企业登录入口', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    ('S19cf114a00090008000000000000032', '0', 'S19cf114a00090008000000000000008', 'hasEntryUrl', '是否有企业入口', FALSE, 'false', 'true', '模板条件变量', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    ('S19cf114a00090008000000000000035', '0', 'S19cf114a00090008000000000000009', 'code', '验证码', TRUE, NULL, '123456', '邮箱验证码明文', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    ('S19cf114a00090008000000000000036', '0', 'S19cf114a00090008000000000000009', 'expireMinutes', '有效期分钟数', TRUE, NULL, '5', '验证码有效期（分钟）', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
ON CONFLICT (tenant_id, template_id, field_code) DO NOTHING;

INSERT INTO sys_notify_template_variant (
    id, tenant_id, template_id, channel_type, subject_template, content_template, html_content_template,
    is_enabled, remark, create_time, update_time
) VALUES
    (
        'S19cf114a00090008000000000000010', '0',
        'S19cf114a00090008000000000000007',
        'EMAIL',
        '邀请您加入 [(${tenantName})]',
        '您好，

您已被邀请加入 [(${tenantName})]。
[# th:if="${hasInvitationLink}"]请打开以下链接接受邀请：
[(${invitationLink})]

[/][# th:if="${hasInvitationToken}"]邀请令牌：[(${invitationToken})]
[/]邀请 [(${expiresInDays})] 天内有效，仅可使用一次。如非本人操作，请忽略本邮件。',
        '<!DOCTYPE html><html lang="zh-CN" xmlns:th="http://www.thymeleaf.org"><head><meta charset="UTF-8"><title>邀请</title></head><body style="margin:0;padding:24px;font-family:Arial,''Microsoft YaHei'',sans-serif;color:#333;line-height:1.6;"><p>您好，</p><p>您已被邀请加入 <strong th:text="${tenantName}">企业</strong>。</p><p th:if="${hasInvitationLink}">请点击以下链接接受邀请：<br><a th:href="${invitationLink}" th:text="${invitationLink}">链接</a></p><p th:if="${hasInvitationToken}">邀请令牌：<code th:text="${invitationToken}">token</code></p><p>邀请 <span th:text="${expiresInDays}">7</span> 天内有效，仅可使用一次。如非本人操作，请忽略本邮件。</p></body></html>',
        TRUE,
        '成员邀请邮件',
        CURRENT_TIMESTAMP,
        CURRENT_TIMESTAMP
    ),
    (
        'S19cf114a00090008000000000000011', '0',
        'S19cf114a00090008000000000000008',
        'EMAIL',
        '您已加入 [(${tenantName})]',
        '您好，

您已成功加入 [(${tenantName})]。
[# th:if="${hasEntryUrl}"]企业入口：[(${entryUrl})]
[/]请使用企业账号登录，并及时修改初始密码。',
        '<!DOCTYPE html><html lang="zh-CN" xmlns:th="http://www.thymeleaf.org"><head><meta charset="UTF-8"><title>已加入企业</title></head><body style="margin:0;padding:24px;font-family:Arial,''Microsoft YaHei'',sans-serif;color:#333;line-height:1.6;"><p>您好，</p><p>您已成功加入 <strong th:text="${tenantName}">企业</strong>。</p><p th:if="${hasEntryUrl}">企业入口：<a th:href="${entryUrl}" th:text="${entryUrl}">入口</a></p><p>请使用企业账号登录，并及时修改初始密码。</p></body></html>',
        TRUE,
        '加入企业欢迎邮件',
        CURRENT_TIMESTAMP,
        CURRENT_TIMESTAMP
    ),
    (
        'S19cf114a00090008000000000000012', '0',
        'S19cf114a00090008000000000000009',
        'EMAIL',
        '平台账号验证码',
        '您的验证码是：[(${code})]，[(${expireMinutes})] 分钟内有效。如非本人操作，请忽略本邮件。',
        '<!DOCTYPE html><html lang="zh-CN" xmlns:th="http://www.thymeleaf.org"><head><meta charset="UTF-8"><title>验证码</title></head><body style="margin:0;padding:24px;font-family:Arial,''Microsoft YaHei'',sans-serif;color:#333;line-height:1.6;"><p>您的验证码是：</p><p style="font-size:28px;font-weight:bold;letter-spacing:6px;" th:text="${code}">123456</p><p><span th:text="${expireMinutes}">10</span> 分钟内有效。如非本人操作，请忽略本邮件。</p></body></html>',
        TRUE,
        '平台账号邮箱验证码',
        CURRENT_TIMESTAMP,
        CURRENT_TIMESTAMP
    )
ON CONFLICT (tenant_id, template_id, channel_type) DO NOTHING;
