import { DeleteOutlined, EditOutlined, PlusOutlined } from '@ant-design/icons';
import { Button, Form, Popconfirm, Tag } from 'antd';
import { useCallback, useMemo, useRef, useState } from 'react';
import { recipientSchemeService } from '@/api/recipient-scheme';
import type { NebulaPageResp } from '@/components/nebula-pro-table/params';
import { Access } from '@/components/access';
import { NebulaProTable } from '@/components/nebula-pro-table';
import type { NebulaProColumns, NebulaProTableAction } from '@/components/nebula-pro-table';
import { useNotice } from '@/hooks/use-notice';
import { notifyService } from '@/services/notify';
import { notifyDeliveryTargetService } from '@/services/notify-delivery-target';
import type { NotifyDeliveryTarget } from '@/services/notify-delivery-target';
import { DeliveryTargetFormModal } from './delivery-target-form-modal';
import type { DeliveryTargetFormState, DeliveryTargetFormValues, DeliveryTargetOptions, DeliveryTargetTableQuery, DeliveryTargetPageService } from './delivery-target-page-helpers';
import { deliveryTargetHasDestination, EMPTY_DELIVERY_TARGET_FORM, toDeliveryTargetFormValues, toDeliveryTargetWriteReq, USER_CHANNEL_LABELS, WEBHOOK_CHANNEL_LABELS } from './delivery-target-page-helpers';

interface DeliveryTargetManagementPageProps {
  readonly service?: DeliveryTargetPageService;
  readonly loadOptions?: () => Promise<DeliveryTargetOptions>;
}

async function listOptions<T>(loadPage: (pageNum: number) => Promise<NebulaPageResp<T>>): Promise<T[]> {
  const rows: T[] = [];
  for (let pageNum = 1; ; pageNum += 1) {
    const page = await loadPage(pageNum);
    rows.push(...page.data);
    if (rows.length >= page.total || page.data.length === 0) return rows;
  }
}

async function loadDeliveryTargetOptions(): Promise<DeliveryTargetOptions> {
  const [schemes, webhooks] = await Promise.allSettled([
    listOptions((pageNum) => recipientSchemeService.page({ pageNum, pageSize: 100, enabled: true })),
    listOptions((pageNum) => notifyService.pageNotifyChannelTargets({ pageNum, pageSize: 100 })),
  ]);
  return {
    schemes: schemes.status === 'fulfilled' ? schemes.value.filter((scheme) => scheme.enabled) : [],
    webhooks: webhooks.status === 'fulfilled'
      ? webhooks.value.filter((target) => Object.hasOwn(WEBHOOK_CHANNEL_LABELS, target.channelType))
      : [],
    schemeError: schemes.status === 'rejected',
    webhookError: webhooks.status === 'rejected',
  };
}

const EMPTY_OPTIONS: DeliveryTargetOptions = { schemes: [], webhooks: [] };

