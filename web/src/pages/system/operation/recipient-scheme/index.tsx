import { DeleteOutlined, EditOutlined, PlusOutlined } from '@ant-design/icons';
import { Button, Flex, Form, Popconfirm, Tag } from 'antd';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { AuthManagementService } from '@/api/auth-management';
import { authManagementService as defaultAuthService } from '@/api/auth-management';
import type { RecipientSchemeService } from '@/api/recipient-scheme';
import { recipientSchemeService as defaultService } from '@/api/recipient-scheme';
import { Access } from '@/components/access';
import { NebulaProTable } from '@/components/nebula-pro-table';
import type { NebulaProColumns, NebulaProTableAction } from '@/components/nebula-pro-table';
import { useNotice } from '@/hooks/use-notice';
import type { OrgTreeResp, RoleOptionResp, UserResp } from '@/types/auth-management';
import type { RecipientSchemePageReq, RecipientSchemeResp, RecipientSchemeRule } from '@/types/recipient-scheme';
import { RULE_TYPE_LABELS, type RecipientRuleSubjects } from './recipient-rule-target';
import { RecipientSchemeFormModal, toRecipientSchemeReq } from './recipient-scheme-form-modal';
import type { RecipientSchemeFormValues } from './recipient-scheme-form-modal';

export interface RecipientSchemeManagementPageProps {
  readonly service?: RecipientSchemeService;
  readonly authService?: Pick<AuthManagementService, 'getOrgTree' | 'listRoles' | 'pageOrgs' | 'pageUsers' | 'getUserDetail'>;
}

interface SchemeQuery { readonly schemeName?: string; readonly enabled?: boolean | 'true' | 'false'; }

export function RecipientSchemeManagementPage({ service = defaultService, authService = defaultAuthService }: RecipientSchemeManagementPageProps) {
  return (
    <Access permission="AUTH_RECIPIENT_SCHEME_VIEW">
      <RecipientSchemeManagementContent service={service} authService={authService} />
    </Access>
  );
}

