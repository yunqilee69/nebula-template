import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AuthManagementService } from '@/api/auth-management';
import type { NebulaPageResp } from '@/components/nebula-pro-table';
import { NebulaProvider } from '@/providers/nebula-provider';
import { dictService } from '@/services/dict';
import { useAuthStore } from '@/stores/auth-store';
import { useDictCacheStore } from '@/stores/dict-cache-store';
import type { UserResp } from '@/types/auth-management';
import type { DictItemTreeResp } from '@/types/dict';
import type { NotifyCategoryResp, NotifyTemplateDetailResp, NotifyTemplateResp, ReceiverItem } from '@/types/notify';
import { TemplateManagementPage } from './index';
import type { NotifyTemplateService } from './template-page-helpers';

vi.mock('@/services/dict', () => ({
  dictService: {
    listItemsByCode: vi.fn(),
  },
}));

vi.mock('@/components/dict-select', () => ({
  DictLabel: ({ value }: { readonly dictCode: string; readonly value: string }) => <span>{value}</span>,
  DictSelect: ({
    dictCode,
    mode,
    value,
    disabled,
    onChange,
  }: {
    readonly dictCode: string;
    readonly mode?: string;
    readonly value?: readonly string[] | string;
    readonly disabled?: boolean;
    readonly onChange?: (value: readonly string[] | string) => void;
  }) => (
    <select
      aria-label="通知渠道"
      data-dict-code={dictCode}
      data-mode={mode}
      disabled={disabled}
      multiple={mode === 'multiple'}
      value={value ?? (mode === 'multiple' ? [] : '')}
      onChange={(event) => {
        if (mode === 'multiple') {
          onChange?.(Array.from(event.currentTarget.selectedOptions, (option) => option.value));
          return;
        }
        onChange?.(event.currentTarget.value);
      }}
    >
      <option value="SITE">SITE</option>
      <option value="EMAIL">EMAIL</option>
    </select>
  ),
  useDictItems: () => ({
    options: [
      { label: 'SITE', value: 'SITE', disabled: false },
      { label: 'EMAIL', value: 'EMAIL', disabled: false },
    ],
    items: [],
    loading: false,
    getItemByValue: () => undefined,
    getLabelByValue: () => undefined,
  }),
}));

const sendUsers: readonly UserResp[] = [
  { id: 'user-a', username: 'alice', email: 'alice@example.com', status: 1 },
];

const receiverItems: readonly ReceiverItem[] = [
  { sourceType: 'USER', sourceId: 'user-a', sourceName: 'alice', users: sendUsers },
];

vi.mock('@/pages/system/notify/components/receiver-selector', () => ({
  ReceiverSelector: ({
    value,
    onChange,
  }: {
    readonly value: readonly ReceiverItem[];
    readonly onChange: (items: readonly ReceiverItem[]) => void;
  }) => (
    <div>
      <button type="button" onClick={() => onChange(receiverItems)}>选择接收对象</button>
      <span>已选择 {value.length} 个接收对象</span>
    </div>
  ),
}));

const listItemsByCode = vi.mocked(dictService.listItemsByCode);

const channelItems: readonly DictItemTreeResp[] = [
  { id: 'channel-site', dictCode: 'NOTIFY_CHANNEL_TYPE', name: '站内信', itemValue: 'SITE', sort: 1, enabled: true },
  { id: 'channel-email', dictCode: 'NOTIFY_CHANNEL_TYPE', name: '邮件', itemValue: 'EMAIL', sort: 2, enabled: true },
];

const builtinTemplate: NotifyTemplateResp = {
  id: 'template-builtin',
  templateCode: 'SYSTEM_ALERT',
  templateName: '系统提醒',
};

const customTemplate: NotifyTemplateResp = {
  id: 'template-custom',
  templateCode: 'ORDER_APPROVED',
  templateName: '订单审批通过',
};

