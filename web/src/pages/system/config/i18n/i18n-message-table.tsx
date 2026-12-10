import { DeleteOutlined, EditOutlined } from '@ant-design/icons';
import { Button, Popconfirm, Tag, Typography } from 'antd';
import { forwardRef, useCallback, useImperativeHandle, useMemo, useRef } from 'react';
import { Access } from '@/components/access';
import { NebulaProTable } from '@/components/nebula-pro-table';
import type { NebulaPageReq, NebulaProColumns, NebulaProTableAction } from '@/components/nebula-pro-table';
import { useNebulaI18n } from '@/hooks/use-nebula-i18n';
import { useNotice } from '@/hooks/use-notice';
import type { I18nService } from '@/api/i18n';
import type { I18nMessage, I18nScope } from '@/types/i18n';
import type { I18nSelectOption } from './i18n-page-helpers';
import { getMessageModuleLabel, resolveBaselineText } from './i18n-page-helpers';

const I18N_MESSAGE_EDIT_PERMISSION = 'BUTTON:I18N_MESSAGE_EDIT:Allow';

interface I18nMessageQuery {
  locale?: string;
  moduleCode?: string;
  /**
   * 不能直接叫 `keyword`：NebulaProTable 的参数归一化会把顶层 `keyword` 当 ProTable 内置搜索词丢弃，
   * 这里用独立字段承接，再映射成后端 `keyword`。
   */
  searchKeyword?: string;
}

export interface I18nMessageTableHandle {
  reload: () => Promise<void>;
}

interface I18nMessageTableProps {
  scope: I18nScope;
  service: I18nService;
  localeOptions: readonly I18nSelectOption[];
  moduleOptions: readonly I18nSelectOption[];
  backendBaselines: ReadonlyMap<string, string>;
  onEdit: (message: I18nMessage) => void;
  onDelete: (message: I18nMessage) => Promise<void>;
}

function formatDateTime(value: string | undefined) {
  if (!value) return '-';
  return value.replace('T', ' ');
}