function RecipientSchemeManagementContent({ service, authService }: Required<RecipientSchemeManagementPageProps>) {
  const notice = useNotice();
  const actionRef = useRef<NebulaProTableAction | undefined>(undefined);
  const editRequest = useRef(0);
  const [form] = Form.useForm<RecipientSchemeFormValues>();
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<'create' | 'edit'>('create');
  const [editingId, setEditingId] = useState<string>();
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [orgTree, setOrgTree] = useState<OrgTreeResp[]>([]);
  const [roles, setRoles] = useState<RoleOptionResp[]>([]);
  const [usersById, setUsersById] = useState<ReadonlyMap<string, UserResp>>(new Map());
  const pendingUsers = useRef(new Set<string>());

  useEffect(() => {
    let active = true;
    void authService.getOrgTree().then((tree) => {
      if (active) setOrgTree(tree);
    }).catch(() => {
      if (active) notice.error('加载组织树失败');
    });
    void authService.listRoles().then((items) => {
      if (active) setRoles(items.filter((role) => role.status !== 0));
    }).catch(() => {
      if (active) notice.error('加载角色列表失败');
    });
    return () => { active = false; };
  }, [authService, notice]);

  const orgsById = useMemo(() => new Map(flattenOrgs(orgTree).map((org) => [org.id, org])), [orgTree]);
  const rolesById = useMemo(() => new Map(roles.map((role) => [role.id, role])), [roles]);
  const orgService = useMemo<RecipientRuleSubjects['orgService']>(() => ({
    pageOrgs: (params) => authService.pageOrgs({ ...params, status: 1 }),
  }), [authService]);
  const userService = useMemo<RecipientRuleSubjects['userService']>(() => ({
    pageUsers: (params) => authService.pageUsers({ ...params, status: 1 }),
  }), [authService]);

  const cacheUser = useCallback((user: UserResp) => {
    setUsersById((existing) => new Map(existing).set(user.id, user));
  }, []);

  const loadRuleUsers = useCallback((rules: readonly RecipientSchemeRule[]) => {
    for (const { ruleType, ruleId } of rules) {
      if (ruleType !== 'USER' || usersById.has(ruleId) || pendingUsers.current.has(ruleId)) continue;
      pendingUsers.current.add(ruleId);
      // A missing user must not prevent the scheme from being displayed or edited.
      void authService.getUserDetail(ruleId).then(cacheUser).catch(() => undefined).finally(() => {
        pendingUsers.current.delete(ruleId);
      });
    }
  }, [authService, cacheUser, usersById]);

  const openCreate = useCallback(() => {
    editRequest.current += 1;
    setMode('create');
    setEditingId(undefined);
    form.resetFields();
    form.setFieldsValue({ enabled: true, rules: [] });
    setLoading(false);
    setOpen(true);
  }, [form]);

  const openEdit = useCallback(async (record: RecipientSchemeResp) => {
    const requestId = ++editRequest.current;
    setMode('edit');
    setEditingId(record.id);
    form.resetFields();
    setOpen(true);
    setLoading(true);
    try {
      const detail = await service.get(record.id);
      if (requestId !== editRequest.current) return;
      form.setFieldsValue({ schemeName: detail.schemeName, remark: detail.remark, enabled: detail.enabled, rules: detail.rules });
      loadRuleUsers(detail.rules);
    } catch {
      if (requestId !== editRequest.current) return;
      notice.error('加载接收人方案详情失败');
      setOpen(false);
    } finally {
      if (requestId === editRequest.current) setLoading(false);
    }
  }, [form, loadRuleUsers, notice, service]);

  const close = useCallback(() => {
    if (submitting) return;
    editRequest.current += 1;
    setOpen(false);
    setLoading(false);
    form.resetFields();
  }, [form, submitting]);

  const submit = useCallback(async () => {
    try {
      const values = await form.validateFields();
      setSubmitting(true);
      const request = toRecipientSchemeReq(values);
      if (mode === 'create') { await service.create(request); notice.success('接收人方案创建成功'); }
      else if (editingId) { await service.update(editingId, request); notice.success('接收人方案更新成功'); }
      close();
      await actionRef.current?.reload();
    } catch (error) {
      if (error && typeof error === 'object' && 'errorFields' in error) return;
      if (!(error instanceof Error)) throw error;
      notice.error(mode === 'create' ? '创建接收人方案失败' : '更新接收人方案失败');
    } finally { setSubmitting(false); }
  }, [close, editingId, form, mode, notice, service]);

  const remove = useCallback(async (record: RecipientSchemeResp) => {
    try { await service.remove(record.id); notice.success('接收人方案已删除'); await actionRef.current?.reload(); }
    catch (error) { if (!(error instanceof Error)) throw error; notice.error('删除接收人方案失败'); }
  }, [notice, service]);

  const requestPage = useCallback((params: SchemeQuery & { pageNum: number; pageSize: number; orderName?: string; orderType?: 'asc' | 'desc' }) => {
    const name = params.schemeName?.trim();
    const enabled = params.enabled === undefined ? undefined : params.enabled === true || params.enabled === 'true';
    const request: RecipientSchemePageReq = { pageNum: params.pageNum, pageSize: params.pageSize, ...(name ? { schemeName: name } : {}), ...(enabled === undefined ? {} : { enabled }), ...(params.orderName ? { orderName: params.orderName } : {}), ...(params.orderType ? { orderType: params.orderType } : {}) };
    return service.page(request);
  }, [service]);

  const columns = useMemo<NebulaProColumns<RecipientSchemeResp>[]>(() => [
    { title: '方案名称', dataIndex: 'schemeName', fixed: 'left', width: 220, sorter: true, fieldProps: { 'aria-label': '方案名称', placeholder: '搜索方案名称' } },
    { title: '规则数', dataIndex: 'rules', width: 100, search: false, render: (_, item) => item.rules.length },
    {
      title: '接收范围', key: 'scope', width: 360, search: false,
      render: (_, item) => (
        <Flex wrap gap="small">
          {item.rules.map(({ ruleType, ruleId, includeDescendants }, index) => {
            const user = usersById.get(ruleId);
            const name = ruleType === 'ORG' ? orgsById.get(ruleId)?.name
              : ruleType === 'ROLE' ? rolesById.get(ruleId)?.name : user?.nickname || user?.username;
            return <Tag key={`${ruleType}-${ruleId}-${index}`}>{RULE_TYPE_LABELS[ruleType]} · {name ?? ruleId}{ruleType === 'ORG' && includeDescendants ? '（含下级）' : ''}</Tag>;
          })}
        </Flex>
      ),
    },
    { title: '状态', dataIndex: 'enabled', width: 100, valueType: 'select', valueEnum: { true: { text: '启用' }, false: { text: '停用' } }, fieldProps: { 'aria-label': '状态', allowClear: true }, render: (_, item) => <Tag color={item.enabled ? 'success' : 'default'}>{item.enabled ? '启用' : '停用'}</Tag> },
    { title: '备注', dataIndex: 'remark', width: 220, search: false, ellipsis: true },
    { title: '操作', key: 'actions', fixed: 'right', width: 170, valueType: 'option', search: false, render: (_, record) => [<Access key="edit" permission="AUTH_RECIPIENT_SCHEME_MANAGE" fallback={null}><Button type="link" icon={<EditOutlined />} aria-label={`编辑 ${record.schemeName}`} onClick={() => void openEdit(record)}>编辑</Button></Access>, <Access key="delete" permission="AUTH_RECIPIENT_SCHEME_MANAGE" fallback={null}><Popconfirm title="确定删除该接收人方案吗？" okText="删除" cancelText="取消" onConfirm={() => void remove(record)}><Button type="link" danger icon={<DeleteOutlined />} aria-label={`删除 ${record.schemeName}`}>删除</Button></Popconfirm></Access>] },
  ], [openEdit, orgsById, remove, rolesById, usersById]);

  return <>
    <NebulaProTable<RecipientSchemeResp, SchemeQuery>
      actionRef={actionRef}
      columns={columns}
      request={requestPage}
      onLoad={(records) => loadRuleUsers(records.flatMap((record) => record.rules))}
      rowKey="id"
      search={{ defaultCollapsed: false }}
      size="middle"
      scroll={{ x: 1120 }}
      onRequestError={() => notice.error('加载接收人方案失败')}
      toolBarRender={() => [<Access key="create" permission="AUTH_RECIPIENT_SCHEME_MANAGE"><Button type="primary" icon={<PlusOutlined />} onClick={openCreate}>新建接收人方案</Button></Access>]}
    />
    <RecipientSchemeFormModal
      form={form}
      open={open}
      mode={mode}
      loading={loading}
      submitting={submitting}
      subjects={{ orgTree, orgsById, roles, usersById, orgService, userService, onUserSelected: cacheUser }}
      onSubmit={() => void submit()}
      onCancel={close}
    />
  </>;
}

function flattenOrgs(orgs: readonly OrgTreeResp[]): OrgTreeResp[] {
  return orgs.flatMap((org) => [org, ...flattenOrgs(org.children ?? [])]);
}

export default RecipientSchemeManagementPage;