const customTemplateDetail: NotifyTemplateDetailResp = {
  ...customTemplate,
  fields: [
    {
      id: 'field-recipient-name',
      templateId: 'template-custom',
      fieldCode: 'recipientName',
      fieldName: '接收人姓名',
      requiredFlag: true,
    },
    {
      id: 'field-order-no',
      templateId: 'template-custom',
      fieldCode: 'orderNo',
      fieldName: '订单号',
      requiredFlag: true,
    },
  ],
  variants: [
    {
      id: 'variant-email',
      templateId: 'template-custom',
      channelType: 'EMAIL',
      subjectTemplate: '[(${recipientName})]，订单已审批',
      contentTemplate: '[(${recipientName})] 的订单 [(${orderNo})] 已于 [(${notify.currentDateTime})] 审批通过。',
      htmlContentTemplate: '<p th:text="${recipientName}">接收人</p><p th:text="${orderNo}">订单号</p>',
      enabled: true,
    },
  ],
  remark: '订单审批结果通知',
};

function createPage(data: readonly NotifyTemplateResp[]): NebulaPageResp<NotifyTemplateResp> {
  return { data: [...data], total: data.length };
}

const notifyCategories: readonly NotifyCategoryResp[] = [
  { id: 'cat-security', code: 'SECURITY', name: '安全与账号', sort: 10, builtin: true, enabled: true },
  { id: 'cat-todo', code: 'TODO', name: '待办与审批', sort: 20, builtin: true, enabled: true },
  { id: 'cat-business', code: 'BUSINESS', name: '业务提醒', sort: 30, builtin: true, enabled: true },
  { id: 'cat-announcement', code: 'ANNOUNCEMENT', name: '公告与运营', sort: 40, builtin: true, enabled: true },
  { id: 'cat-default', code: 'DEFAULT', name: '其他通知', sort: 90, builtin: true, enabled: true },
];

function createService(overrides: Partial<NotifyTemplateService> = {}): NotifyTemplateService {
  return {
    pageNotifyTemplates: vi.fn().mockResolvedValue(createPage([builtinTemplate, customTemplate])),
    getNotifyTemplate: vi.fn().mockResolvedValue(customTemplateDetail),
    createNotifyTemplate: vi.fn().mockResolvedValue('template-created'),
    updateNotifyTemplate: vi.fn().mockResolvedValue('template-custom'),
    deleteNotifyTemplate: vi.fn().mockResolvedValue(undefined),
    pageNotifyChannelTargets: vi.fn().mockResolvedValue({ data: [], total: 0 }),
    listNotifyChannelTargetSchemas: vi.fn().mockResolvedValue([]),
    listNotifyCategories: vi.fn().mockResolvedValue(notifyCategories),
    sendNotify: vi.fn().mockResolvedValue([]),
    ...overrides,
  };
}

const TEMPLATE_PERMISSIONS = [
  'NOTIFY_TEMPLATE_MANAGE',
  'NOTIFY_SEND',
] as const;

const authService = {
  listRoles: vi.fn().mockResolvedValue([]),
  getOrgTree: vi.fn().mockResolvedValue([]),
  pageUsers: vi.fn().mockResolvedValue({ data: [], total: 0 }),
} satisfies Pick<AuthManagementService, 'listRoles' | 'getOrgTree' | 'pageUsers'>;

function renderPage(
  service: NotifyTemplateService,
  permissions: readonly string[] = TEMPLATE_PERMISSIONS,
): void {
  render(
    <NebulaProvider>
      <TemplateManagementPage service={service} authService={authService} />
    </NebulaProvider>,
  );
  act(() => {
    useAuthStore.getState().setUser({
      id: 'notify-test-user',
      name: 'Notify Test User',
      roles: [],
      permissions: [...permissions],
    });
  });
}

function getRow(text: string): HTMLElement {
  const row = screen.getByText(text).closest('tr');
  if (row instanceof HTMLElement) return row;
  throw new Error(`Unable to find table row for ${text}`);
}

