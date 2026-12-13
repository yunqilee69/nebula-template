import { App, Button, Card, Form, Input, InputNumber, Modal, Space, Switch, Table, Tag, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { useCallback, useEffect, useState } from 'react';
import { platformSchedulerApi, type PlatformJob } from '@/api/platform';

export function PlatformSchedulerPage() {
  const { message, modal } = App.useApp();
  const [rows, setRows] = useState<PlatformJob[]>([]);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<PlatformJob | null>(null);
  const [fanout, setFanout] = useState({ concurrency: 4, batchSize: 50 });
  const [form] = Form.useForm();

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [jobs, config] = await Promise.all([
        platformSchedulerApi.listJobs(),
        platformSchedulerApi.getFanoutConfig(),
      ]);
      setRows(jobs);
      setFanout(config);
    } catch (error) {
      message.error(error instanceof Error ? error.message : '加载平台任务失败');
    } finally {
      setLoading(false);
    }
  }, [message]);

  useEffect(() => { void load(); }, [load]);

  const columns: ColumnsType<PlatformJob> = [
    { title: '任务编码', dataIndex: 'jobCode' },
    { title: '名称', dataIndex: 'jobName' },
    { title: 'Cron', dataIndex: 'cronExpr', render: (v) => <Typography.Text code>{v || '-'}</Typography.Text> },
    { title: '状态', dataIndex: 'enabled', render: (v) => (v ? <Tag color="green">启用</Tag> : <Tag>停用</Tag>) },
    { title: '执行器', dataIndex: 'executionTarget' },
    {
      title: '操作',
      render: (_, row) => (
        <Space>
          <Button size="small" onClick={() => { setEditing(row); form.setFieldsValue(row); setOpen(true); }}>编辑</Button>
          <Button size="small" onClick={async () => {
            if (row.enabled) await platformSchedulerApi.disable(row.jobCode);
            else await platformSchedulerApi.enable(row.jobCode);
            await load();
          }}>{row.enabled ? '停用' : '启用'}</Button>
          <Button size="small" onClick={() => modal.confirm({
            title: `向全部 ACTIVE 租户分发 ${row.jobCode}`,
            content: '每个租户各执行一次，单租户失败不影响其他租户。',
            onOk: async () => {
              const result = await platformSchedulerApi.fanout(row.jobCode);
              message.success(`分发完成：成功 ${result.succeeded}，跳过 ${result.skipped}，失败 ${(result.failures as unknown[])?.length ?? 0}`);
            },
          })}>立即分发</Button>
        </Space>
      ),
    },
  ];

  return (
    <Space direction="vertical" style={{ width: '100%' }} size={16}>
      <Card title="平台定时任务" extra={<Space>
        <InputNumber min={1} max={8} value={fanout.concurrency} onChange={(v) => setFanout({ ...fanout, concurrency: v ?? 4 })} addonBefore="并发" />
        <InputNumber min={1} max={500} value={fanout.batchSize} onChange={(v) => setFanout({ ...fanout, batchSize: v ?? 50 })} addonBefore="批次" />
        <Button onClick={async () => { await platformSchedulerApi.updateFanoutConfig(fanout); message.success('已保存'); }}>保存 fanout 配置</Button>
      </Space>}>
        <Table rowKey="jobCode" size="small" loading={loading} dataSource={rows} columns={columns} pagination={{ pageSize: 20 }} />
      </Card>
      <Modal
        title="编辑平台任务"
        open={open}
        width={640}
        onCancel={() => setOpen(false)}
        onOk={async () => {
          if (!editing) return;
          const values = await form.validateFields();
          await platformSchedulerApi.updateJob(editing.jobCode, values);
          setOpen(false);
          await load();
        }}
      >
        <Form form={form} layout="vertical">
          <Form.Item name="jobName" label="名称"><Input /></Form.Item>
          <Form.Item name="cronExpr" label="Cron"><Input placeholder="0 0/5 * * * ?" /></Form.Item>
          <Form.Item name="defaultParamJson" label="默认参数 JSON"><Input.TextArea rows={4} /></Form.Item>
          <Form.Item name="timeoutMs" label="超时（毫秒）"><InputNumber style={{ width: '100%' }} /></Form.Item>
          <Form.Item name="paramOverrideEnabled" label="允许租户覆盖参数" valuePropName="checked"><Switch /></Form.Item>
          <Form.Item name="manualTriggerEnabled" label="允许手动触发" valuePropName="checked"><Switch /></Form.Item>
        </Form>
      </Modal>
    </Space>
  );
}