export const I18nMessageTable = forwardRef<I18nMessageTableHandle, I18nMessageTableProps>(
  function I18nMessageTable(
    { scope, service, localeOptions, moduleOptions, backendBaselines, onEdit, onDelete },
    ref,
  ) {
    const actionRef = useRef<NebulaProTableAction | undefined>(undefined);
    const { t } = useNebulaI18n();
    const notice = useNotice();

    useImperativeHandle(ref, () => ({
      reload: () => actionRef.current?.reload() ?? Promise.resolve(),
    }));

    const localeValueEnum = useMemo(
      () => Object.fromEntries(localeOptions.map((option) => [option.value, { text: option.label }])),
      [localeOptions],
    );

    const moduleValueEnum = useMemo(
      () => Object.fromEntries(moduleOptions.map((option) => [option.value, { text: option.label }])),
      [moduleOptions],
    );

    const requestMessages = useCallback(
      async (params: I18nMessageQuery & NebulaPageReq) => {
        const keyword = params.searchKeyword?.trim();
        const page = await service.pageMessages({
          scope,
          pageNum: params.pageNum,
          pageSize: params.pageSize,
          ...(params.locale ? { locale: params.locale } : {}),
          ...(params.moduleCode ? { moduleCode: params.moduleCode } : {}),
          ...(keyword ? { keyword } : {}),
          ...(params.orderName ? { orderName: params.orderName } : {}),
          ...(params.orderType ? { orderType: params.orderType } : {}),
        });
        return { data: page.data, total: page.total };
      },
      [scope, service],
    );

    const removeMessage = useCallback(
      async (message: I18nMessage) => {
        try {
          await onDelete(message);
          notice.success(t('system.config.i18n.feedback.deleteSuccess'));
          await actionRef.current?.reload();
        } catch {
          notice.error(t('system.config.i18n.feedback.deleteFailed'));
        }
      },
      [notice, onDelete, t],
    );

    const columns = useMemo<NebulaProColumns<I18nMessage>[]>(() => [
      {
        title: t('system.config.i18n.columns.messageKey'),
        dataIndex: 'messageKey',
        width: 280,
        search: false,
        sorter: true,
        render: (_, record) => <Typography.Text code>{record.messageKey}</Typography.Text>,
      },
      {
        title: t('system.config.i18n.filters.keyword'),
        dataIndex: 'searchKeyword',
        hideInTable: true,
        fieldProps: { placeholder: t('system.config.i18n.filters.keywordPlaceholder') },
      },
      {
        title: t('system.config.i18n.columns.locale'),
        dataIndex: 'locale',
        width: 130,
        valueType: 'select',
        fieldProps: {
          'aria-label': t('system.config.i18n.filters.locale'),
          options: localeOptions.map((option) => ({ label: option.label, value: option.value })),
        },
        valueEnum: localeValueEnum,
        render: (_, record) => <Tag>{record.locale}</Tag>,
      },
      {
        title: t('system.config.i18n.columns.module'),
        dataIndex: 'moduleCode',
        width: 190,
        valueType: 'select',
        fieldProps: {
          'aria-label': t('system.config.i18n.filters.module'),
          options: moduleOptions.map((option) => ({ label: option.label, value: option.value })),
        },
        valueEnum: moduleValueEnum,
        render: (_, record) => getMessageModuleLabel(record),
      },
      {
        title: t('system.config.i18n.columns.content'),
        dataIndex: 'content',
        ellipsis: true,
        search: false,
      },
      {
        title: t('system.config.i18n.columns.baseline'),
        key: 'baseline',
        ellipsis: true,
        search: false,
        render: (_, record) => resolveBaselineText(record, backendBaselines),
      },
      {
        title: t('system.config.i18n.columns.remark'),
        dataIndex: 'remark',
        ellipsis: true,
        search: false,
        render: (_, record) => record.remark || '-',
      },
      {
        title: t('system.config.i18n.columns.updateTime'),
        dataIndex: 'updateTime',
        width: 180,
        search: false,
        sorter: true,
        render: (_, record) => formatDateTime(record.updateTime),
      },
      {
        title: t('system.config.i18n.columns.actions'),
        key: 'actions',
        fixed: 'right',
        width: 160,
        valueType: 'option',
        search: false,
        render: (_, record) => [
          <Access key="edit" permission={I18N_MESSAGE_EDIT_PERMISSION} fallback={null}>
            <Button type="link" icon={<EditOutlined />} onClick={() => onEdit(record)}>
              {t('system.config.i18n.actions.edit')}
            </Button>
          </Access>,
          <Access key="delete" permission={I18N_MESSAGE_EDIT_PERMISSION} fallback={null}>
            <Popconfirm
              title={t('system.config.i18n.confirm.deleteTitle')}
              okText={t('system.config.i18n.actions.delete')}
              cancelText={t('system.config.i18n.actions.cancel')}
              onConfirm={() => void removeMessage(record)}
            >
              <Button type="link" danger icon={<DeleteOutlined />}>
                {t('system.config.i18n.actions.delete')}
              </Button>
            </Popconfirm>
          </Access>,
        ],
      },
    ], [backendBaselines, localeOptions, localeValueEnum, moduleOptions, moduleValueEnum, onEdit, removeMessage, t]);

    return (
      <NebulaProTable<I18nMessage, I18nMessageQuery>
        actionRef={actionRef}
        columns={columns}
        request={requestMessages}
        onRequestError={() => notice.error(t('system.config.i18n.feedback.listLoadFailed'))}
        size="middle"
        rowKey="id"
        scroll={{ x: 1200 }}
        locale={{
          emptyText: t(scope === 'FRONTEND'
            ? 'system.config.i18n.empty.frontend'
            : 'system.config.i18n.empty.backend'),
        }}
      />
    );
  },
);