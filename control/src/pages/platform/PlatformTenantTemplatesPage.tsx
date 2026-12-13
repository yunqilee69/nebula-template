import { App, Button, Card, Form, Input, InputNumber, Modal, Space, Table, Tag, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { useCallback, useEffect, useState } from 'react';
import { platformTenantTemplateApi, type PlatformTenantTemplate } from '@/api/platform';

export function PlatformTenantTemplatesPage() {
  const { message, modal } = App.useApp();
  const [rows, setRows] = useState<PlatformTenantTemplate[]>([]);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);
  const [form] = Form.useForm();

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setRows(await platformTenantTemplateApi.list());
    } catch (error) {
      message.error(error instanceof Error ? error.message : '加载开户模板失败');
    } finally {
      setLoading(false);
    }
  }, [message]);

  useEffect(() => { void load(); }, [load]);

  const columns: ColumnsType<PlatformTenantTemplate> = [
    { title: '编码', dataIndex: 'code' },
    { title: '名称', dataIndex: 'name' },
    { title: '版本', dataIndex: 'version' },
    { title: '状态', dataIndex: 'status', render: (v) => <Tag color={v === 'PUBLISHED' ? 'green' : v === 'DRAFT' ? 'blue' : undefined}>{v}</Tag> },
    {
      title: '操作',
      render: (_, row) => (
        <Space>
          {row.status === 'DRAFT' && (
            <Button size="small" onClick={async () => { await platformTenantTemplateApi.publish(row.code, row.version); await load(); }}>发布</Button>
          )}
          <Button size="small" onClick={() => modal.confirm({
            title: `预演升级到 ${row.code}@${row.version}`,
            content: '只做加法：新增菜单/按钮/API 并自动授权 ADMIN，不删除、不覆盖租户已有行。',
            onOk: async () => {
              const result = await platformTenantTemplateApi.apply(row.code, row.version, true);
              modal.info({
                title: '预演结果',
                content: <Typography.Paragraph style={{ whiteSpace: 'pre-wrap' }}>{JSON.stringify(result, null, 2)}</Typography.Paragraph>,
              });
            },
          })}>升级预演</Button>
          <Button size="small" danger onClick={() => modal.confirm({
            title: '执行模板升级',
            content: '将影响所有版本落后的租户，执行后不可回滚。',
            okButtonProps: { danger: true },
            onOk: async () => {
              const result = await platformTenantTemplateApi.apply(row.code, row.version, false);
              message.success(`升级完成：${JSON.stringify(result)}`);
              await load();
            },
          })}>执行升级</Button>
        </Space>
      ),
    },
  ];

  return (
    <Card title="开户模板" extra={<Button type="primary" onClick={() => { form.resetFields(); setOpen(true); }}>新建草稿</Button>}>
      <Table rowKey="id" size="small" loading={loading} dataSource={rows} columns={columns} pagination={false} />
      <Modal
        title="新建草稿模板"
        open={open}
        onCancel={() => setOpen(false)}
        onOk={async () => {
          const values = await form.validateFields();
          await platformTenantTemplateApi.create({
            ...values,
            content: { roles: [{ code: 'ADMIN', name: '管理员', builtin: true }] },
          });
          setOpen(false);
          await load();
        }}
      >
        <Form form={form} layout="vertical">
          <Form.Item name="code" label="编码" initialValue="default"><Input disabled /></Form.Item>
          <Form.Item name="name" label="名称" rules={[{ required: true }]}><Input /></Form.Item>
          <Form.Item name="version" label="版本" rules={[{ required: true }]} initialValue={2}><InputNumber min={1} style={{ width: '100%' }} /></Form.Item>
          <Form.Item name="remark" label="备注"><Input /></Form.Item>
        </Form>
      </Modal>
    </Card>
  );
}
