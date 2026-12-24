import { DeleteOutlined, EditOutlined, EyeOutlined, ReloadOutlined } from '@ant-design/icons';
import { Button, Popconfirm, Tag } from 'antd';
import { Access } from '@/components/access';
import { DictSelect } from '@/components/dict-select';
import type { NebulaProColumns } from '@/components/nebula-pro-table';
import type { NotifyTemplateResp } from '@/types/notify';
import { resolveNotifyCategoryLabel } from '../notify-category-options';
import type { NotifyCategoryOption } from '../notify-category-options';
import { NOTIFY_CHANNEL_TYPE } from './template-page-helpers';

interface TemplateColumnActions {
  readonly openDetail: (record: NotifyTemplateResp) => void;
  readonly openEditForm: (record: NotifyTemplateResp) => void;
  readonly removeTemplate: (record: NotifyTemplateResp) => void;
  readonly resetTemplate: (record: NotifyTemplateResp) => void;
  readonly categoryOptions: readonly NotifyCategoryOption[];
}

function sourceTag(source: NotifyTemplateResp['source']) {
  if (source === 'PLATFORM') return <Tag color="geekblue">平台内置</Tag>;
  if (source === 'OVERRIDDEN') return <Tag color="blue">已覆盖</Tag>;
  if (source === 'TENANT') return <Tag>租户自建</Tag>;
  return '-';
}

export function createTemplateColumns({ openDetail, openEditForm, removeTemplate, resetTemplate, categoryOptions }: TemplateColumnActions): NebulaProColumns<NotifyTemplateResp>[] {
  return [
    { title: '模板编码', dataIndex: 'templateCode', fixed: 'left', width: 160, sorter: true },
    { title: '模板名称', dataIndex: 'templateName', width: 180, sorter: true, responsive: ['sm'] },
    { title: '来源', dataIndex: 'source', width: 110, search: false, render: (_, record) => sourceTag(record.source) },
    { title: '通知类别', dataIndex: 'categoryCode', width: 130, search: false, render: (_, record) => resolveNotifyCategoryLabel(record.categoryCode, categoryOptions) },
    { title: '通知渠道', dataIndex: 'channelType', hideInTable: true, formItemRender: () => <DictSelect dictCode={NOTIFY_CHANNEL_TYPE} placeholder="请选择通知渠道" showDisabled={false} /> },
    { title: '备注', dataIndex: 'remark', width: 220, search: false, responsive: ['lg'] },
    { title: '创建时间', dataIndex: 'createTime', width: 170, valueType: 'dateTime', search: false, sorter: true, responsive: ['xl'] },
    {
      title: '操作', key: 'actions', fixed: 'right', width: 240, valueType: 'option', search: false,
      render: (_, record) => {
        const canEdit = record.editable !== false;
        const canDelete = record.deletable !== false && !record.resetable;
        return [
          <Button key="detail" type="link" icon={<EyeOutlined />} aria-label="查看" onClick={() => openDetail(record)}><span className="hidden sm:inline">查看</span></Button>,
          canEdit ? (
            <Access key="edit" permission="NOTIFY_TEMPLATE_MANAGE" fallback={null}>
              <Button type="link" icon={<EditOutlined />} aria-label="编辑" onClick={() => openEditForm(record)}><span className="hidden sm:inline">编辑</span></Button>
            </Access>
          ) : null,
          record.resetable && record.overrideId ? (
            <Access key="reset" permission="NOTIFY_TEMPLATE_MANAGE" fallback={null}>
              <Popconfirm title="确定恢复平台默认模板吗？" okText="恢复默认" cancelText="取消" onConfirm={() => resetTemplate(record)}>
                <Button type="link" icon={<ReloadOutlined />} aria-label="恢复默认"><span className="hidden sm:inline">恢复默认</span></Button>
              </Popconfirm>
            </Access>
          ) : null,
          canDelete ? (
            <Access key="delete" permission="NOTIFY_TEMPLATE_MANAGE" fallback={null}>
              <Popconfirm title="确定删除该通知模板吗？" okText="删除" cancelText="取消" onConfirm={() => removeTemplate(record)}><Button type="link" danger icon={<DeleteOutlined />} aria-label="删除"><span className="hidden sm:inline">删除</span></Button></Popconfirm>
            </Access>
          ) : null,
        ];
      },
    },
  ];
}
