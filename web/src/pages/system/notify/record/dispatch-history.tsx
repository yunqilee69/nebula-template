import { EyeOutlined, ReloadOutlined } from '@ant-design/icons';
import { Button, Card, Descriptions, Drawer, Empty, Space, Table, Tag, Typography } from 'antd';
import { useCallback, useEffect, useState } from 'react';
import { Access } from '@/components/access';
import type { NebulaPageReq } from '@/components/nebula-pro-table/params';
import { useNotice } from '@/hooks/use-notice';
import type { NotifyService } from '@/services/notify';
import type { NotifyDispatchDto, NotifyRecordResp } from '@/types/notify';

export type NotifyDispatchHistoryProps = {
  readonly service: {
    readonly pageNotifyDispatches: NonNullable<NotifyService['pageNotifyDispatches']>;
    readonly getNotifyDispatch: NonNullable<NotifyService['getNotifyDispatch']>;
    readonly pageNotifyDispatchRecords: NonNullable<NotifyService['pageNotifyDispatchRecords']>;
  };
};

const PAGE_SIZE = 10;

export function NotifyDispatchHistory({ service }: NotifyDispatchHistoryProps) {
  const notice = useNotice();
  const [dispatches, setDispatches] = useState<readonly NotifyDispatchDto[]>([]);
  const [total, setTotal] = useState(0);
  const [pageNum, setPageNum] = useState(1);
  const [loading, setLoading] = useState(false);
  const [selected, setSelected] = useState<NotifyDispatchDto>();
  const [detail, setDetail] = useState<NotifyDispatchDto>();
  const [records, setRecords] = useState<readonly NotifyRecordResp[]>([]);
  const [recordTotal, setRecordTotal] = useState(0);
  const [recordPage, setRecordPage] = useState(1);
  const [recordLoading, setRecordLoading] = useState(false);

  const loadDispatches = useCallback(async () => {
    setLoading(true);
    try {
      const page = await service.pageNotifyDispatches({ pageNum, pageSize: PAGE_SIZE });
      setDispatches(page.data);
      setTotal(page.total);
    } catch (error: unknown) {
      if (!(error instanceof Error)) throw error;
      notice.error('投递历史加载失败');
    } finally { setLoading(false); }
  }, [notice, pageNum, service]);
  useEffect(() => { void loadDispatches(); }, [loadDispatches]);

  const loadRecords = useCallback(async (dispatch: NotifyDispatchDto, page: number) => {
    setRecordLoading(true);
    try {
      const [nextDetail, nextRecords] = await Promise.all([
        service.getNotifyDispatch(dispatch.id),
        service.pageNotifyDispatchRecords(dispatch.id, { pageNum: page, pageSize: PAGE_SIZE } satisfies NebulaPageReq),
      ]);
      setDetail(nextDetail);
      setRecords(nextRecords.data);
      setRecordTotal(nextRecords.total);
      setRecordPage(page);
    } catch (error: unknown) {
      if (!(error instanceof Error)) throw error;
      notice.error('投递明细加载失败');
    } finally { setRecordLoading(false); }
  }, [notice, service]);

  const open = (dispatch: NotifyDispatchDto) => {
    setSelected(dispatch);
    void loadRecords(dispatch, 1);
  };

  return (
    <Card title="投递批次历史" extra={<Button icon={<ReloadOutlined />} onClick={() => void loadDispatches()}>刷新</Button>}>
      <Table<NotifyDispatchDto> rowKey="id" loading={loading} dataSource={[...dispatches]} pagination={{ current: pageNum, pageSize: PAGE_SIZE, total,
        onChange: setPageNum, showTotal: (count) => `共 ${count} 个批次` }} columns={[
        { title: '模板编码', dataIndex: 'templateCode', render: (value: string) => <Typography.Text code>{value}</Typography.Text> },
        { title: '投递结果', key: 'result', render: (_, item) => <Space wrap>
          <Tag color="success">成功 {item.successCount}</Tag><Tag color="error">失败 {item.failedCount}</Tag><Tag>抑制 {item.suppressedCount}</Tag>
        </Space> },
        { title: '总记录', dataIndex: 'recordCount', width: 100 },
        { title: '创建时间', dataIndex: 'createTime', width: 190 },
        { title: '操作', key: 'action', width: 100, render: (_, item) => <Access permission="NOTIFY_RECORD_VIEW" fallback={null}>
          <Button type="link" icon={<EyeOutlined />} onClick={() => open(item)}>明细</Button>
        </Access> },
      ]} locale={{ emptyText: <Empty description="暂无投递批次；未关联批次的历史记录仍可在下方历史记录中查看。" /> }} />
      <Drawer title="投递批次明细" open={Boolean(selected)} width="min(1100px, 92vw)" onClose={() => setSelected(undefined)}>
        {detail ? <Descriptions bordered size="small" column={{ xs: 1, sm: 2 }} items={[
          { key: 'id', label: '批次 ID', children: detail.id },
          { key: 'template', label: '模板编码', children: detail.templateCode },
          { key: 'total', label: '总记录', children: detail.recordCount },
          { key: 'success', label: '成功', children: detail.successCount },
          { key: 'failed', label: '失败', children: detail.failedCount },
          { key: 'suppressed', label: '抑制', children: detail.suppressedCount },
          { key: 'time', label: '创建时间', children: detail.createTime },
        ]} /> : null}
        <Table<NotifyRecordResp> className="mt-4" rowKey="id" loading={recordLoading} dataSource={[...records]} pagination={{ current: recordPage,
          pageSize: PAGE_SIZE, total: recordTotal, onChange: (page) => { if (selected) void loadRecords(selected, page); } }} columns={[
          { title: '渠道', dataIndex: 'channelType', width: 130 },
          { title: '接收人', dataIndex: 'receiver', ellipsis: true },
          { title: '状态', dataIndex: 'sendStatus', width: 110, render: (status: string) => <Tag color={status === 'SUCCESS' ? 'success' : 'error'}>{status}</Tag> },
          { title: '原因', dataIndex: 'failReason', ellipsis: true },
          { title: '发送时间', dataIndex: 'sendTime', width: 180 },
        ]} />
      </Drawer>
      <Typography.Paragraph type="secondary" className="mt-3 mb-0">下面保留原始平铺记录查询，包含尚未关联投递批次的历史记录。</Typography.Paragraph>
    </Card>
  );
}