describe('TemplateManagementPage', () => {
  beforeEach(() => {
    useDictCacheStore.getState().reset();
    listItemsByCode.mockResolvedValue([...channelItems]);
  });

  afterEach(() => {
    cleanup();
    act(() => useAuthStore.getState().clearUser());
    listItemsByCode.mockReset();
  });

  it('hides template actions when the user has no template permissions', async () => {
    const service = createService();
    renderPage(service, []);

    const row = await waitFor(() => getRow('ORDER_APPROVED'));

    expect(screen.queryByRole('button', { name: '新增模板' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '发送通知' })).not.toBeInTheDocument();
    expect(within(row).queryByRole('button', { name: /发送/ })).not.toBeInTheDocument();
    expect(within(row).queryByRole('button', { name: /编辑/ })).not.toBeInTheDocument();
    expect(within(row).queryByRole('button', { name: /删除/ })).not.toBeInTheDocument();
  });

  it('renders an editable variant tab per channel when creating a template', async () => {
    const user = userEvent.setup();
    const service = createService();
    renderPage(service);

    await waitFor(() => getRow('ORDER_APPROVED'));
    await user.click(screen.getByRole('button', { name: /新增模板/ }));

    const title = await screen.findByText('新增通知模板', { selector: '.ant-modal-title' });
    const dialog = title.closest('.ant-modal');
    if (!(dialog instanceof HTMLElement)) {
      throw new Error('Unable to find create template modal');
    }
    for (const channel of ['SITE', 'EMAIL', 'WECOM_GROUP_WEBHOOK', 'FEISHU_GROUP_WEBHOOK', 'DINGTALK_GROUP_WEBHOOK', 'PUSH']) {
      expect(within(dialog).getByRole('tab', { name: channel })).toBeInTheDocument();
    }
    // 渠道标签由渠道集合直接取自，不应出现「变体 N」这类下标兜底文案
    expect(within(dialog).queryByText(/^变体 \d+$/)).not.toBeInTheDocument();
    expect(within(dialog).getByText('模板使用说明')).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: '查看内置变量' })).toBeInTheDocument();

    // 新建即可一并提交各渠道变体，不再要求先保存模板再回来配置
    await user.type(within(dialog).getByPlaceholderText('请输入模板编码'), 'ORDER_PAID');
    await user.type(within(dialog).getByPlaceholderText('请输入模板名称'), '订单支付成功');
    await user.click(within(dialog).getByRole('button', { name: /保\s*存/ }));

    await waitFor(() => {
      expect(service.createNotifyTemplate).toHaveBeenCalledWith(expect.objectContaining({
        templateCode: 'ORDER_PAID',
        variants: expect.arrayContaining([
          expect.objectContaining({ channelType: 'SITE' }),
          expect.objectContaining({ channelType: 'EMAIL' }),
          expect.objectContaining({ channelType: 'PUSH' }),
        ]),
      }));
    });
  });

  it('loads template detail and renders parameters plus variant tabs read-only', async () => {
    const user = userEvent.setup();
    const service = createService();
    renderPage(service);

    const row = await waitFor(() => getRow('ORDER_APPROVED'));
    await user.click(within(row).getByRole('button', { name: /查看/ }));

    await waitFor(() => expect(service.getNotifyTemplate).toHaveBeenCalledWith('template-custom'));
    const title = await screen.findByText('模板详情');
    const dialog = title.closest('.ant-modal');
    if (!(dialog instanceof HTMLElement)) throw new Error('Unable to find template detail modal');
    expect(within(dialog).getAllByText('recipientName')).not.toHaveLength(0);
    expect(within(dialog).getAllByText('orderNo')).not.toHaveLength(0);
    const emailTab = within(dialog).getByRole('tab', { name: 'EMAIL' });
    expect(emailTab).toBeInTheDocument();
    await user.click(emailTab);
    expect(within(dialog).getByText('HTML 内容模板')).toBeInTheDocument();
    expect(within(dialog).queryByText(/系统内置变量/)).not.toBeInTheDocument();
    const helpButtons = within(dialog).getAllByRole('button', { name: '查看系统内置变量' });
    const helpButton = helpButtons[0];
    if (!(helpButton instanceof HTMLElement)) throw new Error('Unable to find built-in variable help');
    await user.click(helpButton);
    expect(await screen.findByText('时间相关')).toBeInTheDocument();
    expect(screen.getByText('发送上下文')).toBeInTheDocument();
    expect(screen.getByText('当前日期时间（yyyy-MM-dd HH:mm:ss）')).toBeInTheDocument();
    expect(screen.getAllByText('[(${notify.currentDate})]').length).toBeGreaterThan(0);
    expect(within(dialog).queryAllByRole('textbox')).toHaveLength(0);
  });

  it('keeps send entry in the toolbar and removes row-level send action', async () => {
    const user = userEvent.setup();
    const service = createService();
    renderPage(service);

    const row = await waitFor(() => getRow('ORDER_APPROVED'));
    expect(within(row).queryByRole('button', { name: /发送/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /发送通知/ }));

    const sendTitles = await screen.findAllByText('发送通知');
    const drawer = sendTitles.map((element) => element.closest('.ant-drawer')).find((element) => element instanceof HTMLElement);
    if (!(drawer instanceof HTMLElement)) throw new Error('Unable to find send drawer');
    expect(within(drawer).getByLabelText('通知模板')).toBeInTheDocument();
  });

  it('shows the template category and submits a re-categorised template', async () => {
    const user = userEvent.setup();
    const service = createService({
      getNotifyTemplate: vi.fn().mockResolvedValue({ ...customTemplateDetail, categoryCode: 'BUSINESS' }),
    });
    renderPage(service);

    const row = await waitFor(() => getRow('ORDER_APPROVED'));
    expect(within(row).getByText('其他通知')).toBeInTheDocument();

    await user.click(within(row).getByRole('button', { name: /编辑/ }));
    await waitFor(() => expect(service.getNotifyTemplate).toHaveBeenCalledWith('template-custom'));

    const categorySelect = await screen.findByRole('combobox', { name: '通知类别' });
    expect(categorySelect).toBeInTheDocument();
    await waitFor(() => expect(screen.getByTitle('业务提醒')).toBeInTheDocument());
    await user.click(categorySelect);
    await user.click(await screen.findByText('安全与账号', { selector: '.ant-select-item-option-content' }));
    await user.click(screen.getByRole('button', { name: /保\s*存/ }));

    await waitFor(() => {
      expect(service.updateNotifyTemplate).toHaveBeenCalledWith(
        'template-custom',
        expect.objectContaining({ categoryCode: 'SECURITY' }),
      );
    });
  });

  it('shows reset instead of delete for a tenant override and restores the platform template', async () => {
    const user = userEvent.setup();
    const overrideTemplate: NotifyTemplateResp = {
      id: 'template-builtin',
      templateCode: 'SYSTEM_ALERT',
      templateName: '系统提醒（租户改）',
      source: 'OVERRIDDEN',
      platformTemplateId: 'platform-template-builtin',
      overrideId: 'template-builtin-override',
      resetable: true,
      deletable: false,
      editable: true,
    };
    const service = createService({
      pageNotifyTemplates: vi.fn().mockResolvedValue(createPage([overrideTemplate])),
    });
    renderPage(service);

    const row = await waitFor(() => getRow('SYSTEM_ALERT'));
    expect(within(row).queryByRole('button', { name: /删除/ })).not.toBeInTheDocument();
    await user.click(within(row).getByRole('button', { name: '恢复默认' }));
    expect(await screen.findByText('确定恢复平台默认模板吗？')).toBeInTheDocument();
    const popover = await screen.findByRole('tooltip');
    await user.click(within(popover).getByRole('button', { name: /恢复默认/ }));

    await waitFor(() => expect(service.deleteNotifyTemplate).toHaveBeenCalledWith('template-builtin-override'));
  });
});