export function DeliveryTargetManagementPage({ service = notifyDeliveryTargetService, loadOptions = loadDeliveryTargetOptions }: DeliveryTargetManagementPageProps) {
  const actionRef = useRef<NebulaProTableAction | undefined>(undefined);
  const [form] = Form.useForm<DeliveryTargetFormValues>();
  const notice = useNotice();
  const [formState, setFormState] = useState<DeliveryTargetFormState>({ mode: 'create' });
  const [formOpen, setFormOpen] = useState(false);
  const [options, setOptions] = useState<DeliveryTargetOptions>(EMPTY_OPTIONS);
  const [optionsLoading, setOptionsLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const openEditor = useCallback(async (state: DeliveryTargetFormState) => {
    setFormState(state);
    form.setFieldsValue(EMPTY_DELIVERY_TARGET_FORM);
    setOptions(EMPTY_OPTIONS);
    setOptionsLoading(true);
    setFormOpen(true);
    try {
      const [detail, loadedOptions] = await Promise.all([
        state.mode === 'edit' ? service.getNotifyDeliveryTarget(state.id) : undefined,
        loadOptions().catch(() => ({ ...EMPTY_OPTIONS, schemeError: true, webhookError: true })),
      ]);
      if (detail) form.setFieldsValue(toDeliveryTargetFormValues(detail));
      setOptions(loadedOptions);
    } catch {
      notice.error('加载投递目标详情失败');
      setFormOpen(false);
    } finally {
      setOptionsLoading(false);
    }
  }, [form, loadOptions, notice, service]);

  const closeForm = useCallback(() => {
    if (submitting || optionsLoading) return;
    setFormOpen(false);
    setFormState({ mode: 'create' });
    form.resetFields();
  }, [form, optionsLoading, submitting]);

  const submit = useCallback(async () => {
    const values = await form.validateFields().catch(() => undefined);
    if (!values) return;
    if (!deliveryTargetHasDestination(values)) {
      form.setFields([{ name: 'userChannels', errors: ['请至少配置一种投递方式'] }]);
      return;
    }
    if (values.userChannels?.length && !values.recipientSchemeId) {
      form.setFields([{ name: 'recipientSchemeId', errors: ['配置用户渠道时必须选择收件人范围'] }]);
      return;
    }
    if (!values.userChannels?.length && values.recipientSchemeId) {
      form.setFields([{ name: 'userChannels', errors: ['选择收件人范围后请配置用户渠道'] }]);
      return;
    }
    setSubmitting(true);
    try {
      const payload = toDeliveryTargetWriteReq(values);
      if (formState.mode === 'create') {
        await service.createNotifyDeliveryTarget(payload);
        notice.success('投递目标创建成功');
      } else {
        await service.updateNotifyDeliveryTarget(formState.id, payload);
        notice.success('投递目标更新成功');
      }
      closeForm();
      await actionRef.current?.reload();
    } catch (error: unknown) {
      if (error instanceof Error) notice.error(formState.mode === 'create' ? '创建投递目标失败' : '更新投递目标失败');
      else throw error;
    } finally { setSubmitting(false); }
  }, [closeForm, form, formState, notice, service]);

  const remove = useCallback(async (target: NotifyDeliveryTarget) => {
    try {
      await service.deleteNotifyDeliveryTarget(target.id);
      notice.success('投递目标删除成功');
      await actionRef.current?.reload();
    } catch (error: unknown) {
      if (error instanceof Error) notice.error('删除投递目标失败');
      else throw error;
    }
  }, [notice, service]);

  const columns = useMemo<NebulaProColumns<NotifyDeliveryTarget>[]>(() => [
    { title: '目标名称', dataIndex: 'targetName', fixed: 'left', width: 200, fieldProps: { 'aria-label': '目标名称', placeholder: '请输入目标名称' } },
    {
      title: '用户渠道', dataIndex: 'userChannels', width: 150, search: false,
      render: (_, target) => target.userChannels.length
        ? target.userChannels.map((channel) => <Tag key={channel}>{USER_CHANNEL_LABELS[channel]}</Tag>)
        : '-',
    },
    { title: '附加邮箱', dataIndex: 'additionalEmails', width: 240, search: false, render: (_, target) => target.additionalEmails?.join(', ') || '-' },
    { title: '群机器人目标', dataIndex: 'webhookTargetIds', width: 170, search: false, render: (_, target) => target.webhookTargetIds?.length ? `${target.webhookTargetIds.length} 个目标` : '-' },
    { title: '备注', dataIndex: 'remark', width: 200, search: false, ellipsis: true },
    { title: '创建时间', dataIndex: 'createTime', width: 170, valueType: 'dateTime', search: false },
    { title: '更新时间', dataIndex: 'updateTime', width: 170, valueType: 'dateTime', search: false },
    {
      title: '操作', key: 'actions', fixed: 'right', width: 160, valueType: 'option', search: false,
      render: (_, target) => [
        <Access key="edit" permission="NOTIFY_DELIVERY_TARGET_EDIT">
          <Button type="link" icon={<EditOutlined />} aria-label={`编辑 ${target.targetName}`}
            onClick={() => void openEditor({ mode: 'edit', id: target.id })}>
            编辑
          </Button>
        </Access>,
        <Access key="delete" permission="NOTIFY_DELIVERY_TARGET_DELETE">
          <Popconfirm title="确定删除该投递目标吗？" okText="删除" cancelText="取消" onConfirm={() => remove(target)}>
            <Button type="link" danger icon={<DeleteOutlined />} aria-label={`删除 ${target.targetName}`}>
              删除
            </Button>
          </Popconfirm>
        </Access>,
      ],
    },
  ], [openEditor, remove]);

  const requestTargets = useCallback(({ pageNum, pageSize, targetName }: DeliveryTargetTableQuery & {
    pageNum: number;
    pageSize: number;
  }) => service.pageNotifyDeliveryTargets({ pageNum, pageSize, targetName: targetName?.trim() || undefined }), [service]);

  return (
    <>
      <NebulaProTable<NotifyDeliveryTarget, DeliveryTargetTableQuery>
        actionRef={actionRef}
        columns={columns}
        rowKey="id"
        size="middle"
        scroll={{ x: 1400 }}
        request={requestTargets}
        onRequestError={() => notice.error('加载投递目标列表失败')}
        toolBarRender={() => [
          <Access key="create" permission="NOTIFY_DELIVERY_TARGET_CREATE">
            <Button type="primary" icon={<PlusOutlined />} aria-label="新增投递目标"
              onClick={() => void openEditor({ mode: 'create' })}>
              新增投递目标
            </Button>
          </Access>,
        ]}
      />
      <DeliveryTargetFormModal
        form={form}
        open={formOpen}
        edit={formState.mode === 'edit'}
        options={options}
        optionsLoading={optionsLoading}
        submitting={submitting}
        onSubmit={() => void submit()}
        onCancel={closeForm}
      />
    </>
  );
}

export default DeliveryTargetManagementPage;
