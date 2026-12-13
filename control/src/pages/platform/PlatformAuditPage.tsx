import { App, Button, Card, Descriptions, Form, Input, Modal, Space, Table, Tag, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { useCallback, useEffect, useState } from 'react';
import { platformConfigAuditApi, type PlatformAuditRecord } from '@/api/platform';

interface AuditQueryValues {
  module?: string;
  operatorName?: string;
  action?: string;
}

const STATUS_META: Record<string, { color: string; label: string }> = {
  SUCCESS: { color: 'green', label: '成功' },
  FAILURE: { color: 'red', label: '失败' },
  FAILED: { color: 'red', label: '失败' },
};

function isJson(text?: string): boolean {
  if (!text) return false;
  const trimmed = text.trim();
  return (trimmed.startsWith('{') && trimmed.endsWith('}')) || (trimmed.startsWith('[') && trimmed.endsWith(']'));
}

function pretty(text?: string): string {
  if (!text) return '-';
  if (!isJson(text)) return text;
  try {
    return JSON.stringify(JSON.parse(text), null, 2);
  } catch {
    return text;
  }
}

/**
 * 平台配置审计页。
 *
 * <p>平台配置接口写审计时落在 {@code tenant_id='0'}，数据平面的审计页受租户过滤看不到；
 * 这里走 {@code /api/platform/config-audit/**}，只对平台管理员开放。secret 类字段由后端在入
 * 审计前脱敏，页面不再做二次裁剪，避免两处脱敏规则漂移。</p>
 */
export function PlatformAuditPage() {
  const { message } = App.useApp();
  const [rows, setRows] = useState<PlatformAuditRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [pageNum, setPageNum] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [loading, setLoading] = useState(false);
  const [filters, setFilters] = useState<AuditQueryValues>({});
  const [detail, setDetail] = useState<PlatformAuditRecord>();
  const [form] = Form.useForm<AuditQueryValues>();

  const load = useCallback(
    async (page = pageNum, size = pageSize, query = filters) => {
      setLoading(true);
      try {
        const result = await platformConfigAuditApi.page({
          pageNum: page,
          pageSize: size,
          ...(query.module ? { module: query.module } : {}),
          ...(query.operatorName ? { operatorName: query.operatorName } : {}),
          ...(query.action ? { action: query.action } : {}),
        });
        setRows(result.data);
        setTotal(result.total);
        setPageNum(page);
        setPageSize(size);
      } catch (error) {
        message.error(error instanceof Error ? error.message : '加载配置审计失败');
      } finally {
        setLoading(false);
      }
    },
    [filters, message, pageNum, pageSize],
  );

  useEffect(() => {
    void load(1, pageSize, filters);
    // 只在首次进入与本页筛选变化时加载
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const columns: ColumnsType<PlatformAuditRecord> = [
    { title: '时间', dataIndex: 'createTime', width: 180, render: (value?: string) => value || '-' },
    { title: '模块', dataIndex: 'module', width: 150 },
    { title: '动作', dataIndex: 'action', width: 200 },
    {
      title: '对象',
      dataIndex: 'resourceName',
      width: 200,
      render: (value: string | undefined, row) => value || row.resourceId || row.resourceType || '-',
    },
    { title: '操作人', dataIndex: 'operatorName', width: 140, render: (value?: string) => value || '-' },
    {
      title: '结果',
      dataIndex: 'resultStatus',
      width: 100,
      render: (value?: string) => {
        const meta = value ? STATUS_META[value] : undefined;
        return <Tag color={meta?.color ?? 'default'}>{meta?.label ?? value ?? '-'}</Tag>;
      },
    },
    {
      title: '操作',
      width: 90,
      render: (_, row) => (
        <Button type="link" onClick={() => setDetail(row)}>
          详情
        </Button>
      ),
    },
  ];

  return (
    <Card
      title="配置审计"
      extra={<Button onClick={() => void load(pageNum, pageSize, filters)}>刷新</Button>}
    >
      <Form
        form={form}
        layout="inline"
        style={{ marginBottom: 16 }}
        onFinish={(values) => {
          setFilters(values);
          void load(1, pageSize, values);
        }}
      >
        <Form.Item name="module" label="模块">
          <Input allowClear placeholder="如 platform-dict" style={{ width: 180 }} />
        </Form.Item>
        <Form.Item name="action" label="动作">
          <Input allowClear placeholder="如 UPDATE_PLATFORM_PARAM" style={{ width: 220 }} />
        </Form.Item>
        <Form.Item name="operatorName" label="操作人">
          <Input allowClear placeholder="平台账号名" style={{ width: 160 }} />
        </Form.Item>
        <Form.Item>
          <Space>
            <Button type="primary" htmlType="submit">
              查询
            </Button>
            <Button
              onClick={() => {
                form.resetFields();
                setFilters({});
                void load(1, pageSize, {});
              }}
            >
              重置
            </Button>
          </Space>
        </Form.Item>
      </Form>

      <Table
        rowKey="id"
        size="small"
        loading={loading}
        columns={columns}
        dataSource={rows}
        pagination={{
          current: pageNum,
          pageSize,
          total,
          showSizeChanger: true,
          onChange: (page, size) => void load(page, size, filters),
        }}
      />

      <Modal
        open={Boolean(detail)}
        title="审计详情"
        width={760}
        footer={null}
        onCancel={() => setDetail(undefined)}
      >
        {detail ? (
          <Space direction="vertical" size="middle" style={{ width: '100%' }}>
            <Descriptions size="small" column={2} bordered>
              <Descriptions.Item label="时间">{detail.createTime || '-'}</Descriptions.Item>
              <Descriptions.Item label="模块">{detail.module || '-'}</Descriptions.Item>
              <Descriptions.Item label="动作">{detail.action || '-'}</Descriptions.Item>
              <Descriptions.Item label="操作人">{detail.operatorName || '-'}</Descriptions.Item>
              <Descriptions.Item label="对象">
                {detail.resourceName || detail.resourceId || '-'}
              </Descriptions.Item>
              <Descriptions.Item label="目标租户">{detail.targetTenantId || '-'}</Descriptions.Item>
              <Descriptions.Item label="结果">{detail.resultStatus || '-'}</Descriptions.Item>
              <Descriptions.Item label="来源 IP">{detail.requestIp || '-'}</Descriptions.Item>
            </Descriptions>
            <div>
              <Typography.Text strong>请求参数</Typography.Text>
              <pre style={{ whiteSpace: 'pre-wrap', margin: 0 }}>{pretty(detail.requestParams)}</pre>
            </div>
            <div>
              <Typography.Text strong>响应数据</Typography.Text>
              <pre style={{ whiteSpace: 'pre-wrap', margin: 0 }}>{pretty(detail.responseData)}</pre>
            </div>
          </Space>
        ) : null}
      </Modal>
    </Card>
  );
}
