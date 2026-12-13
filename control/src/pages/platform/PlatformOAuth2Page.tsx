import { App, Button, Card, Form, Input, Modal, Switch, Table, Tag } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { useCallback, useEffect, useState } from 'react';
import { platformOAuth2Api, type PlatformProvider } from '@/api/platform';

export function PlatformOAuth2Page() {
  const { message } = App.useApp();
  const [rows, setRows] = useState<PlatformProvider[]>([]);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<PlatformProvider | null>(null);
  const [form] = Form.useForm();

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setRows(await platformOAuth2Api.list());
    } catch (error) {
      message.error(error instanceof Error ? error.message : '加载登录方式失败');
    } finally {
      setLoading(false);
    }
  }, [message]);

  useEffect(() => { void load(); }, [load]);

  const columns: ColumnsType<PlatformProvider> = [
    { title: 'Provider', dataIndex: 'providerId' },
    { title: '渠道', dataIndex: 'channel' },
    { title: '启用', dataIndex: 'enabled', render: (v) => (v ? <Tag color="green">启用</Tag> : <Tag>停用</Tag>) },
    { title: 'Client ID', dataIndex: 'clientId' },
    { title: 'Secret', dataIndex: 'clientSecretConfigured', render: (v) => (v ? <Tag color="orange">已配置</Tag> : '未配置') },
    {
      title: '操作',
      render: (_, row) => (
        <Button size="small" onClick={() => {
          setEditing(row);
          form.setFieldsValue({ ...row, clientSecret: undefined });
          setOpen(true);
        }}>编辑</Button>
      ),
    },
  ];

  return (
    <Card title="平台默认登录方式" extra={<Button type="primary" onClick={() => { setEditing(null); form.resetFields(); setOpen(true); }}>新增配置</Button>}>
      <Table rowKey={(row) => `${row.providerId}:${row.channel}`} size="small" loading={loading} dataSource={rows} columns={columns} pagination={false} />
      <Modal
        title={editing ? '编辑平台 provider' : '新增平台 provider'}
        open={open}
        width={640}
        onCancel={() => setOpen(false)}
        onOk={async () => {
          const values = await form.validateFields();
          if (editing) await platformOAuth2Api.update(editing.providerId, editing.channel, values);
          else await platformOAuth2Api.save(values);
          setOpen(false);
          await load();
        }}
      >
        <Form form={form} layout="vertical">
          <Form.Item name="providerId" label="Provider" rules={[{ required: true }]}>
            <Input disabled={!!editing} placeholder="github / wechat" />
          </Form.Item>
          <Form.Item name="channel" label="渠道" rules={[{ required: true }]}>
            <Input disabled={!!editing} placeholder="WEB / MINI" />
          </Form.Item>
          <Form.Item name="clientId" label="Client ID"><Input /></Form.Item>
          <Form.Item name="clientSecret" label="Client Secret（只写不读）"><Input.Password autoComplete="new-password" /></Form.Item>
          <Form.Item name="redirectUri" label="回调地址"><Input /></Form.Item>
          <Form.Item name="enabled" label="启用" valuePropName="checked"><Switch /></Form.Item>
        </Form>
      </Modal>
    </Card>
  );
}
