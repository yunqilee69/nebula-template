import { Alert, App, Button, Checkbox, Descriptions, Divider, Drawer, Flex, Form, Input, Table, Tag, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import dayjs from 'dayjs';
import { useCallback, useEffect, useState } from 'react';
import { platformOverrideApi, platformTenantApi } from '@/api/platform';
import { tenantApi } from '@/api/tenants';
import { buildTenantEntryUrl } from '@/lib/tenant-entry';
import type { ConfigOverrideItem, Tenant, TenantDomain, TenantInvitation, TenantProvisionStep } from '@/types';
import { domainStatusMeta, invitationStatusMeta, tenantStatusMeta } from './status';

interface TenantDetailDrawerProps {
  tenant: Tenant | null;
  open: boolean;
  onClose: () => void;
  onChanged: () => void;
}

interface DomainFormValues {
  domain: string;
  primary?: boolean;
}

export function TenantDetailDrawer({ tenant, open, onClose, onChanged }: TenantDetailDrawerProps) {
  const { message } = App.useApp();
  const [domains, setDomains] = useState<TenantDomain[]>([]);
  const [invitations, setInvitations] = useState<TenantInvitation[]>([]);
  const [loading, setLoading] = useState(false);
  const [adding, setAdding] = useState(false);
  const [provisionSteps, setProvisionSteps] = useState<TenantProvisionStep[]>([]);
  const [overrides, setOverrides] = useState<ConfigOverrideItem[]>([]);
  const [retryingStep, setRetryingStep] = useState<string>();
  const [form] = Form.useForm<DomainFormValues>();

  const load = useCallback(async (tenantId: string) => {
    setLoading(true);
    try {
      const [nextDomains, nextInvitations, nextSteps, dictOverrides, paramOverrides, jobOverrides] =
        await Promise.all([
          tenantApi.listDomains(tenantId),
          tenantApi.listInvitations(tenantId),
          platformTenantApi.provisionSteps(tenantId).catch(() => [] as TenantProvisionStep[]),
          platformOverrideApi.dict(tenantId).catch(() => [] as ConfigOverrideItem[]),
          platformOverrideApi.param(tenantId).catch(() => [] as ConfigOverrideItem[]),
          platformOverrideApi.scheduler(tenantId).catch(() => [] as ConfigOverrideItem[]),
        ]);
      setDomains(nextDomains);
      setInvitations(nextInvitations);
      setProvisionSteps((nextSteps ?? []) as TenantProvisionStep[]);
      setOverrides([...(dictOverrides ?? []), ...(paramOverrides ?? []), ...(jobOverrides ?? [])]);
    } catch (error) {
      message.error(error instanceof Error ? error.message : '加载企业详情失败');
    } finally {
      setLoading(false);
    }
  }, [message]);

  useEffect(() => {
    if (!open || !tenant) return;
    form.resetFields();
    form.setFieldValue('domain', tenant.code);
    void load(tenant.id);
  }, [form, load, open, tenant]);

  const tenantId = tenant?.id;

  const retryStep = useCallback(
    async (stepCode: string) => {
      if (!tenantId) return;
      setRetryingStep(stepCode);
      try {
        await platformTenantApi.retryStep(tenantId, stepCode);
        message.success('步骤已重试');
        await load(tenantId);
        onChanged();
      } catch (error) {
        message.error(error instanceof Error ? error.message : '重试开通步骤失败');
      } finally {
        setRetryingStep(undefined);
      }
    },
    [load, message, onChanged, tenantId],
  );

  if (!tenant) return null;

  const statusMeta = tenantStatusMeta(tenant.status);
  const entryUrl = buildTenantEntryUrl(tenant.code);

  const addDomain = async (values: DomainFormValues) => {
    setAdding(true);
    try {
      await tenantApi.addDomain(tenant.id, values);
      message.success('域名已添加');
      form.resetFields();
      form.setFieldValue('domain', tenant.code);
      await load(tenant.id);
      onChanged();
    } catch (error) {
      message.error(error instanceof Error ? error.message : '添加域名失败');
    } finally {
      setAdding(false);
    }
  };

  const domainColumns: ColumnsType<TenantDomain> = [
    { title: '域名', dataIndex: 'domain' },
    {
      title: '主域名',
      dataIndex: 'primaryDomain',
      width: 90,
      render: (value?: number) => (value === 1 ? <Tag color="blue">主域名</Tag> : '-'),
    },
    {
      title: '状态',
      dataIndex: 'status',
      width: 100,
      render: (value: string) => {
        const meta = domainStatusMeta(value);
        return <Tag color={meta.color}>{meta.label}</Tag>;
      },
    },
    {
      title: '验证时间',
      dataIndex: 'verifiedAt',
      width: 160,
      render: (value?: string) => (value ? dayjs(value).format('YYYY-MM-DD HH:mm') : '-'),
    },
  ];

  const invitationColumns: ColumnsType<TenantInvitation> = [
    {
      title: '受邀人',
      render: (_, invitation) => invitation.email || invitation.phone || '-',
    },
    {
      title: '状态',
      dataIndex: 'status',
      width: 100,
      render: (value: string) => {
        const meta = invitationStatusMeta(value);
        return <Tag color={meta.color}>{meta.label}</Tag>;
      },
    },
    {
      title: '过期时间',
      dataIndex: 'expiresAt',
      width: 160,
      render: (value?: string) => (value ? dayjs(value).format('YYYY-MM-DD HH:mm') : '-'),
    },
    {
      title: '接受时间',
      dataIndex: 'acceptedAt',
      width: 160,
      render: (value?: string) => (value ? dayjs(value).format('YYYY-MM-DD HH:mm') : '-'),
    },
  ];

  const provisionColumns: ColumnsType<TenantProvisionStep> = [
    { title: '步骤', dataIndex: 'stepCode', width: 180 },
    {
      title: '状态',
      dataIndex: 'status',
      width: 110,
      render: (value: TenantProvisionStep['status']) => {
        const color = value === 'SUCCESS' ? 'green' : value === 'FAILED' ? 'red' : value === 'RUNNING' ? 'blue' : 'default';
        return <Tag color={color}>{value}</Tag>;
      },
    },
    { title: '尝试次数', dataIndex: 'attempt', width: 100, render: (value?: number) => value ?? '-' },
    {
      title: '错误',
      dataIndex: 'errorMessage',
      ellipsis: true,
      render: (value: string | undefined, row) => value || row.errorCode || '-',
    },
    { title: '完成时间', dataIndex: 'finishTime', width: 170, render: (value?: string) => (value ? dayjs(value).format('YYYY-MM-DD HH:mm') : '-') },
    {
      title: '操作',
      width: 90,
      render: (_, row) => (
        <Button
          type="link"
          size="small"
          loading={retryingStep === row.stepCode}
          disabled={row.status === 'RUNNING'}
          onClick={() => void retryStep(row.stepCode)}
        >
          重试
        </Button>
      ),
    },
  ];

  const overrideColumns: ColumnsType<ConfigOverrideItem> = [
    {
      title: '类型',
      dataIndex: 'kind',
      width: 150,
      render: (value: string) => {
        const label = value === 'DICT_TYPE' ? '平台字典类型'
          : value === 'DICT_ITEM' ? '平台字典项'
            : value === 'PARAM_OVERRIDE' ? '平台参数'
              : value === 'PARAM_TENANT' ? '租户自建参数'
                : value === 'JOB_PARAM' ? '任务参数' : value;
        return <Tag>{label}</Tag>;
      },
    },
    { title: '编码', dataIndex: 'code', width: 260 },
    { title: '名称', dataIndex: 'name', render: (value?: string) => value || '-' },
  ];

  return (
    <Drawer width={760} open={open} onClose={onClose} title={`企业详情 · ${tenant.name}`} destroyOnHidden>
      <Flex vertical gap={16}>
        <Descriptions bordered column={2} size="small">
          <Descriptions.Item label="企业名称">{tenant.name}</Descriptions.Item>
          <Descriptions.Item label="企业代码">{tenant.code}</Descriptions.Item>
          <Descriptions.Item label="状态">
            <Tag color={statusMeta.color}>{statusMeta.label}</Tag>
          </Descriptions.Item>
          <Descriptions.Item label="联系邮箱">{tenant.contactEmail || '-'}</Descriptions.Item>
          <Descriptions.Item label="开通状态">
            {tenant.provisionStatus ? (
              <Tag color={tenant.provisionStatus === 'ACTIVE' ? 'green' : tenant.provisionStatus === 'FAILED' ? 'red' : 'blue'}>
                {tenant.provisionStatus}
              </Tag>
            ) : '-'}
          </Descriptions.Item>
          <Descriptions.Item label="开户模板">
            {tenant.templateCode ? `${tenant.templateCode}@${tenant.templateVersion ?? '-'}` : '-'}
          </Descriptions.Item>
          <Descriptions.Item label="存储配额">
            {tenant.storageLimitBytes && tenant.storageLimitBytes > 0
              ? `${(tenant.storageLimitBytes / (1024 * 1024 * 1024)).toFixed(1)} GB`
              : '不限制'}
          </Descriptions.Item>
          <Descriptions.Item label="企业简称">{tenant.shortName || '-'}</Descriptions.Item>
          <Descriptions.Item label="联系电话">{tenant.contactPhone || '-'}</Descriptions.Item>
          <Descriptions.Item label="官网地址">
            {tenant.website ? (
              <Typography.Link href={tenant.website} target="_blank" rel="noreferrer">{tenant.website}</Typography.Link>
            ) : '-'}
          </Descriptions.Item>
          <Descriptions.Item label="所属行业">{tenant.industry || '-'}</Descriptions.Item>
          <Descriptions.Item label="默认语言">{tenant.locale || '-'}</Descriptions.Item>
          <Descriptions.Item label="默认时区">{tenant.timezone || '-'}</Descriptions.Item>
          <Descriptions.Item label="联系地址" span={2}>{tenant.address || '-'}</Descriptions.Item>
          <Descriptions.Item label="企业简介" span={2}>{tenant.description || '-'}</Descriptions.Item>
          <Descriptions.Item label="登录页标题">{tenant.branding?.loginTitle || '-'}</Descriptions.Item>
          <Descriptions.Item label="主题色">
            {tenant.branding?.themeColor ? <Tag color={tenant.branding.themeColor}>{tenant.branding.themeColor}</Tag> : '-'}
          </Descriptions.Item>
          <Descriptions.Item label="企业入口" span={2}>
            {entryUrl ? (
              <Typography.Link href={entryUrl} target="_blank" rel="noreferrer">{entryUrl}</Typography.Link>
            ) : (
              <Typography.Text type="secondary">未配置入口地址模板，企业代码：{tenant.code}</Typography.Text>
            )}
          </Descriptions.Item>
          <Descriptions.Item label="创建时间">
            {tenant.createTime ? dayjs(tenant.createTime).format('YYYY-MM-DD HH:mm') : '-'}
          </Descriptions.Item>
          <Descriptions.Item label="更新时间">
            {tenant.updateTime ? dayjs(tenant.updateTime).format('YYYY-MM-DD HH:mm') : '-'}
          </Descriptions.Item>
          <Descriptions.Item label="企业 ID" span={2}>
            <Typography.Text copyable code>{tenant.id}</Typography.Text>
          </Descriptions.Item>
        </Descriptions>

        <Divider titlePlacement="start" style={{ margin: '4px 0' }}>域名</Divider>
        <Alert
          type="info"
          showIcon
          title="域名由控制平面统一配置"
          description="添加后请确认 DNS 已解析到本服务；租户成员无法自行修改域名。只填单个标签时，后端会按已配置的基础域自动补全。"
        />
        <Table
          rowKey="id"
          size="small"
          loading={loading}
          columns={domainColumns}
          dataSource={domains}
          pagination={false}
          locale={{ emptyText: '暂无域名记录' }}
        />
        {tenant.status === 'DELETED' ? null : (
          <Form form={form} layout="inline" onFinish={addDomain}>
            <Form.Item
              name="domain"
              rules={[{ required: true, message: '请输入域名' }]}
              style={{ flex: 1 }}
            >
              <Input placeholder="例如 acme 或 acme.app.example.com" />
            </Form.Item>
            <Form.Item name="primary" valuePropName="checked">
              <Checkbox>设为主域名</Checkbox>
            </Form.Item>
            <Button type="primary" htmlType="submit" loading={adding}>添加域名</Button>
          </Form>
        )}

        <Divider titlePlacement="start" style={{ margin: '4px 0' }}>开通步骤</Divider>
        <Typography.Text type="secondary">
          由 12 步步骤表推进；失败步骤可原地重试，全部 SUCCESS 后 provision_status 才会变成 ACTIVE。
        </Typography.Text>
        <Table
          rowKey="stepCode"
          size="small"
          columns={provisionColumns}
          dataSource={provisionSteps}
          pagination={false}
          locale={{ emptyText: '暂无开通步骤记录（历史租户或未走开户流程）' }}
        />

        <Divider titlePlacement="start" style={{ margin: '4px 0' }}>配置覆盖</Divider>
        <Typography.Text type="secondary">
          只列该企业覆盖或自建的配置；未列出的项表示继承平台默认值。
        </Typography.Text>
        <Table
          rowKey={(row) => `${row.kind}:${row.code}`}
          size="small"
          columns={overrideColumns}
          dataSource={overrides}
          pagination={false}
          locale={{ emptyText: '暂无覆盖配置，全部继承平台默认' }}
        />

        <Divider titlePlacement="start" style={{ margin: '4px 0' }}>邀请记录</Divider>
        <Table
          rowKey="id"
          size="small"
          loading={loading}
          columns={invitationColumns}
          dataSource={invitations}
          pagination={false}
          locale={{ emptyText: '暂无邀请记录' }}
        />
      </Flex>
    </Drawer>
  );
}
