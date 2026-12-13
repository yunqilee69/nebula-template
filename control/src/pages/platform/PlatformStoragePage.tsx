import { App, Button, Card, Form, Input, InputNumber, Space, Table } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { useState } from 'react';
import { platformStorageApi } from '@/api/platform';

export function PlatformStoragePage() {
  const { message } = App.useApp();
  const [tenantId, setTenantId] = useState('');
  const [quota, setQuota] = useState<{ limitBytes: number; usedBytes: number; reservedBytes: number } | null>(null);
  const [loading, setLoading] = useState(false);
  const [limit, setLimit] = useState(0);
  const [form] = Form.useForm();

  const load = async () => {
    if (!tenantId.trim()) {
      message.warning('请输入租户 ID');
      return;
    }
    setLoading(true);
    try {
      const result = await platformStorageApi.getQuota(tenantId.trim());
      setQuota(result);
      setLimit(result.limitBytes);
    } catch (error) {
      message.error(error instanceof Error ? error.message : '查询配额失败');
    } finally {
      setLoading(false);
    }
  };

  const columns: ColumnsType<{ label: string; value: string }> = [
    { title: '指标', dataIndex: 'label' },
    { title: '值', dataIndex: 'value' },
  ];

  return (
    <Card title="平台存储配额">
      <Space style={{ marginBottom: 16 }}>
        <Input placeholder="租户 ID" value={tenantId} onChange={(e) => setTenantId(e.target.value)} style={{ width: 320 }} />
        <Button onClick={load} loading={loading}>查询</Button>
      </Space>
      {quota && (
        <Space direction="vertical" style={{ width: '100%' }} size={16}>
          <Table
            rowKey="label"
            size="small"
            pagination={false}
            columns={columns}
            dataSource={[
              { label: '配额上限（字节，0=不限制）', value: String(quota.limitBytes) },
              { label: '已用（字节）', value: String(quota.usedBytes) },
              { label: '预留（字节）', value: String(quota.reservedBytes) },
            ]}
          />
          <Space>
            <Form form={form} layout="inline">
              <Form.Item label="新配额（字节）">
                <InputNumber min={0} value={limit} onChange={(v) => setLimit(v ?? 0)} style={{ width: 240 }} />
              </Form.Item>
            </Form>
            <Button type="primary" onClick={async () => {
              await platformStorageApi.updateQuota(tenantId.trim(), limit);
              message.success('配额已更新');
              await load();
            }}>保存配额</Button>
          </Space>
        </Space>
      )}
    </Card>
  );
}
